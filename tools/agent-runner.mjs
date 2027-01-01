#!/usr/bin/env node
/**
 * tools/agent-runner.mjs — 永生规划部 · 无头值班 runner
 *
 * 零依赖：只用 Node >= 18 内置的 fetch / AbortController / node:fs / node:path。
 * 职责：读 tools/prompts/<role>.md（system）+ 脚本只读收集的上下文（user）
 *      → 调 OpenAI 兼容的 POST <LLM_BASE_URL>/chat/completions
 *      → 成功写 .workbuddy/eternity/state/report-<role>-<YYYY-MM-DD>.md
 *      → 每次运行（除 --dry-run）都更新 .workbuddy/eternity/state/last-run.json
 *
 * 降级约定（BRIEF §0、§2）：
 *   - 没配 LLM_API_KEY           → status=skipped:no-key，不调模型、不写报告，退出码 0
 *   - 超时 / 网络错误 / HTTP 非 2xx / 非法 JSON → status=error:<原因>，退出码 0，不抛栈
 *   - 任何输出（stdout / last-run.json / 报告 / 错误信息）都不含 API key（自动脱敏）
 *
 * 这不是常驻进程：它靠外部触发器（GitHub Actions cron 等）+ 外部算力 + 模型 API 运行；
 * 没有 key 时它只留下「跳过」记录，不产生任何模型花费。
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const PROMPTS_DIR = path.join(HERE, 'prompts');
const DEFAULT_STATE_DIR = path.join(ROOT, '.workbuddy', 'eternity', 'state');

const ROLES = Object.freeze({
  shoujuan: '守卷',
  yinchao: '引潮',
  panshi: '磐石',
  zhanggui: '掌柜',
  huisheng: '回声',
  sitian: '司天'
});

const DEFAULT_BASE_URL = 'https://api.openai.com/v1';
const DEFAULT_MODEL = 'gpt-4o-mini';
const DEFAULT_MAX_TOKENS = 1200;
const DEFAULT_TIMEOUT_MS = 45000;
const CONTEXT_BUDGET = 6000;
const REPORT_BODY_CAP = 24000;

/** 只在进程内使用，绝不打印 */
const API_KEY = String(process.env.LLM_API_KEY || '').trim();

const USAGE = `用法：
  node tools/agent-runner.mjs --role <shoujuan|yinchao|panshi|zhanggui|huisheng|sitian> [选项]

选项：
  --role <name>        必填。shoujuan 守卷 / yinchao 引潮 / panshi 磐石 / zhanggui 掌柜 / huisheng 回声 / sitian 司天
  --dry-run            只打印将要发送的 prompt 摘要与参数；不调用模型、不写任何文件、不改 last-run.json
  --max-tokens <n>     回复最大 token 数，默认 ${DEFAULT_MAX_TOKENS}（范围 32–8192；也可用 env LLM_MAX_TOKENS）
  --timeout <ms>       单次请求超时毫秒，默认 ${DEFAULT_TIMEOUT_MS}（也可用 env LLM_TIMEOUT_MS）
  --state-dir <dir>    状态目录，默认 <repo>/.workbuddy/eternity/state（也可用 env ETERNITY_STATE_DIR）
  --context <file>     追加一份人类提供的上下文文本（只读，最多 2500 字符进入上下文）
  --date <YYYY-MM-DD>  覆盖报告日期（默认本地今天）
  -h, --help           显示本帮助

环境变量：
  LLM_BASE_URL   OpenAI 兼容 API 根地址，默认 ${DEFAULT_BASE_URL}
  LLM_API_KEY    模型 API key；未配置 → status=skipped:no-key（不调用模型，退出码 0）
  LLM_MODEL      模型名，默认 ${DEFAULT_MODEL}

行为：
  - 成功：写 <state>/report-<role>-<date>.md 并更新 <state>/last-run.json（status=ok）
  - 无 key：last-run.json 写 status=skipped:no-key，退出码 0，不发任何网络请求
  - 超时 / 网络错误 / HTTP 非 2xx / 非法 JSON / 响应缺字段：status=error:<原因>，退出码 0，不抛栈
  - 除 --help 与 --dry-run 外，退出码恒为 0；结果看 last-run.json 的 status 字段`;

/* ------------------------------- 小工具 ------------------------------- */

function log(line) {
  process.stdout.write(String(line) + '\n');
}

/** 把 API key 与常见密钥形态从任意文本里抹掉 */
function redact(input) {
  let s = input === undefined || input === null ? '' : String(input);
  if (API_KEY && API_KEY.length >= 4) s = s.split(API_KEY).join('[已脱敏]');
  s = s.replace(/\bsk-[A-Za-z0-9_\-]{6,}/g, 'sk-[已脱敏]');
  s = s.replace(/(authorization\s*[:=]\s*bearer\s+)[^\s"']+/gi, '$1[已脱敏]');
  s = s.replace(/(bearer\s+)[A-Za-z0-9._\-]{12,}/gi, '$1[已脱敏]');
  return s;
}

function msgOf(e) {
  if (!e) return 'unknown error';
  if (e.cause && (e.cause.code || e.cause.message)) return String(e.cause.code || e.cause.message);
  return String(e.message || e);
}

function parseArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') { o.help = true; continue; }
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) o[key] = true;
      else { o[key] = next; i++; }
    }
  }
  return o;
}

function isTrue(v) {
  return v === true || v === 'true' || v === '1' || v === 'yes';
}

function pad2(n) { return String(n).padStart(2, '0'); }
function localDateStr(d = new Date()) { return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; }
function pickDate(v) {
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.trim())) return v.trim();
  return localDateStr();
}

function intOr(raw, def, min, max) {
  const n = typeof raw === 'number' ? raw : parseInt(String(raw === undefined || raw === null || raw === true ? '' : raw).trim(), 10);
  if (!Number.isFinite(n)) return def;
  return Math.min(max, Math.max(min, Math.floor(n)));
}

function resolveBase(raw) {
  const s = String(raw || '').trim() || DEFAULT_BASE_URL;
  return s.replace(/\/+$/, '');
}
function endpointOf(base) {
  return /\/chat\/completions$/i.test(base) ? base : base + '/chat/completions';
}
/** 去掉 URL 里可能被塞进去的凭据（userinfo / query / hash）再展示 */
function sanitizeUrl(u) {
  try {
    const url = new URL(u);
    url.username = ''; url.password = ''; url.search = ''; url.hash = '';
    return url.toString().replace(/\/+$/, '');
  } catch {
    return '(无法解析的 URL)';
  }
}

function readText(p) {
  try { return fs.readFileSync(p, 'utf8'); } catch { return null; }
}

function listFiles(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isFile())
      .map((d) => {
        let mtimeMs = 0;
        try { mtimeMs = fs.statSync(path.join(dir, d.name)).mtimeMs; } catch { /* ignore */ }
        return { name: d.name, mtimeMs };
      });
  } catch { return []; }
}

function trunc(s, n) {
  const t = String(s === undefined || s === null ? '' : s);
  return t.length > n ? t.slice(0, n) + '\n…（已截断）' : t;
}

function showPath(p) {
  const rel = path.relative(ROOT, p);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return p;
  return rel.split(path.sep).join('/');
}

function round2(n) { return Math.round((Number(n) || 0) * 100) / 100; }

/* ------------------------------- 状态文件 ------------------------------- */

function writeLastRun(stateDir, rec) {
  try {
    fs.mkdirSync(stateDir, { recursive: true });
    const target = path.join(stateDir, 'last-run.json');
    const tmp = target + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(rec, null, 2) + '\n', 'utf8');
    fs.renameSync(tmp, target);
    return true;
  } catch (e) {
    log(`[agent-runner] 警告：无法写入 last-run.json（${redact(msgOf(e))}）`);
    return false;
  }
}

/* ------------------------------- 上下文收集（只读） ------------------------------- */

function summarizeLedger() {
  const raw = readText(path.join(ROOT, '.workbuddy', 'ops', 'treasury', 'ledger.json'));
  if (raw === null) return ['- （账本尚不存在：尚无成交记录，或掌柜尚未初始化）'];
  let j;
  try { j = JSON.parse(raw); } catch { return ['- 账本文件存在但无法解析（需人工核对；runner 只读、不会改它）']; }
  const entries = j && Array.isArray(j.entries) ? j.entries : [];
  if (!entries.length) return ['- 账本存在，共 0 条记录'];
  const byMonth = new Map();
  const totals = { income: 0, refund: 0, expense: 0, other: 0 };
  const typeCount = Object.create(null);
  for (const e of entries) {
    if (!e || typeof e !== 'object') continue;
    const t = String(e.type || 'unknown');
    typeCount[t] = (typeCount[t] || 0) + 1;
    const m = String(e.month || 'unknown');
    const a = byMonth.get(m) || { income: 0, refund: 0, expense: 0, n: 0 };
    a.n++;
    const price = Math.abs(Number(e.price) || 0);
    if (t === 'income') { a.income += price; totals.income += price; }
    else if (t === 'refund') { a.refund += price; totals.refund += price; }
    else if (t === 'expense') { const c = Math.abs(Number(e.cost) || price); a.expense += c; totals.expense += c; }
    else totals.other++;
    byMonth.set(m, a);
  }
  const types = Object.keys(typeCount).sort().map((k) => `${k}×${typeCount[k]}`).join('、');
  const out = [
    `- 共 ${entries.length} 条记录（类型：${types}）；收入(income) 合计 ¥${round2(totals.income)}，退款(refund) 合计 ¥${round2(totals.refund)}，支出(expense) 合计 ¥${round2(totals.expense)}`,
    '- 只给聚合数：不含 note / 订单号 / 授权码 / 任何用户信息；refill 等类型仅计入条数'
  ];
  const months = Array.from(byMonth.keys()).sort();
  for (const m of months) {
    const a = byMonth.get(m);
    out.push(`- ${m}：收入 ¥${round2(a.income)} / 退款 ¥${round2(a.refund)} / 支出 ¥${round2(a.expense)} / 条目 ${a.n}`);
  }
  return out;
}

function readLastRunSummary(stateDir) {
  const raw = readText(path.join(stateDir, 'last-run.json'));
  if (raw === null) return ['- 尚无 last-run.json（本 runner 在该目录首次运行）'];
  try {
    const j = JSON.parse(raw);
    const lines = [`- role=${j.role || '?'} status=${j.status || '?'} at=${j.at || '?'} model=${j.model || '?'} report=${j.report || '无'}`];
    if (j.message) lines.push(`- message：${trunc(redact(String(j.message)).replace(/\s+/g, ' '), 200)}`);
    return lines;
  } catch {
    return ['- last-run.json 存在但无法解析（需人工核对）'];
  }
}

function buildContext({ role, roleName, date, stateDir, customContextPath }) {
  const out = [];
  out.push('# 值守上下文（由 tools/agent-runner.mjs 只读收集，可能不完整）');
  out.push(`- 日期（本地）：${date}`);
  out.push(`- 角色：${role}（${roleName}）`);
  out.push('- 说明：你只能读这份上下文；未列出的文件与数据一律视为「未知」，不得编造。');

  out.push('', '## 上次运行（last-run.json）', ...readLastRunSummary(stateDir));

  // 人类附带材料（放前面，避免被后面的往期报告截断）
  out.push('', '## 人类附带材料（--context）');
  if (typeof customContextPath === 'string' && customContextPath.trim()) {
    const p = path.resolve(process.cwd(), customContextPath.trim());
    const raw = readText(p);
    if (raw === null) out.push(`- 指定的上下文文件读取失败：${path.basename(p)}`);
    else out.push(`- 来源：${path.basename(p)}（截取前 2500 字符）`, '', '```text', trunc(redact(raw).trim(), 2500), '```');
  } else {
    out.push('- （本次未通过 --context 提供人类材料）');
  }

  out.push('', '## 账本汇总（.workbuddy/ops/treasury/ledger.json，只读聚合）', ...summarizeLedger());

  out.push('', '## 关键文档存在性（仅清单）');
  const docs = [
    'docs/ETERNITY.md', 'docs/RUNWAY.md', 'docs/REVENUE-SHARE.md', 'docs/ETERNITY-CHECKLIST.md',
    'docs/TEAM-ARCHIVE.md', 'docs/HOSTING-FREE.md', 'docs/OPS-TEAM.md', 'docs/PRICING.md',
    'docs/TREASURY.md', 'docs/ADS.md'
  ];
  out.push(docs.map((d) => `- ${d}：${fs.existsSync(path.join(ROOT, d)) ? '存在' : '不存在'}`).join('\n'));

  const opsReports = listFiles(path.join(ROOT, '.workbuddy', 'ops', 'reports'))
    .filter((f) => /\.md$/i.test(f.name))
    .sort((a, b) => b.mtimeMs - a.mtimeMs)
    .slice(0, 8)
    .map((f) => `- ${f.name}`);
  out.push('', '## 运营报告目录（.workbuddy/ops/reports，仅文件名）', opsReports.length ? opsReports.join('\n') : '- （空）');

  // 往期模型报告放最后（体积大，超预算时允许被截断）
  const reports = listFiles(stateDir)
    .filter((f) => /^report-.+\.md$/.test(f.name))
    .sort((a, b) => b.mtimeMs - a.mtimeMs)
    .slice(0, 3);
  out.push('', '## 往期模型报告（最近 3 份，各截取前 1000 字符）');
  if (!reports.length) out.push('- （无）');
  for (const f of reports) {
    const txt = readText(path.join(stateDir, f.name)) || '';
    out.push(`### ${f.name}`, '', trunc(redact(txt.trim()), 1000), '');
  }

  let text = out.join('\n').trim();
  if (text.length > CONTEXT_BUDGET) {
    text = text.slice(0, CONTEXT_BUDGET) + `\n…（上下文超过 ${CONTEXT_BUDGET} 字符预算，已截断；需要完整信息请人工整理后通过 --context 提供）`;
  }
  return text + '\n';
}

/* ------------------------------- 模型调用 ------------------------------- */

function normalizeUsage(u) {
  if (!u || typeof u !== 'object') return null;
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const p = num(u.prompt_tokens) !== null ? num(u.prompt_tokens) : num(u.input_tokens);
  const c = num(u.completion_tokens) !== null ? num(u.completion_tokens) : num(u.output_tokens);
  const t = num(u.total_tokens) !== null ? num(u.total_tokens) : (p !== null && c !== null ? p + c : null);
  if (p === null && c === null && t === null) return null;
  return { prompt_tokens: p, completion_tokens: c, total_tokens: t };
}

async function callChat({ endpoint, model, systemPrompt, userContext, maxTokens, timeoutMs }) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const started = Date.now();
  const elapsed = () => Date.now() - started;

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'accept': 'application/json',
        'authorization': `Bearer ${API_KEY}`
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userContext }
        ],
        max_tokens: maxTokens,
        temperature: 0.3,
        stream: false
      }),
      signal: ctrl.signal
    });

    const raw = await res.text();

    if (!res.ok) {
      const snippet = redact(raw.slice(0, 300)).replace(/\s+/g, ' ').trim();
      return {
        ok: false,
        status: `error:http-${res.status}`,
        message: `模型接口返回 HTTP ${res.status}${res.statusText ? ' ' + res.statusText : ''}${snippet ? '：' + snippet : ''}`,
        timingMs: elapsed()
      };
    }

    let data;
    try { data = JSON.parse(raw); } catch {
      const snippet = redact(raw.slice(0, 120)).replace(/\s+/g, ' ').trim();
      return {
        ok: false,
        status: 'error:invalid-json',
        message: `模型响应不是合法 JSON（前 120 字符）：${snippet}`,
        timingMs: elapsed()
      };
    }

    const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    if (typeof content !== 'string' || !content.trim()) {
      return {
        ok: false,
        status: 'error:bad-response',
        message: '模型响应缺少 choices[0].message.content（或内容为空）',
        timingMs: elapsed()
      };
    }

    return {
      ok: true,
      status: 'ok',
      content,
      usage: normalizeUsage(data.usage),
      modelUsed: typeof data.model === 'string' && data.model.trim() ? data.model.trim() : null,
      timingMs: elapsed()
    };
  } catch (e) {
    const aborted = ctrl.signal.aborted || (e && (e.name === 'AbortError' || e.name === 'TimeoutError'));
    if (aborted) {
      return {
        ok: false,
        status: 'error:timeout',
        message: `超时：${timeoutMs}ms 内未完成请求（已中止；可调大 --timeout 或 LLM_TIMEOUT_MS）`,
        timingMs: elapsed()
      };
    }
    return {
      ok: false,
      status: 'error:network',
      message: `网络错误：${msgOf(e)}`,
      timingMs: elapsed()
    };
  } finally {
    clearTimeout(timer);
  }
}

/* ------------------------------- 报告与记录 ------------------------------- */

function reportMarkdown({ role, roleName, date, at, model, modelUsed, usage, maxTokens, timingMs, body }) {
  const usageLine = usage && usage.total_tokens !== null && usage.total_tokens !== undefined
    ? `prompt ${usage.prompt_tokens ?? '?'} / completion ${usage.completion_tokens ?? '?'} / total ${usage.total_tokens} tokens（接口返回的 usage）`
    : '接口未返回 usage（tokens 用量未知）';
  const modelLine = modelUsed && modelUsed !== model
    ? `\`${modelUsed}\`（请求模型：\`${model}\`）`
    : `\`${model}\``;
  return [
    `# 值守报告 · ${roleName} · ${date}`,
    '',
    `- 角色：\`${role}\`（${roleName}）`,
    `- 模型：${modelLine}`,
    `- 生成时间（UTC）：${at}`,
    `- tokens：${usageLine}`,
    `- 参数：max_tokens=${maxTokens}，耗时 ${timingMs}ms`,
    '- 生成方式：`tools/agent-runner.mjs` 无人值守调用（OpenAI 兼容 Chat Completions，非流式）',
    `- 提示词：\`tools/prompts/${role}.md\``,
    '',
    '> 本报告由模型依据只读上下文生成，仅供参考：不构成收益承诺、投资建议或法律意见。',
    '> 报告不等于已执行：任何文件改动须由人类复核，并过既有四道闸（字体检查 / 版权自查 / qa / pack-dist）。',
    '',
    '---',
    '',
    body,
    ''
  ].join('\n');
}

function makeRecord(ctx, extra) {
  const rec = {
    runner: 'tools/agent-runner.mjs',
    role: ctx.role,
    roleName: ctx.roleName,
    status: extra.status,
    at: ctx.at,
    date: ctx.date,
    model: ctx.model,
    modelReturned: extra.modelReturned || null,
    baseUrl: ctx.baseDisplay,
    maxTokens: ctx.maxTokens,
    timeoutMs: ctx.timeoutMs,
    timingMs: extra.timingMs === undefined ? null : extra.timingMs,
    usage: extra.usage || null,
    report: extra.report || null,
    prompt: ctx.role && ROLES[ctx.role] ? `tools/prompts/${ctx.role}.md` : null,
    message: redact(extra.message || '')
  };
  return rec;
}

function dryRunText({ ctx, promptText, contextText, endpoint, hasKey, stateDir }) {
  const pLines = promptText.split('\n').length;
  const cLines = contextText.split('\n').length;
  const promptDigest = redact(promptText.replace(/\s+/g, ' ').trim()).slice(0, 240);
  const ctxDigest = redact(contextText.replace(/\s+/g, ' ').trim()).slice(0, 200);
  return [
    '[agent-runner] dry-run：不调用模型、不写任何文件（不会修改 last-run.json）',
    `  role        : ${ctx.role}（${ctx.roleName}）`,
    `  model       : ${ctx.model}`,
    `  endpoint    : POST ${endpoint}`,
    `  api key     : ${hasKey ? '已配置（不打印）' : '未配置（真实运行会写 skipped:no-key）'}`,
    `  max_tokens  : ${ctx.maxTokens}`,
    `  timeout     : ${ctx.timeoutMs} ms`,
    `  prompt      : tools/prompts/${ctx.role}.md（${pLines} 行 / ${promptText.length} 字符，作为 system message）`,
    `  context     : ${cLines} 行 / ${contextText.length} 字符（作为 user message，上限 ${CONTEXT_BUDGET}）`,
    `  state dir   : ${showPath(stateDir)}`,
    '  ---- prompt 摘要（system，前 240 字符）----',
    '  ' + promptDigest,
    '  ---- context 摘要（user，前 200 字符）----',
    '  ' + (ctxDigest || '（空）'),
    '[agent-runner] dry-run 结束：未发送任何网络请求，未写入任何文件。'
  ].join('\n');
}

/* ------------------------------- 主流程 ------------------------------- */

async function main() {
  const opt = parseArgs(process.argv.slice(2));
  if (opt.help) { log(USAGE); return 0; }

  const dryRun = isTrue(opt['dry-run']);
  const roleRaw = typeof opt.role === 'string' ? opt.role.trim().toLowerCase() : '';
  const roleName = ROLES[roleRaw] || '';
  const date = pickDate(opt.date);
  const stateDirRaw = typeof opt['state-dir'] === 'string' ? opt['state-dir'] : (process.env.ETERNITY_STATE_DIR || DEFAULT_STATE_DIR);
  const stateDir = path.resolve(process.cwd(), stateDirRaw);
  const model = String(process.env.LLM_MODEL || '').trim() || DEFAULT_MODEL;
  const base = resolveBase(process.env.LLM_BASE_URL);
  const endpoint = endpointOf(base);
  const maxTokens = intOr(opt['max-tokens'] !== undefined ? opt['max-tokens'] : process.env.LLM_MAX_TOKENS, DEFAULT_MAX_TOKENS, 32, 8192);
  const timeoutMs = intOr(opt.timeout !== undefined ? opt.timeout : process.env.LLM_TIMEOUT_MS, DEFAULT_TIMEOUT_MS, 100, 600000);
  const at = new Date().toISOString();

  const ctx = { role: roleRaw, roleName, date, at, model, maxTokens, timeoutMs, baseDisplay: sanitizeUrl(endpoint) };

  // 1) 角色校验（误用不抛异常：写 error 状态，退出码 0）
  if (!ROLES[roleRaw]) {
    const message = roleRaw
      ? `未知角色 "${roleRaw}"；可选：${Object.keys(ROLES).join(' | ')}`
      : `缺少 --role；可选：${Object.keys(ROLES).join(' | ')}`;
    writeLastRun(stateDir, makeRecord(ctx, { status: 'error:bad-role', message }));
    log(`[agent-runner] error:bad-role：${message}（退出码 0；详见 ${showPath(path.join(stateDir, 'last-run.json'))}）`);
    return 0;
  }

  // 2) 读角色提示词（≤60 行中文，见 tools/prompts/）
  const promptPath = path.join(PROMPTS_DIR, `${roleRaw}.md`);
  const promptText = readText(promptPath);

  // 3) --dry-run：只打印摘要，不联网、不写盘
  if (dryRun) {
    if (!promptText) {
      log(`[agent-runner] dry-run：提示词缺失 ${showPath(promptPath)}，无法生成摘要（未联网、未写盘）。`);
      return 0;
    }
    const contextText = buildContext({
      role: roleRaw, roleName, date, stateDir,
      customContextPath: typeof opt.context === 'string' ? opt.context : null
    });
    log(dryRunText({ ctx, promptText, contextText, endpoint, hasKey: !!API_KEY, stateDir }));
    return 0;
  }

  // 4) 无 key：跳过（不联网、不写报告）
  if (!API_KEY) {
    const message = '未配置 LLM_API_KEY：跳过模型调用（不写报告）。规则脚本与静态站不受影响，退出码 0。';
    writeLastRun(stateDir, makeRecord(ctx, { status: 'skipped:no-key', message }));
    log(`[agent-runner] skipped:no-key role=${roleRaw}（${roleName}）：未配置 LLM_API_KEY，未调用模型、未写报告；退出码 0；状态见 ${showPath(path.join(stateDir, 'last-run.json'))}`);
    return 0;
  }

  // 5) 提示词缺失
  if (!promptText || !promptText.trim()) {
    const message = `提示词缺失或为空：${showPath(promptPath)}（未调用模型，退出码 0）`;
    writeLastRun(stateDir, makeRecord(ctx, { status: 'error:prompt-missing', message }));
    log(`[agent-runner] error:prompt-missing role=${roleRaw}：${message}`);
    return 0;
  }

  // 6) 组装上下文并调用
  const contextText = buildContext({
    role: roleRaw, roleName, date, stateDir,
    customContextPath: typeof opt.context === 'string' ? opt.context : null
  });

  const result = await callChat({
    endpoint, model,
    systemPrompt: promptText.trim() + '\n',
    userContext: contextText,
    maxTokens, timeoutMs
  });

  if (!result.ok) {
    writeLastRun(stateDir, makeRecord(ctx, {
      status: result.status,
      timingMs: result.timingMs,
      message: result.message
    }));
    log(`[agent-runner] ${result.status} role=${roleRaw}（${roleName}）：${redact(result.message)}（退出码 0；未写报告；详见 ${showPath(path.join(stateDir, 'last-run.json'))}）`);
    return 0;
  }

  // 7) 成功：脱敏后写报告，再更新 last-run.json
  const bodyText = redact(String(result.content).trim());
  const bodyCapped = bodyText.length > REPORT_BODY_CAP
    ? bodyText.slice(0, REPORT_BODY_CAP) + '\n…（模型正文超过上限，已截断）'
    : bodyText;
  const md = reportMarkdown({
    role: roleRaw, roleName, date, at, model,
    modelUsed: result.modelUsed,
    usage: result.usage,
    maxTokens, timingMs: result.timingMs,
    body: bodyCapped
  });

  const reportPath = path.join(stateDir, `report-${roleRaw}-${date}.md`);
  try {
    fs.mkdirSync(stateDir, { recursive: true });
    fs.writeFileSync(reportPath, md, 'utf8');
  } catch (e) {
    const message = `报告写入失败：${path.basename(reportPath)}（${msgOf(e)}）`;
    writeLastRun(stateDir, makeRecord(ctx, { status: 'error:write-failed', timingMs: result.timingMs, message }));
    log(`[agent-runner] error:write-failed role=${roleRaw}：${redact(message)}（退出码 0）`);
    return 0;
  }

  writeLastRun(stateDir, makeRecord(ctx, {
    status: 'ok',
    modelReturned: result.modelUsed,
    timingMs: result.timingMs,
    usage: result.usage,
    report: showPath(reportPath),
    message: `报告已写入 ${showPath(reportPath)}`
  }));

  const tok = result.usage && result.usage.total_tokens !== null && result.usage.total_tokens !== undefined
    ? ` tokens=${result.usage.total_tokens}`
    : ' tokens=(接口未返回)';
  log(`[agent-runner] ok role=${roleRaw}（${roleName}）model=${result.modelUsed || model}${tok} timing=${result.timingMs}ms report=${showPath(reportPath)}`);
  return 0;
}

let exitCode = 0;
try {
  exitCode = await main();
} catch (e) {
  // 任何未预期异常都在此吞掉：只打一行脱敏信息，绝不输出栈追踪
  log(`[agent-runner] 内部错误（已降级，不输出堆栈）：${redact(msgOf(e))}（退出码 0）`);
  exitCode = 0;
}
process.exit(exitCode);

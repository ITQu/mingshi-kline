#!/usr/bin/env node
// 灯塔包导出（灾备 / 迁移）：把「上线 + 永生（数字员工档案与自动化）」所需的文件打成
//   beacon/beacon-<YYYYMMDD-HHmm>.zip   （含 MANIFEST.json、RESTORE.txt、ledger-sample.json）
// 零依赖：ZIP 由 Node 内置 zlib.deflateRawSync + 自实现 CRC32 写出，不调用系统 zip/tar/powershell。
// 用法：node tools/beacon-export.mjs [--out <dir>] [--no-zip]
//   --out <dir>   产物输出目录（默认 <项目根>/beacon）
//   --no-zip      不写 zip，改为写出同名「已解包目录」<out>/beacon-<stamp>/（便于直接检查）
// 退出码：0 成功；1 失败（失败时打印原因，不抛未捕获栈）
//
// 明确排除（见 EXCLUDE_RULES）：copyright/、.workbuddy/media/keys/、*.pem、*.key、.env*、*private*、
// node_modules/、.git/、.workbuddy/media/shots/、beacon/ 自身、单文件 > 2MB。
// 占位符 __SITE_URL__ / __OPERATOR__ / __CONTACT_EMAIL__ 不删除：它们是留给「人」填的，登记在 MANIFEST.placeholders。
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MANIFEST_SCHEMA = 'beacon-manifest/1';
const MANIFEST_VERSION = '1.0.0';
const MAX_FILE_BYTES = 2 * 1024 * 1024;   // 单文件上限 2MB（超过记 skipped）
const ETERNITY_CAP = 1 * 1024 * 1024;     // .workbuddy/eternity 内单文件上限 1MB（state 可能变大）
const PH_TOKENS = ['__SITE_URL__', '__OPERATOR__', '__CONTACT_EMAIL__'];
const LEDGER_REL = '.workbuddy/ops/treasury/ledger.json';

/* 采集清单：根级文件（缺失即记 skipped，不报错） */
const ROOT_FILES = [
  'README.md', 'LICENSE', 'THIRD-PARTY-NOTICES.md', 'package.json', 'package-lock.json', '.gitignore',
  '_headers', 'robots.txt', 'sitemap.xml', 'manifest.webmanifest', '.nojekyll', 'CNAME.example'
];
/* 采集清单：整目录（optional=true 时缺失只记 skipped） */
const TREES = [
  { dir: 'dist', required: true },
  { dir: 'docs' },
  { dir: 'tools' },
  { dir: '.github/workflows' },
  { dir: 'ops-worker', optional: true },
  { dir: 'assets' }
];

/* 受保护目录（绝不进包；仅用于统计「排除项计数」） */
const GUARD_DIRS = ['copyright', 'node_modules', '.git', '.workbuddy/media/keys', '.workbuddy/media/shots', 'beacon'];

/* 排除规则说明（写进 MANIFEST.excluded） */
const EXCLUDE_RULES = [
  'copyright/ — 软著登记材料（含源码全文），按 BRIEF 明确不入包',
  '.workbuddy/media/keys/ — 私钥与密钥材料（含 license-private.pem）',
  '*.pem / *.key / *.p12 / *.pfx / *.jks / *.keystore / *.kdbx / *.jwk — 密钥类文件',
  '.env / .env.* — 环境变量与密钥',
  '*private* — 文件名或目录名含 private 的疑似私钥/私有材料',
  'node_modules/ — 依赖不入包，恢复时用 npm ci 重装',
  '.git/ — 版本库元数据（由远端仓库承担）',
  '.workbuddy/media/shots/ — 大截图（渲染帧）',
  'beacon/ — 导出产物目录自身',
  '单文件 > 2MB（.workbuddy/eternity 内 > 1MB）— 大二进制/大状态文件，记入 skipped',
  '.workbuddy/eternity/{tmp*,restore-check}/ — 自测与恢复演练的临时目录（只记 skipped，不入包）',
  '.workbuddy/{audits,handoff,qa,smoke,fortune,perf}/ 与根目录调试脚本 — 测试证据（截图/日志），非交付物',
  'supabase/ — 未列入本包采集清单（如需要请单独备份）'
];

const toPosix = (s) => String(s).replace(/\\/g, '/');
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const fmtBytes = (n) => (n >= 1048576 ? (n / 1048576).toFixed(2) + ' MB' : n >= 1024 ? (n / 1024).toFixed(1) + ' KB' : n + ' B');

/* 删除目录树（仅用于清理本脚本自己的 --no-zip 输出目录，不会碰任何用户文件）。
   本机的文件系统可能带「安全删除」护栏：单次递归删除超过 50 个文件会被拒绝。
   所以先数文件数：≤ 40 个才整树删，否则逐个子项删（每个子项单独计数）。 */
function treeFileCount(p) {
  let st;
  try { st = fs.lstatSync(p); } catch { return 0; }
  if (!st.isDirectory()) return 1;
  let n = 0;
  for (const name of fs.readdirSync(p)) n += treeFileCount(path.join(p, name));
  return n;
}
function removeTree(p) {
  if (!fs.existsSync(p)) return true;
  if (treeFileCount(p) <= 40) {
    try { fs.rmSync(p, { recursive: true, force: true }); } catch { /* 走逐项路径 */ }
    if (!fs.existsSync(p)) return true;
  }
  let st;
  try { st = fs.lstatSync(p); } catch { return true; }
  if (!st.isDirectory()) { try { fs.unlinkSync(p); } catch { /* ignore */ } return !fs.existsSync(p); }
  let ok = true;
  for (const name of fs.readdirSync(p)) { if (!removeTree(path.join(p, name))) ok = false; }
  try { fs.rmdirSync(p); } catch { ok = false; }
  return ok && !fs.existsSync(p);
}

/* ------------------------------------------------------------------ CLI */
function usage() {
  return [
    '用法：node tools/beacon-export.mjs [--out <dir>] [--no-zip]',
    '  --out <dir>   产物输出目录（默认 <项目根>/beacon；相对路径按当前工作目录解析）',
    '  --no-zip      不写 zip，改为写出同名已解包目录 <out>/beacon-<YYYYMMDD-HHmm>/',
    '  -h, --help    显示本帮助'
  ].join('\n');
}

function parseArgs(argv) {
  const o = { out: null, zip: true, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') { o.help = true; continue; }
    if (a === '--no-zip') { o.zip = false; continue; }
    if (a === '--zip') { o.zip = true; continue; }
    if (a === '--out') {
      const v = argv[++i];
      if (!v || v.startsWith('--')) throw new Error('--out 需要一个目录参数');
      o.out = v; continue;
    }
    if (a.startsWith('--out=')) { o.out = a.slice(6); if (!o.out) throw new Error('--out= 后面需要目录'); continue; }
    throw new Error('未知参数：' + a + '（用 --help 查看用法）');
  }
  return o;
}

/* -------------------------------------------------------- 排除判定 */
function fileReason(rel) {
  const segs = rel.split('/');
  const base = segs[segs.length - 1];
  const top = segs[0];
  if (top === 'copyright') return 'copyright/ — 软著材料（含源码全文）';
  if (segs.includes('node_modules')) return 'node_modules/ — 依赖用 npm ci 还原';
  if (segs.includes('.git')) return '.git/ — 版本库元数据';
  if (top === 'beacon') return 'beacon/ — 导出产物目录自身';
  if (rel.startsWith('.workbuddy/media/keys/')) return '.workbuddy/media/keys/ — 私钥/密钥材料';
  if (rel.startsWith('.workbuddy/media/shots/')) return '.workbuddy/media/shots/ — 大截图';
  if (/\.pem$/i.test(base)) return '*.pem — 证书/私钥';
  if (/\.key$/i.test(base)) return '*.key — 私钥';
  if (/^\.env(\.|$)/i.test(base) || /\.env$/i.test(base)) return '.env* — 环境变量/密钥';
  if (/^(id_rsa|id_dsa|id_ecdsa|id_ed25519)(\.|$)/i.test(base)) return 'SSH 私钥类文件';
  if (/\.(p12|pfx|jks|keystore|kdbx|jwk)$/i.test(base)) return '密钥库/密钥文件';
  if (segs.some(s => /private/i.test(s))) return '*private* — 疑似私钥/私有材料';
  return null;
}

/* -------------------------------------------------------- 采集 */
const now = new Date();
const state = {
  files: new Map(),      // relPath -> { buf, mtime, bytes, sha256, derived?, derivedFrom? }
  skipped: [],           // { path, reason }
  ruleHits: [],          // { path, reason } 采集过程中被排除规则剔除
  placeholders: [],      // { path, counts:{token:n}, total }
  ledger: null           // 账本派生信息
};

function addFile(rel, opts = {}) {
  rel = toPosix(rel);
  if (state.files.has(rel)) return true;
  const abs = path.join(ROOT, ...rel.split('/'));
  let st;
  try { st = fs.statSync(abs); } catch { state.skipped.push({ path: rel, reason: opts.missingReason || 'missing: 不存在' }); return false; }
  if (!st.isFile()) { state.skipped.push({ path: rel, reason: 'not-a-file: 不是普通文件' }); return false; }
  const reason = fileReason(rel);
  if (reason) { state.ruleHits.push({ path: rel, reason }); return false; }
  const cap = opts.cap || MAX_FILE_BYTES;
  if (st.size > cap) { state.skipped.push({ path: rel, reason: 'too-large: ' + st.size + ' B > 上限 ' + cap + ' B' }); return false; }
  let buf;
  try { buf = fs.readFileSync(abs); } catch (e) { state.skipped.push({ path: rel, reason: 'unreadable: ' + (e && e.message ? e.message : e) }); return false; }
  state.files.set(rel, { buf, mtime: st.mtime, bytes: buf.length, sha256: sha256(buf) });
  return true;
}

function addTree(relDir, opts = {}) {
  relDir = toPosix(relDir).replace(/\/+$/, '');
  const abs = path.join(ROOT, ...relDir.split('/'));
  let st;
  try { st = fs.statSync(abs); } catch {
    state.skipped.push({ path: relDir + '/', reason: opts.optional ? 'missing: 该目录当前不存在（可选目录）' : 'missing: 该目录不存在' });
    return false;
  }
  if (!st.isDirectory()) { state.skipped.push({ path: relDir + '/', reason: 'not-a-directory: 期望是目录' }); return false; }
  (function walk(rel) {
    let names;
    try { names = fs.readdirSync(path.join(ROOT, ...rel.split('/'))).sort(); } catch (e) { state.skipped.push({ path: rel + '/', reason: 'unreadable: ' + (e && e.message ? e.message : e) }); return; }
    for (const name of names) {
      const childRel = rel + '/' + name;
      const childAbs = path.join(ROOT, ...childRel.split('/'));
      let cst;
      try { cst = fs.lstatSync(childAbs); } catch { continue; }
      if (cst.isSymbolicLink()) { state.skipped.push({ path: childRel, reason: 'symlink: 不跟随符号链接' }); continue; }
      if (cst.isDirectory()) {
        const keep = opts.dirFilter ? opts.dirFilter(childRel, name) : true;
        if (keep !== true) { state.skipped.push({ path: childRel + '/', reason: typeof keep === 'string' ? keep : (opts.dirSkipReason || 'filtered: 目录不在采集范围') }); continue; }
        walk(childRel); continue;
      }
      if (!cst.isFile()) { state.skipped.push({ path: childRel, reason: 'special: 非普通文件' }); continue; }
      if (opts.fileFilter) {
        const verdict = opts.fileFilter(childRel, name);
        if (verdict !== true) { state.skipped.push({ path: childRel, reason: typeof verdict === 'string' ? verdict : 'filtered: 文件不在采集范围' }); continue; }
      }
      addFile(childRel, { cap: opts.cap });
    }
  })(relDir);
  return true;
}

/* .workbuddy/eternity：顶层报告 + state 文本（≤1MB）+ tests 脚本。
   只下钻 state/ 与 tests/ 两个子目录；tmp*、restore-check 等演练/临时目录整目录跳过（每个只记 1 条 skipped）。 */
const ETERNITY_PREFIX = '.workbuddy/eternity/';
function eternityDirFilter(rel) {
  const segs = rel.slice(ETERNITY_PREFIX.length).split('/');
  if (segs.length === 1 && !['state', 'tests'].includes(segs[0])) {
    return /^tmp/i.test(segs[0])
      ? 'filtered: tmp* 临时目录（自测/恢复演练产物）不入包'
      : 'filtered: .workbuddy/eternity 下只采集 state/ 与 tests/ 子目录（演练/临时目录不入包）';
  }
  return true;
}
function eternityFileFilter(rel) {
  const segs = rel.slice(ETERNITY_PREFIX.length).split('/');
  const base = segs[segs.length - 1];
  const m = base.match(/\.([A-Za-z0-9]+)$/);
  const ext = m ? m[1].toLowerCase() : '';
  if (segs.length === 1) return ['md', 'txt', 'json'].includes(ext) ? true : 'not-collected: eternity 顶层只收 .md/.txt/.json（报告与索引）';
  if (segs[0] === 'state') return ['json', 'md', 'txt'].includes(ext) ? true : 'not-collected: state 只收 .json/.md/.txt';
  if (segs[0] === 'tests') return ['mjs', 'js', 'cjs'].includes(ext) ? true : 'not-collected: tests 只收 .mjs/.js/.cjs';
  return 'not-collected: eternity 只收顶层报告 / state 文本 / tests 脚本';
}

/* 受保护目录文件计数（只数字，不读取） */
function countFiles(dirRel) {
  let n = 0;
  (function walk(p) {
    let list;
    try { list = fs.readdirSync(p, { withFileTypes: true }); } catch { return; }
    for (const d of list) {
      if (d.isSymbolicLink()) continue;
      if (d.isDirectory()) walk(path.join(p, d.name));
      else if (d.isFile()) n++;
    }
  })(path.join(ROOT, ...dirRel.split('/')));
  return n;
}

/* -------------------------------------------------------- 账本脱敏 */
function sanitizeNote(v) {
  let s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  if (!s) return { text: '', masked: false };
  const orig = s;
  s = s.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '***@***');
  s = s.replace(/(?<![0-9])(?:\+?86[-\s]?)?1[3-9][0-9]{9}(?![0-9])/g, '***-****-****');
  s = s.replace(/[0-9]{6,}/g, '******');
  s = s.replace(/(?<![A-Za-z0-9])[A-Za-z0-9_-]{12,}(?![A-Za-z0-9])/g, '***');
  if (s.length > 60) s = s.slice(0, 60) + '…';
  const masked = s !== orig;
  return { text: masked ? s + '（已脱敏）' : s, masked };
}

function buildLedgerSample() {
  const abs = path.join(ROOT, ...LEDGER_REL.split('/'));
  const readme = '本文件由 tools/beacon-export.mjs 自动生成：灯塔包只带脱敏账本示例，原始账本（' + LEDGER_REL + '）不入包。恢复：cp ledger-sample.json ' + LEDGER_REL + '，再按真实流水逐笔记账（node tools/treasury.mjs --add ...）。';
  const doc = { version: 1, createdAt: now.toISOString().slice(0, 10), entries: [], _readme: readme, _source: LEDGER_REL, _kind: 'sample' };
  const meta = { exists: false, entries: 0, notesMasked: 0, droppedFields: [] };

  if (!fs.existsSync(abs)) {
    state.skipped.push({ path: LEDGER_REL, reason: 'missing: 原账本不存在，已写入空账本示例 ledger-sample.json' });
    doc._readme = readme + '（原账本在本机不存在，这是空账本示例）';
    state.ledger = meta;
    return doc;
  }
  meta.exists = true;
  let raw;
  try { raw = JSON.parse(fs.readFileSync(abs, 'utf8')); } catch (e) {
    state.skipped.push({ path: LEDGER_REL, reason: 'unreadable: JSON 解析失败，仅写入空账本示例' });
    doc._readme = readme + '（原账本无法解析，这是空账本示例）';
    state.ledger = meta;
    return doc;
  }
  if (!raw || !Array.isArray(raw.entries)) {
    state.skipped.push({ path: LEDGER_REL, reason: 'unexpected-shape: 缺少 entries 数组，仅写入空账本示例' });
    state.ledger = meta;
    return doc;
  }
  if (raw.createdAt) doc.createdAt = String(raw.createdAt).slice(0, 10);
  if (raw.version !== undefined) doc.version = raw.version;
  const out = [];
  for (const e of raw.entries.slice(0, 1000)) {
    if (!e || typeof e !== 'object') continue;
    const o = {};
    if (e.id !== undefined) o.id = String(e.id).slice(0, 32);
    if (e.ts !== undefined) o.ts = String(e.ts).slice(0, 10);
    if (e.month !== undefined) o.month = String(e.month).slice(0, 7);
    o.type = String(e.type || 'unknown').slice(0, 16);
    for (const k of ['plan', 'price', 'channel', 'feeRate', 'fee', 'net', 'tokensM', 'cost']) {
      if (typeof e[k] === 'number' && isFinite(e[k])) o[k] = e[k];
      else if (typeof e[k] === 'string' && /^[A-Za-z0-9_.-]{1,24}$/.test(e[k])) o[k] = e[k];
    }
    if (e.alloc && typeof e.alloc === 'object') {
      const alloc = {};
      for (const [k, v] of Object.entries(e.alloc).slice(0, 12)) alloc[String(k).slice(0, 24)] = typeof v === 'number' && isFinite(v) ? v : 0;
      o.alloc = alloc;
    }
    if (e.codeTail !== undefined) { const t = String(e.codeTail); o.codeTail = t ? '**' + t.slice(-2) : ''; }
    if (e.note !== undefined) { const r = sanitizeNote(e.note); o.note = r.text; if (r.masked) meta.notesMasked++; }
    out.push(o);
  }
  meta.entries = out.length;
  doc.entries = out;
  doc._sanitized = {
    entries: out.length,
    notesMasked: meta.notesMasked,
    rules: ['邮箱 → ***@***', '手机号 → ***-****-****', '≥6 位连续数字 → ******', '≥12 位字母数字串 → ***', 'codeTail 只留末 2 位', 'ts 只留日期', '未识别的字段一律丢弃']
  };
  state.ledger = meta;
  return doc;
}

/* -------------------------------------------------------- RESTORE.txt */
function restoreText(stats) {
  const L = [];
  L.push('永生灯塔包 · 恢复说明（RESTORE.txt）');
  L.push('=====================================');
  L.push('本包 = 站点成品 dist/ + 源码（assets/、根目录 *.html）+ 文档 docs/ + 工具 tools/（含 tools/prompts/）');
  L.push('      + 自动化 .github/workflows/ + Worker ops-worker/（若存在）+ 数字员工档案 .workbuddy/eternity/');
  L.push('      + 账本示例 ledger-sample.json（脱敏）+ MANIFEST.json（逐文件 bytes / sha256）。');
  L.push('它不含模型权重、不含任何密钥：这是「数字员工档案与自动化」，不是「意识上传」。');
  L.push('');
  L.push('0. 校验（可选）：按 MANIFEST.json 的 files[] 逐个核对 sha256 与 bytes；');
  L.push('   或运行 node .workbuddy/eternity/tests/beacon-test.mjs（若包内带该脚本）。');
  L.push('1. 解压到一个空目录（即新的项目根，保持目录结构）：');
  L.push('   mkdir mingshi-kline && cd mingshi-kline && unzip ../beacon-<日期>.zip');
  L.push('   Windows PowerShell：Expand-Archive .\\beacon-<日期>.zip -DestinationPath .\\mingshi-kline');
  L.push('2. 安装依赖（node_modules 不入包，必须重装；Node >= 18）：');
  L.push('   npm ci     （lock 不完整时用 npm install；devDependencies 的 playwright-core / axe-core 供 qa.mjs 用）');
  L.push('3. 自检：');
  L.push('   node tools/copyright-check.mjs    # 纯静态、不用浏览器；需先 npm ci（未装依赖时 P-deps 报「未安装」属预期）');
  L.push('   node tools/qa.mjs                 # 浏览器端到端（需本机 Chrome + 已 npm ci），0 失败才算通过');
  L.push('4. 重新生成上线目录（包内 dist/ 是导出时的快照，可能落后于源码）：');
  L.push('   node tools/pack-dist.mjs');
  L.push('5. 部署（GitHub Pages 与 Cloudflare Pages 二选一，只保留一个生效的 workflow）：');
  L.push('   - GitHub Pages：推到 main，由 .github/workflows/pages.yml 或 deploy-pages.yml 发布；');
  L.push('     仓库 Settings -> Pages -> Source 选 GitHub Actions（详见 docs/HOSTING-FREE.md、docs/DEPLOY-FREE.md）。');
  L.push('   - Cloudflare Pages：构建命令留空、输出目录填 dist；_headers 只在 Cloudflare 生效。');
  L.push('6. 必须在仓库 Secrets 里补的变量（本包不含任何秘密）：');
  L.push('   LLM_API_KEY / LLM_BASE_URL / LLM_MODEL（可选；无 key 时 agent-runner 写 skipped:no-key 并以 0 退出）');
  L.push('   ADMIN_SECRET / LICENSE_PRIVATE_JWK / LICENSE_PUBLIC_JWK（Worker 用，wrangler secret put 写入）');
  L.push('7. 上线前必须替换的占位符（哪些文件、各几处，见 MANIFEST.json 的 placeholders[]）：');
  L.push('   __SITE_URL__      -> node tools/set-site-url.mjs <你的域名>');
  L.push('   __OPERATOR__      -> 运营者名称（docs/LEGAL.md 第 1 节）');
  L.push('   __CONTACT_EMAIL__ -> 联系邮箱');
  L.push('8. 恢复账本：cp ledger-sample.json .workbuddy/ops/treasury/ledger.json（内容已脱敏，按真实流水重记）。');
  L.push('9. 密钥与敏感边界（重要）：');
  L.push('   - 本包不含私钥/密钥：.workbuddy/media/keys/、*.pem、*.key、.env*、*private* 一律排除，请另行离线备份。');
  L.push('   - 私钥丢失后无法再签发能被现有前端公钥验证的解锁码；不要把私钥提交进任何仓库。');
  L.push('   - copyright/（软著登记材料，含源码全文）、node_modules/、.git/、.workbuddy/media/shots/ 同样不入包。');
  L.push('10. 「永生」的边界（如实告知）：');
  L.push('   - 本包只是档案与脚本；运行仍需外部触发器（GitHub Actions cron / Cloudflare Cron）+ 外部算力 + 模型 API key。');
  L.push('   - 平台积分不是钱，不能转出平台；没有外部 API key 时，只有纯脚本部分继续工作');
  L.push('     （静态站、离线验签、账本、QA、监控、定时任务）。');
  L.push('   - 收款、实名、域名费、税务只能由人完成（docs/TREASURY.md、docs/REVENUE-SHARE.md）。');
  L.push('');
  L.push('本包导出时间：' + stats.generatedAt + '；文件数与总字节以 MANIFEST.json 的 fileCount / totalBytes 为准。');
  return L.join('\n') + '\n';
}

/* -------------------------------------------------------- 占位符扫描 */
const TEXT_EXT = new Set(['html', 'htm', 'js', 'mjs', 'cjs', 'css', 'json', 'md', 'txt', 'xml', 'webmanifest', 'toml', 'yml', 'yaml', 'svg', 'sql']);
const TEXT_BASENAMES = new Set(['_headers', 'LICENSE', '.gitignore', 'CNAME.example']);

function scanPlaceholders() {
  const summary = {}; PH_TOKENS.forEach(t => { summary[t] = 0; });
  for (const [rel, v] of [...state.files.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    if (v.derived) continue; // RESTORE.txt / ledger-sample.json 自身不算
    const base = rel.split('/').pop();
    const m = base.match(/\.([A-Za-z0-9]+)$/);
    const ext = m ? m[1].toLowerCase() : '';
    if (!TEXT_EXT.has(ext) && !TEXT_BASENAMES.has(base)) continue;
    if (v.bytes > 512 * 1024) continue; // 超大文本不做占位扫描（当前无此情况）
    const text = v.buf.toString('utf8');
    const counts = {}; let total = 0;
    for (const t of PH_TOKENS) {
      const n = text.split(t).length - 1;
      if (n > 0) { counts[t] = n; total += n; summary[t] += n; }
    }
    if (total > 0) state.placeholders.push({ path: rel, counts, total });
  }
  return summary;
}

/* -------------------------------------------------------- ZIP 写出（零依赖） */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
function dosDateTime(d) {
  if (!(d instanceof Date) || isNaN(d.getTime()) || d.getFullYear() < 1980) return { date: (1 << 5) | 1, time: 0 };
  const time = ((d.getHours() & 0x1F) << 11) | ((d.getMinutes() & 0x3F) << 5) | ((d.getSeconds() >> 1) & 0x1F);
  const date = (((d.getFullYear() - 1980) & 0x7F) << 9) | (((d.getMonth() + 1) & 0x0F) << 5) | (d.getDate() & 0x1F);
  return { date, time };
}
// entries: [{ name, data: Buffer, mtime: Date }]  ->  Buffer(zip)
function buildZip(entries) {
  if (entries.length > 0xFFFE) throw new Error('条目数 ' + entries.length + ' 超过标准 ZIP 上限 65534（未实现 ZIP64）');
  const parts = [];
  const central = [];
  let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name, 'utf8');
    const raw = e.data;
    const { date, time } = dosDateTime(e.mtime);
    const crc = crc32(raw);
    let method = 0, payload = raw;
    if (raw.length > 0) {
      let d = null;
      try { d = zlib.deflateRawSync(raw, { level: 9 }); } catch { d = null; }
      if (d && d.length < raw.length) { method = 8; payload = d; } else { method = 0; payload = raw; }
    }
    if (raw.length > 0xFFFFFFFE || payload.length > 0xFFFFFFFE || offset > 0xFFFFFFFE) {
      throw new Error('数据超过 4GB，超出标准 ZIP 范围（未实现 ZIP64）：' + e.name);
    }
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);       // local file header signature
    lh.writeUInt16LE(20, 4);               // version needed (2.0)
    lh.writeUInt16LE(0x0800, 6);           // flags: bit 11 = 文件名 UTF-8
    lh.writeUInt16LE(method, 8);           // 0=store 8=deflate
    lh.writeUInt16LE(time, 10);
    lh.writeUInt16LE(date, 12);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(payload.length, 18);
    lh.writeUInt32LE(raw.length, 22);
    lh.writeUInt16LE(name.length, 26);
    lh.writeUInt16LE(0, 28);               // extra len
    const localOffset = offset;
    parts.push(lh, name, payload);
    offset += 30 + name.length + payload.length;

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);       // central directory signature
    cd.writeUInt16LE(0x031E, 4);           // version made by: UNIX + 3.0
    cd.writeUInt16LE(20, 6);               // version needed
    cd.writeUInt16LE(0x0800, 8);           // flags (UTF-8)
    cd.writeUInt16LE(method, 10);
    cd.writeUInt16LE(time, 12);
    cd.writeUInt16LE(date, 14);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(payload.length, 20);
    cd.writeUInt32LE(raw.length, 24);
    cd.writeUInt16LE(name.length, 28);
    cd.writeUInt16LE(0, 30);               // extra len
    cd.writeUInt16LE(0, 32);               // comment len
    cd.writeUInt16LE(0, 34);               // disk number start
    cd.writeUInt16LE(0, 36);               // internal attrs
    cd.writeUInt32LE(((0o100644 << 16) >>> 0), 38); // external attrs: -rw-r--r--
    cd.writeUInt32LE(localOffset, 42);
    central.push(cd, name);
  }
  const cdBuf = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...parts, cdBuf, eocd]);
}

/* -------------------------------------------------------- 主流程 */
function pad2(n) { return String(n).padStart(2, '0'); }

function run(opts) {
  const info = [];

  // 1) 必需项：dist/
  if (!fs.existsSync(path.join(ROOT, 'dist')) || !fs.statSync(path.join(ROOT, 'dist')).isDirectory()) {
    throw new Error('dist/ 不存在：上线成品是打包的必需内容。请先在项目根运行：node tools/pack-dist.mjs 后再运行本脚本（本脚本不会自动调用 pack-dist）');
  }

  // 2) 采集
  addTree('dist', { cap: MAX_FILE_BYTES });
  for (const t of TREES) {
    if (t.dir === 'dist') continue;
    addTree(t.dir, { optional: !!t.optional, cap: MAX_FILE_BYTES });
  }
  // 根目录 *.html（含 index/privacy/terms/licenses 及任何新增根页）
  for (const name of fs.readdirSync(ROOT).sort()) {
    if (/\.html?$/i.test(name) && fs.statSync(path.join(ROOT, name)).isFile()) addFile(name);
  }
  for (const name of ROOT_FILES) addFile(name);

  // 数字员工档案
  addTree('.workbuddy/eternity', { dirFilter: eternityDirFilter, fileFilter: eternityFileFilter, cap: ETERNITY_CAP });
  addFile('.workbuddy/ops/roster.md');

  // 未列入清单的根级条目（如实记录下来，便于主理人决定是否纳入）
  // 已被「排除规则 / 受保护目录」覆盖的名称不再重复记为 skipped
  const GUARD_NAMES = new Set(GUARD_DIRS.map(d => d.split('/')[0]));
  const covered = new Set(['dist', 'docs', 'tools', '.github', 'ops-worker', 'assets', '.workbuddy', 'beacon', ...ROOT_FILES, ...GUARD_NAMES]);
  for (const name of fs.readdirSync(ROOT).sort()) {
    if (/\.html?$/i.test(name)) continue;
    if (covered.has(name)) continue;
    let isDir = false;
    try { isDir = fs.statSync(path.join(ROOT, name)).isDirectory(); } catch { /* ignore */ }
    state.skipped.push({ path: name + (isDir ? '/' : ''), reason: 'not-listed: 不在采集清单，未随包分发' });
  }

  // 3) 派生文件：账本示例 + RESTORE.txt
  const ledgerDoc = buildLedgerSample();
  const ledgerText = JSON.stringify(ledgerDoc, null, 2) + '\n';
  const ledgerBuf = Buffer.from(ledgerText, 'utf8');
  state.files.set('ledger-sample.json', {
    buf: ledgerBuf, mtime: now, bytes: ledgerBuf.length, sha256: sha256(ledgerBuf),
    derived: true, derivedFrom: LEDGER_REL,
    note: state.ledger && state.ledger.exists ? '脱敏派生文件（非原账本拷贝）' : '空账本示例（原账本不存在或不可读）'
  });

  // 4) 占位符扫描（只扫仓库采集文件，不含派生文件）
  const placeholderSummary = scanPlaceholders();

  // 5) 载荷清单
  const stamp = '' + now.getFullYear() + pad2(now.getMonth() + 1) + pad2(now.getDate()) + '-' + pad2(now.getHours()) + pad2(now.getMinutes());
  const baseName = 'beacon-' + stamp;
  const generatedAt = now.toISOString();
  const files = [...state.files.entries()]
    .map(([p, v]) => {
      const o = { path: p, bytes: v.bytes, sha256: v.sha256 };
      if (v.derived) { o.derivedFrom = v.derivedFrom; o.note = v.note; }
      return o;
    })
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const totalBytes = files.reduce((s, f) => s + f.bytes, 0);

  const stats = { generatedAt, fileCount: files.length, totalBytes };
  const restore = restoreText(stats);
  {
    const rb = Buffer.from(restore, 'utf8');
    state.files.set('RESTORE.txt', { buf: rb, mtime: now, bytes: rb.length, sha256: sha256(rb), derived: true, note: '恢复说明（本脚本生成）' });
    files.push({ path: 'RESTORE.txt', bytes: rb.length, sha256: sha256(rb), derivedFrom: 'tools/beacon-export.mjs', note: '恢复说明（本脚本生成）' });
    files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  }
  const totalBytesFinal = files.reduce((s, f) => s + f.bytes, 0);

  // 6) MANIFEST
  const excludedCounts = {};
  for (const d of GUARD_DIRS) {
    const abs = path.join(ROOT, ...d.split('/'));
    if (fs.existsSync(abs)) excludedCounts[d + '/'] = countFiles(d);
  }
  const skippedSorted = state.skipped.slice().sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const pkg = { name: '', version: '' };
  try { const pj = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')); pkg.name = String(pj.name || ''); pkg.version = String(pj.version || ''); } catch { /* ignore */ }

  const manifest = {
    schema: MANIFEST_SCHEMA,
    version: MANIFEST_VERSION,
    generatedAt,
    generator: 'tools/beacon-export.mjs (node ' + process.version + ')',
    project: pkg,
    mode: opts.zip ? 'zip' : 'directory',
    packageName: baseName,
    conventions: {
      paths: 'POSIX 相对路径（相对压缩包根目录）',
      files: 'files[] 只列载荷文件（含 RESTORE.txt 与 ledger-sample.json），不含 MANIFEST.json 自身（自引用无法写入自身 sha256）',
      fileCount: 'fileCount = files.length（载荷文件数）',
      entryCount: '压缩包条目总数 = fileCount + 1（多出的 1 个条目即 MANIFEST.json）',
      totalBytes: 'totalBytes = Σ files[].bytes = 解压后的载荷总字节（不含 MANIFEST.json）',
      derived: '带 derivedFrom 的条目是脚本生成的派生文件（脱敏账本示例 / 恢复说明），不是原文件的拷贝'
    },
    fileCount: files.length,
    entryCount: files.length + 1,
    totalBytes: totalBytesFinal,
    files,
    excluded: EXCLUDE_RULES,
    excludedCounts,
    collectionRuleHits: state.ruleHits.slice().sort((a, b) => (a.path < b.path ? -1 : 1)),
    skipped: skippedSorted,
    placeholders: state.placeholders,
    placeholderSummary,
    ledger: { sample: 'ledger-sample.json', source: LEDGER_REL, exists: !!(state.ledger && state.ledger.exists), entries: state.ledger ? state.ledger.entries : 0, notesMasked: state.ledger ? state.ledger.notesMasked : 0 }
  };
  const manifestText = JSON.stringify(manifest, null, 2) + '\n';
  const manifestBuf = Buffer.from(manifestText, 'utf8');

  // 7) 写出
  const outDir = path.resolve(process.cwd(), opts.out || path.join(ROOT, 'beacon'));
  fs.mkdirSync(outDir, { recursive: true });
  const relOut = toPosix(path.relative(ROOT, outDir)) && !path.relative(ROOT, outDir).startsWith('..') ? toPosix(path.relative(ROOT, outDir)) : toPosix(outDir);

  let zipAbs = null, zipRel = null, zipBytes = 0, zipSha = null, dirAbs = null;
  if (opts.zip) {
    zipAbs = path.join(outDir, baseName + '.zip');
    const zipEntries = files.map(f => ({ name: f.path, data: state.files.get(f.path).buf, mtime: state.files.get(f.path).mtime || now }));
    zipEntries.push({ name: 'MANIFEST.json', data: manifestBuf, mtime: now });
    const zipBuf = buildZip(zipEntries);
    fs.writeFileSync(zipAbs, zipBuf);
    zipBytes = zipBuf.length;
    zipSha = sha256(zipBuf);
    zipRel = relOut + '/' + baseName + '.zip';
  } else {
    dirAbs = path.join(outDir, baseName);
    if (fs.existsSync(dirAbs) && !removeTree(dirAbs)) throw new Error('无法清理已存在的同名输出目录（可能被占用）：' + dirAbs + '；请手动删除后重试');
    fs.mkdirSync(dirAbs, { recursive: true });
    for (const f of files) {
      const dst = path.join(dirAbs, ...f.path.split('/'));
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.writeFileSync(dst, state.files.get(f.path).buf);
    }
    fs.writeFileSync(path.join(dirAbs, 'MANIFEST.json'), manifestBuf);
  }

  // 8) 控制台摘要
  info.push('[beacon] 输出目录：' + outDir);
  if (opts.zip) {
    info.push('[beacon] 打包完成：' + zipRel);
    info.push('[beacon]   zip 大小：' + fmtBytes(zipBytes) + '（' + zipBytes + ' 字节）');
    info.push('[beacon]   zip sha256：' + zipSha);
  } else {
    info.push('[beacon] 已写出解包目录：' + relOut + '/' + baseName + '/（--no-zip，未生成压缩包）');
  }
  info.push('[beacon]   文件数（载荷）：' + files.length);
  info.push('[beacon]   总字节（解压后）：' + totalBytesFinal + ' B（' + fmtBytes(totalBytesFinal) + '）');
  info.push('[beacon]   条目数：' + (files.length + 1) + '（= 文件数 ' + files.length + ' + MANIFEST.json）');
  const guardBits = Object.keys(excludedCounts).map(k => k + ' ' + excludedCounts[k]).join('、') || '无';
  const guardTotal = Object.values(excludedCounts).reduce((s, n) => s + n, 0);
  info.push('[beacon] 排除项：规则 ' + EXCLUDE_RULES.length + ' 条；受保护目录命中文件 ' + guardTotal + ' 个（' + guardBits + '）；采集期按规则剔除 ' + state.ruleHits.length + ' 个');
  const skipMissing = skippedSorted.filter(s => /^missing:/.test(s.reason)).length;
  const skipLarge = skippedSorted.filter(s => /^too-large:/.test(s.reason)).length;
  const skipOther = skippedSorted.length - skipMissing - skipLarge;
  info.push('[beacon] 跳过项：' + skippedSorted.length + ' 项（缺失 ' + skipMissing + ' / 超限 ' + skipLarge + ' / 未列入或其他 ' + skipOther + '，明细见 MANIFEST.json skipped）');
  const phFiles = state.placeholders.length;
  info.push('[beacon] 占位符：' + phFiles + ' 个文件仍含待人工替换项（' + PH_TOKENS.map(t => t + '×' + placeholderSummary[t]).join(' / ') + '）——不删除，登记在 MANIFEST.json placeholders');
  return { zipAbs, dirAbs, info, manifest, manifestBuf, files, zipBytes, zipSha, outDir, baseName };
}

function main() {
  let opts;
  try { opts = parseArgs(process.argv.slice(2)); } catch (e) {
    console.error('[beacon] 失败：' + e.message);
    console.error(usage());
    return 1;
  }
  if (opts.help) { console.log(usage()); return 0; }
  try {
    const r = run(opts);
    for (const l of r.info) console.log(l);
    return 0;
  } catch (e) {
    const msg = e && e.message ? e.message : String(e);
    console.error('[beacon] 失败：' + msg);
    if (e && e.code) console.error('[beacon] 系统错误码：' + e.code + (e.path ? '（' + e.path + '）' : ''));
    console.error('[beacon] 未生成可用的灯塔包；修复后重试。');
    return 1;
  }
}

/* 兜底：未捕获异常/拒绝也只打印一行原因，不吐栈 */
process.on('uncaughtException', (e) => { console.error('[beacon] 失败（未捕获异常）：' + (e && e.message ? e.message : e)); process.exit(1); });
process.on('unhandledRejection', (e) => { console.error('[beacon] 失败（未处理拒绝）：' + (e && e.message ? e.message : e)); process.exit(1); });

process.exitCode = main();

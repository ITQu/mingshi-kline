#!/usr/bin/env node
// 灯塔包发布前合规审计（只读、零 npm 依赖）
//
// 用法：
//   node tools/beacon-audit.mjs                  审计 beacon/ 下最新的 *.zip
//   node tools/beacon-audit.mjs --zip [path]     审计指定 zip（只写 --zip 不带路径 = 取最新 zip）
//   node tools/beacon-audit.mjs --dir <path>     审计已解压目录（读目录内 MANIFEST.json；缺失则该组降级为 WARN 并说明）
//   可选：--json（只输出 JSON）、--verbose（更多明细）、--no-external（不做外部工具清单交叉校验）
// 退出码：0 = 无 FAIL（可含 WARN）；1 = 存在 FAIL，或无法审计（参数/文件/ZIP 解析错误）
//
// 实现说明（读包方式）：
//   - zip：用 Node 内置 zlib.inflateRawSync 自解析 EOCD → 中央目录 → 本地文件头，逐条解压并校验长度与 CRC32，
//          不依赖系统 unzip / python。系统工具只在 F-07 做「条目清单交叉校验」，不可用时降级为 WARN，不影响结论。
//   - dir：递归读目录，相对路径统一为 POSIX 形式。
//   - 本文件刻意不写字面密钥样本：检测用正则/占位符全部由片段拼接，审计器自身被打包后不会触发 C 组，也不会污染占位符统计。
//
// 检查分组（逐条 PASS / WARN / FAIL，汇总 N/M）：
//   A 必备文件   B 禁入项   C 内容扫描   D 体积   E 占位符统计   F MANIFEST 一致性   G 许可声明完整性
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCHEMA = 'beacon-audit/1';
const MAX_FILE_BYTES = 2 * 1024 * 1024;   // D 组：单文件 > 2MB → WARN
const MAX_SCAN_BYTES = 4 * 1024 * 1024;   // 超过此体积的文本不做内容扫描（如实记入覆盖说明）
const PH_TOKENS = ['__' + 'SITE_URL' + '__', '__' + 'OPERATOR' + '__', '__' + 'CONTACT_EMAIL' + '__'];
/* 派生 / 元数据文件里的占位符只是「登记表 / 说明」，不算待替换残留 */
const PH_META = new Set(['MANIFEST.json', 'RESTORE.txt', 'ledger-sample.json']);

/* 这些「检测目标」一律拼接，避免源码里出现字面样本 */
const RE_PEM = new RegExp('-{5}BEGIN ' + '[A-Z0-9 ]{0,24}' + 'PRIVATE ' + 'KEY-{5}');
const RE_JWK_D = new RegExp('"d"\\s*:\\s*"[A-Za-z0-9_-]{20,}"');
const RE_SK = new RegExp('s' + 'k-[A-Za-z0-9]{20,}', 'g');
const RE_ADMIN = new RegExp('ADMIN_' + 'SECRET\\s*=\\s*([\'"`]?)([^\\s\'"`#;,]+)\\1', 'g');
const RE_MSK = new RegExp('MSK' + '1\\.([A-Za-z0-9_-]{16,})', 'g');
const RE_MSK_PEM = new RegExp('BEGIN [A-Z0-9 ]{0,24}' + 'PRIVATE ' + 'KEY');

const nf = (n) => Number(n).toLocaleString('en-US');
const toPosix = (s) => String(s).replace(/\\/g, '/');
const fmtBytes = (n) => (n >= 1048576 ? (n / 1048576).toFixed(2) + ' MB' : n >= 1024 ? (n / 1024).toFixed(1) + ' KB' : n + ' B');
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const short = (s, n) => (String(s).length > n ? String(s).slice(0, n - 1) + '…' : String(s));
const firstLine = (e) => String(e && e.message ? e.message : e).split(/\r?\n/)[0].slice(0, 140);

/* ------------------------------------------------------------------ CRC32（ZIP 校验用） */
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

/* ------------------------------------------------------------------ CLI */
function usage() {
  return [
    '用法：node tools/beacon-audit.mjs [--zip [path] | --dir <path>] [--json] [--verbose] [--no-external]',
    '  不带 --zip/--dir 时，自动取 beacon/ 下最新的 *.zip',
    '  --zip [path]   审计指定的灯塔包 zip；只写 --zip 不带路径 = 取 beacon/ 最新 zip',
    '  --dir <path>   审计已解压的包目录（读目录内 MANIFEST.json；缺失则该组降级为 WARN 并说明）',
    '  --json         只输出一份 JSON（便于 CI 存档）',
    '  --verbose      打印更多明细（占位符逐文件、抽查明细、外部工具结果、扫描覆盖）',
    '  --no-external  不调用系统 unzip / python 做清单交叉校验',
    '  -h, --help     显示本帮助',
    '退出码：0 = 无 FAIL（可含 WARN）；1 = 存在 FAIL 或无法审计'
  ].join('\n');
}

function parseArgs(argv) {
  const o = { zip: null, dir: null, wantZip: false, json: false, verbose: false, external: true, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') { o.help = true; continue; }
    if (a === '--json') { o.json = true; continue; }
    if (a === '--verbose' || a === '-v') { o.verbose = true; continue; }
    if (a === '--no-external') { o.external = false; continue; }
    if (a === '--zip') {
      o.wantZip = true;
      const v = argv[i + 1];
      if (v && !v.startsWith('--')) { o.zip = v; i++; }
      continue;
    }
    if (a.startsWith('--zip=')) { o.wantZip = true; o.zip = a.slice(6); if (!o.zip) throw new Error('--zip= 后面需要路径'); continue; }
    if (a === '--dir') {
      const v = argv[++i];
      if (!v || v.startsWith('--')) throw new Error('--dir 需要一个目录参数');
      o.dir = v; continue;
    }
    if (a.startsWith('--dir=')) { o.dir = a.slice(6); if (!o.dir) throw new Error('--dir= 后面需要目录'); continue; }
    throw new Error('未知参数：' + a + '（用 --help 查看用法）');
  }
  if (o.dir && o.wantZip) throw new Error('--zip 与 --dir 只能二选一');
  return o;
}

function findLatestZip() {
  const dir = path.join(ROOT, 'beacon');
  let names = [];
  try { names = fs.readdirSync(dir).filter((n) => /\.zip$/i.test(n)); } catch { /* 目录不存在时按空处理 */ }
  let best = null;
  for (const n of names) {
    const abs = path.join(dir, n);
    let st;
    try { st = fs.statSync(abs); } catch { continue; }
    if (!st.isFile()) continue;
    if (!best || st.mtimeMs > best.mtimeMs || (st.mtimeMs === best.mtimeMs && n > best.name)) best = { abs, name: n, mtimeMs: st.mtimeMs };
  }
  if (!best) throw new Error('beacon/ 下没有 *.zip；请先运行 node tools/beacon-export.mjs，或用 --zip <path> / --dir <path> 指定目标');
  return best.abs;
}

function resolveTarget(opts) {
  if (opts.dir) {
    const abs = path.resolve(process.cwd(), opts.dir);
    let st;
    try { st = fs.statSync(abs); } catch { throw new Error('目录不存在：' + abs); }
    if (!st.isDirectory()) throw new Error('--dir 需要目录：' + abs);
    return { kind: 'dir', abs };
  }
  const abs = opts.zip ? path.resolve(process.cwd(), opts.zip) : findLatestZip();
  let st;
  try { st = fs.statSync(abs); } catch { throw new Error('zip 不存在：' + abs); }
  if (!st.isFile()) throw new Error('--zip 需要文件：' + abs);
  return { kind: 'zip', abs };
}

function relDisplay(abs) {
  const r = path.relative(ROOT, abs);
  return r && !r.startsWith('..') && !path.isAbsolute(r) ? toPosix(r) : toPosix(abs);
}

/* ------------------------------------------------------------------ 读 zip（零依赖：zlib + 自解析） */
function extractEntry(buf, e) {
  const lho = e.lho;
  if (lho + 30 > buf.length || buf.readUInt32LE(lho) !== 0x04034b50) return { error: '本地文件头损坏或越界' };
  const nameLen = buf.readUInt16LE(lho + 26);
  const extraLen = buf.readUInt16LE(lho + 28);
  const start = lho + 30 + nameLen + extraLen;
  const end = start + e.compSize;
  if (end > buf.length) return { error: '数据越界（文件可能被截断）' };
  const raw = buf.subarray(start, end);
  let data;
  try {
    if (e.method === 0) data = Buffer.from(raw);          // store
    else if (e.method === 8) data = zlib.inflateRawSync(raw); // deflate
    else return { error: '不支持的压缩方式 ' + e.method };
  } catch (err) { return { error: '解压失败：' + (err && err.message ? err.message : err) }; }
  if (data.length !== e.uncompSize) return { error: '解压后长度不符（' + data.length + ' ≠ ' + e.uncompSize + '）', data };
  if (crc32(data) !== e.crc) return { error: 'CRC32 校验失败', data };
  return { data };
}

function loadZip(abs) {
  const buf = fs.readFileSync(abs);
  if (buf.length < 22) throw new Error('文件太小，不是有效的 ZIP');
  let eocd = -1;
  const min = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= min; i--) { if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; } }
  if (eocd < 0) throw new Error('找不到 ZIP End of Central Directory（不是 ZIP，或文件被截断）');
  const total = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOff = buf.readUInt32LE(eocd + 16);
  if (total === 0xFFFF || cdOff === 0xFFFFFFFF || cdSize === 0xFFFFFFFF) throw new Error('检测到 ZIP64，本审计器只支持标准 ZIP（beacon-export 不会产生 ZIP64）');
  if (cdOff + cdSize > buf.length) throw new Error('ZIP 中央目录越界（文件可能被截断）');
  const entries = [];
  const dirs = [];
  let p = cdOff;
  for (let i = 0; i < total; i++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw new Error('ZIP 中央目录第 ' + (i + 1) + ' 项损坏');
    const method = buf.readUInt16LE(p + 10);
    const crc = buf.readUInt32LE(p + 16);
    const compSize = buf.readUInt32LE(p + 20);
    const uncompSize = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const cmtLen = buf.readUInt16LE(p + 32);
    const lho = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8').replace(/\\/g, '/');
    p += 46 + nameLen + extraLen + cmtLen;
    if (name.endsWith('/')) { dirs.push(name); continue; }   // 目录条目不算文件
    const e = { path: name, bytes: uncompSize, uncompSize, method, compSize, crc, lho };
    const r = extractEntry(buf, e);
    if (r.error) { e.error = r.error; e.data = null; if (r.data) e.bytes = r.data.length; }
    else { e.data = r.data; e.bytes = r.data.length; }
    entries.push(e);
  }
  entries.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return { kind: 'zip', abs, zipBytes: buf.length, entryCount: total, entries, dirs, skipped: [] };
}

/* ------------------------------------------------------------------ 读已解压目录 */
function loadDir(abs) {
  const entries = [];
  const skipped = [];
  (function walk(rel) {
    const cur = rel ? path.join(abs, ...rel.split('/')) : abs;
    let list;
    try { list = fs.readdirSync(cur, { withFileTypes: true }); } catch (e) { skipped.push((rel || '.') + '（不可读：' + firstLine(e) + '）'); return; }
    list.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const d of list) {
      const r = rel ? rel + '/' + d.name : d.name;
      if (d.isSymbolicLink()) { skipped.push(r + '（符号链接，不跟随）'); continue; }
      if (d.isDirectory()) { walk(r); continue; }
      if (!d.isFile()) { skipped.push(r + '（非普通文件）'); continue; }
      let data = null; let error = null;
      try { data = fs.readFileSync(path.join(abs, ...r.split('/'))); } catch (e) { error = '读取失败：' + firstLine(e); }
      entries.push({ path: r, bytes: data ? data.length : 0, data, error });
    }
  })('');
  entries.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return { kind: 'dir', abs, zipBytes: null, entryCount: entries.length, entries, dirs: [], skipped };
}

/* ------------------------------------------------------------------ 外部工具清单交叉校验（仅 F-07 用） */
function externalLists(abs) {
  const res = [];
  const opt = { encoding: 'utf8', timeout: 30000, maxBuffer: 64 * 1024 * 1024, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] };
  try {
    const s = execFileSync('unzip', ['-Z1', abs], opt);
    const names = s.split(/\r?\n/).filter(Boolean);
    res.push({ tool: 'unzip -Z1', ok: true, count: names.length, names });
  } catch (e) { res.push({ tool: 'unzip -Z1', ok: false, error: firstLine(e) }); }
  let done = false;
  for (const py of ['python', 'python3']) {
    if (done) break;
    try {
      const s = execFileSync(py, ['-m', 'zipfile', '-l', abs], opt);
      const rows = s.split(/\r?\n/).filter((l) => /^\S.*\s\d{4}-\d{2}-\d{2}\s\d{2}:\d{2}(?::\d{2})?\s+\d+\s*$/.test(l));
      res.push({ tool: 'python -m zipfile -l', ok: true, count: rows.length });
      done = true;
    } catch (e) { res.push({ tool: 'python -m zipfile -l (' + py + ')', ok: false, error: firstLine(e) }); }
  }
  return res;
}

/* ------------------------------------------------------------------ 文本判定与内容扫描辅助 */
const TEXT_EXT = new Set(['html', 'htm', 'js', 'mjs', 'cjs', 'css', 'json', 'md', 'txt', 'xml', 'webmanifest', 'toml', 'yml', 'yaml', 'svg', 'sql', 'sh', 'py', 'ini', 'conf', 'ps1', 'bat', 'csv', 'ts', 'map']);
const TEXT_BASENAMES = new Set(['_headers', 'LICENSE', '.gitignore', 'CNAME.example', '.nojekyll', 'Procfile']);
function isTextPath(rel) {
  const base = rel.split('/').pop();
  const m = base.match(/\.([A-Za-z0-9]+)$/);
  const ext = m ? m[1].toLowerCase() : '';
  return TEXT_EXT.has(ext) || TEXT_BASENAMES.has(base);
}
const lineOf = (t, idx) => t.slice(0, idx).split('\n').length;

function b64urlDecode(s) {
  try { return Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'); } catch { return ''; }
}

/* 「看起来像真口令」的字面量：纯 ASCII 口令字符、≥8 位、含数字或大小写混合、非占位词 */
function looksLikeSecret(v) {
  if (typeof v !== 'string' || v.length < 8) return false;
  if (!/^[A-Za-z0-9+/_=-]+$/.test(v)) return false;
  if (!/[A-Za-z]/.test(v)) return false;
  if (!(/[0-9]/.test(v) || (/[a-z]/.test(v) && /[A-Z]/.test(v)))) return false;
  if (new Set(v).size <= 3) return false;
  if (/^(your|example|placeholder|replace|changeme|change_me|xxx+|test|demo|sample|secret-here|none|null|todo|real)/i.test(v)) return false;
  return true;
}

/* ================================================================== 审计主流程 */
function audit(opts) {
  const target = resolveTarget(opts);
  const pkg = target.kind === 'zip' ? loadZip(target.abs) : loadDir(target.abs);
  const results = [];
  const add = (id, title, status, detail) => { results.push({ id, title, status, detail: detail == null ? '' : String(detail) }); return status; };

  const files = new Map();
  for (const e of pkg.entries) files.set(e.path, e);
  const paths = pkg.entries.map((e) => e.path);
  const has = (p) => files.has(p);
  const readText = (p) => { const e = files.get(p); return e && e.data ? e.data.toString('utf8') : ''; };

  /* ---------------------------------------------------------- A. 必备文件 */
  const REQ = [
    ['A-01', 'LICENSE', 'LICENSE'],
    ['A-02', 'THIRD-PARTY-NOTICES.md', 'THIRD-PARTY-NOTICES.md'],
    ['A-03', 'licenses.html', 'licenses.html'],
    ['A-04', 'assets/vendor/lunar-javascript.LICENSE', 'assets/vendor/lunar-javascript.LICENSE'],
    ['A-05', 'assets/fonts/licenses/OFL-NotoSerifSC.txt', 'assets/fonts/licenses/OFL-NotoSerifSC.txt'],
    ['A-06', 'assets/fonts/licenses/OFL-NotoSansSC.txt', 'assets/fonts/licenses/OFL-NotoSansSC.txt'],
    ['A-07', 'assets/fonts/licenses/OFL-DMMono.txt', 'assets/fonts/licenses/OFL-DMMono.txt']
  ];
  for (const [id, label, rel] of REQ) {
    const e = files.get(rel);
    if (e && e.data) add(id, '必备文件：' + label, 'PASS', fmtBytes(e.bytes) + '（' + nf(e.bytes) + ' B）');
    else if (e) add(id, '必备文件：' + label, 'FAIL', '存在但不可读（' + (e.error || '空文件/无法解压') + '）');
    else add(id, '必备文件：' + label, 'FAIL', '缺失');
  }

  const headers = has('_headers');
  const wfs = paths.filter((p) => /^\.github\/workflows\/[^/]+\.ya?ml$/i.test(p)).sort();
  add('A-08', '部署配置：_headers 或 .github/workflows/*.yml 至少其一', headers || wfs.length ? 'PASS' : 'FAIL',
    (headers ? '_headers 已随包' : '_headers 缺失') + '；workflows：' + (wfs.length ? wfs.map((w) => w.split('/').pop()).join('、') : '无'));

  let pj = null; let pjErr = '';
  try { pj = JSON.parse(readText('package.json')); } catch (e) { pjErr = firstLine(e); }
  let a09 = 'PASS'; let d09 = '';
  if (!has('package.json')) { a09 = 'FAIL'; d09 = 'package.json 缺失'; }
  else if (!pj) { a09 = 'FAIL'; d09 = 'package.json 不是合法 JSON：' + pjErr; }
  else {
    const lic = String(pj.license || '');
    if (!lic) { a09 = 'FAIL'; d09 = 'license 字段为空（存在被默认为开源授权的风险）'; }
    else if (/^(MIT|ISC|Apache|BSD|GPL|AGPL|LGPL|MPL|Unlicense|0BSD|CC0)/i.test(lic)) { a09 = 'FAIL'; d09 = 'license=' + lic + '（默认开源授权，与专有声明冲突）'; }
    else d09 = 'license=' + lic + '（非 MIT/Apache 等开源默认授权）';
  }
  add('A-09', 'package.json 许可声明为非 MIT 的专有/受限授权', a09, d09);

  const DREQ = ['LICENSE', 'THIRD-PARTY-NOTICES.md', 'licenses.html', 'assets/vendor/lunar-javascript.LICENSE',
    'assets/fonts/licenses/OFL-NotoSerifSC.txt', 'assets/fonts/licenses/OFL-NotoSansSC.txt', 'assets/fonts/licenses/OFL-DMMono.txt'];
  const dmiss = DREQ.filter((r) => !has('dist/' + r));
  add('A-10', 'dist/ 上线产物随附许可文件齐全', dmiss.length === 0 ? 'PASS' : 'FAIL',dmiss.length ? 'dist/ 缺 ' + dmiss.length + ' 项：' + dmiss.join('、') : DREQ.length + ' 项齐全');

  /* ---------------------------------------------------------- B. 禁入项 */
  const brules = [
    ['B-01', '.workbuddy/media/keys/（私钥目录）未入包', (p) => p.startsWith('.workbuddy/media/keys/')],
    ['B-02', '*.pem 未入包', (p) => /\.pem$/i.test(p)],
    ['B-03', 'copyright/（软著登记材料）未入包', (p) => p.split('/').includes('copyright')],
    ['B-04', 'node_modules/ 未入包', (p) => p.split('/').includes('node_modules')],
    ['B-05', '.git/ 未入包', (p) => p.split('/').includes('.git')],
    ['B-06', '*.key 未入包', (p) => /\.key$/i.test(p)],
    ['B-07', '.env / .env.*（环境变量密钥）未入包', (p) => { const b = p.split('/').pop(); return /^\.env(\.|$)/i.test(b) || /\.env$/i.test(b); }],
    ['B-08', 'dist/ 不含 tools/、docs/、.workbuddy/', (p) => /^dist\/(tools|docs|\.workbuddy)(\/|$)/.test(p)],
    ['B-09', '其他密钥类文件（*.p12/*.pfx/*.jks/*.kdbx/*.jwk、id_rsa*、路径含 private）未入包', (p) => /\.(p12|pfx|jks|keystore|kdbx|jwk)$/i.test(p)
      || /^(id_rsa|id_dsa|id_ecdsa|id_ed25519)(\.|$)/i.test(p.split('/').pop()) || p.split('/').some((s) => /private/i.test(s))]
  ];
  for (const [id, title, pred] of brules) {
    const hits = paths.filter(pred).sort();
    add(id, '禁入项：' + title, hits.length ? 'FAIL' : 'PASS', hits.length ? hits.length + ' 个命中：' + short(hits.slice(0, 5).join('、'), 170) : '0 命中');
  }

  /* ---------------------------------------------------------- C. 内容扫描 */
  const textEntries = pkg.entries.filter((e) => e.data && isTextPath(e.path));
  const scanList = textEntries.filter((e) => e.bytes <= MAX_SCAN_BYTES);
  const scanSkipped = textEntries.filter((e) => e.bytes > MAX_SCAN_BYTES).map((e) => e.path);
  const c01 = []; const c02 = []; const c03 = []; const c04 = []; const c05 = []; const c06 = [];
  for (const e of scanList) {
    const t = e.data.toString('utf8');
    let m;
    if (RE_PEM.test(t)) c01.push(e.path);
    if (RE_JWK_D.test(t)) c02.push(e.path);
    RE_SK.lastIndex = 0;
    while ((m = RE_SK.exec(t))) {
      if (c03.length >= 40) break;
      c03.push(e.path + ':' + lineOf(t, m.index) + ' 「' + m[0].slice(0, 5) + '…' + m[0].slice(-2) + '」（' + m[0].length + ' 字符，已脱敏）');
    }
    RE_ADMIN.lastIndex = 0;
    while ((m = RE_ADMIN.exec(t))) {
      const val = m[2];
      if (!looksLikeSecret(val)) continue;   // 中文/占位符/变量引用不算
      if (c04.length >= 40) break;
      c04.push(e.path + ':' + lineOf(t, m.index) + ' 值「' + val.slice(0, 2) + '…」（' + val.length + ' 字符，已脱敏）');
    }
    RE_MSK.lastIndex = 0;
    while ((m = RE_MSK.exec(t))) {
      const payload = m[1];
      const dec = b64urlDecode(payload);
      let priv = RE_MSK_PEM.test(dec);
      if (!priv) { try { const j = JSON.parse(dec); if (j && typeof j === 'object' && ['d', 'p', 'q', 'dp', 'dq', 'qi', 'k'].some((k) => typeof j[k] === 'string' && j[k].length >= 8)) priv = true; } catch { /* 不是 JSON：按公开授权码看待 */ } }
      const tokLen = 5 + payload.length;
      if (priv) c05.push(e.path + ':' + lineOf(t, m.index) + '（载荷解码后含私钥特征）');
      else if (tokLen >= 40 && c06.length < 40) c06.push(e.path + ':' + lineOf(t, m.index) + '（' + tokLen + ' 字符）');
    }
  }
  const scanNote = '扫描 ' + scanList.length + ' 个文本文件' + (scanSkipped.length ? '（另有 ' + scanSkipped.length + ' 个 >' + fmtBytes(MAX_SCAN_BYTES) + ' 未扫：' + short(scanSkipped.slice(0, 3).join('、'), 80) + '）' : '');
  add('C-01', '内容扫描：无 PEM 私钥正文（任何文本文件）', c01.length ? 'FAIL' : 'PASS', c01.length ? c01.length + ' 个文件命中：' + short(c01.slice(0, 5).join('、'), 170) : scanNote + '，0 命中');
  add('C-02', '内容扫描：无 JWK 私钥分量（"d" 长串）', c02.length ? 'FAIL' : 'PASS', c02.length ? c02.length + ' 个文件命中：' + short(c02.slice(0, 5).join('、'), 170) : '0 命中');
  add('C-03', '内容扫描：无 API key 形态（s' + 'k- 后接 20+ 位字母数字）', c03.length ? 'FAIL' : 'PASS', c03.length ? c03.length + ' 处命中：' + short(c03.slice(0, 4).join('；'), 220) : '0 命中');
  add('C-04', '内容扫描：无硬编码 ADMIN_SECRET 真值（占位符/变量引用不算）', c04.length ? 'FAIL' : 'PASS', c04.length ? c04.length + ' 处命中：' + short(c04.slice(0, 4).join('；'), 220) : '0 命中（已排除中文占位与 $变量 引用）');
  add('C-05', '内容扫描：MSK1 授权码载荷不含私钥分量 / 私钥文本', c05.length ? 'FAIL' : 'PASS', c05.length ? c05.length + ' 处命中：' + short(c05.slice(0, 4).join('；'), 220) : '0 命中（载荷解码后仅公开字段）');
  add('C-06', '内容扫描：完整 MSK1 授权码样本（公开码，非私钥；确认是演示样例即可）', c06.length ? 'WARN' : 'PASS', c06.length ? c06.length + ' 处：' + short(c06.slice(0, 5).join('；'), 220) + '；若含真实客户码或生产密钥签发的码，请移出包外' : '0 命中');

  /* ---------------------------------------------------------- D. 体积 */
  const maxFile = pkg.entries.filter((e) => e.data).reduce((a, e) => (!a || e.bytes > a.bytes ? e : a), null) || { path: '(空包)', bytes: 0 };
  const totalUncompressed = pkg.entries.reduce((s, e) => s + (e.data ? e.bytes : 0), 0);
  const big = pkg.entries.filter((e) => e.data && e.bytes > MAX_FILE_BYTES).sort((a, b) => b.bytes - a.bytes).map((e) => ({ path: e.path, bytes: e.bytes }));
  add('D-01', '单文件体积 ≤ ' + fmtBytes(MAX_FILE_BYTES), big.length ? 'WARN' : 'PASS',
    big.length ? big.length + ' 个超过 2MB：' + short(big.slice(0, 10).map((x) => x.path + '（' + fmtBytes(x.bytes) + '）').join('、'), 240) + (big.length > 10 ? ' 等' : '') : '最大单文件 ' + maxFile.path + '（' + fmtBytes(maxFile.bytes) + '）');
  const payloadCount = pkg.entries.filter((e) => e.path !== 'MANIFEST.json').length;
  const volText = pkg.kind === 'zip'
    ? 'zip ' + nf(pkg.zipBytes) + ' 字节（' + fmtBytes(pkg.zipBytes) + '）；解压后 ' + nf(totalUncompressed) + ' 字节（' + fmtBytes(totalUncompressed) + '）；条目 ' + pkg.entryCount + ' 个（载荷 ' + payloadCount + ' + MANIFEST.json' + (pkg.dirs.length ? ' + 目录条目 ' + pkg.dirs.length : '') + '）'
    : '目录（无 zip 总量）：解压后 ' + nf(totalUncompressed) + ' 字节（' + fmtBytes(totalUncompressed) + '）；文件 ' + pkg.entryCount + ' 个';
  add('D-02', '体积概览（zip 总量 / 解压总量 / 条目数）', 'PASS', volText);

  /* ---------------------------------------------------------- E. 占位符统计 */
  const ph = {};
  for (const t of PH_TOKENS) ph[t] = 0;
  const phFiles = [];
  for (const e of scanList) {
    if (PH_META.has(e.path)) continue;
    const t = e.data.toString('utf8');
    const counts = {}; let total = 0;
    for (const tok of PH_TOKENS) {
      const n = t.split(tok).length - 1;
      if (n) { counts[tok] = n; total += n; ph[tok] += n; }
    }
    if (total) phFiles.push({ path: e.path, counts, total });
  }
  phFiles.sort((a, b) => (b.total - a.total) || (a.path < b.path ? -1 : 1));
  const phTotal = phFiles.reduce((s, f) => s + f.total, 0);
  add('E-01', '上线占位符待替换统计（' + PH_TOKENS.join(' / ') + '）', phTotal ? 'WARN' : 'PASS',
    phTotal ? phFiles.length + ' 个文件共 ' + phTotal + ' 处待人工替换（' + PH_TOKENS.map((t) => t + '×' + ph[t]).join(' / ') + '）；属上线前待办，不计 FAIL' : '0 处残留（已排除 MANIFEST.json / RESTORE.txt / ledger-sample.json 的登记与说明文字）');

  /* ---------------------------------------------------------- F. MANIFEST 一致性 */
  if (pkg.kind === 'zip') {
    const bad = pkg.entries.filter((e) => e.error);
    add('F-01', 'ZIP 条目完整性（解压、长度、CRC32）', bad.length ? 'FAIL' : 'PASS',
      bad.length ? bad.length + ' 个条目异常：' + short(bad.slice(0, 5).map((e) => e.path + '（' + e.error + '）').join('、'), 220) : pkg.entries.length + ' 个条目全部通过长度与 CRC32 校验（zlib 自解析）');
  } else {
    const bad = pkg.entries.filter((e) => e.error);
    add('F-01', '文件可读性（目录模式不做 ZIP CRC 校验）', bad.length ? 'FAIL' : 'PASS',
      bad.length ? bad.length + ' 个文件读取失败：' + short(bad.slice(0, 5).map((e) => e.path).join('、'), 160) : pkg.entryCount + ' 个文件全部可读' + (pkg.skipped.length ? '；跳过 ' + pkg.skipped.length + ' 个非常规条目（' + short(pkg.skipped.slice(0, 3).join('、'), 100) + '）' : ''));
  }

  const mfEntry = files.get('MANIFEST.json');
  let mf = null; let mfErr = '';
  if (mfEntry && mfEntry.data) { try { mf = JSON.parse(mfEntry.data.toString('utf8')); } catch (e) { mfErr = 'JSON 解析失败：' + firstLine(e); } }
  if (!mf) {
    const why = mfErr || '包内缺少 MANIFEST.json';
    if (pkg.kind === 'dir') add('F-02', 'MANIFEST.json 存在且可解析', 'WARN', why + ' → 目录模式下降级为 WARN，F 组一致性校验说明后跳过（导出产物 zip 内必带 MANIFEST.json）');
    else add('F-02', 'MANIFEST.json 存在且可解析', 'FAIL', why + '（无法核对 fileCount / sha256；请用 tools/beacon-export.mjs 重新导出）');
  } else {
    const schemaOk = typeof mf.schema === 'string' && /^beacon-manifest\//.test(mf.schema);
    add('F-02', 'MANIFEST.json 存在且可解析', schemaOk ? 'PASS' : 'FAIL',
      'schema=' + (mf.schema || '(空)') + '；packageName=' + (mf.packageName || '(空)') + '；generatedAt=' + (mf.generatedAt || '(空)') + '；generator=' + short(String(mf.generator || '(未写)'), 48));
  }

  const payloadEntries = pkg.entries.filter((e) => e.path !== 'MANIFEST.json');
  const manifestInfo = { fileCount: null, entryCount: null, totalBytes: null, files: null, spots: [] };
  if (!mf) {
    add('F-03', 'MANIFEST fileCount / entryCount 与实际条目一致', 'WARN', '跳过：无 MANIFEST.json');
    add('F-04', 'MANIFEST files[] 与实际载荷集合一致', 'WARN', '跳过：无 MANIFEST.json');
    add('F-05', 'MANIFEST totalBytes 与实际解压总字节一致', 'WARN', '跳过：无 MANIFEST.json');
    add('F-06', '抽检文件的 bytes 与 sha256 与 MANIFEST 一致', 'WARN', '跳过：无 MANIFEST.json');
  } else {
    const mfFiles = Array.isArray(mf.files) ? mf.files.filter((f) => f && typeof f.path === 'string') : [];
    const expectPayload = payloadEntries.length;

    /* F-03 文件数 */
    const p3 = [];
    if (typeof mf.fileCount !== 'number') p3.push('fileCount 缺失或非数字');
    if (mf.fileCount !== mfFiles.length) p3.push('fileCount(' + mf.fileCount + ') ≠ files[] 长度(' + mfFiles.length + ')');
    if (mf.fileCount !== expectPayload) p3.push('fileCount(' + mf.fileCount + ') ≠ 实际载荷条目(' + expectPayload + ')');
    if (mf.entryCount !== undefined && mf.entryCount !== pkg.entryCount) p3.push('entryCount(' + mf.entryCount + ') ≠ 实际条目(' + pkg.entryCount + ')');
    add('F-03', 'MANIFEST fileCount / entryCount 与实际条目一致', p3.length ? 'FAIL' : 'PASS',
      p3.length ? p3.join('；') : 'fileCount=' + mf.fileCount + '，实际载荷 ' + expectPayload + '，条目合计 ' + pkg.entryCount + '（= 载荷 + MANIFEST.json' + (pkg.dirs.length ? ' + 目录条目 ' + pkg.dirs.length : '') + '）');

    /* F-04 集合一致 */
    const mfSet = new Set(mfFiles.map((f) => f.path));
    const actSet = new Set(payloadEntries.map((e) => e.path));
    const missing = [...mfSet].filter((p) => !actSet.has(p)).sort();
    const extra = [...actSet].filter((p) => !mfSet.has(p)).sort();
    const dupMf = mfFiles.length - mfSet.size;
    const p4 = [];
    if (missing.length) p4.push('MANIFEST 登记但包内缺 ' + missing.length + ' 个：' + short(missing.slice(0, 5).join('、'), 130));
    if (extra.length) p4.push('包内有但 MANIFEST 未登记 ' + extra.length + ' 个：' + short(extra.slice(0, 5).join('、'), 130));
    if (dupMf > 0) p4.push('MANIFEST files[] 有 ' + dupMf + ' 条重复路径');
    add('F-04', 'MANIFEST files[] 与实际载荷集合一致', p4.length ? 'FAIL' : 'PASS', p4.length ? p4.join('；') : mfSet.size + ' 个路径双向一致（无缺漏、无未登记文件、无重复）');

    /* F-05 总字节 */
    const mfSum = mfFiles.reduce((s, f) => s + (typeof f.bytes === 'number' ? f.bytes : 0), 0);
    const actSum = payloadEntries.reduce((s, e) => s + (e.error ? 0 : e.bytes), 0);
    const p5 = [];
    if (typeof mf.totalBytes !== 'number') p5.push('totalBytes 缺失或非数字');
    else if (mf.totalBytes !== mfSum) p5.push('totalBytes(' + nf(mf.totalBytes) + ') ≠ Σ files[].bytes(' + nf(mfSum) + ')');
    if (mfSum !== actSum) p5.push('Σ files[].bytes(' + nf(mfSum) + ') ≠ 实际解压总字节(' + nf(actSum) + ')');
    add('F-05', 'MANIFEST totalBytes 与实际解压总字节一致', p5.length ? 'FAIL' : 'PASS', p5.length ? p5.join('；') : nf(actSum) + ' 字节（' + fmtBytes(actSum) + '）三方一致：totalBytes = Σ files[].bytes = 实际解压总量');

    /* F-06 抽检 5 个文件 */
    const n = mfFiles.length;
    if (n === 0) {
      add('F-06', '抽检文件的 bytes 与 sha256 与 MANIFEST 一致', 'FAIL', 'MANIFEST.files[] 为空，无法抽检');
    } else {
      const idxs = [];
      for (let k = 0; k < 5; k++) { const i = Math.round(k * (n - 1) / 4); if (!idxs.includes(i)) idxs.push(i); }
      const bad6 = []; const spots = [];
      for (const i of idxs) {
        const f = mfFiles[i];
        const e = files.get(f.path);
        const spot = { path: f.path, expectBytes: f.bytes, expectSha256: f.sha256, bytes: null, sha256: null, ok: false, why: '' };
        if (!e) spot.why = '包内缺失';
        else if (e.error || !e.data) spot.why = '不可读（' + (e.error || '无数据') + '）';
        else {
          const h = sha256(e.data);
          spot.bytes = e.bytes; spot.sha256 = h;
          const bOk = e.bytes === f.bytes; const hOk = h === f.sha256;
          spot.ok = bOk && hOk;
          spot.why = spot.ok ? '' : (!bOk ? 'bytes ' + e.bytes + ' ≠ ' + f.bytes + ' ' : '') + (!hOk ? 'sha256 ' + h.slice(0, 12) + '… ≠ ' + String(f.sha256 || '').slice(0, 12) + '…' : '');
        }
        spots.push(spot);
        if (!spot.ok) bad6.push(f.path + '（' + spot.why + '）');
      }
      manifestInfo.spots = spots;
      add('F-06', '抽检 ' + idxs.length + ' 个文件的 bytes 与 sha256 与 MANIFEST 一致', bad6.length ? 'FAIL' : 'PASS',
        bad6.length ? bad6.length + '/' + idxs.length + ' 不一致：' + short(bad6.join('；'), 220) : idxs.length + '/' + idxs.length + ' 一致（首、尾与四等分位点）：' + short(spots.map((s) => s.path).join('、'), 240));
    }
    manifestInfo.fileCount = mf.fileCount;
    manifestInfo.entryCount = mf.entryCount;
    manifestInfo.totalBytes = mf.totalBytes;
    manifestInfo.files = mfFiles.length;
  }

  /* F-07 外部工具交叉校验 */
  let extTools = [];
  if (pkg.kind !== 'zip') add('F-07', '外部工具清单交叉校验（unzip -Z1 / python -m zipfile -l）', 'PASS', '目录模式不适用（无压缩包清单可交叉）；内部读取已完成');
  else if (!opts.external) add('F-07', '外部工具清单交叉校验（unzip -Z1 / python -m zipfile -l）', 'PASS', '已按 --no-external 跳过（内部 zlib 解析仍逐条校验长度与 CRC32）');
  else {
    extTools = externalLists(target.abs);
    const okTools = extTools.filter((t) => t.ok);
    if (!okTools.length) {
      add('F-07', '外部工具清单交叉校验（unzip -Z1 / python -m zipfile -l）', 'WARN', '系统 unzip / python 均不可用或受沙箱限制，跳过交叉校验（内部解析结果不受影响）：' + short(extTools.map((t) => t.tool + ' → ' + (t.error || '不可用')).join('；'), 200));
    } else {
      const internalNames = pkg.entries.map((e) => e.path).concat(pkg.dirs).sort();
      const mism = [];
      for (const t of okTools) {
        if (t.count !== internalNames.length) mism.push(t.tool + ' 报 ' + t.count + ' 条 ≠ 内部解析 ' + internalNames.length + ' 条');
        else if (t.names) {
          const a = t.names.slice().sort();
          const diff = a.filter((nm, i) => nm !== internalNames[i]);
          if (diff.length) mism.push(t.tool + ' 清单与内部解析有 ' + diff.length + ' 处差异（如 ' + short(diff[0], 60) + '）');
        }
      }
      add('F-07', '外部工具清单交叉校验（unzip -Z1 / python -m zipfile -l）', mism.length ? 'WARN' : 'PASS',
        mism.length ? short(mism.join('；'), 220) : okTools.map((t) => t.tool + ' → ' + t.count + ' 条').join('；') + '，与内部解析（' + internalNames.length + ' 条）一致');
    }
  }

  /* ---------------------------------------------------------- G. 许可声明完整性 */
  const notice = readText('THIRD-PARTY-NOTICES.md');
  add('G-01', 'THIRD-PARTY-NOTICES 提到 lunar-javascript（MIT）', /lunar-javascript/i.test(notice) ? 'PASS' : 'FAIL',
    /lunar-javascript/i.test(notice) ? '已提及并指向 assets/vendor/lunar-javascript.LICENSE' : '未找到 lunar-javascript 字样');
  const oflMention = /OFL|Open Font License/i.test(notice);
  const fontNames = ['Noto Serif SC', 'Noto Sans SC', 'DM Mono'];
  const missFonts = fontNames.filter((f) => !notice.includes(f));
  if (!oflMention) add('G-02', 'THIRD-PARTY-NOTICES 提到 OFL 字体许可', 'FAIL', '未找到 OFL / Open Font License 字样');
  else if (missFonts.length) add('G-02', 'THIRD-PARTY-NOTICES 提到 OFL 字体许可并点名三款字体', 'WARN', '有 OFL 声明，但未点名：' + missFonts.join('、'));
  else add('G-02', 'THIRD-PARTY-NOTICES 提到 OFL 字体许可并点名三款字体', 'PASS', 'OFL 声明 + Noto Serif SC / Noto Sans SC / DM Mono 均已列明');
  const licHtml = readText('licenses.html');
  const g3 = [];
  if (!has('licenses.html') || !licHtml) g3.push('licenses.html 缺失或为空');
  else {
    if (!/lunar-javascript/i.test(licHtml)) g3.push('未提及 lunar-javascript');
    if (!/OFL|Open Font License/i.test(licHtml)) g3.push('未提及 OFL / Open Font License');
  }
  add('G-03', 'licenses.html 存在且含 lunar-javascript 与 OFL 声明', g3.length ? 'FAIL' : 'PASS', g3.length ? g3.join('；') : '两项声明均在页面内（' + nf(licHtml.length) + ' 字符）');

  /* ---------------------------------------------------------- 汇总 */
  const pass = results.filter((r) => r.status === 'PASS').length;
  const warn = results.filter((r) => r.status === 'WARN').length;
  const fail = results.filter((r) => r.status === 'FAIL').length;
  const summary = { total: results.length, pass, warn, fail, verdict: fail ? 'FAIL' : 'PASS', exitCode: fail ? 1 : 0 };

  return {
    schema: SCHEMA,
    tool: 'tools/beacon-audit.mjs',
    target: {
      kind: pkg.kind,
      display: relDisplay(target.abs),
      zipBytes: pkg.zipBytes,
      entryCount: pkg.entryCount,
      payloadCount,
      dirEntries: pkg.dirs.length,
      totalUncompressedBytes: totalUncompressed,
      maxFile: { path: maxFile.path, bytes: maxFile.bytes }
    },
    results,
    summary,
    placeholders: { tokens: ph, total: phTotal, fileCount: phFiles.length, files: phFiles },
    largeFiles: big,
    manifest: manifestInfo,
    scan: { textFiles: textEntries.length, scanned: scanList.length, skipped: scanSkipped },
    external: extTools.map((t) => ({ tool: t.tool, ok: t.ok, count: t.count || 0, error: t.error || '' }))
  };
}

/* ------------------------------------------------------------------ 文本输出 */
function renderText(out, opts) {
  const L = [];
  const t = out.target;
  L.push('[beacon-audit] 目标：' + t.display + '（' + (t.kind === 'zip' ? 'zip' : '已解压目录') + '）');
  if (t.kind === 'zip') {
    L.push('[beacon-audit] zip 总量：' + nf(t.zipBytes) + ' 字节（' + fmtBytes(t.zipBytes) + '）；条目 ' + t.entryCount + ' 个（载荷 ' + t.payloadCount + ' + MANIFEST.json' + (t.dirEntries ? ' + 目录条目 ' + t.dirEntries : '') + '）');
  } else {
    L.push('[beacon-audit] 目录模式：文件 ' + t.entryCount + ' 个（载荷 ' + t.payloadCount + ' + MANIFEST.json 0/1）');
  }
  L.push('[beacon-audit] 解压后总量：' + nf(t.totalUncompressedBytes) + ' 字节（' + fmtBytes(t.totalUncompressedBytes) + '）；最大单文件 ' + t.maxFile.path + '（' + fmtBytes(t.maxFile.bytes) + '）');
  L.push('');
  for (const r of out.results) L.push('[' + r.status + '] ' + r.id + '  ' + r.title + (r.detail ? ' → ' + r.detail : ''));

  if (opts.verbose) {
    L.push('');
    L.push('[verbose] 内容扫描覆盖：文本文件 ' + out.scan.textFiles + ' 个，实际扫描 ' + out.scan.scanned + ' 个' + (out.scan.skipped.length ? '，未扫（>' + fmtBytes(MAX_SCAN_BYTES) + '）：' + out.scan.skipped.join('、') : ''));
    L.push('[verbose] 占位符逐文件（' + out.placeholders.fileCount + ' 个文件，' + out.placeholders.total + ' 处）：');
    for (const f of out.placeholders.files) L.push('[verbose]   ' + f.path + ' → ' + Object.keys(f.counts).map((k) => k + '×' + f.counts[k]).join(' / ') + '（合计 ' + f.total + '）');
    if (!out.placeholders.files.length) L.push('[verbose]   （无）');
    if (out.manifest.spots && out.manifest.spots.length) {
      L.push('[verbose] F-06 抽查明细：');
      for (const s of out.manifest.spots) L.push('[verbose]   ' + (s.ok ? 'ok  ' : 'BAD ') + s.path + '｜bytes ' + nf(s.bytes) + '｜sha256 ' + String(s.sha256 || '').slice(0, 16) + '…' + (s.why ? '｜' + s.why : ''));
    }
    if (out.external.length) {
      L.push('[verbose] 外部工具：' + out.external.map((x) => x.tool + ' → ' + (x.ok ? x.count + ' 条' : '不可用：' + short(x.error, 70))).join('｜'));
    }
    if (out.manifest.fileCount !== null) L.push('[verbose] MANIFEST：fileCount=' + out.manifest.fileCount + '，entryCount=' + out.manifest.entryCount + '，totalBytes=' + nf(out.manifest.totalBytes) + '，files[]=' + out.manifest.files);
  }

  const s = out.summary;
  L.push('');
  L.push('[beacon-audit] 汇总：共 ' + s.total + ' 项检查｜PASS ' + s.pass + '｜WARN ' + s.warn + '｜FAIL ' + s.fail + '（通过 ' + (s.total - s.fail) + '/' + s.total + '）');
  L.push('[beacon-audit] 结论：' + (s.fail ? '不通过（FAIL ' + s.fail + ' 项，退出码 1）' : s.warn ? '通过（仅 WARN ' + s.warn + ' 项，上线前处理，退出码 0）' : '全部通过（退出码 0）'));
  return L.join('\n');
}

/* ------------------------------------------------------------------ 入口 */
function main() {
  let opts;
  try { opts = parseArgs(process.argv.slice(2)); } catch (e) {
    console.error('[beacon-audit] 参数错误：' + e.message);
    console.error(usage());
    return 1;
  }
  if (opts.help) { console.log(usage()); return 0; }
  let out;
  try {
    out = audit(opts);
  } catch (e) {
    const msg = e && e.message ? e.message : String(e);
    if (opts.json) {
      console.log(JSON.stringify({ schema: SCHEMA, tool: 'tools/beacon-audit.mjs', error: msg, summary: { total: 0, pass: 0, warn: 0, fail: 1, verdict: 'ERROR', exitCode: 1 } }, null, 2));
    } else {
      console.error('[beacon-audit] 无法审计：' + msg);
    }
    return 1;
  }
  if (opts.json) console.log(JSON.stringify(out, null, 2));
  else process.stdout.write(renderText(out, opts) + '\n');
  return out.summary.exitCode;
}

/* 兜底：未捕获异常/拒绝只打印一行原因，不吐栈 */
process.on('uncaughtException', (e) => { console.error('[beacon-audit] 失败（未捕获异常）：' + (e && e.message ? e.message : e)); process.exit(1); });
process.on('unhandledRejection', (e) => { console.error('[beacon-audit] 失败（未处理拒绝）：' + (e && e.message ? e.message : e)); process.exit(1); });

process.exitCode = main();

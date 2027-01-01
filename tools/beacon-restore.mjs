#!/usr/bin/env node
// tools/beacon-restore.mjs — 灯塔包「恢复演练 / 完整性校验」（零依赖 ESM，只读源 zip）
//
// 作用：拿到 beacon/beacon-*.zip 后，不动原包，把包解到一个隔离目录：
//   1) 包内必须有 MANIFEST.json；2) 解压后逐文件重算 sha256 与 bytes，与 MANIFEST 比对；
//   3) 解压出的载荷文件数必须等于 MANIFEST.fileCount；4) 黑名单扫描（路径 + 私钥正文）；
//   5) 对全部 .js/.mjs 跑 node --check；6) 可选（--with-qa）在解压目录跑 node tools/qa.mjs。
//
// 用法：node tools/beacon-restore.mjs [--zip <path>] [--target <dir>] [--dry-run] [--list] [--json] [--skip-check] [--with-qa]
//   --zip <path>   灯塔包路径（默认取 beacon/ 下按修改时间最新的 beacon-*.zip）
//   --target <dir> 解压目标目录（默认 .workbuddy/eternity/restore-check/<YYYYMMDD-HHMMSS>；必须不存在或为空目录）
//   --dry-run      不落盘：全量校验在内存完成；node --check 改走 stdin 近似模式（不写任何文件、不建目录）
//   --list         只列 zip 条目（不解压、不校验）
//   --json         stdout 只输出一份 JSON（出错时输出 { ok:false, error:{ code, message } }）
//   --skip-check   跳过 node --check 语法检查（结果里标记 skipped）
//   --with-qa      解压后尝试在目标目录跑 node tools/qa.mjs（超时 180s；失败只记 warn，不判失败）
//   -h, --help     显示帮助
// 退出码：0 全部硬性校验通过；1 任一项硬失败 / 参数或文件缺失（不抛未捕获栈）
//
// 零依赖：ZIP 解析（EOCD / 中央目录 / ZIP64 扩展 / store + deflate）由本文件用 Node 内置 zlib 实现，
//   不调用系统 unzip / tar / powershell，也不读任何 npm 包。
// 黑名单（路径）：.workbuddy/media/keys/、*.pem、copyright/、node_modules/、.git/  —— 命中即硬失败。
// 黑名单（正文）：PEM 私钥装甲行（五连横线 + BEGIN ... PRIVATE KEY + 五连横线）—— 命中即硬失败。
//   只出现字面词、但不构成装甲行的（例如自带检测正则的测试脚本）记为「弱命中」，只告警、不判失败。
// 安全：拒绝含 ..、根路径、盘符、反斜杠、NUL 的条目名；拒绝加密条目、符号链接条目；单条目解压上限 64MB、总解压上限 512MB。
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const TOOL = 'beacon-restore/1';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BEACON_DIR = path.join(ROOT, 'beacon');
const RESTORE_BASE = path.join(ROOT, '.workbuddy', 'eternity', 'restore-check');
const MANIFEST_NAME = 'MANIFEST.json';
const CHECK_TIMEOUT_MS = 20000;
const QA_TIMEOUT_MS = 180000;
const MAX_ENTRY_UNCOMPRESSED = 64 * 1024 * 1024;
const MAX_TOTAL_UNCOMPRESSED = 512 * 1024 * 1024;
const LIST_CAP = 10; // 每类失败明细最多列出前 10 条

/* 私钥特征串：分片拼接，保证本文件自身（会被打进后续灯塔包）不出现连续字面量，避免自我误报 */
const PHRASE = ['BEGIN ', 'PRIVATE KEY'].join('');
const ARMOR_RE = new RegExp('-----' + 'BEGIN [A-Z0-9 ]*PRIVATE KEY' + '-----');

/* ------------------------------------------------------------ 小工具 */
class UserError extends Error {
  constructor(message, code) { super(message); this.name = 'UserError'; this.code = code || 'error'; }
}
const toPosix = (s) => String(s).replace(/\\/g, '/');
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const fmtBytes = (n) => (n >= 1048576 ? (n / 1048576).toFixed(2) + ' MB' : n >= 1024 ? (n / 1024).toFixed(1) + ' KB' : n + ' B');
const fmtMs = (n) => (n >= 1000 ? (n / 1000).toFixed(2) + ' s' : Math.round(n) + ' ms');
const pad2 = (n) => String(n).padStart(2, '0');
function stampNow(d = new Date()) {
  return '' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '-' + pad2(d.getHours()) + pad2(d.getMinutes()) + pad2(d.getSeconds());
}
function normRel(p) {
  let s = String(p == null ? '' : p).replace(/\\/g, '/');
  while (s.startsWith('./')) s = s.slice(2);
  return s;
}

/* ------------------------------------------------------------ CRC32（与 ZIP 规范一致） */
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

/* ------------------------------------------------------------ ZIP 读取（零依赖） */
const SIG_EOCD = 0x06054b50;
const SIG_ZIP64_LOC = 0x07064b50;
const SIG_ZIP64_EOCD = 0x06064b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_LOCAL = 0x04034b50;

function findEocd(buf) {
  if (buf.length < 22) return -1;
  const min = Math.max(0, buf.length - 22 - 0xFFFF);
  for (let i = buf.length - 22; i >= min; i--) {
    if (buf[i] !== 0x50 || buf[i + 1] !== 0x4b || buf[i + 2] !== 0x05 || buf[i + 3] !== 0x06) continue;
    if (buf.readUInt32LE(i) !== SIG_EOCD) continue;
    const commentLen = buf.readUInt16LE(i + 20);
    if (i + 22 + commentLen === buf.length) return i;
  }
  return -1;
}

function readZipDirectory(buf) {
  if (buf.length < 22) throw new UserError('不是有效的 ZIP：文件只有 ' + buf.length + ' 字节', 'zip-invalid');
  const eocd = findEocd(buf);
  if (eocd < 0) throw new UserError('不是有效的 ZIP：找不到中央目录结束记录（EOCD）。文件可能被截断、被改坏，或并不是 ZIP', 'zip-invalid');
  let entriesOnDisk = buf.readUInt16LE(eocd + 8);
  let totalEntries = buf.readUInt16LE(eocd + 10);
  let cdSize = buf.readUInt32LE(eocd + 12);
  let cdOffset = buf.readUInt32LE(eocd + 16);
  const commentLen = buf.readUInt16LE(eocd + 20);
  const needZip64 = entriesOnDisk === 0xFFFF || totalEntries === 0xFFFF || cdSize === 0xFFFFFFFF || cdOffset === 0xFFFFFFFF;
  let zip64 = false;
  if (needZip64) {
    const loc = eocd - 20;
    if (loc < 0 || buf.readUInt32LE(loc) !== SIG_ZIP64_LOC) throw new UserError('ZIP64 标记存在但缺少 ZIP64 定位器（文件可能被截断）', 'zip-invalid');
    const z64 = Number(buf.readBigUInt64LE(loc + 8));
    if (!(z64 >= 0 && z64 + 56 <= eocd) || buf.readUInt32LE(z64) !== SIG_ZIP64_EOCD) throw new UserError('ZIP64 结构损坏：找不到 ZIP64 结束记录', 'zip-invalid');
    totalEntries = Number(buf.readBigUInt64LE(z64 + 32));
    cdSize = Number(buf.readBigUInt64LE(z64 + 40));
    cdOffset = Number(buf.readBigUInt64LE(z64 + 48));
    zip64 = true;
  }
  if (!(cdOffset >= 0) || !(cdSize >= 0) || cdOffset + cdSize > buf.length) throw new UserError('ZIP 中央目录越界：文件可能被截断', 'zip-invalid');
  const entries = [];
  let p = cdOffset;
  for (let i = 0; i < totalEntries; i++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== SIG_CENTRAL) throw new UserError('ZIP 中央目录第 ' + (i + 1) + ' 条记录签名错误（目录损坏或被截断）', 'zip-invalid');
    const flags = buf.readUInt16LE(p + 8);
    const method = buf.readUInt16LE(p + 10);
    const crc = buf.readUInt32LE(p + 16);
    let compSize = buf.readUInt32LE(p + 20);
    let uncompSize = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const cLen = buf.readUInt16LE(p + 32);
    const extAttr = buf.readUInt32LE(p + 38);
    let localOffset = buf.readUInt32LE(p + 42);
    if (p + 46 + nameLen + extraLen + cLen > buf.length) throw new UserError('ZIP 中央目录第 ' + (i + 1) + ' 条记录越界（目录损坏或被截断）', 'zip-invalid');
    const nameBuf = buf.subarray(p + 46, p + 46 + nameLen);
    const name = nameBuf.toString('utf8'); // 导出工具固定写 UTF-8（flag bit 11）；非 UTF-8 标记的条目也按 UTF-8 解码并在告警里注明
    const extra = buf.subarray(p + 46 + nameLen, p + 46 + nameLen + extraLen);
    if (uncompSize === 0xFFFFFFFF || compSize === 0xFFFFFFFF || localOffset === 0xFFFFFFFF) {
      let q = 0;
      while (q + 4 <= extra.length) {
        const id = extra.readUInt16LE(q);
        const sz = extra.readUInt16LE(q + 2);
        if (id === 0x0001) {
          let r = q + 4;
          const end = Math.min(r + sz, extra.length);
          if (uncompSize === 0xFFFFFFFF && r + 8 <= end) { uncompSize = Number(extra.readBigUInt64LE(r)); r += 8; }
          if (compSize === 0xFFFFFFFF && r + 8 <= end) { compSize = Number(extra.readBigUInt64LE(r)); r += 8; }
          if (localOffset === 0xFFFFFFFF && r + 8 <= end) { localOffset = Number(extra.readBigUInt64LE(r)); r += 8; }
          break;
        }
        q += 4 + sz;
      }
    }
    const unixMode = (extAttr >>> 16) & 0xFFFF;
    entries.push({
      index: i, name, flags, method, crc, compSize, uncompSize, localOffset, extAttr, unixMode,
      utf8Flag: (flags & 0x0800) !== 0,
      encrypted: (flags & 0x0001) !== 0,
      isDir: name.endsWith('/'),
      isSymlink: (unixMode & 0xF000) === 0xA000
    });
    p += 46 + nameLen + extraLen + cLen;
  }
  return { entries, zip64, commentLen, cdOffset, cdSize, totalEntries };
}

function extractEntry(buf, e) {
  if (e.encrypted) throw new UserError('条目已加密（本工具不读取加密 ZIP 条目）', 'encrypted');
  if (e.method !== 0 && e.method !== 8) throw new UserError('不支持的压缩方法 method=' + e.method + '（仅支持 store=0 / deflate=8）', 'unsupported-method');
  if (e.uncompSize > MAX_ENTRY_UNCOMPRESSED) throw new UserError('条目声明解压后 ' + e.uncompSize + ' 字节，超过单条目上限 ' + MAX_ENTRY_UNCOMPRESSED + ' 字节（疑似异常包）', 'too-large');
  const off = e.localOffset;
  if (!(off >= 0) || off + 30 > buf.length) throw new UserError('本地文件头越界（zip 可能被截断）', 'truncated');
  if (buf.readUInt32LE(off) !== SIG_LOCAL) throw new UserError('本地文件头签名错误（偏移 ' + off + '）', 'bad-local-header');
  const nameLen = buf.readUInt16LE(off + 26);
  const extraLen = buf.readUInt16LE(off + 28);
  const start = off + 30 + nameLen + extraLen;
  if (!(start >= 0) || start + e.compSize > buf.length) throw new UserError('条目数据越界（需要 ' + e.compSize + ' 字节，超出文件末尾）', 'truncated');
  const raw = buf.subarray(start, start + e.compSize);
  let data;
  if (e.method === 0) data = Buffer.from(raw);
  else {
    try { data = zlib.inflateRawSync(raw); }
    catch (err) { throw new UserError('deflate 解压失败：' + (err && err.message ? err.message : err), 'inflate-error'); }
  }
  if (data.length > MAX_ENTRY_UNCOMPRESSED) throw new UserError('实际解压 ' + data.length + ' 字节，超过单条目上限 ' + MAX_ENTRY_UNCOMPRESSED + ' 字节', 'too-large');
  return data;
}

/* ------------------------------------------------------------ 条目名安全检查 */
function checkEntryName(name) {
  if (!name) return '空文件名';
  if (name.includes('\0')) return '含 NUL 字符';
  if (name.includes('\\')) return '含反斜杠（不是 POSIX 路径）';
  if (name.startsWith('/')) return '以 / 开头（根路径）';
  if (/^[A-Za-z]:/.test(name)) return '带盘符的路径';
  const trimmed = name.endsWith('/') ? name.slice(0, -1) : name;
  const segs = trimmed.split('/');
  if (segs.includes('..')) return '含 .. 路径穿越';
  if (segs.some((s) => s === '' || s === '.')) return '含空路径段或 . 路径段';
  return null;
}

/* ------------------------------------------------------------ 黑名单规则 */
const PATH_RULES = [
  { label: '.workbuddy/media/keys/', test: (rel) => rel.startsWith('.workbuddy/media/keys/') },
  { label: '*.pem', test: (rel) => /\.pem$/i.test(rel) },
  { label: 'copyright/', test: (rel) => rel === 'copyright' || rel.startsWith('copyright/') },
  { label: 'node_modules/', test: (rel) => rel.split('/').includes('node_modules') },
  { label: '.git/', test: (rel) => rel.split('/').includes('.git') }
];

/* ------------------------------------------------------------ CLI */
function usage() {
  return [
    '用法：node tools/beacon-restore.mjs [选项]',
    '  --zip <path>    灯塔包路径（默认：beacon/ 下按修改时间最新的 beacon-*.zip）',
    '  --target <dir>  解压目标目录（默认：.workbuddy/eternity/restore-check/<YYYYMMDD-HHMMSS>；须不存在或为空目录）',
    '  --dry-run       不落盘：校验全在内存做；node --check 改走 stdin 近似模式',
    '  --list          只列 zip 条目（不解压、不校验）',
    '  --json          stdout 只输出 JSON',
    '  --skip-check    跳过 node --check 语法检查',
    '  --with-qa       解压后尝试在目标目录跑 node tools/qa.mjs（超时 180s；失败只记 warn）',
    '  -h, --help      显示本帮助',
    '退出码：0 校验通过；1 任一项硬失败或参数/文件缺失'
  ].join('\n');
}

function parseArgs(argv) {
  const o = { zip: null, target: null, dryRun: false, list: false, json: false, skipCheck: false, withQa: false, help: false };
  const needVal = (a, i) => {
    const v = argv[i];
    if (!v || (v.startsWith('--') && v.length > 2)) throw new UserError(a + ' 需要一个参数值（用 --help 查看用法）', 'BadArgs');
    return v;
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') { o.help = true; continue; }
    if (a === '--dry-run') { o.dryRun = true; continue; }
    if (a === '--list') { o.list = true; continue; }
    if (a === '--json') { o.json = true; continue; }
    if (a === '--skip-check') { o.skipCheck = true; continue; }
    if (a === '--with-qa') { o.withQa = true; continue; }
    if (a === '--zip') { o.zip = needVal(a, ++i); continue; }
    if (a.startsWith('--zip=')) { o.zip = a.slice(6); if (!o.zip) throw new UserError('--zip= 后面需要路径', 'BadArgs'); continue; }
    if (a === '--target') { o.target = needVal(a, ++i); continue; }
    if (a.startsWith('--target=')) { o.target = a.slice(9); if (!o.target) throw new UserError('--target= 后面需要目录', 'BadArgs'); continue; }
    throw new UserError('未知参数：' + a + '（用 --help 查看用法）', 'BadArgs');
  }
  return o;
}

/* ------------------------------------------------------------ 解析输入 zip / 目标目录 */
function resolveZip(opts) {
  if (opts.zip) {
    const abs = path.resolve(process.cwd(), opts.zip);
    let st;
    try { st = fs.statSync(abs); } catch { throw new UserError('找不到灯塔包：' + abs + '（请检查 --zip 路径）', 'no-zip'); }
    if (!st.isFile()) throw new UserError('--zip 指向的不是文件：' + abs, 'no-zip');
    if (st.size === 0) throw new UserError('灯塔包是空文件（0 字节）：' + abs, 'no-zip');
    return abs;
  }
  let names = [];
  try { names = fs.readdirSync(BEACON_DIR).filter((n) => /^beacon-.*\.zip$/i.test(n)); } catch { names = []; }
  if (!names.length) throw new UserError('未找到灯塔包：beacon/ 下没有 beacon-*.zip。请先运行 node tools/beacon-export.mjs，或用 --zip <path> 指定', 'no-zip');
  const items = [];
  for (const n of names) {
    const abs = path.join(BEACON_DIR, n);
    let st = null;
    try { st = fs.statSync(abs); } catch { /* ignore */ }
    if (st && st.isFile() && st.size > 0) items.push({ abs, n, mtime: st.mtimeMs || 0, size: st.size });
  }
  if (!items.length) throw new UserError('beacon/ 下的 beacon-*.zip 均为空文件或不可读', 'no-zip');
  items.sort((a, b) => (b.mtime - a.mtime) || (a.n < b.n ? 1 : -1));
  return items[0].abs;
}

function resolveTarget(opts) {
  if (opts.dryRun || opts.list) return null;
  if (opts.target) {
    const abs = path.resolve(process.cwd(), opts.target);
    let st = null;
    try { st = fs.statSync(abs); } catch { st = null; }
    if (st) {
      if (!st.isDirectory()) throw new UserError('--target 指向的是文件而不是目录：' + abs, 'bad-target');
      let n = 0;
      try { n = fs.readdirSync(abs).length; } catch (e) { throw new UserError('无法读取 --target 目录：' + abs + '（' + (e.code || e.message) + '）', 'bad-target'); }
      if (n > 0) throw new UserError('--target 目录非空（' + n + ' 项）：' + abs + '。本脚本不会删除已有文件；请换一个空目录或不存在的路径', 'bad-target');
    }
    return abs;
  }
  const base = stampNow();
  for (let k = 1; k <= 20; k++) {
    const cand = path.join(RESTORE_BASE, k === 1 ? base : base + '-' + k);
    if (!fs.existsSync(cand)) return cand;
  }
  throw new UserError('无法为本次恢复演练分配目标目录（' + base + ' 已有 20 个同名目录）', 'bad-target');
}

/* ------------------------------------------------------------ 语法检查 */
function runNodeCheckFile(abs) {
  const r = spawnSync(process.execPath, ['--check', abs], { encoding: 'utf8', timeout: CHECK_TIMEOUT_MS, windowsHide: true });
  if (r.error) {
    const timedOut = r.error.code === 'ETIMEDOUT';
    return { status: timedOut ? 'timeout' : 'error', message: timedOut ? ('超过 ' + CHECK_TIMEOUT_MS + ' ms') : String(r.error.message || r.error) };
  }
  if (r.status === 0) return { status: 'ok', message: '' };
  return { status: 'fail', message: firstLine(r.stderr || r.stdout || ('') ) || ('exit ' + r.status) };
}

function runNodeCheckStdin(rel, data) {
  const isMjs = /\.mjs$/i.test(rel);
  const once = (args) => spawnSync(process.execPath, args, { input: data, encoding: 'utf8', timeout: CHECK_TIMEOUT_MS, windowsHide: true });
  let r = once(isMjs ? ['--input-type=module', '--check', '-'] : ['--check', '-']);
  if (!isMjs && r.error == null && r.status !== 0) {
    const err = String(r.stderr || '');
    if (/Cannot use import statement|Unexpected token 'export'|import statement outside a module|Cannot use 'import\.meta'/i.test(err)) {
      r = once(['--input-type=module', '--check', '-']);
    }
  }
  if (r.error) {
    const timedOut = r.error.code === 'ETIMEDOUT';
    return { status: timedOut ? 'timeout' : 'error', message: timedOut ? ('超过 ' + CHECK_TIMEOUT_MS + ' ms') : String(r.error.message || r.error) };
  }
  if (r.status === 0) return { status: 'ok', message: '' };
  return { status: 'fail', message: firstLine(r.stderr || r.stdout || '') || ('exit ' + r.status) };
}

function firstLine(s) {
  const t = String(s == null ? '' : s).split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
  const line = t.find((x) => /Error|error|SyntaxError|ReferenceError|RangeError|Unexpected|Cannot/.test(x)) || t[0] || '';
  return line.length > 220 ? line.slice(0, 220) + '…' : line;
}

function runQa(targetAbs) {
  const qa = path.join(targetAbs, 'tools', 'qa.mjs');
  if (!fs.existsSync(qa)) return { ran: false, reason: '解压目录里没有 tools/qa.mjs，未运行 QA' };
  const t = Date.now();
  const r = spawnSync(process.execPath, ['tools/qa.mjs'], { cwd: targetAbs, encoding: 'utf8', timeout: QA_TIMEOUT_MS, windowsHide: true, maxBuffer: 16 * 1024 * 1024 });
  const dur = Date.now() - t;
  const tailLines = String(((r.stdout || '') + '\n' + (r.stderr || ''))).split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(-4);
  if (r.error) {
    const timedOut = r.error.code === 'ETIMEDOUT';
    return { ran: true, exitCode: null, timedOut, signal: null, durationMs: dur, tail: tailLines, reason: timedOut ? ('超时 ' + QA_TIMEOUT_MS + ' ms 被终止') : String(r.error.message || r.error) };
  }
  return { ran: true, exitCode: r.status, signal: r.signal || null, timedOut: false, durationMs: dur, tail: tailLines, reason: r.status === 0 ? 'qa 退出码 0' : ('qa 退出码 ' + r.status) };
}

/* ------------------------------------------------------------ 主流程 */
function run(opts) {
  const t0 = Date.now();
  const timings = {};
  const failures = [];
  const warnings = [];
  const addFail = (code, label, detail) => { failures.push({ code, label, detail: String(detail == null ? '' : detail) }); };
  const addWarn = (code, label, detail) => { warnings.push({ code, label, detail: String(detail == null ? '' : detail) }); };

  // 0) 目标目录预检（不删除任何东西；非空即报错）
  const targetAbs = resolveTarget(opts);

  // 1) 读 zip
  const zipAbs = resolveZip(opts);
  let zipBuf;
  try { zipBuf = fs.readFileSync(zipAbs); } catch (e) { throw new UserError('读取灯塔包失败：' + zipAbs + '（' + (e.code || e.message) + '）', 'io-error'); }
  const zipInfo = { path: zipAbs, bytes: zipBuf.length, sha256: sha256(zipBuf) };

  // 2) 解析中央目录
  const tParse = Date.now();
  let dir;
  try { dir = readZipDirectory(zipBuf); } catch (e) { throw new UserError('解析灯塔包失败：' + (e && e.message ? e.message : e), (e && e.code) || 'zip-invalid'); }
  const entries = dir.entries;
  timings.parse = Date.now() - tParse;

  const fileEntries = entries.filter((e) => !e.isDir);
  const manifestEntry = fileEntries.find((e) => normRel(e.name) === MANIFEST_NAME) || null;

  // ---- --list：只列条目
  if (opts.list) {
    const lines = [];
    lines.push('[restore] 包：' + zipAbs + '（' + fmtBytes(zipBuf.length) + '，' + zipBuf.length + ' 字节，sha256 ' + zipInfo.sha256.slice(0, 16) + '…）');
    lines.push('[restore] 条目清单：' + entries.length + ' 条（文件 ' + fileEntries.length + '，目录 ' + (entries.length - fileEntries.length) + '，MANIFEST.json ' + (manifestEntry ? '有' : '无') + (dir.zip64 ? '，ZIP64' : '') + '）');
    lines.push('  #     方法      原始字节    压缩字节  路径');
    for (const e of entries) {
      const m = e.isDir ? 'dir' : e.method === 0 ? 'store' : e.method === 8 ? 'deflate' : ('m' + e.method);
      lines.push('  ' + String(e.index + 1).padStart(4) + '  ' + m.padEnd(8) + ' ' + String(e.uncompSize).padStart(9) + ' ' + String(e.compSize).padStart(9) + '  ' + e.name);
    }
    const report = {
      tool: TOOL, ok: true, mode: 'list', zip: zipInfo,
      entries: { total: entries.length, files: fileEntries.length, directories: entries.length - fileEntries.length, manifest: !!manifestEntry, zip64: dir.zip64 },
      failures: [], warnings: [], timingsMs: timings, elapsedMs: Date.now() - t0
    };
    return { report, lines };
  }

  const dryRun = !!opts.dryRun;
  const report = {
    tool: TOOL, ok: false, mode: dryRun ? 'dry-run' : 'extract',
    zip: zipInfo, target: dryRun ? null : targetAbs,
    entries: { total: entries.length, files: fileEntries.length, directories: entries.length - fileEntries.length, manifest: !!manifestEntry, zip64: dir.zip64 },
    manifest: null, checks: {}, failures, warnings, timingsMs: timings, elapsedMs: 0
  };

  // 3) 条目名安全 + 重复 + 符号链接 + 加密
  const unsafe = [];
  const duplicates = [];
  const symlinks = [];
  const seen = new Set();
  const usable = [];
  for (const e of entries) {
    const rel = normRel(e.name);
    const why = checkEntryName(rel);
    if (why) { unsafe.push({ path: e.name, why }); continue; }
    if (seen.has(rel)) { duplicates.push(e.name); continue; }
    seen.add(rel);
    if (e.isDir) continue;
    if (e.isSymlink) { symlinks.push(e.name); continue; }
    usable.push({ e, rel });
  }
  if (unsafe.length) addFail('unsafe-path', '条目名不安全（疑似路径穿越 / 非 POSIX）', unsafe.slice(0, LIST_CAP).map((x) => x.path + ' — ' + x.why).join('；') + (unsafe.length > LIST_CAP ? ' …等共 ' + unsafe.length + ' 条' : ''));
  if (duplicates.length) addFail('duplicate-entry', 'zip 内有重名条目', duplicates.slice(0, LIST_CAP).join('；') + (duplicates.length > LIST_CAP ? ' …等共 ' + duplicates.length + ' 条' : ''));
  if (symlinks.length) addFail('symlink-entry', 'zip 内有符号链接条目（拒绝解压）', symlinks.slice(0, LIST_CAP).join('；'));

  // 4) 解压到内存（store / deflate）
  const tExtract = Date.now();
  const extracted = new Map(); // rel -> { ok, data?, code?, message?, crcOk? }
  const extractFailed = [];
  let totalUncompressed = 0;
  for (const { e, rel } of usable) {
    try {
      const data = extractEntry(zipBuf, e);
      totalUncompressed += data.length;
      if (totalUncompressed > MAX_TOTAL_UNCOMPRESSED) throw new UserError('累计解压超过上限 ' + MAX_TOTAL_UNCOMPRESSED + ' 字节（疑似异常包）', 'too-large');
      if (data.length !== e.uncompSize) { extracted.set(rel, { ok: false, code: 'size-mismatch', message: '解压长度 ' + data.length + ' 与目录记录 ' + e.uncompSize + ' 不一致' }); continue; }
      const c = crc32(data);
      if (c !== e.crc) { extracted.set(rel, { ok: false, code: 'crc-mismatch', message: 'CRC32 不符（目录 0x' + e.crc.toString(16) + '，实际 0x' + c.toString(16) + '）' }); continue; }
      extracted.set(rel, { ok: true, data, method: e.method });
    } catch (err) {
      extracted.set(rel, { ok: false, code: (err && err.code) || 'extract-failed', message: err && err.message ? err.message : String(err) });
    }
  }
  for (const { rel } of usable) {
    const x = extracted.get(rel);
    if (x && !x.ok) extractFailed.push({ path: rel, code: x.code, message: x.message });
  }
  timings.extract = Date.now() - tExtract;
  if (extractFailed.length) addFail('extract-failed', '解压失败（数据损坏或 zip 被改动）', extractFailed.slice(0, LIST_CAP).map((x) => x.path + ' — ' + x.code + '：' + x.message).join('；') + (extractFailed.length > LIST_CAP ? ' …等共 ' + extractFailed.length + ' 条' : ''));

  // 5) 校验
  const tVerify = Date.now();
  const payload = usable.filter(({ rel }) => rel !== MANIFEST_NAME); // 载荷条目（不含 MANIFEST.json）
  const extractedOk = payload.filter(({ rel }) => { const x = extracted.get(rel); return x && x.ok; });

  // 5.1 MANIFEST
  let manifest = null;
  let manifestState = 'ok';
  const mx = manifestEntry ? extracted.get(MANIFEST_NAME) : null;
  if (!manifestEntry) {
    manifestState = 'missing';
    addFail('manifest-missing', '包内缺少 MANIFEST.json', '按导出约定，zip 根目录必须有 MANIFEST.json；无法做 sha256 比对');
  } else if (!mx || !mx.ok) {
    manifestState = 'unreadable';
    addFail('manifest-missing', 'MANIFEST.json 存在但无法读取（解压/CRC 失败）', mx ? (mx.code + '：' + mx.message) : '未解出');
  } else {
    try {
      const m = JSON.parse(mx.data.toString('utf8'));
      if (!m || typeof m !== 'object' || !Array.isArray(m.files) || typeof m.fileCount !== 'number') {
        manifestState = 'invalid';
        addFail('manifest-invalid', 'MANIFEST.json 结构不符合预期', '缺少 files[] 数组或 fileCount 数字');
      } else {
        manifest = m;
      }
    } catch (e) {
      manifestState = 'invalid';
      addFail('manifest-invalid', 'MANIFEST.json 不是合法 JSON', e && e.message ? e.message : String(e));
    }
  }

  const counts = {
    payloadEntries: payload.length,
    extractedOk: extractedOk.length,
    manifestFileCount: manifest ? manifest.fileCount : null,
    manifestFilesListed: manifest ? manifest.files.length : null,
    matched: 0, missing: 0, shaMismatch: 0, bytesMismatch: 0, extras: 0,
    totalBytesActual: extractedOk.reduce((s, { rel }) => s + extracted.get(rel).data.length, 0),
    totalBytesManifest: manifest && typeof manifest.totalBytes === 'number' ? manifest.totalBytes : null
  };

  if (manifest) {
    if (manifest.schema && manifest.schema !== 'beacon-manifest/1') addWarn('manifest-schema', 'MANIFEST.schema 不是已知的 beacon-manifest/1', '实际：' + String(manifest.schema));
    if (manifest.files.length !== manifest.fileCount) addFail('count-mismatch', 'MANIFEST 自相矛盾：fileCount 与 files[].length 不一致', 'fileCount=' + manifest.fileCount + '，files.length=' + manifest.files.length);
    const mMap = new Map();
    for (const f of manifest.files) {
      if (!f || typeof f.path !== 'string' || typeof f.sha256 !== 'string' || typeof f.bytes !== 'number') {
        addFail('manifest-invalid', 'MANIFEST.files[] 存在字段不全的条目', JSON.stringify(f).slice(0, 160));
        continue;
      }
      mMap.set(normRel(f.path), f);
    }
    const missing = [], shaBad = [], bytesBad = [];
    let matched = 0;
    for (const [rel, f] of mMap) {
      const x = extracted.get(rel);
      if (!x || !x.ok) { missing.push(rel + (x ? '（' + x.code + '）' : '（包内没有该文件）')); continue; }
      const actualBytes = x.data.length;
      const actualSha = sha256(x.data);
      const bOk = actualBytes === f.bytes;
      const sOk = actualSha === f.sha256;
      if (bOk && sOk) { matched++; continue; }
      if (!bOk) bytesBad.push(rel + '（MANIFEST ' + f.bytes + ' B，实际 ' + actualBytes + ' B）');
      if (!sOk) shaBad.push(rel + '（MANIFEST ' + f.sha256.slice(0, 12) + '…，实际 ' + actualSha.slice(0, 12) + '…）');
    }
    const extras = [];
    for (const { rel } of payload) if (!mMap.has(rel)) extras.push(rel);
    counts.matched = matched;
    counts.missing = missing.length;
    counts.shaMismatch = shaBad.length;
    counts.bytesMismatch = bytesBad.length;
    counts.extras = extras.length;
    if (missing.length) addFail('sha-mismatch', 'MANIFEST 列出的文件在包里缺失或无法解出', missing.slice(0, LIST_CAP).join('；') + (missing.length > LIST_CAP ? ' …等共 ' + missing.length + ' 条' : ''));
    if (shaBad.length) addFail('sha-mismatch', 'sha256 与 MANIFEST 不一致', shaBad.slice(0, LIST_CAP).join('；') + (shaBad.length > LIST_CAP ? ' …等共 ' + shaBad.length + ' 条' : ''));
    if (bytesBad.length) addFail('bytes-mismatch', 'bytes 与 MANIFEST 不一致', bytesBad.slice(0, LIST_CAP).join('；') + (bytesBad.length > LIST_CAP ? ' …等共 ' + bytesBad.length + ' 条' : ''));
    if (extras.length) addFail('unexpected-file', '包内存在 MANIFEST 未登记的文件', extras.slice(0, LIST_CAP).join('；') + (extras.length > LIST_CAP ? ' …等共 ' + extras.length + ' 条' : ''));
    if (payload.length !== manifest.fileCount) {
      addFail('count-mismatch', '解压文件数与 MANIFEST.fileCount 不一致', '包内载荷条目 ' + payload.length + ' 个，MANIFEST.fileCount=' + manifest.fileCount);
    }
    if (counts.totalBytesManifest != null && counts.totalBytesManifest !== counts.totalBytesActual) {
      addWarn('total-bytes', 'MANIFEST.totalBytes 与实际解压总字节不一致', 'MANIFEST ' + counts.totalBytesManifest + ' B，实际 ' + counts.totalBytesActual + ' B');
    }
  } else if (payload.length === 0) {
    addWarn('empty-package', '包内除 MANIFEST 外没有任何载荷文件', '');
  }

  // 5.2 黑名单：路径（对所有条目名）+ 正文（对全部已解出的载荷）
  const pathHits = [];
  for (const e of entries) {
    const rel = normRel(e.name);
    for (const rule of PATH_RULES) {
      if (rule.test(rel)) { pathHits.push({ path: e.name, rule: rule.label }); break; }
    }
  }
  const secretHits = [];
  const weakHits = [];
  for (const { rel } of extractedOk) {
    const text = extracted.get(rel).data.toString('latin1');
    if (ARMOR_RE.test(text)) secretHits.push(rel);
    else if (text.includes(PHRASE)) weakHits.push(rel);
  }
  if (pathHits.length) addFail('blacklist-path', '黑名单路径命中（不得进包）', pathHits.slice(0, LIST_CAP).map((x) => x.path + '（' + x.rule + '）').join('；') + (pathHits.length > LIST_CAP ? ' …等共 ' + pathHits.length + ' 条' : ''));
  if (secretHits.length) addFail('blacklist-secret', '正文出现 PEM 私钥装甲行（不得进包）', secretHits.slice(0, LIST_CAP).join('；') + (secretHits.length > LIST_CAP ? ' …等共 ' + secretHits.length + ' 条' : ''));
  if (weakHits.length) addWarn('blacklist-weak', '正文出现「私钥字面词」但不构成装甲行（多为检测代码/文档引用，未判失败）', weakHits.slice(0, LIST_CAP).join('；') + (weakHits.length > LIST_CAP ? ' …等共 ' + weakHits.length + ' 条' : ''));
  timings.verify = Date.now() - tVerify;

  // 6) 落盘（非 dry-run）
  const written = { files: 0, bytes: 0, errors: [] };
  if (!dryRun) {
    try { fs.mkdirSync(targetAbs, { recursive: true }); }
    catch (e) { throw new UserError('无法创建目标目录：' + targetAbs + '（' + (e.code || e.message) + '）', 'io-error'); }
    const rootWithSep = targetAbs.endsWith(path.sep) ? targetAbs : targetAbs + path.sep;
    for (const { rel } of extractedOk) {
      const dest = path.join(targetAbs, ...rel.split('/'));
      if (!dest.startsWith(rootWithSep)) { written.errors.push(rel + '：路径越出目标目录，拒绝写出'); continue; }
      try {
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        const data = extracted.get(rel).data;
        fs.writeFileSync(dest, data);
        written.files++; written.bytes += data.length;
      } catch (e) { written.errors.push(rel + '：' + (e.code || e.message)); }
    }
    if (mx && mx.ok) {
      try { fs.mkdirSync(targetAbs, { recursive: true }); fs.writeFileSync(path.join(targetAbs, MANIFEST_NAME), mx.data); written.files++; written.bytes += mx.data.length; }
      catch (e) { written.errors.push(MANIFEST_NAME + '：' + (e.code || e.message)); }
    }
  }
  if (written.errors.length) addFail('io-error', '写出解压文件失败', written.errors.slice(0, LIST_CAP).join('；') + (written.errors.length > LIST_CAP ? ' …等共 ' + written.errors.length + ' 条' : ''));

  // 7) node --check（.js / .mjs）
  const syntax = { skipped: false, reason: '', mode: dryRun ? 'stdin（近似：不落盘）' : 'file', total: 0, passed: 0, failed: [], notChecked: [] };
  const tSyntax = Date.now();
  const jsFiles = extractedOk.map(({ rel }) => rel).filter((rel) => /\.(js|mjs)$/i.test(rel)).sort();
  syntax.total = jsFiles.length;
  if (opts.skipCheck) {
    syntax.skipped = true; syntax.reason = '--skip-check';
    syntax.notChecked = jsFiles.slice();
  } else if (!jsFiles.length) {
    syntax.reason = '包内没有 .js/.mjs 文件';
  } else {
    for (const rel of jsFiles) {
      if (dryRun) {
        const r = runNodeCheckStdin(rel, extracted.get(rel).data);
        if (r.status === 'ok') syntax.passed++; else syntax.failed.push({ path: rel, status: r.status, message: r.message });
      } else {
        const abs = path.join(targetAbs, ...rel.split('/'));
        if (!fs.existsSync(abs)) { syntax.notChecked.push(rel); continue; }
        const r = runNodeCheckFile(abs);
        if (r.status === 'ok') syntax.passed++; else syntax.failed.push({ path: rel, status: r.status, message: r.message });
      }
    }
    const checked = syntax.passed + syntax.failed.length;
    if (checked !== jsFiles.length) addWarn('syntax-not-checked', '部分 .js/.mjs 未完成语法检查', syntax.notChecked.slice(0, LIST_CAP).join('；') + (syntax.notChecked.length > LIST_CAP ? ' …等共 ' + syntax.notChecked.length + ' 条' : ''));
    if (syntax.failed.length) addFail('syntax-check', 'node --check 语法检查未通过', syntax.failed.slice(0, LIST_CAP).map((x) => x.path + ' — ' + x.message).join('；') + (syntax.failed.length > LIST_CAP ? ' …等共 ' + syntax.failed.length + ' 条' : ''));
  }
  timings.syntax = Date.now() - tSyntax;

  // 8) 可选 QA（只记 warn）
  let qa = { ran: false, reason: '' };
  if (!opts.withQa) qa.reason = '未请求（加 --with-qa 才运行）';
  else if (dryRun) qa.reason = '--dry-run 不落盘，未运行 QA';
  else {
    const tQa = Date.now();
    qa = runQa(targetAbs);
    timings.qa = Date.now() - tQa;
    if (!qa.ran) addWarn('qa-skipped', 'QA 未运行', qa.reason);
    else if (qa.exitCode !== 0 || qa.timedOut) addWarn('qa-failed', 'QA 未通过（只记 warn，不判失败；解压目录通常没有 node_modules）', qa.reason + (qa.tail && qa.tail.length ? '；末行：' + qa.tail.slice(-2).join(' | ') : ''));
  }

  // 9) 汇总
  report.manifest = manifest ? {
    schema: manifest.schema || null, version: manifest.version || null, generatedAt: manifest.generatedAt || null,
    packageName: manifest.packageName || null, fileCount: manifest.fileCount, totalBytes: manifest.totalBytes != null ? manifest.totalBytes : null,
    placeholders: manifest.placeholderSummary || null
  } : null;
  report.checks = {
    manifest: { state: manifestState, present: !!manifestEntry },
    names: { unsafe, duplicates, symlinks, dirEntries: entries.length - fileEntries.length },
    extract: { attempted: usable.length, ok: usable.length - extractFailed.length, failed: extractFailed.slice(0, 20), failedCount: extractFailed.length },
    counts,
    blacklist: { pathHits: pathHits.slice(0, 50), pathHitCount: pathHits.length, secretHits: secretHits.slice(0, 50), secretHitCount: secretHits.length, weakHits: weakHits.slice(0, 50), weakHitCount: weakHits.length },
    written: dryRun ? { files: 0, bytes: 0, note: '--dry-run 未落盘' } : written,
    syntax, qa
  };
  timings.total = Date.now() - t0;
  report.elapsedMs = Date.now() - t0;
  report.ok = failures.length === 0;

  // 10) 人类可读摘要
  const L = [];
  L.push('[restore] 包：' + zipAbs + '（' + fmtBytes(zipBuf.length) + '，' + zipBuf.length + ' 字节，sha256 ' + zipInfo.sha256.slice(0, 16) + '…）');
  L.push('[restore] 模式：' + (dryRun ? '--dry-run（不落盘）' : '解压') + '；目标目录：' + (dryRun ? '（未创建）' : targetAbs));
  L.push('[restore] 条目：' + entries.length + '（文件 ' + fileEntries.length + ' = 载荷 ' + payload.length + ' + MANIFEST.json ' + (manifestEntry ? 1 : 0) + (manifestEntry ? '' : '（缺失）') + '；目录 ' + (entries.length - fileEntries.length) + '）' + (dir.zip64 ? '；ZIP64' : ''));
  if (manifest) L.push('[restore] MANIFEST：schema ' + (manifest.schema || '?') + '，导出时间 ' + (manifest.generatedAt || '?') + '，声明 fileCount ' + manifest.fileCount + '，totalBytes ' + manifest.totalBytes + ' B');
  const c = counts;
  L.push('[restore] 校验：解压成功 ' + c.extractedOk + '/' + c.payloadEntries + '；sha256 通过 ' + c.matched + '/' + (c.manifestFileCount == null ? '?' : c.manifestFileCount) + '；缺失 ' + c.missing + '；sha 不符 ' + c.shaMismatch + '；bytes 不符 ' + c.bytesMismatch + '；未登记文件 ' + c.extras);
  L.push('[restore] 黑名单：路径命中 ' + pathHits.length + '；私钥装甲行命中 ' + secretHits.length + '；弱命中（仅字面词）' + weakHits.length + (weakHits.length ? '（' + weakHits.slice(0, 3).join('、') + (weakHits.length > 3 ? '…' : '') + '）' : ''));
  if (syntax.skipped) L.push('[restore] node --check：已跳过（' + syntax.reason + '），共 ' + syntax.total + ' 个 .js/.mjs 未检查');
  else {
    const checked = syntax.passed + syntax.failed.length;
    const pctTxt = syntax.total ? Math.round((syntax.passed / syntax.total) * 100) + '%' : '—';
    L.push('[restore] node --check：' + syntax.passed + '/' + syntax.total + ' 通过（' + pctTxt + '，' + syntax.mode + '）' + (syntax.failed.length ? '；失败 ' + syntax.failed.length + '：' + syntax.failed.slice(0, 5).map((x) => x.path).join('、') : '') + (checked !== syntax.total ? '；未检查 ' + (syntax.total - checked) : ''));
  }
  if (opts.withQa) L.push('[restore] QA（--with-qa，只记 warn）：' + (qa.ran ? qa.reason + '，耗时 ' + fmtMs(qa.durationMs || 0) : qa.reason));
  if (!dryRun) L.push('[restore] 已写出：' + written.files + ' 个文件（载荷 ' + extractedOk.length + ' + MANIFEST.json ' + (mx && mx.ok ? 1 : 0) + '）/ ' + fmtBytes(written.bytes) + ' → ' + targetAbs + '（原始 zip 未改动）');
  for (const w of warnings) L.push('[restore] 告警[' + w.code + ']：' + w.label + (w.detail ? ' — ' + w.detail : ''));
  for (const f of failures) L.push('[restore] 失败[' + f.code + ']：' + f.label + (f.detail ? ' — ' + f.detail : ''));
  L.push('[restore] 结果：' + (report.ok ? '通过（PASS）' : '不通过（FAIL）：' + failures.length + ' 项硬失败') + (report.ok ? '' : (dryRun ? '' : '；已解出的文件保留在目标目录供排查')));
  L.push('[restore] 耗时：' + fmtMs(report.elapsedMs) + '（解析 ' + fmtMs(timings.parse || 0) + ' / 解压 ' + fmtMs(timings.extract || 0) + ' / 校验 ' + fmtMs(timings.verify || 0) + ' / 语法 ' + fmtMs(timings.syntax || 0) + (timings.qa != null ? ' / QA ' + fmtMs(timings.qa) : '') + '）');
  return { report, lines: L };
}

/* ------------------------------------------------------------ 入口 */
function main() {
  let opts;
  try { opts = parseArgs(process.argv.slice(2)); }
  catch (e) {
    const msg = e && e.message ? e.message : String(e);
    if (process.argv.includes('--json')) console.log(JSON.stringify({ tool: TOOL, ok: false, error: { code: (e && e.code) || 'BadArgs', message: msg } }, null, 2));
    else { console.error('[restore] 失败：' + msg); console.error(usage()); }
    return 1;
  }
  const jsonMode = !!opts.json;
  if (opts.help) { console.log(usage()); return 0; }
  try {
    const res = run(opts);
    if (jsonMode) console.log(JSON.stringify(res.report, null, 2));
    else for (const l of res.lines) console.log(l);
    return res.report.ok ? 0 : 1;
  } catch (e) {
    const msg = e && e.message ? e.message : String(e);
    const code = (e && e.code) || 'error';
    if (jsonMode) console.log(JSON.stringify({ tool: TOOL, ok: false, error: { code, message: msg } }, null, 2));
    else {
      console.error('[restore] 失败：' + msg);
      if (code === 'no-zip' || code === 'bad-target') console.error('[restore] 提示：node tools/beacon-restore.mjs --help');
    }
    return 1;
  }
}

/* 兜底：未捕获异常也只打印一行原因，不吐栈 */
process.on('uncaughtException', (e) => {
  const msg = e && e.message ? e.message : String(e);
  if (process.argv.includes('--json')) console.log(JSON.stringify({ tool: TOOL, ok: false, error: { code: 'uncaught', message: msg } }));
  else console.error('[restore] 失败（未捕获异常）：' + msg);
  process.exit(1);
});
process.on('unhandledRejection', (e) => {
  const msg = e && e.message ? e.message : String(e);
  if (process.argv.includes('--json')) console.log(JSON.stringify({ tool: TOOL, ok: false, error: { code: 'unhandled', message: msg } }));
  else console.error('[restore] 失败（未处理的异步错误）：' + msg);
  process.exit(1);
});

process.exitCode = main();

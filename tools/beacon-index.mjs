#!/usr/bin/env node
/* 灯塔包索引与版本台账（BEACON-INDEX）
 *
 * 做什么：
 *   1) 扫描 <项目根>/beacon/beacon-*.zip，逐个读取包内 MANIFEST.json（自带 ZIP 读取器，零依赖、不落盘解压），
 *      登记：文件名、导出时间、大小（字节 / MB）、fileCount、总字节、整个 zip 的 sha256（crypto 流式）、
 *      是否含 RESTORE.txt / MANIFEST.json、占位符计数（MANIFEST.placeholders / placeholderSummary）。
 *   2) 只对「导出时间最新的一包」做校验：
 *      a. 包内自洽：解压每个条目，核 CRC32 与内容 sha256 是否与 MANIFEST 记录一致、有无未登记/缺失条目、计数是否吻合；
 *      b. 与当前工作区比对：只比对「包内已有且工作区也有」的同名文件（内容 sha256），统计 一致 / 已过期 / 仅包内有 / 包内派生。
 *      落后（有已过期文件）则退出码 2——仅提示，不判失败；台账照写。
 *   3) 生成 / 刷新 docs/BEACON-INDEX.md（默认只打印，加 --write 才写）。
 *
 * 边界（如实写在这里，也写进台账）：
 *   - 只读 beacon/*.zip 与工作区同名文件；除 --write 写 docs/BEACON-INDEX.md 外不写任何文件；从不删除任何包（含 --prune-candidate）。
 *   - 不联网、不调用模型、不碰 .workbuddy/media/keys、copyright/ 等受保护目录。
 *   - 灯塔包不含私钥与真实账本；包内是「数字员工档案与自动化」，运行仍需外部触发器 + 外部算力 + 模型 API key。
 *   - ZIP 读取只支持标准 ZIP（store / deflate、非加密、非分卷）；ZIP64、加密、多卷会明确报「不可用」而不是猜。
 *
 * 用法：node tools/beacon-index.mjs [--write] [--json] [--prune-candidate] [--dir <目录>] [--root <目录>] [--help]
 * 退出码：0 正常；1 没有可用灯塔包（一个 beacon-*.zip 都没有，或最新包不可读 / MANIFEST 损坏）或参数 / 运行错误；
 *         2 最新包落后于当前源码（仅提示，不判失败）
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const SCRIPT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TOOL = 'tools/beacon-index.mjs';
const INDEX_SCHEMA = 'beacon-index/1';
const DOC_REL = 'docs/BEACON-INDEX.md';
const PRUNE_DAYS = 90;                    // 清理候选阈值：导出超过 90 天且非最新（只列不删）
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_INFLATE_BYTES = 64 * 1024 * 1024;        // 单条目解压上限（防 zip 炸弹；灯塔包单文件上限 2MB）
const MAX_WORKSPACE_FILE_BYTES = 64 * 1024 * 1024; // 工作区同名文件超过此值不做比对
const ZIP_NAME_RE = /^beacon-.*\.zip$/i;
const STAMP_RE = /^beacon-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})\.zip$/i;

/* ------------------------------------------------------------------ 小工具 */
const msg = (e) => (e && e.message ? e.message : String(e));
const toPosix = (s) => String(s).replace(/\\/g, '/');
const pad2 = (n) => String(n).padStart(2, '0');
const sha256Buf = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

function sha256File(abs) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    const s = fs.createReadStream(abs);
    s.on('error', reject);
    s.on('data', (d) => h.update(d));
    s.on('end', () => resolve(h.digest('hex')));
  });
}

const fmtInt = (n) => String(Math.trunc(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const fmtMB = (n) => (Number(n) / 1048576).toFixed(2) + ' MB';

function fmtLocal(d) {
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}
function tzLabel(d) {
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  const a = Math.abs(off);
  return 'UTC' + sign + pad2(Math.floor(a / 60)) + ':' + pad2(a % 60);
}
function tzName() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; }
}
function relLabel(root, abs) {
  const rel = path.relative(root, abs);
  return rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? toPosix(rel) : toPosix(abs);
}

/* ------------------------------------------------------------------ CRC32（核对包内条目完整性） */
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

/* ------------------------------------------------------------------ 自带 ZIP 读取器（只读，内存内） */
function findEocd(buf) {
  const min = Math.max(0, buf.length - 22 - 0xFFFF);
  let fallback = -1;
  for (let i = buf.length - 22; i >= min; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      const commentLen = buf.readUInt16LE(i + 20);
      if (i + 22 + commentLen === buf.length) return i;
      if (fallback < 0) fallback = i;
    }
  }
  return fallback;
}

function readZipDirectory(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 22) throw new Error('文件太短，不是有效的 ZIP');
  const eocd = findEocd(buf);
  if (eocd < 0) throw new Error('找不到 ZIP 结束记录（文件可能损坏，或导出尚未写完）');
  const diskNo = buf.readUInt16LE(eocd + 4);
  const cdDisk = buf.readUInt16LE(eocd + 6);
  const countDisk = buf.readUInt16LE(eocd + 8);
  const cnt = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOff = buf.readUInt32LE(eocd + 16);
  if (diskNo !== 0 || cdDisk !== 0 || countDisk !== cnt) throw new Error('不支持分卷 ZIP');
  if (cnt === 0xFFFF || cdSize === 0xFFFFFFFF || cdOff === 0xFFFFFFFF) throw new Error('ZIP64 未支持（本仓库 tools/beacon-export.mjs 生成的包不是 ZIP64）');
  if (cdOff + cdSize > eocd) throw new Error('中央目录越界（文件可能损坏）');
  const entries = [];
  let p = cdOff;
  for (let i = 0; i < cnt; i++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw new Error('中央目录第 ' + (i + 1) + ' 条记录签名无效');
    const flags = buf.readUInt16LE(p + 8);
    const method = buf.readUInt16LE(p + 10);
    const crc = buf.readUInt32LE(p + 16);
    const csize = buf.readUInt32LE(p + 20);
    const usize = buf.readUInt32LE(p + 24);
    const nlen = buf.readUInt16LE(p + 28);
    const elen = buf.readUInt16LE(p + 30);
    const clen = buf.readUInt16LE(p + 32);
    const localOffset = buf.readUInt32LE(p + 42);
    if (p + 46 + nlen > buf.length) throw new Error('中央目录第 ' + (i + 1) + ' 条记录越界');
    const name = buf.subarray(p + 46, p + 46 + nlen).toString('utf8');
    entries.push({ name, flags, method, crc, csize, usize, localOffset });
    p += 46 + nlen + elen + clen;
  }
  return { entries };
}

function normEntryName(n) {
  return String(n == null ? '' : n).replace(/\\/g, '/').replace(/^\.\//, '');
}
function normKey(p) {
  return toPosix(String(p == null ? '' : p)).replace(/^\.\//, '');
}

function findManifestEntry(zip) {
  const hit = zip.entries.find((e) => normEntryName(e.name) === 'MANIFEST.json');
  if (hit) return hit;
  // 兼容别的工具重打包后带一层目录（如 beacon-20270101-1232/MANIFEST.json）
  const nested = zip.entries.filter((e) => {
    const n = normEntryName(e.name);
    if (!n.endsWith('/MANIFEST.json')) return false;
    const dir = n.slice(0, -'/MANIFEST.json'.length);
    return !!dir && !dir.includes('/') && !/^__MACOSX/i.test(dir);
  });
  return nested.length ? nested[0] : null;
}

/* 取单条目内容：按中央目录的偏移/大小定位本地文件头，解压后核 CRC32 */
function entryData(buf, e) {
  if (e.flags & 0x1) throw new Error('条目已加密，未支持');
  const lo = e.localOffset;
  if (lo + 30 > buf.length || buf.readUInt32LE(lo) !== 0x04034b50) throw new Error('本地文件头签名无效');
  const nlen = buf.readUInt16LE(lo + 26);
  const elen = buf.readUInt16LE(lo + 28);
  const start = lo + 30 + nlen + elen;
  const end = start + e.csize;
  if (end > buf.length) throw new Error('条目数据越界（文件可能被截断）');
  if (e.usize > MAX_INFLATE_BYTES) throw new Error('解压后体积 ' + e.usize + ' 字节，超过本工具上限 ' + MAX_INFLATE_BYTES + ' 字节');
  const raw = buf.subarray(start, end);
  let data;
  if (e.method === 0) data = raw;
  else if (e.method === 8) data = e.csize === 0 ? Buffer.alloc(0) : zlib.inflateRawSync(raw, { maxOutputLength: MAX_INFLATE_BYTES });
  else throw new Error('不支持的压缩方法 ' + e.method + '（只支持 store=0 / deflate=8）');
  if (data.length !== e.usize) throw new Error('解压后长度 ' + data.length + ' 与目录记录 ' + e.usize + ' 不符');
  const c = crc32(data);
  if ((c >>> 0) !== (e.crc >>> 0)) throw new Error('CRC32 校验不符');
  return data;
}

/* ------------------------------------------------------------------ 时间戳与排序 */
function parseStampName(name) {
  const m = STAMP_RE.exec(name);
  if (!m) return null;
  const Y = +m[1], M = +m[2], D = +m[3], h = +m[4], mi = +m[5];
  const d = new Date(Y, M - 1, D, h, mi, 0, 0);
  if (d.getFullYear() !== Y || d.getMonth() !== M - 1 || d.getDate() !== D || d.getHours() !== h || d.getMinutes() !== mi) return null;
  return {
    stamp: m[1] + m[2] + m[3] + '-' + m[4] + m[5],
    dateLocal: Y + '-' + pad2(M) + '-' + pad2(D),
    timeLocal: pad2(h) + ':' + pad2(mi),
    ms: d.getTime(),
    source: 'name'
  };
}
function stampOf(name, mtimeMs) {
  const p = parseStampName(name);
  if (p) return p;
  const d = new Date(mtimeMs);
  const Y = d.getFullYear(), M = d.getMonth() + 1, D = d.getDate(), h = d.getHours(), mi = d.getMinutes();
  return {
    stamp: Y + pad2(M) + pad2(D) + '-' + pad2(h) + pad2(mi),
    dateLocal: Y + '-' + pad2(M) + '-' + pad2(D),
    timeLocal: pad2(h) + ':' + pad2(mi),
    ms: new Date(Y, M - 1, D, h, mi, 0, 0).getTime(),
    source: 'mtime'
  };
}

/* ------------------------------------------------------------------ 扫描单个包 */
async function scanPackage({ root, beaconDir, item }) {
  const abs = path.join(beaconDir, item.name);
  const st0 = stampOf(item.name, item.mtimeMs);
  const rec = {
    name: item.name,
    file: relLabel(root, abs),
    stamp: st0.stamp,
    dateLocal: st0.dateLocal,
    timeLocal: st0.timeLocal,
    stampSource: st0.source,
    exportedAtMs: st0.ms,
    mtimeMs: Math.round(item.mtimeMs),
    zipBytes: Number.isFinite(item.size) ? item.size : null,
    zipMB: Number.isFinite(item.size) ? Number((item.size / 1048576).toFixed(2)) : null,
    zipSha256: null,
    zipSha16: null,
    zipEntries: null,
    manifestState: 'unreadable',   // ok | missing | invalid | unreadable
    manifestError: null,
    error: null,
    generatedAt: null,
    generatedAtLocal: null,
    schema: null,
    manifestVersion: null,
    project: null,
    fileCount: null,
    entryCountDeclared: null,
    totalBytes: null,
    totalMB: null,
    hasManifestJson: false,
    hasRestoreTxt: false,
    placeholders: { total: null, files: null, byToken: {} },
    integrity: null,
    compare: null,
    validationError: null,
    lagging: null,
    status: null,
    role: 'history'                // latest | history
  };

  try { rec.zipSha256 = await sha256File(abs); } catch (e) { rec.error = '计算 zip 的 sha256 失败：' + msg(e); return rec; }
  rec.zipSha16 = rec.zipSha256.slice(0, 16);

  let buf;
  try { buf = fs.readFileSync(abs); } catch (e) { rec.error = '读取 zip 失败：' + msg(e); return rec; }

  let zip;
  try { zip = readZipDirectory(buf); } catch (e) { rec.error = 'zip 解析失败：' + msg(e); return rec; }
  rec.zipEntries = zip.entries.length;

  const names = zip.entries.map((e) => normEntryName(e.name));
  const mEntry = findManifestEntry(zip);
  rec.hasManifestJson = !!mEntry;
  rec.hasRestoreTxt = names.includes('RESTORE.txt');
  if (!mEntry) {
    rec.manifestState = 'missing';
    rec.manifestError = '包内没有 MANIFEST.json';
    rec.error = rec.manifestError;
    return rec;
  }

  let m;
  try {
    m = JSON.parse(entryData(buf, mEntry).toString('utf8'));
  } catch (e) {
    rec.manifestState = 'invalid';
    rec.manifestError = 'MANIFEST.json 读取/解析失败：' + msg(e);
    rec.error = rec.manifestError;
    return rec;
  }
  if (!m || typeof m !== 'object' || !Array.isArray(m.files)) {
    rec.manifestState = 'invalid';
    rec.manifestError = 'MANIFEST.json 结构不识别（缺少 files[]，可能不是 beacon-export 产物）';
    rec.error = rec.manifestError;
    return rec;
  }
  rec.manifestState = 'ok';
  rec.manifestError = null;

  rec.schema = typeof m.schema === 'string' ? m.schema : null;
  rec.manifestVersion = m.version != null ? String(m.version) : null;
  rec.project = m.project && typeof m.project === 'object'
    ? { name: m.project.name ? String(m.project.name) : null, version: m.project.version ? String(m.project.version) : null }
    : null;

  // 导出时间：包名里有 beacon-YYYYMMDD-HHmm 就信包名；没有则退到 MANIFEST.generatedAt，再不行用文件 mtime
  const gIso = typeof m.generatedAt === 'string' ? m.generatedAt : null;
  const gMs = gIso ? Date.parse(gIso) : NaN;
  if (Number.isFinite(gMs)) {
    rec.generatedAt = gIso;
    const gd = new Date(gMs);
    rec.generatedAtLocal = fmtLocal(gd);
    if (st0.source === 'mtime') {
      rec.stamp = gd.getFullYear() + pad2(gd.getMonth() + 1) + pad2(gd.getDate()) + '-' + pad2(gd.getHours()) + pad2(gd.getMinutes());
      rec.dateLocal = gd.getFullYear() + '-' + pad2(gd.getMonth() + 1) + '-' + pad2(gd.getDate());
      rec.timeLocal = pad2(gd.getHours()) + ':' + pad2(gd.getMinutes());
      rec.stampSource = 'manifest';
      rec.exportedAtMs = new Date(gd.getFullYear(), gd.getMonth(), gd.getDate(), gd.getHours(), gd.getMinutes(), 0, 0).getTime();
    }
  }

  rec.fileCount = Number.isFinite(m.fileCount) ? m.fileCount : m.files.length;
  rec.entryCountDeclared = Number.isFinite(m.entryCount) ? m.entryCount : null;
  let total = Number.isFinite(m.totalBytes) ? m.totalBytes : null;
  if (total == null) {
    let s = 0;
    for (const f of m.files) if (f && Number.isFinite(f.bytes)) s += f.bytes;
    total = s;
  }
  rec.totalBytes = total;
  rec.totalMB = Number((total / 1048576).toFixed(2));

  // 占位符：优先 MANIFEST.placeholderSummary，缺了就从 placeholders[] 聚合；两者都没有记 null（未记录）
  const byToken = {};
  const hasSummary = m.placeholderSummary && typeof m.placeholderSummary === 'object' && !Array.isArray(m.placeholderSummary);
  if (hasSummary) {
    for (const [k, v] of Object.entries(m.placeholderSummary)) if (Number.isFinite(v)) byToken[k] = v;
  }
  const phArr = Array.isArray(m.placeholders) ? m.placeholders : null;
  if (!hasSummary && phArr) {
    for (const p of phArr) {
      if (p && p.counts && typeof p.counts === 'object') {
        for (const [k, v] of Object.entries(p.counts)) if (Number.isFinite(v)) byToken[k] = (byToken[k] || 0) + v;
      }
    }
  }
  const phRecorded = hasSummary || !!phArr;
  rec.placeholders = {
    total: phRecorded ? Object.values(byToken).reduce((a, b) => a + b, 0) : null,
    files: phArr ? phArr.length : null,
    byToken
  };
  return rec;
}

/* ------------------------------------------------------------------ 校验最新包（包内自洽 + 与当前工作区比对） */
function isSafeRel(rel) {
  if (!rel || typeof rel !== 'string') return false;
  if (rel.startsWith('/') || /^[A-Za-z]:/.test(rel)) return false;
  if (rel.includes('\\')) return false;
  const segs = rel.split('/');
  if (segs.some((s) => s === '' || s === '..')) return false;
  return true;
}

function validateLatest({ root, beaconDir, rec }) {
  const abs = path.join(beaconDir, rec.name);
  let buf, zip, mEntry, manifest;
  try {
    buf = fs.readFileSync(abs);
    zip = readZipDirectory(buf);
    mEntry = findManifestEntry(zip);
    if (!mEntry) throw new Error('重新读取时找不到 MANIFEST.json（包在扫描期间被改动？）');
    manifest = JSON.parse(entryData(buf, mEntry).toString('utf8'));
    if (!manifest || !Array.isArray(manifest.files)) throw new Error('MANIFEST.json 缺少 files[]');
  } catch (e) {
    rec.validationError = '校验阶段重新读取失败：' + msg(e);
    return;
  }

  const genMs = Date.parse(manifest.generatedAt || '');
  const exportedMs = Number.isFinite(genMs) ? genMs : rec.exportedAtMs;

  const byPath = new Map();
  for (const f of manifest.files) if (f && typeof f.path === 'string') byPath.set(normKey(f.path), f);

  const integrity = {
    entriesChecked: 0,
    okEntries: 0,
    hashMatch: 0,
    hashMismatch: [],
    bytesMismatch: [],
    shaMissingInManifest: [],
    unlistedInManifest: [],
    missingInZip: [],
    failedEntries: [],
    countMismatch: [],
    declaredFileCount: Number.isFinite(manifest.fileCount) ? manifest.fileCount : null,
    manifestFilesLen: manifest.files.length,
    declaredEntryCount: Number.isFinite(manifest.entryCount) ? manifest.entryCount : null,
    actualEntryCount: zip.entries.length,
    ok: false,
    problemCount: 0
  };

  const actual = new Map(); // path -> { sha256, bytes }
  for (const e of zip.entries) {
    if (e === mEntry) continue;
    const n = normEntryName(e.name);
    if (!n || n.endsWith('/')) continue; // 目录条目不算文件
    integrity.entriesChecked++;
    let data;
    try {
      data = entryData(buf, e);
    } catch (err) {
      integrity.failedEntries.push({ path: n, error: msg(err) });
      continue;
    }
    integrity.okEntries++;
    const sha = sha256Buf(data);
    actual.set(n, { sha256: sha, bytes: data.length });
    const mf = byPath.get(n);
    if (!mf) { integrity.unlistedInManifest.push(n); continue; }
    if (typeof mf.sha256 === 'string' && mf.sha256) {
      if (mf.sha256 !== sha) integrity.hashMismatch.push({ path: n, manifest: mf.sha256.slice(0, 16), actual: sha.slice(0, 16) });
      else integrity.hashMatch++;
    } else {
      integrity.shaMissingInManifest.push(n);
    }
    if (Number.isFinite(mf.bytes) && mf.bytes !== data.length) {
      integrity.bytesMismatch.push({ path: n, manifest: mf.bytes, actual: data.length });
    }
  }

  for (const key of byPath.keys()) {
    if (!actual.has(key)) integrity.missingInZip.push(key);
  }

  if (integrity.declaredFileCount != null && integrity.declaredFileCount !== integrity.manifestFilesLen) {
    integrity.countMismatch.push('MANIFEST.fileCount=' + integrity.declaredFileCount + ' 与 files.length=' + integrity.manifestFilesLen + ' 不一致');
  }
  if (integrity.declaredFileCount != null && integrity.declaredFileCount !== integrity.entriesChecked) {
    integrity.countMismatch.push('MANIFEST.fileCount=' + integrity.declaredFileCount + ' 与 zip 内实际文件条目=' + integrity.entriesChecked + ' 不一致');
  }
  if (integrity.declaredEntryCount != null && integrity.declaredEntryCount !== integrity.actualEntryCount) {
    integrity.countMismatch.push('MANIFEST.entryCount=' + integrity.declaredEntryCount + ' 与 zip 实际条目数=' + integrity.actualEntryCount + ' 不一致');
  }
  integrity.problemCount = integrity.hashMismatch.length + integrity.bytesMismatch.length + integrity.shaMissingInManifest.length +
    integrity.unlistedInManifest.length + integrity.missingInZip.length + integrity.failedEntries.length + integrity.countMismatch.length;
  integrity.ok = integrity.problemCount === 0;

  /* ---- 与当前工作区比对：只比对「包内已有且工作区也有」的同名文件 ---- */
  const cmp = {
    total: manifest.files.length,
    agree: 0,
    stale: 0,
    pkgOnly: 0,
    derived: 0,
    unreadable: 0,
    unsafe: 0,
    unknown: 0,
    staleWorkspaceNewer: 0,
    staleWorkspaceOlder: 0,
    staleFiles: [],
    pkgOnlyFiles: [],
    unreadableFiles: [],
    unsafeFiles: [],
    basis: '只比对「包内已有且当前工作区也有」的同名文件（按内容 sha256）；导出后工作区新增的文件不在比对范围'
  };

  for (const f of manifest.files) {
    if (!f || typeof f.path !== 'string') { cmp.unknown++; continue; }
    const relRaw = toPosix(f.path);
    const rel = normKey(relRaw);
    if (!isSafeRel(rel)) { cmp.unsafe++; cmp.unsafeFiles.push(relRaw); continue; }
    const a = actual.get(rel);
    const pkgSha = a ? a.sha256 : (typeof f.sha256 === 'string' && f.sha256 ? f.sha256 : null);
    if (!pkgSha) { cmp.unknown++; continue; }
    const absW = path.join(root, ...rel.split('/'));
    let stW = null;
    try { stW = fs.statSync(absW); } catch { stW = null; }
    if (!stW || !stW.isFile()) {
      if (f.derivedFrom || f.derived) cmp.derived++;
      else { cmp.pkgOnly++; cmp.pkgOnlyFiles.push(rel); }
      continue;
    }
    if (stW.size > MAX_WORKSPACE_FILE_BYTES) {
      cmp.unreadable++;
      cmp.unreadableFiles.push({ path: rel, error: '工作区文件过大（' + stW.size + ' 字节）未比对' });
      continue;
    }
    let wsSha;
    try { wsSha = sha256Buf(fs.readFileSync(absW)); } catch (err) {
      cmp.unreadable++;
      cmp.unreadableFiles.push({ path: rel, error: msg(err) });
      continue;
    }
    if (wsSha === pkgSha) { cmp.agree++; continue; }
    cmp.stale++;
    const newer = stW.mtimeMs > exportedMs;
    if (newer) cmp.staleWorkspaceNewer++; else cmp.staleWorkspaceOlder++;
    cmp.staleFiles.push({ path: rel, workspaceNewer: newer, workspaceMtime: new Date(stW.mtimeMs).toISOString() });
  }
  cmp.staleFiles.sort((x, y) => (x.path < y.path ? -1 : x.path > y.path ? 1 : 0));
  cmp.pkgOnlyFiles.sort();

  rec.integrity = integrity;
  rec.compare = cmp;
  rec.lagging = cmp.stale > 0;
  rec.validationError = null;
}

/* ------------------------------------------------------------------ 状态与结论文案 */
function problemCountOf(rec) {
  if (rec && rec.integrity && Number.isFinite(rec.integrity.problemCount)) return rec.integrity.problemCount;
  return 0;
}

function statusText(rec, isLatest) {
  if (!isLatest) return '历史包（未逐文件比对）';
  if (rec.manifestState !== 'ok') return '最新 · 不可用：' + (rec.manifestError || rec.error || '原因未知');
  if (rec.validationError) return '最新 · 不可用：' + rec.validationError;
  const c = rec.compare;
  if (!c) return '最新 · 未校验';
  let s = rec.lagging
    ? '最新 · 落后于当前源码（已过期 ' + c.stale + ' 个文件）'
    : '最新 · 与当前源码一致（比对 ' + c.agree + ' 个文件）';
  const bad = problemCountOf(rec);
  if (bad > 0) s += '；包内自洽异常 ' + bad + ' 处';
  return s;
}

function conclusionOf(rec, isLatest) {
  if (!isLatest) return '历史包（只登记，不参与逐文件校验）';
  if (rec.manifestState !== 'ok') return '最新包不可用：' + (rec.manifestError || rec.error || '原因未知');
  if (rec.validationError) return '最新包不可用：' + rec.validationError;
  const c = rec.compare;
  const bits = [];
  if (rec.lagging) bits.push('最新包落后于当前源码：已过期 ' + c.stale + ' 个文件（工作区在导出后更新过，建议重跑 node tools/beacon-export.mjs 导出新包）');
  else bits.push('最新包与当前源码一致：比对 ' + c.agree + ' 个文件无差异');
  if (c.pkgOnly > 0) bits.push('另有 ' + c.pkgOnly + ' 个文件仅包内有（工作区已不存在该路径）');
  if (problemCountOf(rec) > 0) bits.push('包内自洽异常 ' + problemCountOf(rec) + ' 处（见 --json 的 latest.integrity）');
  return bits.join('；');
}

/* ------------------------------------------------------------------ 台账文档 docs/BEACON-INDEX.md */
function buildDoc({ root, now, records, latest, pruneCandidates, beaconDirLabel }) {
  const L = [];
  const tz = tzLabel(now);
  const tzn = tzName();
  const refresh = fmtLocal(now) + '（' + (tzn ? tzn + '，' : '') + tz + '）';
  const disp = records.slice().reverse(); // 导出时间倒序，最新包在最上
  const hasFile = (rel) => { try { return fs.existsSync(path.join(root, ...rel.split('/'))); } catch { return false; } };
  const cell = (s) => String(s == null ? '' : s).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
  const listNames = (arr, max) => {
    const head = arr.slice(0, max).map((x) => '`' + (typeof x === 'string' ? x : x.path) + '`').join('、');
    return head + (arr.length > max ? ' 等 ' + arr.length + ' 个' : '');
  };

  L.push('# 灯塔包索引与版本台账（BEACON-INDEX）');
  L.push('');
  L.push('> 本文件由 `node ' + TOOL + ' --write` 生成，请勿手改表格；要改口径请改脚本后重跑。');
  L.push('> 最近刷新：' + refresh + '　｜　扫描目录：`' + beaconDirLabel + '/`　｜　登记包数：' + records.length + '（按导出时间倒序，最新包在最上）');
  L.push('');
  L.push('## 1. 包列表');
  L.push('');
  L.push('| 日期 | 包名 | 大小 | 文件数 | 状态 |');
  L.push('|---|---|---|---|---|');
  for (const r of disp) {
    const sizeCell = r.zipBytes != null ? Number(r.zipMB).toFixed(2) + ' MB（' + fmtInt(r.zipBytes) + ' 字节）' : '—';
    const entries = r.zipEntries != null ? r.zipEntries : '?';
    const countCell = r.manifestState === 'ok' ? r.fileCount + '（条目 ' + entries + '）' : '—（条目 ' + entries + '）';
    L.push('| ' + r.dateLocal + ' | `' + cell(r.file) + '` | ' + sizeCell + ' | ' + countCell + ' | ' + cell(statusText(r, r === latest)) + ' |');
  }
  L.push('');
  L.push('- **日期**：取自包名 `beacon-YYYYMMDD-HHmm.zip` 的导出时刻（本机时区 ' + tz + '）；包名不规范时退回 `MANIFEST.generatedAt` 或文件修改时间。');
  L.push('- **大小**：zip 文件本身字节数（不是解压后的载荷体积）。**文件数**：`MANIFEST.json` 的 `fileCount`（载荷文件数），括号内为 zip 实际条目数（正常 = fileCount + 1 个 `MANIFEST.json`）；包不可读时记 `—`。');
  L.push('- **状态**：`最新 · 与当前源码一致（比对 N 个文件）` / `最新 · 落后于当前源码（已过期 N 个文件）` / `历史包（未逐文件比对）` / `最新 · 不可用：原因`。只有导出时间最新的那一包参与 §2 的逐文件校验。');
  L.push('');
  L.push('## 2. 最新包校验摘要');
  L.push('');
  if (latest.manifestState !== 'ok' || latest.validationError) {
    L.push('- 最新包 `' + latest.file + '` **不可用**：' + cell(latest.validationError || latest.manifestError || latest.error || '原因未知') + '。');
    L.push('- 在重新导出之前，本页只能登记它的存在与大小；请运行 `node tools/beacon-export.mjs` 重新导出后再 `--write` 刷新本页。');
    L.push('- 退出码为 1（没有可用的最新灯塔包），不会给出「是否落后」的结论。');
  } else {
    const i = latest.integrity;
    const c = latest.compare;
    const ph = latest.placeholders;
    const stampFrom = latest.stampSource === 'name' ? '包名' : latest.stampSource === 'manifest' ? 'MANIFEST.generatedAt' : '文件修改时间';
    L.push('| 项 | 值 |');
    L.push('|---|---|');
    L.push('| 包名 | `' + cell(latest.file) + '` |');
    L.push('| 导出时间 | ' + latest.dateLocal + ' ' + latest.timeLocal + '（取自' + stampFrom + '）｜`MANIFEST.generatedAt` = `' + (latest.generatedAt || '—') + '`（本机时间 ' + (latest.generatedAtLocal || '—') + '） |');
    L.push('| zip 大小 | ' + Number(latest.zipMB).toFixed(2) + ' MB（' + fmtInt(latest.zipBytes) + ' 字节） |');
    L.push('| zip sha256（前 16 位） | `' + latest.zipSha16 + '`（全量在 `--json` 的 `packages[].zipSha256`，也可用 `sha256sum <包>` 或 `certutil -hashfile <包> SHA256` 复算） |');
    L.push('| 包内条目 | 条目 ' + latest.zipEntries + ' 个（载荷 ' + latest.fileCount + ' + `MANIFEST.json`）｜含 `RESTORE.txt`：' + (latest.hasRestoreTxt ? '有' : '无') + '｜含 `MANIFEST.json`：' + (latest.hasManifestJson ? '有' : '无') + ' |');
    L.push('| 载荷总字节（解压后） | ' + fmtInt(latest.totalBytes) + ' 字节（' + Number(latest.totalMB).toFixed(2) + ' MB，不含 `MANIFEST.json`） |');
    let phText;
    if (ph.total == null) phText = 'MANIFEST 未记录占位符信息';
    else if (ph.total === 0) phText = '0 处（无待人工替换的占位符）';
    else {
      const tokens = Object.entries(ph.byToken).filter(([, v]) => v > 0).map(([k, v]) => '`' + k + '`×' + v).join('、') || '（无分项）';
      phText = ph.total + ' 处' + (ph.files != null ? ' / ' + ph.files + ' 个文件' : '') + '：' + tokens;
    }
    L.push('| 占位符（待人工替换） | ' + phText + ' |');
    L.push('| 包内自洽（zip 实际内容 vs MANIFEST 记录） | ' + (i.ok ? '通过' : '**异常 ' + i.problemCount + ' 处**') + '：内容 sha256 一致 ' + i.hashMatch + '/' + i.entriesChecked + '；解压+CRC32 通过 ' + i.okEntries + '/' + i.entriesChecked + '；zip 有但未登记 ' + i.unlistedInManifest.length + '；登记但 zip 缺失 ' + i.missingInZip.length + '；解压/CRC 失败 ' + i.failedEntries.length + '；计数不符 ' + i.countMismatch.length + ' |');
    L.push('| 与当前工作区比对 | 一致 ' + c.agree + ' · 已过期 ' + c.stale + ' · 仅包内有 ' + c.pkgOnly + ' · 包内派生 ' + c.derived + (c.unreadable ? ' · 工作区不可读 ' + c.unreadable : '') + (c.unsafe ? ' · 路径不安全 ' + c.unsafe : '') + (c.unknown ? ' · 无法判定 ' + c.unknown : '') + '（合计 ' + c.total + '） |');
    L.push('| 结论 | ' + cell(conclusionOf(latest, true)) + ' |');
    L.push('');
    L.push('- **比对口径**：' + c.basis + '。要判断「包是否落后」，看「已过期」是否大于 0。');
    L.push('- **仅包内有**：MANIFEST 登记、但当前工作区已不存在该路径的文件（导出后被删除或改名）。**包内派生**：导出时由脚本生成、工作区本就没有对应文件的条目（如 `RESTORE.txt`、`ledger-sample.json`）。');
    if (c.staleFiles.length) {
      L.push('- **已过期明细**（前 12 个，按路径排序；全量见 `--json` 的 `latest.compare.staleFiles`）：' + listNames(c.staleFiles.map((x) => x.path + (x.workspaceNewer ? '' : '（工作区 mtime 未晚于导出时间）')), 12) + '。');
    }
    if (c.pkgOnlyFiles.length) {
      L.push('- **仅包内有明细**：' + listNames(c.pkgOnlyFiles, 12) + '。');
    }
    if (c.unreadableFiles.length) {
      L.push('- **工作区不可读（未比对）**：' + c.unreadableFiles.slice(0, 8).map((x) => '`' + x.path + '`（' + cell(x.error) + '）').join('、') + (c.unreadableFiles.length > 8 ? ' 等 ' + c.unreadableFiles.length + ' 个' : '') + '。');
    }
    if (c.unsafeFiles.length) {
      L.push('- **路径不安全（已跳过，疑似含 `..` 或指向仓库之外）**：' + listNames(c.unsafeFiles, 8) + '。');
    }
    if (!i.ok) {
      const d = [];
      if (i.hashMismatch.length) d.push('sha256 与 MANIFEST 不一致：' + listNames(i.hashMismatch, 8));
      if (i.bytesMismatch.length) d.push('字节数与 MANIFEST 不一致：' + listNames(i.bytesMismatch, 8));
      if (i.shaMissingInManifest.length) d.push('MANIFEST 条目缺 sha256：' + listNames(i.shaMissingInManifest, 8));
      if (i.unlistedInManifest.length) d.push('zip 有但 MANIFEST 未登记：' + listNames(i.unlistedInManifest, 8));
      if (i.missingInZip.length) d.push('MANIFEST 登记但 zip 缺失：' + listNames(i.missingInZip, 8));
      if (i.failedEntries.length) d.push('解压/CRC 失败：' + i.failedEntries.slice(0, 8).map((x) => '`' + x.path + '`（' + cell(x.error) + '）').join('、'));
      if (i.countMismatch.length) d.push('计数不符：' + i.countMismatch.map(cell).join('；'));
      L.push('- **包内自洽异常明细**：' + d.join('；') + '。自洽异常说明包本身需重导或已损坏，与「工作区是否更新过」是两回事。');
    }
  }
  L.push('');
  L.push('## 3. 如何使用');
  L.push('');
  const exRestore = hasFile('docs/RESTORE.md');
  const exBackup = hasFile('docs/BACKUP.md');
  const exAudit = hasFile('tools/beacon-audit.mjs');
  const exRestoreTool = hasFile('tools/beacon-restore.mjs');
  const exOffline = hasFile('docs/RESTORE-OFFLINE.md');
  L.push('- 恢复见 `docs/RESTORE.md`' + (exRestore ? '（已存在）' : '（当前仓库未见该文件）') + (exOffline ? '；断网 / 无 Node 的离线恢复见 `docs/RESTORE-OFFLINE.md`' : '') + '：解压到空目录 → 按 `RESTORE.txt` 校验 → `npm ci` → `node tools/qa.mjs` → `node tools/pack-dist.mjs` → 部署。');
  L.push('- 演练见 `docs/BACKUP.md`' + (exBackup ? '（已存在）' : '（当前仓库未见该文件，待建；建好后本行会自动标注为已存在）') + '。');
  const hintBits = [];
  if (exAudit) hintBits.push('`node tools/beacon-audit.mjs`（审计最新包）');
  if (exRestoreTool) hintBits.push('`node tools/beacon-restore.mjs --dry-run`（不落盘演练）');
  L.push('- 校验见 `tools/beacon-audit.mjs`' + (exAudit ? '（已存在）' : '（当前仓库未见，待建）') + ' / `tools/beacon-restore.mjs`' + (exRestoreTool ? '（已存在）' : '（当前仓库未见，待建）') + (hintBits.length ? '；可用：' + hintBits.join('、') : '') + '；本页的 zip sha256 与逐文件比对由 `' + TOOL + '` 现算（zip 用流式 sha256；包内条目解压后逐个 sha256 并核 CRC32）。');
  L.push('- 导出新包：`node tools/beacon-export.mjs`（产物 `beacon/beacon-<YYYYMMDD-HHmm>.zip`；`beacon/` 已在 `.gitignore`，需要人另存到离线介质 / 网盘 / 私有 Release）。');
  L.push('- 刷新本页：`node tools/beacon-index.mjs --write`（不加只打印、不写文件；`--json` 机读；`--prune-candidate` 只列清理候选，不删任何包）。');
  L.push('- 边界：灯塔包不含私钥（`.workbuddy/media/keys/`、`*.pem`、`*.key`、`.env*`）、真实账本（只带脱敏的 `ledger-sample.json`）、`copyright/`、`node_modules/`、`.git/`；私钥与真实账本由人单独离线保管（见 `docs/RESTORE.md` §3.1）。包内是「数字员工档案与自动化」，运行仍需外部触发器 + 外部算力 + 模型 API key；模型相关步骤没有 key 时自动跳过，纯脚本部分照跑。');
  L.push('- 最近刷新：' + refresh);
  L.push('');
  L.push('## 4. 清理候选（超过 ' + PRUNE_DAYS + ' 天且非最新；只列不删）');
  L.push('');
  if (!pruneCandidates.length) {
    L.push('本次无符合条件的旧包（没有「导出超过 ' + PRUNE_DAYS + ' 天且非最新」的包）。');
  } else {
    for (const p of pruneCandidates) {
      L.push('- `' + p.file + '`（导出于 ' + p.dateLocal + '，约 ' + p.ageDays + ' 天前，' + Number(p.zipMB).toFixed(2) + ' MB）');
    }
    L.push('');
    L.push('> `' + TOOL + '` 只列不删。删除前请确认：该包已在别处留有副本，且不是唯一的恢复来源；删除动作由人执行（不要只看天数就删）。');
  }
  L.push('');
  return L.join('\n');
}

/* ------------------------------------------------------------------ CLI */
function usage() {
  return [
    '灯塔包索引与版本台账（只读扫描 beacon/，可选写 ' + DOC_REL + '）',
    '用法：node ' + TOOL + ' [选项]',
    '  --write            写/刷新 ' + DOC_REL + '（不加则只打印，不写任何文件）',
    '  --json             以 JSON 输出到 stdout（可与 --write 同用）',
    '  --prune-candidate  列出「超过 ' + PRUNE_DAYS + ' 天且非最新」的旧包作清理候选（只列不删）',
    '  --dir <目录>       灯塔包目录（默认 <项目根>/beacon）',
    '  --root <目录>      项目根（默认本脚本所在仓库；测试时可指向临时目录）',
    '  -h, --help         显示本帮助',
    '退出码：0 正常；1 没有可用灯塔包（无 beacon-*.zip，或最新包不可读 / 缺 MANIFEST）或参数 / 运行错误；2 最新包落后于当前源码（仅提示，不判失败；--write 仍会写台账）'
  ].join('\n');
}

function parseArgs(argv) {
  const o = { write: false, json: false, prune: false, dir: null, root: null, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') { o.help = true; continue; }
    if (a === '--write') { o.write = true; continue; }
    if (a === '--json') { o.json = true; continue; }
    if (a === '--prune-candidate' || a === '--prune') { o.prune = true; continue; }
    if (a === '--dir' || a === '--root') {
      const v = argv[++i];
      if (!v || v.startsWith('--')) throw new Error(a + ' 需要一个目录参数');
      if (a === '--dir') o.dir = v; else o.root = v;
      continue;
    }
    if (a.startsWith('--dir=')) { o.dir = a.slice(6); if (!o.dir) throw new Error('--dir= 后面需要目录'); continue; }
    if (a.startsWith('--root=')) { o.root = a.slice(7); if (!o.root) throw new Error('--root= 后面需要目录'); continue; }
    throw new Error('未知参数：' + a + '（用 --help 查看用法）');
  }
  return o;
}

/* ------------------------------------------------------------------ 文本输出 */
function printText(res, opts) {
  const P = '[beacon-index] ';
  const out = [];
  const push = (s) => out.push(P + s);
  const tz = '（' + (res.timezone.name ? res.timezone.name + '，' : '') + res.timezone.label + '）';

  push('灯塔包索引与版本台账 · ' + res.generatedAtLocal + tz);
  push('扫描目录：' + res.beaconDir + '/（匹配 beacon-*.zip 的包 ' + res.packageCount + ' 个）');
  push('');

  if (!res.packageCount) {
    push('未找到任何灯塔包：' + (res.message || '目录不存在或没有 beacon-*.zip'));
    push('先导出：node tools/beacon-export.mjs（产物写到 beacon/）；本工具不创建、不删除任何包。');
    push('退出码：1');
    for (const l of out) console.log(l);
    return;
  }

  push('包列表（按导出时间倒序，最新包在最上）：');
  res.packages.forEach((r, idx) => {
    push('  ' + (idx + 1) + '. ' + r.file + '  [导出 ' + r.dateLocal + ' ' + r.timeLocal + ']');
    const size = r.zipBytes != null ? Number(r.zipMB).toFixed(2) + ' MB（' + fmtInt(r.zipBytes) + ' 字节）' : '大小未知';
    push('     大小：' + size + '｜条目：' + (r.zipEntries != null ? r.zipEntries : '?') + '｜载荷文件：' + (r.manifestState === 'ok' ? r.fileCount : '—') +
      '｜载荷总字节：' + (r.totalBytes != null ? fmtInt(r.totalBytes) + '（' + Number(r.totalMB).toFixed(2) + ' MB，解压后）' : '—'));
    push('     zip sha256：' + (r.zipSha256 || '—') + (r.zipSha256 ? '（前 16 位 ' + r.zipSha16 + '）' : ''));
    if (r.manifestState === 'ok') {
      const ph = r.placeholders;
      const tokens = Object.entries(ph.byToken).filter(([, v]) => v > 0).map(([k, v]) => k + '×' + v).join(' / ');
      const phText = ph.total == null ? 'MANIFEST 未记录' : (ph.total + ' 处' + (ph.files != null ? ' / ' + ph.files + ' 个文件' : '') + (tokens ? '（' + tokens + '）' : ''));
      push('     RESTORE.txt：' + (r.hasRestoreTxt ? '有' : '无') + '｜MANIFEST.json：有' + '｜占位符：' + phText +
        (r.generatedAt ? '｜generatedAt：' + r.generatedAt : ''));
    } else {
      push('     MANIFEST.json：' + (r.hasManifestJson ? '有但不可用' : '无') + '｜原因：' + (r.manifestError || r.error || '未知'));
    }
    push('     状态：' + r.status);
  });
  push('');

  const latest = res.latest;
  if (latest && latest.manifestState === 'ok' && !latest.validationError) {
    const i = latest.integrity;
    const c = latest.compare;
    push('最新包校验：' + latest.file);
    if (i.ok) {
      push('  包内自洽：通过（' + i.entriesChecked + ' 个条目：内容 sha256 与 MANIFEST 一致 ' + i.hashMatch + '，解压+CRC32 通过 ' + i.okEntries + '；无未登记、无缺失、计数相符）');
    } else {
      push('  包内自洽：异常 ' + i.problemCount + ' 处（sha256 不一致 ' + i.hashMismatch.length + ' / 字节数不符 ' + i.bytesMismatch.length +
        ' / 缺 sha256 ' + i.shaMissingInManifest.length + ' / 未登记 ' + i.unlistedInManifest.length + ' / 缺失 ' + i.missingInZip.length +
        ' / 解压失败 ' + i.failedEntries.length + ' / 计数不符 ' + i.countMismatch.length + '）——明细见 --json 的 latest.integrity');
      for (const cm of i.countMismatch) push('    · ' + cm);
      for (const x of i.hashMismatch.slice(0, 5)) push('    · sha256 不一致：' + x.path + '（MANIFEST ' + x.manifest + '… / 实际 ' + x.actual + '…）');
      for (const x of i.unlistedInManifest.slice(0, 5)) push('    · 未登记：' + x);
      for (const x of i.missingInZip.slice(0, 5)) push('    · 缺失：' + x);
      for (const x of i.failedEntries.slice(0, 5)) push('    · 解压失败：' + x.path + '（' + x.error + '）');
    }
    push('  与当前工作区比对（只比对包内已有且工作区也有的同名文件）：一致 ' + c.agree + ' · 已过期 ' + c.stale + ' · 仅包内有 ' + c.pkgOnly +
      ' · 包内派生 ' + c.derived + (c.unreadable ? ' · 工作区不可读 ' + c.unreadable : '') + (c.unsafe ? ' · 路径不安全 ' + c.unsafe : '') +
      (c.unknown ? ' · 无法判定 ' + c.unknown : '') + '（合计 ' + c.total + '）');
    if (c.staleFiles.length) {
      const preview = c.staleFiles.slice(0, 20).map((x) => x.path + (x.workspaceNewer ? '' : '（mtime 未晚于导出）'));
      push('  已过期（工作区在导出后更新过，前 ' + Math.min(20, c.staleFiles.length) + ' 个）：' + preview.join('、'));
      if (c.staleFiles.length > 20) push('  其余 ' + (c.staleFiles.length - 20) + ' 个见 --json 的 latest.compare.staleFiles');
    }
    if (c.pkgOnlyFiles.length) push('  仅包内有（工作区已无此路径）：' + c.pkgOnlyFiles.slice(0, 20).join('、') + (c.pkgOnlyFiles.length > 20 ? ' 等 ' + c.pkgOnlyFiles.length + ' 个' : ''));
    if (c.unreadableFiles.length) push('  工作区不可读未比对：' + c.unreadableFiles.slice(0, 10).map((x) => x.path + '（' + x.error + '）').join('、'));
    if (latest.lagging) {
      push('结论：最新包落后于当前源码（已过期 ' + c.stale + ' 个文件）。建议重跑 node tools/beacon-export.mjs 导出新包；本工具不判失败，退出码 2 仅为提示。');
    } else {
      push('结论：最新包与当前源码一致（比对 ' + c.agree + ' 个文件无差异）。');
    }
  } else if (latest) {
    push('最新包校验：' + latest.file + ' 不可用 —— ' + (latest.validationError || latest.manifestError || latest.error || '原因未知'));
    push('结论：最新包不可用，无法给出「是否落后」的结论；请重新运行 node tools/beacon-export.mjs 导出。');
  }
  push('');

  if (opts.prune || res.pruneCandidates.length) {
    if (!res.pruneCandidates.length) {
      push('清理候选（超过 ' + res.pruneThresholdDays + ' 天且非最新，只列不删）：无');
    } else {
      push('清理候选（超过 ' + res.pruneThresholdDays + ' 天且非最新，只列不删）：');
      for (const p of res.pruneCandidates) push('  - ' + p.file + '（导出于 ' + p.dateLocal + '，约 ' + p.ageDays + ' 天前，' + Number(p.zipMB).toFixed(2) + ' MB）');
      push('  本工具不删除任何包；删除前请确认别处已有副本、且不是唯一恢复来源，由人执行。');
    }
  }

  if (res.doc.wrote) push('已写台账：' + res.doc.path + '（' + fmtInt(res.doc.bytes) + ' 字节）');
  else if (res.doc.note) push('台账：未写（' + res.doc.note + '）');
  else push('台账：未写（默认只打印；加 --write 刷新 ' + res.doc.path + '）');

  push('退出码：' + res.exitCode + (res.exitReason === 'latest-lagging' ? '（仅提示：最新包落后）' : res.exitReason === 'ok' ? '（正常）' : '（' + res.exitReason + '）'));
  for (const l of out) console.log(l);
}

/* ------------------------------------------------------------------ 主流程 */
async function main() {
  let opts;
  try { opts = parseArgs(process.argv.slice(2)); } catch (e) {
    console.error('[beacon-index] 失败：' + msg(e));
    console.error(usage());
    return 1;
  }
  if (opts.help) { console.log(usage()); return 0; }

  const now = new Date();
  const root = path.resolve(process.cwd(), opts.root || SCRIPT_ROOT);
  const beaconDir = opts.dir ? path.resolve(process.cwd(), opts.dir) : path.join(root, 'beacon');
  const beaconDirLabel = relLabel(root, beaconDir);
  const docAbs = path.join(root, 'docs', 'BEACON-INDEX.md');
  const docLabel = relLabel(root, docAbs);

  const baseRes = {
    tool: TOOL,
    schema: INDEX_SCHEMA,
    generatedAt: now.toISOString(),
    generatedAtLocal: fmtLocal(now),
    timezone: { name: tzName(), label: tzLabel(now) },
    pruneThresholdDays: PRUNE_DAYS,
    beaconDir: beaconDirLabel,
    packageCount: 0,
    packages: [],
    latest: null,
    pruneCandidates: [],
    doc: { path: docLabel, wrote: false, bytes: null, note: null },
    exitCode: 0,
    exitReason: 'ok',
    message: null
  };

  /* 1) 扫描目录 */
  let items = [];
  let scanErr = null;
  let dirStat = null;
  try { dirStat = fs.statSync(beaconDir); } catch { dirStat = null; }
  if (!dirStat || !dirStat.isDirectory()) {
    scanErr = '目录不存在：' + beaconDirLabel + '/';
  } else {
    let list;
    try { list = fs.readdirSync(beaconDir, { withFileTypes: true }); } catch (e) { list = null; scanErr = '目录不可读：' + msg(e); }
    if (list) {
      for (const d of list) {
        if (!d.isFile() || !ZIP_NAME_RE.test(d.name)) continue;
        let st;
        try { st = fs.statSync(path.join(beaconDir, d.name)); } catch { continue; }
        items.push({ name: d.name, size: st.size, mtimeMs: st.mtimeMs });
      }
    }
  }

  /* 2) 无包：不写台账（避免误清既有内容），退出码 1 */
  if (!items.length) {
    baseRes.message = scanErr || '目录下没有匹配 beacon-*.zip 的文件';
    baseRes.exitCode = 1;
    baseRes.exitReason = 'no-packages';
    baseRes.doc.note = opts.write ? '没有可用灯塔包，不写台账（避免误清既有内容）' : null;
    if (opts.json) process.stdout.write(JSON.stringify(baseRes, null, 2) + '\n');
    else printText(baseRes, opts);
    return 1;
  }

  /* 3) 逐个扫描（只读）；按导出时间升序，最后一包为最新 */
  const records = [];
  for (const it of items) {
    let rec;
    try { rec = await scanPackage({ root, beaconDir, item: it }); } catch (e) {
      rec = {
        name: it.name, file: relLabel(root, path.join(beaconDir, it.name)), stamp: null, dateLocal: '—', timeLocal: '—', stampSource: 'mtime',
        exportedAtMs: it.mtimeMs, mtimeMs: Math.round(it.mtimeMs), zipBytes: it.size, zipMB: Number((it.size / 1048576).toFixed(2)),
        zipSha256: null, zipSha16: null, zipEntries: null, manifestState: 'unreadable', manifestError: '扫描异常：' + msg(e), error: '扫描异常：' + msg(e),
        generatedAt: null, generatedAtLocal: null, schema: null, manifestVersion: null, project: null, fileCount: null, entryCountDeclared: null,
        totalBytes: null, totalMB: null, hasManifestJson: false, hasRestoreTxt: false, placeholders: { total: null, files: null, byToken: {} },
        integrity: null, compare: null, validationError: null, lagging: null, status: null, role: 'history'
      };
    }
    records.push(rec);
  }
  records.sort((a, b) => (a.exportedAtMs - b.exportedAtMs) || (a.mtimeMs - b.mtimeMs) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const latest = records[records.length - 1];
  latest.role = 'latest';

  /* 4) 校验最新包 */
  let exitCode = 0;
  let exitReason = 'ok';
  if (latest.manifestState === 'ok') {
    validateLatest({ root, beaconDir, rec: latest });
    if (latest.validationError) { exitCode = 1; exitReason = 'latest-unreadable'; }
    else if (latest.lagging) { exitCode = 2; exitReason = 'latest-lagging'; }
  } else {
    exitCode = 1;
    exitReason = 'latest-unreadable';
  }

  for (const r of records) {
    r.status = statusText(r, r === latest);
    if (r !== latest) { r.lagging = null; }
  }

  /* 5) 清理候选：导出超过 90 天且非最新（只列不删） */
  const nowMs = now.getTime();
  const pruneCandidates = records
    .filter((r) => r !== latest && (nowMs - r.exportedAtMs) > PRUNE_DAYS * DAY_MS)
    .map((r) => ({ file: r.file, name: r.name, dateLocal: r.dateLocal, ageDays: Math.floor((nowMs - r.exportedAtMs) / DAY_MS), zipMB: r.zipMB }))
    .sort((a, b) => a.ageDays - b.ageDays ? b.ageDays - a.ageDays : (a.name < b.name ? -1 : 1));

  const res = baseRes;
  res.packageCount = records.length;
  res.packages = records.slice().reverse(); // 最新在最上
  res.latest = latest;
  res.pruneCandidates = pruneCandidates;
  res.exitCode = exitCode;
  res.exitReason = exitReason;

  /* 6) 可选写台账 */
  if (opts.write) {
    let markdown;
    try {
      markdown = buildDoc({ root, now, records, latest, pruneCandidates, beaconDirLabel });
    } catch (e) {
      res.doc.note = '生成台账内容失败：' + msg(e);
      res.exitCode = 1;
      res.exitReason = 'doc-build-failed';
    }
    if (markdown != null) {
      try {
        fs.mkdirSync(path.dirname(docAbs), { recursive: true });
        fs.writeFileSync(docAbs, markdown, 'utf8');
        res.doc.wrote = true;
        res.doc.bytes = Buffer.byteLength(markdown, 'utf8');
        res.doc.note = null;
      } catch (e) {
        res.doc.note = '写入 ' + docLabel + ' 失败：' + msg(e);
        res.exitCode = 1;
        res.exitReason = 'doc-write-failed';
      }
    }
  } else {
    res.doc.note = null;
  }

  if (opts.json) process.stdout.write(JSON.stringify(res, null, 2) + '\n');
  else printText(res, opts);
  return res.exitCode;
}

/* 兜底：未捕获异常/拒绝只打印一行原因，不吐栈 */
process.on('uncaughtException', (e) => { console.error('[beacon-index] 失败（未捕获异常）：' + msg(e)); process.exit(1); });
process.on('unhandledRejection', (e) => { console.error('[beacon-index] 失败（未处理拒绝）：' + msg(e)); process.exit(1); });

main().then((code) => { process.exitCode = code; }).catch((e) => {
  console.error('[beacon-index] 失败：' + msg(e));
  process.exitCode = 1;
});

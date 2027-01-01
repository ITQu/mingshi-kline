#!/usr/bin/env node
/* 命势 K-LINE · 解锁码生成 / 验签工具（Node ≥ 18，仅用内置模块）
 *
 * 算法：ECDSA P-256（prime256v1）+ SHA-256，签名格式 IEEE P1363（r||s，64 字节），
 *       与浏览器 WebCrypto `crypto.subtle.verify({name:'ECDSA', hash:'SHA-256'}, ...)` 一致。
 * 码格式：MSK1.<base64url(JSON payload)>.<base64url(signature)>
 *         payload = { v:1, plan, exp(毫秒时间戳), sub(备注，截断 40 字), iat(签发毫秒) }
 *         签名对象 = base64url(payload) 的 ASCII 字节（即 MSK1. 与第二个点之间的那一段）。
 * 密钥位置：.workbuddy/media/keys/license-private.pem / license-public.jwk.json（.workbuddy 已被 .gitignore 忽略）
 *
 * 用法：
 *   node tools/gen-license.mjs --init
 *   node tools/gen-license.mjs --print-jwk
 *   node tools/gen-license.mjs --plan month --days 30 --note "抖音订单123" [--out license.txt]
 *   node tools/gen-license.mjs --verify "MSK1.xxx.yyy"
 *   node tools/gen-license.mjs --init --plan single --days 30 --note test   （初始化后可顺带出一枚码）
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const KEY_DIR = path.join(ROOT, '.workbuddy', 'media', 'keys');
const PRIV_PATH = path.join(KEY_DIR, 'license-private.pem');
const PUB_PATH = path.join(KEY_DIR, 'license-public.jwk.json');

const PREFIX = 'MSK1';
const DAY = 86400000;
const MAX_DAYS = 36500;
/** 套餐：生成码时 --days 省略则用此默认值（比面板展示的“有效期”多留几天缓冲，避免“买了还没用就过期”）。
 *  注：exp = 生成时刻 + days，不是从兑换时刻起算。 */
const PLANS = {
  single: { name: '单条解锁', days: 7 },
  month: { name: '月卡', days: 35 },
  year: { name: '年卡', days: 370 },
  lifetime: { name: '终身卡', days: 36500 },
};
const PLAN_IDS = Object.keys(PLANS);

const ERR_INVALID = '授权码无效或已损坏';
const ERR_EXPIRED = '授权码已过期';
const ERR_VERSION = '此码不适用于当前版本';

/* ---------------- 小工具 ---------------- */
function out(s) { process.stdout.write(String(s) + '\n'); }
function err(s) { process.stderr.write(String(s) + '\n'); }
function die(msg, code) { err('错误：' + msg); process.exit(code === undefined ? 1 : code); }
function rel(p) { return path.relative(ROOT, p).split(path.sep).join('/'); }
function pad(n) { return (n < 10 ? '0' : '') + n; }
function fmtTime(ms) {
  const d = new Date(ms);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
}
function asciiBytes(s) { return Buffer.from(s, 'ascii'); }

function printHelp() {
  out('命势 K-LINE · 解锁码工具（gen-license）');
  out('');
  out('用法：');
  out('  node tools/gen-license.mjs --init');
  out('      生成 ECDSA P-256 密钥对（私钥 -> ' + rel(PRIV_PATH) + '，公钥 -> ' + rel(PUB_PATH) + '）。');
  out('      整站只做一次；私钥已存在时不覆盖，直接复用。会打印可粘贴进 assets/js/video-pay.js 的 PUBLIC_KEY_JWK。');
  out('');
  out('  node tools/gen-license.mjs --print-jwk');
  out('      只打印 PUBLIC_KEY_JWK 字面量（从私钥推导；无私钥时读公钥文件）。');
  out('');
  out('  node tools/gen-license.mjs --plan <single|month|year|lifetime> [--days N] [--note "订单备注"] [--out file]');
  out('      生成一枚解锁码。--days 省略时按套餐默认：single 7 / month 35 / year 370 / lifetime 36500。');
  out('      到期时间 exp = 生成时刻 + days×24h（不是从兑换时刻起算）。');
  out('      --note 建议写「渠道+订单号」，写入 payload.sub（超过 40 字截断）；--out 把码另存为文本文件。');
  out('');
  out('  node tools/gen-license.mjs --verify "<解锁码>"');
  out('      用公钥验签并打印 payload、到期时间、是否过期（发码前自检）。有效未过期退出码 0，否则 1。');
  out('');
  out('  node tools/gen-license.mjs --init --plan single --note test');
  out('      可组合：先初始化（或复用）密钥，再生成码。');
  out('');
  out('退出码：0 成功 / 有效；1 参数错误、验签失败或已过期。');
  out('注意：私钥只保存在本机，绝不外传、不进仓库、不打包；丢失私钥 = 无法再发新码（旧码仍可用至到期），请离线备份。');
}

/* ---------------- 密钥 ---------------- */
function readPrivateKey() {
  if (!fs.existsSync(PRIV_PATH)) return null;
  const pem = fs.readFileSync(PRIV_PATH, 'utf8');
  try {
    return crypto.createPrivateKey(pem);
  } catch (e) {
    die('私钥文件无法解析（' + rel(PRIV_PATH) + '）：' + e.message + '。请从备份恢复，或确认文件未被改动。');
  }
}
function deriveJwk(privKey) {
  const pub = crypto.createPublicKey(privKey);
  const jwk = pub.export({ format: 'jwk' });
  return { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y };
}
function readJwk() {
  const priv = readPrivateKey();
  if (priv) return deriveJwk(priv);
  if (fs.existsSync(PUB_PATH)) {
    try {
      const j = JSON.parse(fs.readFileSync(PUB_PATH, 'utf8'));
      if (j && j.kty === 'EC' && j.crv === 'P-256' && j.x && j.y) return { kty: 'EC', crv: 'P-256', x: j.x, y: j.y };
    } catch (e) { /* fallthrough */ }
    die('公钥文件 ' + rel(PUB_PATH) + ' 无法解析，且本机没有私钥。请重新运行 --init 或从备份恢复密钥目录。');
  }
  die('尚未初始化密钥：请先运行 node tools/gen-license.mjs --init');
}

function jwkLiteral(jwk) {
  return 'var PUBLIC_KEY_JWK = ' + JSON.stringify(jwk) + ';';
}

function cmdInit() {
  fs.mkdirSync(KEY_DIR, { recursive: true });
  let created = false;
  if (fs.existsSync(PRIV_PATH)) {
    out('· 私钥已存在，不覆盖：' + rel(PRIV_PATH) + '（继续复用该密钥对）');
  } else {
    const pair = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const pem = pair.privateKey.export({ type: 'pkcs8', format: 'pem' });
    fs.writeFileSync(PRIV_PATH, pem, { encoding: 'utf8', mode: 0o600 });
    created = true;
    out('✓ 已生成 ECDSA P-256 密钥对（只做这一次即可）');
  }
  const priv = readPrivateKey();
  const jwk = deriveJwk(priv);
  const json = JSON.stringify(jwk);
  let pubState = '已写入';
  if (fs.existsSync(PUB_PATH)) {
    let old = '';
    try { old = fs.readFileSync(PUB_PATH, 'utf8').trim(); } catch (e) { old = ''; }
    if (old === json) pubState = '已存在且与私钥一致，未改动';
    else pubState = '原文件与私钥不一致，已按私钥重新导出';
  }
  fs.writeFileSync(PUB_PATH, json + '\n', 'utf8');
  out('  私钥：' + rel(PRIV_PATH) + (created ? '（新生成）' : '（复用）'));
  out('  公钥：' + rel(PUB_PATH) + '（' + pubState + '）');
  out('');
  out('把下面这一行替换进 assets/js/video-pay.js 顶部的 PUBLIC_KEY_JWK（整行替换；之后 --print-jwk 可随时再打印）：');
  out('');
  out(jwkLiteral(jwk));
  out('');
  out('安全提醒：私钥只在本机 .workbuddy/ 下（已被 .gitignore 忽略，不进仓库、不进 dist）；');
  out('         不要截图/粘贴/上传私钥；请把整个 keys 目录离线备份，换机器后重新粘贴 --print-jwk 的输出。');
}

function cmdPrintJwk() {
  const jwk = readJwk();
  out(jwkLiteral(jwk));
}

/* ---------------- 生成 ---------------- */
function b64url(buf) { return Buffer.from(buf).toString('base64url'); }

function cmdGenerate(planArg, daysArg, noteArg, outFile) {
  if (!planArg) die('缺少 --plan：可选 ' + PLAN_IDS.join(' / ') + '（例如 --plan month --days 30 --note "抖音订单123"）');
  const plan = String(planArg).trim();
  if (!PLANS[plan]) die('未知套餐 --plan "' + planArg + '"：可选 ' + PLAN_IDS.join(' / '));
  let days;
  if (daysArg === undefined || daysArg === null || daysArg === '') {
    days = PLANS[plan].days;
  } else {
    const s = String(daysArg).trim();
    if (!/^-?\d+$/.test(s)) die('--days 需为整数（例如 30、7、36500）；省略则按套餐默认（single 7 / month 35 / year 370 / lifetime 36500）');
    days = parseInt(s, 10);
    if (Math.abs(days) > MAX_DAYS + 1) die('--days 超出范围：绝对值不能超过 ' + MAX_DAYS + ' 天');
  }
  const priv = readPrivateKey();
  if (!priv) die('尚未初始化密钥：请先运行 node tools/gen-license.mjs --init');

  const note = noteArg === undefined || noteArg === null ? '' : String(noteArg);
  const sub = Array.from(note).slice(0, 40).join('');
  const now = Date.now();
  const exp = now + days * DAY;
  const payload = { v: 1, plan: plan, exp: exp, sub: sub, iat: now };
  const payloadSeg = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.sign('sha256', asciiBytes(payloadSeg), { key: priv, dsaEncoding: 'ieee-p1363' });
  if (!sig || sig.length !== 64) die('内部错误：签名长度异常（期望 64 字节 P1363，实得 ' + (sig ? sig.length : 0) + '）');
  const code = PREFIX + '.' + payloadSeg + '.' + b64url(sig);

  // 自检：用私钥推导出的公钥立刻验一遍，确保发给用户的码一定可验
  const pub = crypto.createPublicKey(priv);
  const okSelf = crypto.verify('sha256', asciiBytes(payloadSeg), { key: pub, dsaEncoding: 'ieee-p1363' }, sig);
  if (!okSelf) die('内部错误：生成的签名未通过自检，已中止（请检查 Node 版本 ≥ 18）');

  out('✓ 已生成解锁码');
  out('  套餐：' + plan + '（' + PLANS[plan].name + '）');
  out('  有效天数：' + days + (days <= 0 ? '（≤ 0，生成的是一枚已过期的码，仅供测试）' : ''));
  out('  签发时间：' + fmtTime(now));
  out('  到期时间：' + fmtTime(exp));
  out('  订单备注：' + (sub || '（无）') + (Array.from(note).length > 40 ? '（原备注超过 40 字，已截断）' : ''));
  if (outFile) {
    const target = path.resolve(process.cwd(), outFile);
    try {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, code + '\n', 'utf8');
    } catch (e) {
      die('写入 --out 文件失败：' + target + '（' + e.message + '）');
    }
    out('  已写入：' + target);
  }
  out('');
  out('解锁码（整行复制，发给用户）：');
  out(code);
}

/* ---------------- 验签 ---------------- */
function b64urlDecodeStrict(seg) {
  if (!/^[A-Za-z0-9_-]+$/.test(seg)) return null;
  if (seg.length % 4 === 1) return null;
  try {
    const buf = Buffer.from(seg, 'base64url');
    // 规范化回写校验：拒绝非规范编码（尾部多余位）
    if (buf.toString('base64url') !== seg.replace(/=+$/, '')) return null;
    return buf;
  } catch (e) { return null; }
}

function checkCode(code, pubKey) {
  const s = String(code === undefined || code === null ? '' : code).replace(/[\s\u200b-\u200d\ufeff]+/g, '');
  if (!s) return { ok: false, reason: ERR_INVALID };
  const firstDot = s.indexOf('.');
  const prefix = firstDot > 0 ? s.slice(0, firstDot) : '';
  if (/^MSK\d+$/.test(prefix) && prefix !== PREFIX) return { ok: false, reason: ERR_VERSION };
  const parts = s.split('.');
  if (parts.length !== 3 || parts[0] !== PREFIX) return { ok: false, reason: ERR_INVALID };
  const payloadSeg = parts[1];
  const sigSeg = parts[2];
  const payloadBytes = b64urlDecodeStrict(payloadSeg);
  const sigBytes = b64urlDecodeStrict(sigSeg);
  if (!payloadBytes || !sigBytes) return { ok: false, reason: ERR_INVALID };
  let payload;
  try { payload = JSON.parse(payloadBytes.toString('utf8')); } catch (e) { return { ok: false, reason: ERR_INVALID }; }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return { ok: false, reason: ERR_INVALID };
  if (sigBytes.length !== 64) return { ok: false, reason: ERR_INVALID };
  let sigOk = false;
  try {
    sigOk = crypto.verify('sha256', asciiBytes(payloadSeg), { key: pubKey, dsaEncoding: 'ieee-p1363' }, sigBytes);
  } catch (e) { sigOk = false; }
  if (!sigOk) return { ok: false, reason: ERR_INVALID };
  if (payload.v !== 1) return { ok: false, reason: ERR_VERSION };
  if (typeof payload.plan !== 'string' || !PLANS[payload.plan]) return { ok: false, reason: ERR_INVALID };
  if (typeof payload.exp !== 'number' || !isFinite(payload.exp) || typeof payload.iat !== 'number' || !isFinite(payload.iat)) {
    return { ok: false, reason: ERR_INVALID };
  }
  const now = Date.now();
  // 先判过期：已过期的码统一报「已过期」（即使它的有效天数异常，例如测试用的 --days -1）
  const expired = payload.exp <= now;
  if (!expired) {
    // 未过期才做签发时间/时长合理性校验
    if (!(payload.exp > payload.iat) || payload.exp - payload.iat > (MAX_DAYS + 100) * DAY) return { ok: false, reason: ERR_INVALID };
    if (payload.iat > now + DAY) return { ok: false, reason: ERR_INVALID };
  }
  return { ok: !expired, expired: expired, reason: expired ? ERR_EXPIRED : '', payload: payload, now: now };
}

function cmdVerify(code) {
  const jwk = readJwk();
  const pub = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  const s = String(code === undefined || code === null ? '' : code).trim();
  if (!s) die('--verify 缺少解锁码：请写成 --verify "MSK1.xxx.yyy"');
  const r = checkCode(s, pub);
  const p = r.payload;
  if (!p) {
    out('✗ 验签失败：' + r.reason);
    process.exit(1);
  }
  const days = (p.exp - p.iat) / DAY;
  const now = r.now;
  out((r.ok ? '✓ 验签通过' : '✗ 验签通过但已过期'));
  out('  版本：' + p.v);
  out('  套餐：' + p.plan + '（' + PLANS[p.plan].name + '）');
  out('  订单备注：' + (p.sub ? String(p.sub) : '（无）'));
  out('  签发时间：' + fmtTime(p.iat));
  out('  到期时间：' + fmtTime(p.exp));
  out('  有效天数：' + (Math.round(days * 100) / 100));
  if (r.expired) {
    const over = (now - p.exp) / DAY;
    out('  状态：已过期（已过期约 ' + (Math.round(over * 10) / 10) + ' 天）');
  } else {
    const left = (p.exp - now) / DAY;
    out('  状态：有效（剩余约 ' + (Math.round(left * 10) / 10) + ' 天）');
  }
  process.exit(r.ok ? 0 : 1);
}

/* ---------------- 参数解析 ---------------- */
const argv = process.argv.slice(2);
const opt = { init: false, printJwk: false, help: false, plan: null, days: undefined, note: '', out: null, verify: null };

for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  let key = a;
  let inline = null;
  if (a.slice(0, 2) === '--') {
    const eq = a.indexOf('=');
    if (eq > 0) { key = a.slice(0, eq); inline = a.slice(eq + 1); }
  }
  const take = (name) => {
    if (inline !== null) return inline;
    if (i + 1 >= argv.length) die('参数 ' + name + ' 缺少取值');
    i += 1;
    return argv[i];
  };
  switch (key) {
    case '--init': opt.init = true; break;
    case '--print-jwk': opt.printJwk = true; break;
    case '--help': case '-h': case '/?': opt.help = true; break;
    case '--plan': opt.plan = take('--plan'); break;
    case '--days': opt.days = take('--days'); break;
    case '--note': opt.note = take('--note'); break;
    case '--out': opt.out = take('--out'); break;
    case '--verify': opt.verify = take('--verify'); break;
    default: die('未知参数：' + a + '（用 --help 查看用法）');
  }
}

if (opt.help) { printHelp(); process.exit(0); }
if (argv.length === 0) { printHelp(); process.exit(1); }

let did = false;
if (opt.init) { cmdInit(); did = true; }
if (opt.printJwk) { cmdPrintJwk(); did = true; }
if (opt.plan !== null) {
  if (did) out('');
  cmdGenerate(opt.plan, opt.days, opt.note, opt.out);
  did = true;
}
if (opt.verify !== null) { cmdVerify(opt.verify); did = true; }
if (!did) die('缺少操作：请指定 --init / --print-jwk / --plan <套餐> / --verify <码>（用 --help 查看用法）');

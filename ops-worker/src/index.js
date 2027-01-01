/**
 * 命势 K-LINE · 灯塔后台 Worker（mingshi-beacon）
 * 纯 ES Module、零 npm 依赖，只用 WebCrypto（crypto.subtle）与可选 KV。
 *
 * 发码格式与 tools/gen-license.mjs 完全一致（逐字段核对过，见 README「格式契约」）：
 *   码       = "MSK1." + base64url(payloadJSON) + "." + base64url(sig)
 *   payload  = { v:1, plan:"single|month|year|lifetime", exp:<毫秒>, sub:<备注≤40码点>, iat:<毫秒> }
 *   签名对象 = base64url(payloadJSON) 的 ASCII 字节（即 MSK1. 与第二个 "." 之间那一段）
 *   算法     = ECDSA P-256 + SHA-256，签名格式 IEEE P1363（r||s，64 字节）——WebCrypto sign 的原生输出
 *   到期     = exp = iat + days × 86400000（与 gen-license 一样：从签发时刻起算，不是从兑换起算）
 *
 * 安全边界：
 *   - 私钥只从 Worker Secret（env.LICENSE_PRIVATE_JWK）读；本文件与仓库内不含任何私钥/口令。
 *   - /issue 与 /ledger 需要请求头 x-admin-secret === env.ADMIN_SECRET（常量时间比较，先做 SHA-256 再比对）。
 *   - /health 返回公钥（x/y 可公开，前端 video-pay.js 里本来就有），便于核对前后端同一密钥对。
 *
 * 路由：
 *   GET  /            自述
 *   GET  /health      200 + 版本 + 是否配置了 secret / 私钥 / KV + 公钥
 *   GET  /status      只读：KV 里的 STATE:last-run / STATE:latest-report 摘要；没有则 200 {}
 *   POST /issue       { orderId, plan, days?, note? } → 幂等发码（KV ORDER:<orderId>，30 天）
 *   POST /ledger      { type, amount, currency?, note?, orderId?, plan?, channel? } → 记账到 KV（LEDGER:*）
 *   GET  /ledger      只读最近 N 条账本（?limit=20，1..100；需 secret）
 */

export const SERVICE = 'mingshi-beacon';
export const VERSION = '1.0.0';

const PREFIX = 'MSK1';
const DAY = 86400000;
const MAX_DAYS = 36500;
const MAX_BODY = 8192;
const MAX_SUB_CHARS = 40;
const ORDER_TTL_SECONDS = 30 * 24 * 3600; // ORDER:<orderId> 保留 30 天
const PLAN_DEFAULT_DAYS = { single: 7, month: 35, year: 370, lifetime: 36500 };
const STATE_LAST_RUN = 'STATE:last-run';
const STATE_REPORT = 'STATE:latest-report';
const ORDER_PREFIX = 'ORDER:';
const LEDGER_PREFIX = 'LEDGER:';
const LEDGER_TYPES = new Set(['income', 'expense', 'refund', 'adjust', 'payout', 'note']);

/* ------------------------------------------------------------------ 基础小工具 */

const encoder = new TextEncoder();

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...headers,
    },
  });
}

function fail(status, error, message, headers) {
  return json({ ok: false, error, message: message || error }, status, headers);
}

/** 固定 CORS 头：只给只读的 /health、/status 用；/issue 与 /ledger 不开 CORS */
const CORS_PUBLIC = { 'access-control-allow-origin': '*', 'cache-control': 'public, max-age=30' };

function b64urlFromBytes(bytes) {
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** 与 video-pay.js 的 asciiBytes 相同：逐字符取低 8 位 */
function asciiBytes(str) {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i) & 255;
  return out;
}

/** 常量时间比较两个字符串：先各自 SHA-256 再逐字节异或累加（长度不泄露） */
async function safeEqual(a, b) {
  const subtle = globalThis.crypto && globalThis.crypto.subtle;
  if (!subtle || typeof a !== 'string' || typeof b !== 'string') return false;
  const [ha, hb] = await Promise.all([
    subtle.digest('SHA-256', encoder.encode(a)),
    subtle.digest('SHA-256', encoder.encode(b)),
  ]);
  const ua = new Uint8Array(ha);
  const ub = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < ua.length; i++) diff |= ua[i] ^ ub[i];
  return diff === 0;
}

function kvOf(env) {
  const kv = env && (env.BEACON_KV || env.KV || env.STATE_KV);
  if (kv && typeof kv.get === 'function' && typeof kv.put === 'function') return kv;
  return null;
}

async function kvGetJson(kv, key) {
  if (!kv) return null;
  try {
    const raw = await kv.get(key);
    if (raw === null || raw === undefined) return null;
    if (typeof raw === 'object') return raw; // 某些实现（含测试 mock）可能直接给对象
    return JSON.parse(raw);
  } catch (e) {
    return null;
  }
}

function isPlainObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function badRequest(error, message) {
  return { error, message };
}

/** 读 JSON body；返回 { value } 或 { fail: Response } */
async function readJsonBody(request) {
  const declared = Number(request.headers.get('content-length') || 0);
  if (declared > MAX_BODY) return { fail: fail(413, 'payload_too_large', '请求体超过 ' + MAX_BODY + ' 字节') };
  let text = '';
  try {
    text = await request.text();
  } catch (e) {
    return { fail: fail(400, 'bad_body', '请求体不可读') };
  }
  if (text.length > MAX_BODY) return { fail: fail(413, 'payload_too_large', '请求体超过 ' + MAX_BODY + ' 字节') };
  if (!text.trim()) return { fail: fail(400, 'empty_body', '请求体为空，需为 JSON 对象') };
  let value;
  try {
    value = JSON.parse(text);
  } catch (e) {
    return { fail: fail(400, 'bad_json', '请求体不是合法 JSON') };
  }
  if (!isPlainObject(value)) return { fail: fail(400, 'bad_json', '请求体需为 JSON 对象') };
  return { value };
}

/* ------------------------------------------------------------------ 管理鉴权 */

/**
 * 校验 x-admin-secret。
 * 返回 null 表示通过；否则返回应直接回给客户端的 Response。
 */
async function requireAdmin(request, env) {
  const expected = env && env.ADMIN_SECRET;
  if (typeof expected !== 'string' || expected.length < 16) {
    return fail(503, 'admin_secret_not_configured', '服务端未配置 ADMIN_SECRET（wrangler secret put ADMIN_SECRET，至少 16 位）');
  }
  const got = request.headers.get('x-admin-secret');
  if (typeof got !== 'string' || !got) {
    return fail(401, 'unauthorized', '缺少请求头 x-admin-secret');
  }
  if (!(await safeEqual(got, expected))) {
    return fail(401, 'unauthorized', 'x-admin-secret 不正确');
  }
  return null;
}

/* ------------------------------------------------------------------ 密钥（只从 Secret 读） */

const keyCache = new Map(); // LICENSE_PRIVATE_JWK 原文 -> Promise<{ key, publicJwk }>

function parsePublicJwk(v) {
  let j = v;
  if (typeof j === 'string') {
    const s = j.trim();
    if (!s) return null;
    // 也容忍直接粘贴 `var PUBLIC_KEY_JWK = {...};` 这一整行
    const brace = s.indexOf('{');
    const end = s.lastIndexOf('}');
    if (brace < 0 || end <= brace) return null;
    try { j = JSON.parse(s.slice(brace, end + 1)); } catch (e) { return null; }
  }
  if (!isPlainObject(j) || j.kty !== 'EC' || j.crv !== 'P-256' || typeof j.x !== 'string' || typeof j.y !== 'string') return null;
  return { kty: 'EC', crv: 'P-256', x: j.x, y: j.y };
}

async function importPrivateJwk(text) {
  const subtle = globalThis.crypto && globalThis.crypto.subtle;
  if (!subtle) throw Object.assign(new Error('当前运行环境没有 WebCrypto'), { code: 'no_webcrypto' });
  let jwk;
  try {
    jwk = JSON.parse(text);
  } catch (e) {
    throw Object.assign(new Error('LICENSE_PRIVATE_JWK 不是合法 JSON（应为 ECDSA P-256 私有 JWK 字符串）'), { code: 'license_key_invalid' });
  }
  if (!isPlainObject(jwk) || jwk.kty !== 'EC' || jwk.crv !== 'P-256' || typeof jwk.d !== 'string' || typeof jwk.x !== 'string' || typeof jwk.y !== 'string') {
    throw Object.assign(new Error('LICENSE_PRIVATE_JWK 缺少 kty=EC / crv=P-256 / x / y / d 字段'), { code: 'license_key_invalid' });
  }
  const key = await subtle.importKey(
    'jwk',
    { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y, d: jwk.d, ext: true },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );
  // 私钥 JWK 自带公钥分量 x/y：用它做自检（前端 video-pay.js 的 PUBLIC_KEY_JWK 必须与它一致）
  const publicJwk = { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y };
  return { key, publicJwk };
}

/** 取签名密钥（按私钥原文缓存已导入的 CryptoKey）；每次调用都核对 env.LICENSE_PUBLIC_JWK 是否与私钥同对 */
async function getSigningKey(env) {
  const raw = env && env.LICENSE_PRIVATE_JWK;
  if (typeof raw !== 'string' || !raw.trim()) {
    throw Object.assign(new Error('服务端未配置 LICENSE_PRIVATE_JWK'), { code: 'license_key_missing' });
  }
  const text = raw.trim();
  let pending = keyCache.get(text);
  if (!pending) {
    pending = importPrivateJwk(text).catch((e) => {
      keyCache.delete(text);
      throw e;
    });
    keyCache.set(text, pending);
  }
  const signing = await pending;
  const pubEnv = env && env.LICENSE_PUBLIC_JWK;
  if (pubEnv !== undefined && pubEnv !== null && String(pubEnv).trim() !== '') {
    const envPub = parsePublicJwk(pubEnv);
    if (envPub && (envPub.x !== signing.publicJwk.x || envPub.y !== signing.publicJwk.y)) {
      throw Object.assign(new Error('LICENSE_PUBLIC_JWK 与 LICENSE_PRIVATE_JWK 不匹配（x/y 不一致），拒绝签名'), { code: 'license_key_mismatch' });
    }
  }
  return signing;
}

/** 供 /health 展示的公钥：优先由私钥 JWK 的 x/y 得到，其次 env.LICENSE_PUBLIC_JWK */
async function publicJwkOf(env) {
  try {
    const k = await getSigningKey(env);
    if (k.publicJwk) return k.publicJwk;
  } catch (e) { /* fallthrough */ }
  return parsePublicJwk(env && env.LICENSE_PUBLIC_JWK);
}

/** 与 tools/gen-license.mjs cmdGenerate 的签名字节逐字节一致 */
async function issueCode(env, plan, days, sub) {
  const signing = await getSigningKey(env);
  const subtle = globalThis.crypto.subtle;
  const now = Date.now();
  const exp = now + days * DAY;
  const payload = { v: 1, plan: plan, exp: exp, sub: sub, iat: now };
  const payloadSeg = b64urlFromBytes(encoder.encode(JSON.stringify(payload)));
  const sigBuf = await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, signing.key, asciiBytes(payloadSeg));
  const sig = new Uint8Array(sigBuf);
  if (sig.length !== 64) {
    throw Object.assign(new Error('签名长度异常（期望 64 字节 P1363，实得 ' + sig.length + '）'), { code: 'sign_failed' });
  }
  const code = PREFIX + '.' + payloadSeg + '.' + b64urlFromBytes(sig);
  // 自检：用公钥验一遍，确保发出去的码前端一定能验过（与 gen-license 的 okSelf 对应）
  if (signing.publicJwk) {
    const pub = await subtle.importKey('jwk', signing.publicJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const ok = await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, sig, asciiBytes(payloadSeg));
    if (!ok) throw Object.assign(new Error('生成的签名未通过自检，已中止'), { code: 'sign_failed' });
  }
  return { code, payload };
}

/* ------------------------------------------------------------------ GET / 与 GET /health */

function handleRoot() {
  return json({
    ok: true,
    service: SERVICE,
    version: VERSION,
    endpoints: ['GET /health', 'GET /status', 'POST /issue', 'POST /ledger', 'GET /ledger'],
  });
}

async function handleHealth(env) {
  let licenseKey = false;
  let keyError = null;
  let publicKey = null;
  try {
    const k = await getSigningKey(env);
    licenseKey = true;
    publicKey = k.publicJwk;
  } catch (e) {
    keyError = (e && e.code) || 'license_key_error';
  }
  if (!publicKey) publicKey = parsePublicJwk(env && env.LICENSE_PUBLIC_JWK);
  return json(
    {
      ok: true,
      service: SERVICE,
      version: VERSION,
      time: new Date().toISOString(),
      adminSecret: typeof (env && env.ADMIN_SECRET) === 'string' && env.ADMIN_SECRET.length >= 16,
      licenseKey: licenseKey,
      keyError: keyError,
      kv: !!kvOf(env),
      publicKey: publicKey,
    },
    200,
    CORS_PUBLIC
  );
}

/* ------------------------------------------------------------------ GET /status（只读、无敏感数据） */

async function handleStatus(env) {
  const kv = kvOf(env);
  if (!kv) return json({}, 200, CORS_PUBLIC);
  const [lastRun, report] = await Promise.all([kvGetJson(kv, STATE_LAST_RUN), kvGetJson(kv, STATE_REPORT)]);
  if (!lastRun && !report) return json({}, 200, CORS_PUBLIC);
  const out = {};
  if (lastRun) out.lastRun = lastRun;
  if (report) out.report = report;
  return json(out, 200, CORS_PUBLIC);
}

/* ------------------------------------------------------------------ POST /issue */

function validateIssue(body) {
  const orderId = typeof body.orderId === 'string' ? body.orderId.trim() : '';
  if (!orderId) return badRequest('orderId_required', 'orderId 必填（字符串，1–80 位，字母数字与 . _ : @ # + -）');
  if (orderId.length > 80 || !/^[A-Za-z0-9][A-Za-z0-9._:@#+-]*$/.test(orderId)) {
    return badRequest('orderId_invalid', 'orderId 需为 1–80 位，仅含字母数字与 . _ : @ # + -，且以字母数字开头');
  }

  const plan = typeof body.plan === 'string' ? body.plan.trim() : '';
  if (!Object.prototype.hasOwnProperty.call(PLAN_DEFAULT_DAYS, plan)) {
    return badRequest('plan_invalid', 'plan 仅支持 single / month / year / lifetime');
  }

  let days;
  if (body.days === undefined || body.days === null || body.days === '') {
    days = PLAN_DEFAULT_DAYS[plan];
  } else {
    const s = typeof body.days === 'number' ? String(body.days) : (typeof body.days === 'string' ? body.days.trim() : '');
    if (!/^-?\d+$/.test(s)) return badRequest('days_invalid', 'days 需为整数（1–' + MAX_DAYS + '），省略则按套餐默认：single 7 / month 35 / year 370 / lifetime 36500');
    days = Number(s);
    if (!Number.isSafeInteger(days) || days < 1 || days > MAX_DAYS) {
      return badRequest('days_invalid', 'days 需在 1–' + MAX_DAYS + ' 之间（本接口不签发已过期的测试码；测试请用 tools/gen-license.mjs --days -1）');
    }
  }

  let note = '';
  if (body.note !== undefined && body.note !== null) {
    if (typeof body.note !== 'string') return badRequest('note_invalid', 'note 需为字符串（写入 payload.sub，超过 40 字截断）');
    if (Array.from(body.note).length > 500) return badRequest('note_invalid', 'note 过长（上限 500 字；写入码内只保留前 40 字）');
    note = body.note.trim();
  }
  const sub = Array.from(note).slice(0, MAX_SUB_CHARS).join('');

  return { orderId, plan, days, sub };
}

async function handleIssue(request, env) {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  const parsed = await readJsonBody(request);
  if (parsed.fail) return parsed.fail;

  const v = validateIssue(parsed.value);
  if (v.error) return fail(400, v.error, v.message);

  const kv = kvOf(env);
  const orderKey = ORDER_PREFIX + v.orderId;

  // 幂等：同一 orderId 已发过码 → 原样返回同一枚码（不重新签名、不消耗新到期时间）
  if (kv) {
    const existing = await kvGetJson(kv, orderKey);
    if (existing && typeof existing.code === 'string' && existing.code.indexOf(PREFIX + '.') === 0) {
      return json({
        ok: true,
        idempotent: true,
        orderId: v.orderId,
        code: existing.code,
        plan: existing.plan,
        days: existing.days,
        exp: existing.exp,
        iat: existing.iat,
        sub: existing.sub,
        expiresAt: new Date(existing.exp).toISOString(),
      });
    }
  }

  let issued;
  try {
    issued = await issueCode(env, v.plan, v.days, v.sub);
  } catch (e) {
    const code = (e && e.code) || 'sign_failed';
    if (code === 'license_key_missing' || code === 'license_key_invalid' || code === 'license_key_mismatch' || code === 'no_webcrypto') {
      return fail(503, code, String((e && e.message) || '发码密钥不可用'));
    }
    return fail(500, code, String((e && e.message) || '签发失败'));
  }

  const p = issued.payload;
  const record = {
    orderId: v.orderId,
    code: issued.code,
    plan: p.plan,
    days: v.days,
    exp: p.exp,
    iat: p.iat,
    sub: p.sub,
    issuedAt: new Date(p.iat).toISOString(),
  };

  let stored = false;
  if (kv) {
    try {
      await kv.put(orderKey, JSON.stringify(record), { expirationTtl: ORDER_TTL_SECONDS });
      stored = true;
    } catch (e) { /* KV 写失败不阻断发码：码本身已签好，只是暂时失去幂等 */ }
  } else {
    // 没有 KV：仍发码，但无幂等（同一 orderId 重复调用会得到不同码），提示调用方
  }

  return json({
    ok: true,
    idempotent: false,
    orderId: v.orderId,
    code: issued.code,
    plan: p.plan,
    days: v.days,
    exp: p.exp,
    iat: p.iat,
    sub: p.sub,
    expiresAt: new Date(p.exp).toISOString(),
    stored: stored,
    kv: !!kv,
    ...(kv ? {} : { warning: 'KV 未绑定：本次发码未落盘，同一 orderId 重复调用不会幂等' }),
  });
}

/* ------------------------------------------------------------------ POST /ledger 与 GET /ledger */

/** 最近一次账本入账用的毫秒时间戳（用于同毫秒内保持键序单调） */
let lastLedgerTs = 0;

function randHex(bytes) {
  const b = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(b);
  let s = '';
  for (let i = 0; i < b.length; i++) s += ('0' + b[i].toString(16)).slice(-2);
  return s;
}

function optString(v, max) {
  if (v === undefined || v === null) return { value: '' };
  if (typeof v !== 'string') return { error: true };
  const s = v.trim();
  if (s.length > max) return { error: true };
  return { value: s };
}

async function handleLedgerPost(request, env) {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;
  const kv = kvOf(env);
  if (!kv) return fail(503, 'kv_not_configured', '未绑定 KV（BEACON_KV），/ledger 不可用');

  const parsed = await readJsonBody(request);
  if (parsed.fail) return parsed.fail;
  const body = parsed.value;

  const type = typeof body.type === 'string' ? body.type.trim().toLowerCase() : '';
  if (!LEDGER_TYPES.has(type)) return fail(400, 'type_invalid', 'type 仅支持：' + Array.from(LEDGER_TYPES).join(' / '));

  const amount = typeof body.amount === 'number' ? body.amount : (typeof body.amount === 'string' && body.amount.trim() !== '' ? Number(body.amount) : NaN);
  if (typeof amount !== 'number' || !Number.isFinite(amount)) return fail(400, 'amount_invalid', 'amount 需为有限数字（元，可带小数）');

  const currency = optString(body.currency, 8);
  if (currency.error) return fail(400, 'currency_invalid', 'currency 需为 ≤8 字符字符串（默认 CNY）');
  const note = optString(body.note, 280);
  if (note.error) return fail(400, 'note_invalid', 'note 需为 ≤280 字符字符串');
  const orderId = optString(body.orderId === undefined ? body.orderID : body.orderId, 80);
  if (orderId.error) return fail(400, 'orderId_invalid', 'orderId 需为 ≤80 字符字符串');
  const plan = optString(body.plan, 20);
  if (plan.error) return fail(400, 'plan_invalid', 'plan 需为 ≤20 字符字符串');
  const channel = optString(body.channel, 40);
  if (channel.error) return fail(400, 'channel_invalid', 'channel 需为 ≤40 字符字符串');
  const ref = optString(body.ref, 120);
  if (ref.error) return fail(400, 'ref_invalid', 'ref 需为 ≤120 字符字符串');

  // 单调时间戳：同一毫秒内连续记账时 +1ms，保证 LEDGER:<ts> 键的字典序即入账顺序（同一 isolate 内严格递增）
  let ts = Date.now();
  if (ts <= lastLedgerTs) ts = lastLedgerTs + 1;
  lastLedgerTs = ts;
  const id = 'L' + ts.toString(36) + '-' + randHex(3);
  const key = LEDGER_PREFIX + String(ts).padStart(16, '0') + ':' + randHex(3);
  const entry = {
    id: id,
    ts: ts,
    at: new Date(ts).toISOString(),
    type: type,
    amount: Math.round(amount * 100) / 100,
    currency: currency.value || 'CNY',
    note: note.value,
    orderId: orderId.value,
    plan: plan.value,
    channel: channel.value,
    ref: ref.value,
    source: 'worker',
  };
  try {
    await kv.put(key, JSON.stringify(entry));
  } catch (e) {
    return fail(500, 'kv_write_failed', '写入 KV 失败：' + String((e && e.message) || e));
  }
  return json({ ok: true, id: id, key: key, entry: entry }, 201);
}

async function handleLedgerList(request, env, url) {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;
  const kv = kvOf(env);
  if (!kv) return json({ ok: true, kv: false, count: 0, entries: [] }, 200);
  if (typeof kv.list !== 'function') return fail(501, 'kv_list_unavailable', '当前 KV 绑定不支持 list');

  const rawLimit = Number(url.searchParams.get('limit') || 20);
  const limit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(1, Math.floor(rawLimit))) : 20;

  let names = [];
  try {
    const listed = await kv.list({ prefix: LEDGER_PREFIX, limit: 1000 });
    const keys = (listed && listed.keys) || [];
    names = keys.map((k) => (typeof k === 'string' ? k : k && k.name)).filter((n) => typeof n === 'string');
  } catch (e) {
    return fail(500, 'kv_list_failed', '列出账本失败：' + String((e && e.message) || e));
  }
  names.sort();
  names = names.slice(-limit).reverse(); // 最新在前
  const entries = [];
  for (const name of names) {
    const v = await kvGetJson(kv, name);
    if (v) entries.push(v);
  }
  return json({ ok: true, kv: true, count: entries.length, limit: limit, entries: entries }, 200);
}

/* ------------------------------------------------------------------ 路由 */

function methodNotAllowed(allow) {
  return json({ ok: false, error: 'method_not_allowed', message: '仅支持 ' + allow }, 405, { allow: allow });
}

async function route(request, env) {
  const url = new URL(request.url);
  let path = url.pathname.replace(/\/+$/, '');
  if (!path) path = '/';
  const method = String(request.method || 'GET').toUpperCase();

  if (path === '/') {
    if (method !== 'GET') return methodNotAllowed('GET');
    return handleRoot();
  }
  if (path === '/health') {
    if (method !== 'GET' && method !== 'HEAD') return methodNotAllowed('GET');
    return handleHealth(env);
  }
  if (path === '/status') {
    if (method !== 'GET' && method !== 'HEAD') return methodNotAllowed('GET');
    return handleStatus(env);
  }
  if (path === '/issue') {
    if (method !== 'POST') return methodNotAllowed('POST');
    return handleIssue(request, env);
  }
  if (path === '/ledger') {
    if (method === 'POST') return handleLedgerPost(request, env);
    if (method === 'GET') return handleLedgerList(request, env, url);
    return methodNotAllowed('GET, POST');
  }
  return json({ ok: false, error: 'not_found', message: '未知路径：' + path }, 404);
}

export default {
  /**
   * Cloudflare Workers 入口（fetch handler）。
   * 所有异常收敛为 JSON 500，不向客户端抛栈；细节只打 console.error。
   */
  async fetch(request, env) {
    try {
      return await route(request, env || {});
    } catch (e) {
      try { console.error('[mingshi-beacon] unhandled', e && e.stack ? e.stack : e); } catch (e2) { /* ignore */ }
      return json({ ok: false, error: 'internal', message: '内部错误' }, 500);
    }
  },
};

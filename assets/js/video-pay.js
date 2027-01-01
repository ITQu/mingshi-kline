/*! 命势 K-LINE · window.MingshiPay v1.0：解锁码校验 + 解锁面板（ES5 为主、零请求）契约 BRIEF.md §1.7；发码与边界见 docs/PAY.md。纯静态「软门槛」，公钥可公开、私钥绝不入库。 */
(function (root) {
  'use strict';
  if (!root || !root.document) { return; }
  var doc = root.document;
  /* 验签公钥：node tools/gen-license.mjs --print-jwk 输出，整行替换 */
  var PUBLIC_KEY_JWK = {"kty":"EC","crv":"P-256","x":"4ZVHJ7aStH3qe6UoL2isbB1YiqreyWEt7x_N4nhtogU","y":"8_YhI6a_fbEmNyTgctHasATBNBVh87uM_xTEPQMmUec"};

  var STORE_KEY = 'mingshi.license.v1', STYLE_ID = 'mv-pay-style', PANEL_ID = 'mvPayPanel';
  var PREFIX = 'MSK1', DAY_MS = 86400000, MAX_SPAN_DAYS = 36600, PREVIEW_LIMIT = 12;
  var ERR_EMPTY = '请输入解锁码', ERR_INVALID = '授权码无效或已损坏', ERR_EXPIRED = '授权码已过期', ERR_VERSION = '此码不适用于当前版本';
  var ERR_ENV = '当前环境无法校验解锁码：请改用 https 或 localhost 访问后再兑换';
  var ERR_KEY = '校验公钥不可用，请刷新或联系站长';
  var PLAN_ORDER = ['single', 'month', 'year', 'lifetime'], PLAN_MAP = { single: 1, month: 1, year: 1, lifetime: 1 };
  /* 兜底套餐：MingshiPricing.plans 缺失时使用 */
  var BUILTIN_PLANS = [
    { id: 'single', name: '单条解锁', price: 3.9, days: 7, desc: '解锁 1 条完整视频（约 30 秒、无水印、1080×1920、全部配乐与主题），7 天内可反复导出。' },
    { id: 'month', name: '月卡', price: 19.9, days: 30, desc: '30 天内不限条数：无水印高清导出，全部配乐与主题。' },
    { id: 'year', name: '年卡', price: 128, days: 365, desc: '365 天内不限条数：无水印高清导出，全部配乐与主题。' },
    { id: 'lifetime', name: '终身卡', price: 299, days: 36500, desc: '一次买断不续费，长期可用：无水印高清导出与全部配乐主题。' }
  ];
  var BUILTIN_MAP = {};
  (function () { for (var i = 0; i < BUILTIN_PLANS.length; i++) { BUILTIN_MAP[BUILTIN_PLANS[i].id] = BUILTIN_PLANS[i]; } })();

  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function fmtDate(ms) {
    var d;
    if (typeof ms !== 'number' || !isFinite(ms)) { return '—'; }
    d = new Date(ms);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function fmtPrice(p) { return String(Math.round(p * 100) / 100); }
  function normCode(v) { return String(v === undefined || v === null ? '' : v).replace(/[\s\u200b-\u200d\ufeff]+/g, ''); }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function asciiBytes(s) {
    var out = new Uint8Array(s.length), i;
    for (i = 0; i < s.length; i++) { out[i] = s.charCodeAt(i) & 255; }
    return out;
  }
  /* base64url → Uint8Array；非法/非规范编码返回 null */
  function b64urlBytes(seg) {
    var b64, bin, s = '', arr = [], i;
    if (typeof seg !== 'string' || !/^[A-Za-z0-9_-]+$/.test(seg) || seg.length % 4 === 1) { return null; }
    b64 = seg.replace(/-/g, '+').replace(/_/g, '/');
    if (b64.length % 4 === 2) { b64 += '=='; } else if (b64.length % 4 === 3) { b64 += '='; }
    try { bin = root.atob(b64); } catch (e) { return null; }
    for (i = 0; i < bin.length; i++) { arr.push(bin.charCodeAt(i)); s += bin.charAt(i); }
    try { if (root.btoa && root.btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') !== seg) { return null; } } catch (e2) { /* ignore */ }
    return new Uint8Array(arr);
  }
  function utf8Decode(b) {
    var s = '', i;
    if (typeof root.TextDecoder === 'function') { try { return new root.TextDecoder('utf-8').decode(b); } catch (e) { /* fallback */ } }
    for (i = 0; i < b.length; i++) { s += '%' + ('0' + b[i].toString(16)).slice(-2); }
    try { return decodeURIComponent(s); } catch (e2) { return null; }
  }

  /* 套餐：优先 MingshiPricing.plans，缺失用兜底 */
  function readPricingPlans() {
    var P = root.MingshiPricing, found = {}, out = [], i, p, id, price, days, item;
    if (!P || !P.plans || !P.plans.length) { return null; }
    for (i = 0; i < P.plans.length; i++) {
      p = P.plans[i] || {}; id = String(p.id || ''); price = Number(p.price); days = Number(p.days);
      if (!PLAN_MAP[id] || found[id] || !(price >= 0)) { continue; }
      item = { id: id, name: String(p.name || BUILTIN_MAP[id].name), price: price, days: days > 0 ? days : BUILTIN_MAP[id].days, desc: String(p.desc || ''), source: 'MingshiPricing' };
      if (p.anchor) { item.anchor = String(p.anchor); }
      found[id] = 1; out.push(item);
    }
    return out.length ? out : null;
  }
  /** plans() → [{ id, name, price, days, desc, source }]（按套餐顺序；source 标注来源） */
  function plans() {
    var live = readPricingPlans(), byId = {}, res = [], i, id;
    if (live) { for (i = 0; i < live.length; i++) { byId[live[i].id] = live[i]; } }
    for (i = 0; i < PLAN_ORDER.length; i++) {
      id = PLAN_ORDER[i];
      res.push(byId[id] || { id: id, name: BUILTIN_MAP[id].name, price: BUILTIN_MAP[id].price, days: BUILTIN_MAP[id].days, desc: BUILTIN_MAP[id].desc, source: 'builtin' });
    }
    return res;
  }
  /** quote(planId) → { planId, price, days, name, source, ok }；未知套餐 price=null、ok=false */
  function quote(planId) {
    var list = plans(), i, p;
    for (i = 0; i < list.length; i++) { p = list[i]; if (p.id === planId) { return { planId: planId, price: p.price, days: p.days, name: p.name, source: p.source, ok: true }; } }
    return { planId: String(planId), price: null, days: 0, name: '', source: '', ok: false };
  }
  function planName(id) { var q = quote(id); return q.ok ? q.name : (id || '已解锁'); }

  /* 拆码与校验 */
  function splitCode(input) {
    var s = normCode(input), parts, pb, sb, payload;
    if (!s) { return { err: ERR_EMPTY }; }
    parts = s.split('.');
    if (parts.length === 3 && /^MSK\d+$/.test(parts[0])) {
      if (parts[0] !== PREFIX) { return { err: ERR_VERSION }; }
      pb = b64urlBytes(parts[1]); sb = b64urlBytes(parts[2]);
      if (!pb || !sb || sb.length !== 64) { return { err: ERR_INVALID }; }
      try { payload = JSON.parse(utf8Decode(pb)); } catch (e) { return { err: ERR_INVALID }; }
      if (!payload || typeof payload !== 'object' || Object.prototype.toString.call(payload) === '[object Array]') { return { err: ERR_INVALID }; }
      return { normalized: s, payloadSeg: parts[1], payload: payload, sigBytes: sb };
    }
    if (parts.length >= 2 && /^MSK\d+$/.test(parts[0]) && parts[0] !== PREFIX) { return { err: ERR_VERSION }; }
    return { err: ERR_INVALID };
  }
  /* 验签后调用：null 通过；否则 { err, expired? }（先判过期再查时长） */
  function checkPayload(p, now) {
    if (p.v !== 1) { return { err: ERR_VERSION }; }
    if (typeof p.plan !== 'string' || !PLAN_MAP[p.plan]) { return { err: ERR_INVALID }; }
    if (typeof p.exp !== 'number' || typeof p.iat !== 'number' || !isFinite(p.exp) || !isFinite(p.iat)) { return { err: ERR_INVALID }; }
    if (p.exp <= now) { return { err: ERR_EXPIRED, expired: true }; }
    if (!(p.exp > p.iat) || (p.exp - p.iat) > MAX_SPAN_DAYS * DAY_MS || p.iat > now + DAY_MS) { return { err: ERR_INVALID }; }
    return null;
  }
  function webcrypto() {
    try {
      var c = root.crypto, s = c && c.subtle;
      if (s && typeof s.importKey === 'function' && typeof s.verify === 'function') { return s; }
    } catch (e) { /* ignore */ }
    return null;
  }
  var keyPromise = null;
  function getKey() {
    var sc, j = PUBLIC_KEY_JWK;
    if (keyPromise) { return keyPromise; }
    sc = webcrypto();
    if (!sc) { return null; }
    try {
      keyPromise = sc.importKey('jwk', { kty: j.kty, crv: j.crv, x: j.x, y: j.y }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']).then(
        function (k) { return k; }, function () { keyPromise = null; return null; }
      );
    } catch (e) { keyPromise = null; return null; }
    return keyPromise;
  }
  function rawVerify(sc, key, parsed) {
    return Promise.resolve(sc.verify({ name: 'ECDSA', hash: { name: 'SHA-256' } }, key, parsed.sigBytes, asciiBytes(parsed.payloadSeg)));
  }

  /* 存储：只读写 mingshi.license.v1 */
  var memRecord = null, verifyMemo = {}, pending = {};

  function readRecord() {
    var rec = null;
    try { var raw = root.localStorage.getItem(STORE_KEY); if (raw) { rec = JSON.parse(raw); } } catch (e) { rec = null; }
    return (rec && typeof rec === 'object') ? rec : memRecord;
  }
  function writeRecord(rec) {
    memRecord = rec;
    try { root.localStorage.setItem(STORE_KEY, JSON.stringify(rec)); return true; } catch (e) { return false; }
  }
  function recheck(parsed) {
    var code = parsed.normalized, sc = webcrypto(), kp, p;
    if (verifyMemo[code] || pending[code] || !sc) { return; }
    kp = getKey();
    if (!kp) { return; }
    pending[code] = true;
    function mark(ok) { delete pending[code]; verifyMemo[code] = ok ? 'ok' : 'bad'; }
    kp.then(function (key) {
      if (!key) { mark(false); return; }
      try { p = rawVerify(sc, key, parsed); } catch (e) { mark(false); return; }
      Promise.resolve(p).then(function (ok) { mark(!!ok); }, function () { mark(false); });
    }, function () { mark(false); });
  }
  function locked(reason, p) {
    var r = { unlocked: false, plan: null, exp: null, reason: reason, expired: false };
    if (p) { r.expired = true; r.lastPlan = p.plan; r.lastExp = p.exp; }
    return r;
  }
  /** status() → { unlocked, plan, exp, reason }；过期 → unlocked:false、reason:'已过期'（记录保留） */
  function status() {
    var now = Date.now(), rec = readRecord(), parsed, p, memo, bad;
    if (!rec || typeof rec.code !== 'string' || !rec.code) { return locked('尚未解锁'); }
    parsed = splitCode(rec.code);
    if (parsed.err) { return locked('授权记录无效'); }
    p = parsed.payload;
    if (rec.plan !== p.plan || rec.exp !== p.exp) { return locked('授权记录无效'); }
    bad = checkPayload(p, now);
    if (bad) { return bad.expired ? locked('已过期', p) : locked('授权记录无效'); }
    memo = verifyMemo[parsed.normalized];
    if (memo === 'bad') { return locked('授权记录无效'); }
    if (!memo) { recheck(parsed); }
    return { unlocked: true, plan: p.plan, exp: p.exp, reason: '', expired: false };
  }
  /** redeem(code) → Promise<{ ok, plan, exp, reason }>；不抛异常、不 reject */
  function redeem(code) {
    return new Promise(function (resolve) {
      function fail(reason) { resolve({ ok: false, plan: null, exp: null, reason: reason }); }
      try {
        var parsed = splitCode(code), sc = webcrypto(), kp;
        if (parsed.err) { fail(parsed.err); return; }
        if (!sc) { fail(ERR_ENV); return; }
        kp = getKey();
        if (!kp) { fail(ERR_ENV); return; }
        kp.then(function (key) {
          if (!key) { fail(ERR_KEY); return; }
          return rawVerify(sc, key, parsed).then(function (valid) {
            var now, bad, p;
            if (!valid) { fail(ERR_INVALID); return; }
            now = Date.now(); bad = checkPayload(parsed.payload, now);
            if (bad) { fail(bad.err); return; }
            p = parsed.payload;
            writeRecord({ code: parsed.normalized, plan: p.plan, exp: p.exp, ts: now });
            verifyMemo[parsed.normalized] = 'ok';
            resolve({ ok: true, plan: p.plan, exp: p.exp, reason: '', persisted: true });
          });
        }).then(null, function () { fail(ERR_INVALID); });
      } catch (e) { fail(ERR_INVALID); }
    });
  }
  /** canExport('preview') 恒 true（≤12 秒 + 水印）；canExport('hd') 需已解锁 */
  function canExport(kind) {
    if (kind === 'preview') { return true; }
    if (kind === 'hd') { return status().unlocked === true; }
    return false;
  }

  /* 解锁面板（z-index 900，样式仅作用 #mvPayPanel） */
  var panel = null, lastFocus = null, selectedPlan = null, onDoneCb = null, busy = false;

  var CSS = [
    '#mvPayPanel{position:fixed;left:0;top:0;right:0;bottom:0;z-index:900;display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;text-align:left;color:#f3e9d6;background:#060503d1;font:14px/1.6 -apple-system,"Segoe UI","PingFang SC","Microsoft YaHei","Noto Sans SC",sans-serif}',
    '#mvPayPanel *{box-sizing:border-box}',
    '#mvPayPanel [hidden]{display:none!important}',
    '#mvPayPanel .c{position:relative;width:100%;max-width:600px;max-height:calc(100vh - 32px);overflow-y:auto;padding:24px 24px 18px;border:1px solid #d6aa5c6b;border-radius:16px;background:linear-gradient(180deg,#211810,#120d09);outline:0}',
    '#mvPayPanel .x{position:absolute;top:10px;right:10px;width:36px;height:36px;padding:0;border:1px solid #d6aa5c4d;border-radius:50%;background:#ffffff0a;color:#e8d9bd;font-family:inherit;font-size:20px;line-height:1;cursor:pointer}',
    '#mvPayPanel .t{margin:0 36px 6px 0;font:700 22px/1.3 "Noto Serif SC","Songti SC","SimSun",serif;color:#f6e3bd}',
    '#mvPayPanel .s{margin:0 0 10px;color:#bfae92;font-size:13px}',
    '#mvPayPanel .st{margin:0 0 10px;padding:8px 12px;border:1px solid #d6aa5c4d;border-radius:8px;background:#d6aa5c14;color:#ead4a6;font-size:13px}',
    '#mvPayPanel .ps{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:0 0 10px}',
    '#mvPayPanel .p{display:flex;flex-direction:column;gap:2px;min-height:114px;padding:10px;border:1px solid #d6aa5c38;border-radius:10px;background:#ffffff08;color:#e9dcc4;font-family:inherit;font-size:12px;line-height:1.45;text-align:left;cursor:pointer}',
    '#mvPayPanel .p[aria-pressed=true]{border-color:#e2543a;background:linear-gradient(180deg,#e2543a38,#d6aa5c14)}',
    '#mvPayPanel .n{font-size:13px;font-weight:700;color:#f6e3bd}',
    '#mvPayPanel .pr{font:700 20px/1.15 Georgia,serif;color:#f0c36c}',
    '#mvPayPanel .d,#mvPayPanel .ds{font-size:11px;color:#a9967a}',
    '#mvPayPanel .u{margin-top:auto;padding-top:4px;font-size:11px;color:#e0a35f}',
    '#mvPayPanel .h{margin:0 0 10px;padding:11px 13px;border:1px solid #e2543a5c;border-radius:10px;background:#e2543a12}',
    '#mvPayPanel .ht{margin:0 0 4px;font-size:13px;color:#f3d7a0}',
    '#mvPayPanel .ol{margin:0;padding-left:20px;font-size:12.5px;color:#d6c6ab}',
    '#mvPayPanel .ol code{padding:0 4px;border-radius:4px;background:#0000004d;color:#f0c36c;font:12px ui-monospace,Consolas,monospace}',
    '#mvPayPanel .r{padding-top:12px;border-top:1px dashed #d6aa5c40}',
    '#mvPayPanel .l{display:block;margin:0 0 6px;font-size:12.5px;color:#cdbb9f}',
    '#mvPayPanel .w{display:flex;gap:8px}',
    '#mvPayPanel .i{flex:1 1 auto;min-width:0;height:42px;padding:0 12px;border:1px solid #d6aa5c57;border-radius:9px;background:#00000061;color:#f6ead3;font:12.5px ui-monospace,Consolas,monospace}',
    '#mvPayPanel .i:focus{border-color:#e7bf6a;outline:0}',
    '#mvPayPanel .b{flex:0 0 auto;height:42px;padding:0 20px;border:1px solid #e2543a;border-radius:9px;background:linear-gradient(180deg,#e2543a,#b93a24);color:#fff7ea;font-family:inherit;font-weight:700;font-size:14px;cursor:pointer}',
    '#mvPayPanel .m{min-height:20px;margin:8px 0 0;font-size:12.5px;color:#b7a58a}',
    '#mvPayPanel .m.ok{color:#9fd89a}',
    '#mvPayPanel .m.er{color:#ff9d86}',
    '#mvPayPanel .f{margin:10px 0 0;font-size:11.5px;line-height:1.6;color:#8f8069}',
    '#mvPayPanel .x:focus-visible,#mvPayPanel .p:focus-visible,#mvPayPanel .b:focus-visible{outline:2px solid #e7bf6a;outline-offset:2px}',
    '@media (max-width:560px){#mvPayPanel{padding:10px}#mvPayPanel .c{padding:18px 15px 14px}#mvPayPanel .t{font-size:19px}#mvPayPanel .ps{grid-template-columns:repeat(2,1fr)}#mvPayPanel .p{min-height:96px}}'
  ].join('');

  var PANEL_HTML = [
    '<div class="c" tabindex="-1">',
    '<button type="button" class="x" id="mvpClose" aria-label="关闭解锁面板">×</button>',
    '<h2 class="t" id="mvpTitle">解锁完整版 · 无水印高清导出</h2>',
    '<p class="s">免费版：预览全片、导出 ≤ 12 秒带水印视频；解锁后：完整无水印 1080×1920 高清视频 + 全部配乐主题。</p>',
    '<p class="st" id="mvpState" hidden></p>',
    '<div class="ps" id="mvpPlans" role="group" aria-label="选择套餐"></div>',
    '<div class="h" id="mvpHow" hidden><p class="ht">获取解锁码 · 已选 <b id="mvpSel"></b></p><ol class="ol">',
    '<li>联系购买渠道：<b id="mvpChannel"></b>（由站长配置；本站不收集支付信息）</li>',
    '<li>按渠道说明支付，把「所选套餐 + 订单号」发给站长</li>',
    '<li>站长核对后发你一串 <code>MSK1.</code> 开头的解锁码（一单一码，请勿外传）</li>',
    '<li>把解锁码粘贴到下方输入框，点「兑换」</li></ol><div class="q" id="mvpQr" hidden></div></div>',
    '<div class="r"><label class="l" for="mvpCode">已有解锁码？粘贴到这里</label><div class="w">',
    '<input class="i" id="mvpCode" type="text" autocomplete="off" spellcheck="false" placeholder="MSK1.…">',
    '<button type="button" class="b" id="mvpRedeem">兑换</button></div>',
    '<p class="m" id="mvpMsg" role="status" aria-live="polite"></p></div>',
    '<p class="f">有效期自签发时刻起算；授权仅存本机浏览器，换设备或清数据后需重新兑换；订单、退款与补发请联系站长。</p>',
    '</div>'
  ].join('');

  function injectStyle() {
    var st;
    if (doc.getElementById(STYLE_ID)) { return; }
    st = doc.createElement('style');
    st.id = STYLE_ID;
    st.type = 'text/css';
    if (st.styleSheet) { st.styleSheet.cssText = CSS; } else { st.appendChild(doc.createTextNode(CSS)); }
    (doc.head || doc.documentElement).appendChild(st);
  }
  function byId(id) { return panel ? panel.querySelector('#' + id) : null; }
  function daysText(p) { return p.days >= 36500 ? '长期有效' : p.days + ' 天'; }
  function unitText(p) {
    if (p.id === 'single') { return '按条解锁'; }
    if (p.id === 'lifetime') { return '一次买断 · 长期有效'; }
    if (p.days >= 300) { return '约 ¥' + (Math.round(p.price * 30 / p.days * 10) / 10) + ' / 月'; }
    return '¥' + fmtPrice(p.price) + ' / ' + p.days + ' 天';
  }
  function renderPlans() {
    var box = byId('mvpPlans'), list = plans(), h = '', i, p;
    if (!box) { return; }
    for (i = 0; i < list.length; i++) {
      p = list[i];
      h += '<button type="button" class="p" data-plan="' + esc(p.id) + '" aria-pressed="' + (selectedPlan === p.id ? 'true' : 'false') +
        '" aria-label="' + esc(p.name + '，' + fmtPrice(p.price) + ' 元，' + daysText(p)) + '"><span class="n">' + esc(p.name) +
        '</span><span class="pr">¥' + esc(fmtPrice(p.price)) + '</span><span class="d">' + esc(daysText(p)) + '</span>' +
        (p.desc ? '<span class="ds">' + esc(p.desc) + '</span>' : '') +
        '<span class="u">' + esc(unitText(p) + (p.anchor ? ' · ' + p.anchor : '')) + '</span></button>';
    }
    box.innerHTML = h;
  }
  function setMsg(text, kind) {
    var el = byId('mvpMsg');
    if (el) { el.textContent = text || ''; el.className = 'm' + (kind ? ' ' + kind : ''); }
  }
  function refreshState() {
    var el = byId('mvpState'), st;
    if (!el) { return; }
    st = status();
    el.hidden = false; el.className = 'st';
    if (st.unlocked) {
      el.textContent = '当前已解锁：' + planName(st.plan) + ' · 到期 ' + fmtDate(st.exp);
    } else if (st.expired) {
      el.textContent = '上次授权（' + planName(st.lastPlan) + '）已于 ' + fmtDate(st.lastExp) + ' 到期，重新兑换新码即可恢复';
    } else if (st.reason && st.reason !== '尚未解锁') {
      el.textContent = '当前状态：' + st.reason;
    } else { el.textContent = ''; el.hidden = true; }
  }
  function selectPlan(id) {
    var box = byId('mvpPlans'), how = byId('mvpHow'), q = quote(id), btns, i, sel, ch, qrBox, qr, img, sales;
    selectedPlan = id;
    if (box) {
      btns = box.querySelectorAll('.p');
      for (i = 0; i < btns.length; i++) { btns[i].setAttribute('aria-pressed', btns[i].getAttribute('data-plan') === id ? 'true' : 'false'); }
    }
    if (!how) { return; }
    if (!q.ok) { how.hidden = true; return; }
    sel = byId('mvpSel');
    if (sel) { sel.textContent = q.name + ' ¥' + fmtPrice(q.price) + ' · ' + daysText({ days: q.days }); }
    sales = (api && api.sales) || {};
    ch = byId('mvpChannel');
    if (ch) { ch.textContent = String(sales.channel || '请联系站长获取购买方式'); }
    qrBox = byId('mvpQr');
    if (qrBox) {
      while (qrBox.firstChild) { qrBox.removeChild(qrBox.firstChild); }
      qr = sales.qr ? String(sales.qr) : '';
      if (qr) { img = doc.createElement('img'); img.src = qr; img.alt = '收款码（由站长配置）'; img.style.maxWidth = '132px'; qrBox.appendChild(img); }
      qrBox.hidden = !qr;
    }
    how.hidden = false;
  }
  function focusables() {
    var sel = 'button,a[href],input,select,textarea,[tabindex]:not([tabindex="-1"])', all, out = [], i, el;
    if (!panel) { return out; }
    all = panel.querySelectorAll(sel);
    for (i = 0; i < all.length; i++) {
      el = all[i];
      if (el.disabled || el.hidden || el.getClientRects().length === 0) { continue; }
      if (el.closest && el.closest('[hidden]')) { continue; }
      out.push(el);
    }
    return out;
  }
  function focusInitial() {
    var card, f;
    if (!panel) { return; }
    card = panel.querySelector('.c');
    f = focusables();
    try { if (card && card.focus) { card.focus(); } else if (f.length) { f[0].focus(); } } catch (e) { /* ignore */ }
  }
  function handleKey(e) {
    var k = e.key || '', c = e.keyCode || 0, f, first, last, a, inside, card;
    if (!panel) { return; }
    if (k === 'Escape' || k === 'Esc' || c === 27) {
      e.preventDefault();
      if (e.stopPropagation) { e.stopPropagation(); }
      closePanel();
      return;
    }
    if (k !== 'Tab' && c !== 9) { return; }
    f = focusables();
    if (!f.length) { e.preventDefault(); return; }
    first = f[0]; last = f[f.length - 1]; a = doc.activeElement;
    inside = !!(a && panel.contains(a)); card = panel.querySelector('.c');
    if (e.shiftKey ? (!inside || a === first || a === card) : (!inside || a === last || a === card)) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
    }
  }
  function doRedeem() {
    var input = byId('mvpCode'), btn = byId('mvpRedeem'), raw = input ? input.value : '';
    if (busy || !panel) { return; }
    if (!normCode(raw)) { setMsg(ERR_EMPTY, 'er'); if (input) { input.focus(); } return; }
    busy = true;
    if (btn) { btn.disabled = true; btn.textContent = '校验中…'; }
    setMsg('正在校验解锁码…', '');
    redeem(raw).then(function (res) {
      var st;
      busy = false;
      if (!panel) { return; }
      if (btn) { btn.disabled = false; btn.textContent = '兑换'; }
      if (res && res.ok) {
        if (input) { input.value = ''; }
        st = status();
        setMsg('已解锁 · 到期 ' + fmtDate(res.exp), 'ok');
        refreshState();
        try { if (typeof onDoneCb === 'function') { onDoneCb(st); } } catch (e) { /* 回调异常不影响面板 */ }
      } else {
        setMsg(res && res.reason ? res.reason : ERR_INVALID, 'er');
        try { if (input) { input.focus(); input.select(); } } catch (e2) { /* ignore */ }
      }
    });
  }
  function openPanel(onDone) {
    var overlay;
    if (typeof onDone === 'function') { onDoneCb = onDone; }
    if (panel) { refreshState(); focusInitial(); return; }
    if (!doc.body) { return; }
    injectStyle();
    lastFocus = doc.activeElement || null;
    selectedPlan = null; busy = false;
    overlay = doc.createElement('div');
    overlay.id = PANEL_ID;
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'mvpTitle');
    overlay.innerHTML = PANEL_HTML;
    doc.body.appendChild(overlay);
    panel = overlay;
    overlay.addEventListener('click', function (e) {
      var t = e.target || e.srcElement;
      if (t === overlay) { closePanel(); return; }
      while (t && t !== overlay) {
        if (t.id === 'mvpClose') { closePanel(); return; }
        if (t.id === 'mvpRedeem') { doRedeem(); return; }
        if (t.getAttribute && t.getAttribute('data-plan')) { selectPlan(t.getAttribute('data-plan')); return; }
        t = t.parentNode;
      }
    });
    overlay.addEventListener('keydown', function (e) {
      if (e.target && e.target.id === 'mvpCode' && ((e.key || '') === 'Enter' || e.keyCode === 13)) { e.preventDefault(); doRedeem(); }
    });
    overlay.addEventListener('input', function (e) {
      var m;
      if (e.target && e.target.id === 'mvpCode') { m = byId('mvpMsg'); if (m && m.className.indexOf('er') >= 0) { setMsg('', ''); } }
    });
    doc.addEventListener('keydown', handleKey, true);
    renderPlans();
    refreshState();
    focusInitial();
  }
  function closePanel() {
    var overlay = panel, lf = lastFocus;
    if (!overlay) { return; }
    panel = null; lastFocus = null; busy = false; selectedPlan = null;
    try { doc.removeEventListener('keydown', handleKey, true); } catch (e) { /* ignore */ }
    if (overlay.parentNode) { overlay.parentNode.removeChild(overlay); }
    try { if (lf && lf.focus && doc.documentElement.contains(lf)) { lf.focus(); } } catch (e2) { /* ignore */ }
  }

  var api = {
    previewLimit: PREVIEW_LIMIT,
    /* 站长可改：收款渠道文案与收款码地址（留空不显示；点选套餐后显示） */
    sales: { channel: '（请站长填写：微信 / 支付宝 / 爱发电 / 闲鱼店铺）', qr: '' },
    plans: plans,
    status: status,
    quote: quote,
    redeem: redeem,
    canExport: canExport,
    openPanel: openPanel,
    closePanel: closePanel
  };
  root.MingshiPay = api;
})(typeof window !== 'undefined' ? window : this);

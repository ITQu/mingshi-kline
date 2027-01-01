/*!
 * 命势 K-LINE · 隐私与 Cookie 同意条（assets/js/consent.js）
 * ---------------------------------------------------------------------------
 * 纯原生 IIFE，无任何依赖；只注入一个 <style> 与一个底部非遮挡条，不改 index.html / style.css。
 * 对外 API：window.MingshiConsent = { version, key, get(), set({ads, analytics}), onChange(cb), open(), close() }
 *
 * 存储：localStorage['mingshi.consent'] = {"version":1,"ads":false,"analytics":false,"ts":"<ISO 时间>"}
 *   · 没有记录 / 记录损坏 / 版本不符  → 视为「未选择」，get() 返回 {decided:false, ads:false, analytics:false}
 *   · 只有用户明确点「全部同意」（或调用 set({ads:true, ...})）后，dataset.consent 才为 'ads'
 *   · 其余任何情况 dataset.consent 均为 'essential'（默认零第三方请求）
 *
 * 事件：每次选择变化（本页点击、set()、其他标签页 storage 同步）都会
 *   1) 更新 document.documentElement.dataset.consent（'ads' | 'essential'）
 *   2) window.dispatchEvent(new CustomEvent('mingshi:consent', { detail: {decided, ads, analytics} }))
 *   3) 依次调用 onChange() 注册的回调
 *
 * 说明：
 *   · 同意条 z-index 380：低于弹窗 .modal(400) 与 toast(.toast-wrap 500)、高于 boot 遮罩(300)；
 *     它不锁滚动、不抢焦点、无遮罩，不挡主操作。同意条可见时，toast 会被顶到同意条上方（见注入 CSS 末尾）。
 *   · <script src="assets/js/consent.js" data-auto="off"> 可关闭「首次访问自动显示」，仅由 open() 唤起
 *     （privacy.html 用这种方式，由页内的「管理隐私偏好」按钮调用 open()）。
 *   · 页面里任何带 data-consent-open 属性的元素（如页脚 <button type="button" data-consent-open>隐私偏好</button>）
 *     被点击时会自动调用 open()，无需额外脚本。
 *   · 脚本重复加载幂等：已有 window.MingshiConsent.__msc === true 时直接返回，不会注入第二个条/样式。
 *   · localStorage 不可用（隐私模式、file:// 被禁等）时全部 try/catch：选择只在当前页面会话内生效。
 * ---------------------------------------------------------------------------
 */
(function (window, document) {
  'use strict';

  var VERSION = 1;
  var STORE_KEY = 'mingshi.consent';
  var STYLE_ID = 'mingshiConsentStyle';
  var BAR_ID = 'mingshiConsentBar';
  var EVENT_NAME = 'mingshi:consent';

  /* 幂等：同一页面里脚本被加载第二次时直接退出（不覆盖、不重复注入） */
  if (window.MingshiConsent && window.MingshiConsent.__msc === true) return;

  var root = document.documentElement;
  var scriptEl = document.currentScript || null;
  var autoShow = true;
  try {
    if (scriptEl && String(scriptEl.getAttribute('data-auto') || '').toLowerCase() === 'off') autoShow = false;
  } catch (e) { autoShow = true; }

  /* ------------------------------ 状态 ------------------------------ */
  /* state = {decided:boolean, ads:boolean, analytics:boolean} */
  var state = { decided: false, ads: false, analytics: false };
  var listeners = [];
  var bar = null;        // 同意条根元素
  var stateEl = null;    // 条内「当前选择」提示
  var lastFocus = null;  // 由用户操作唤起时记录触发前的焦点，关闭后归还
  var resizeObs = null;
  var uiReady = false;

  function snapshot() {
    return { decided: state.decided === true, ads: state.ads === true, analytics: state.analytics === true };
  }

  function readRecord() {
    try {
      var raw = window.localStorage.getItem(STORE_KEY);
      if (!raw) return null;
      var o = JSON.parse(raw);
      if (!o || typeof o !== 'object' || Object.prototype.toString.call(o) === '[object Array]') return null;
      if (Number(o.version) !== VERSION) return null;
      if (typeof o.ads !== 'boolean' || typeof o.analytics !== 'boolean') return null;
      return { version: VERSION, ads: o.ads, analytics: o.analytics, ts: (typeof o.ts === 'string' || typeof o.ts === 'number') ? o.ts : null };
    } catch (e) { return null; }
  }

  function toState(rec) {
    if (!rec) return { decided: false, ads: false, analytics: false };
    return { decided: true, ads: rec.ads === true, analytics: rec.analytics === true };
  }

  function sameState(a, b) {
    return !!a && !!b && a.decided === b.decided && a.ads === b.ads && a.analytics === b.analytics;
  }

  function applyDataset() {
    try {
      root.dataset.consent = (state.decided === true && state.ads === true) ? 'ads' : 'essential';
    } catch (e) { /* 极老浏览器无 dataset：忽略，消费方仍可用 get() */ }
  }

  /* ------------------------------ 事件 ------------------------------ */
  function emit() {
    var detail = snapshot();
    var i;
    for (i = 0; i < listeners.length; i++) {
      try { listeners[i](detail); } catch (e) { /* 单个回调出错不影响其他回调与事件派发 */ }
    }
    try {
      var ev;
      if (typeof window.CustomEvent === 'function') {
        ev = new window.CustomEvent(EVENT_NAME, { detail: detail });
      } else {
        ev = document.createEvent('CustomEvent');
        ev.initCustomEvent(EVENT_NAME, false, false, detail);
      }
      window.dispatchEvent(ev);
    } catch (e2) { /* ignore */ }
  }

  /* ------------------------------ 样式 ------------------------------ */
  /* 全部规则以 #mingshiConsentBar / html.msc-open 限定，避免影响宿主页面；只用系统字体栈。 */
  var CSS = [
    '#mingshiConsentBar.msc-bar[hidden]{display:none !important}',
    '#mingshiConsentBar.msc-bar{',
    '  position:fixed;left:50%;bottom:calc(14px + env(safe-area-inset-bottom,0px));z-index:380;',
    '  display:flex;flex-direction:column;gap:10px;',
    '  width:calc(100% - 28px);max-width:720px;margin:0;padding:15px 18px;',
    '  box-sizing:border-box;text-align:left;',
    '  color:#f1e8d4;font-family:"Noto Sans SC","PingFang SC","Microsoft YaHei","Hiragino Sans GB",sans-serif;',
    '  font-size:13.5px;font-weight:400;line-height:1.7;letter-spacing:.01em;',
    '  background:rgba(13,18,16,.95);',
    '  border:1px solid rgba(211,173,110,.42);border-radius:16px;',
    '  box-shadow:0 24px 64px -24px rgba(0,0,0,.92),0 0 0 1px rgba(0,0,0,.35),inset 0 1px 0 rgba(255,255,255,.05);',
    '  -webkit-backdrop-filter:blur(14px) saturate(1.2);backdrop-filter:blur(14px) saturate(1.2);',
    '  transform:translateX(-50%);',
    '  animation:msc-rise-x .34s cubic-bezier(.16,1,.3,1) both;',
    '}',
    '#mingshiConsentBar .msc-text{margin:0;padding:0;color:#ece4d2;font-size:inherit;line-height:1.72;text-indent:0}',
    '#mingshiConsentBar .msc-link{color:#f1d59d;text-decoration:underline;text-decoration-color:rgba(211,173,110,.6);text-decoration-thickness:1px;text-underline-offset:3px;border-radius:3px;white-space:nowrap}',
    '#mingshiConsentBar .msc-link:hover{color:#fff3d6;text-decoration-color:#f1d59d}',
    '#mingshiConsentBar .msc-actions{display:flex;align-items:center;flex-wrap:wrap;gap:8px 10px;margin:0;padding:0}',
    '#mingshiConsentBar .msc-state{flex:1 1 160px;min-width:0;margin:0;padding:0;font-size:12px;line-height:1.5;color:#a6a497}',
    '#mingshiConsentBar .msc-state[hidden]{display:none}',
    '#mingshiConsentBar .msc-btn{',
    '  -webkit-appearance:none;appearance:none;flex:0 0 auto;min-height:40px;margin:0;padding:8px 20px;',
    '  border-radius:999px;border:1px solid rgba(211,173,110,.55);background:rgba(211,173,110,.1);',
    '  color:#f6e3bb;font-family:inherit;font-size:13.5px;font-weight:600;line-height:1.4;letter-spacing:.04em;',
    '  cursor:pointer;transition:background .2s ease,border-color .2s ease,color .2s ease,transform .12s ease;',
    '}',
    '#mingshiConsentBar .msc-btn:hover{background:rgba(211,173,110,.2);border-color:rgba(241,213,157,.8);color:#fff3d6}',
    '#mingshiConsentBar .msc-btn:active{transform:translateY(1px)}',
    '#mingshiConsentBar .msc-btn:focus-visible,#mingshiConsentBar .msc-link:focus-visible{outline:2px solid #f1d59d;outline-offset:2px}',
    '#mingshiConsentBar .msc-btn:focus:not(:focus-visible){outline:none}',
    '@keyframes msc-rise-x{from{opacity:0;transform:translate(-50%,16px)}to{opacity:1;transform:translate(-50%,0)}}',
    '@keyframes msc-rise-y{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:translateY(0)}}',
    'html.msc-open .toast-wrap{bottom:calc(22px + var(--msc-bar-h,104px))}',
    '@media (max-width:600px){',
    '  #mingshiConsentBar.msc-bar{',
    '    left:0;right:0;bottom:0;width:100%;max-width:none;transform:none;',
    '    border-radius:16px 16px 0 0;border-left:0;border-right:0;border-bottom:0;',
    '    padding:13px calc(16px + env(safe-area-inset-right,0px)) calc(13px + env(safe-area-inset-bottom,0px)) calc(16px + env(safe-area-inset-left,0px));',
    '    font-size:13px;gap:10px;animation-name:msc-rise-y;',
    '  }',
    '  #mingshiConsentBar .msc-text{font-size:13px;line-height:1.72}',
    '  #mingshiConsentBar .msc-actions{gap:8px}',
    '  #mingshiConsentBar .msc-state{flex-basis:100%}',
    '  #mingshiConsentBar .msc-btn{flex:1 1 0;min-width:0;min-height:44px;padding:8px 12px}',
    '  html.msc-open .toast-wrap{bottom:calc(14px + var(--msc-bar-h,136px))}',
    '}',
    '@media (prefers-reduced-motion:reduce){',
    '  #mingshiConsentBar.msc-bar{animation:none !important}',
    '  #mingshiConsentBar .msc-btn{transition:none !important}',
    '}'
  ].join('\n');

  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = CSS;
    (document.head || root).appendChild(st);
  }

  /* ------------------------------ DOM ------------------------------ */
  function stateText() {
    if (state.decided !== true) return '';
    if (state.ads && state.analytics) return '当前选择：全部同意（可随时改回「仅必要」）';
    if (!state.ads && !state.analytics) return '当前选择：仅必要（未启用广告与统计）';
    return '当前选择：广告' + (state.ads ? '已同意' : '未同意') + '，统计' + (state.analytics ? '已同意' : '未同意');
  }

  function renderStateText() {
    if (!stateEl) return;
    var txt = stateText();
    stateEl.textContent = txt;
    stateEl.hidden = !txt;
    measure();
  }

  function measure() {
    if (!bar || bar.hidden) return;
    var h = bar.offsetHeight || 0;
    if (h > 0) {
      try { root.style.setProperty('--msc-bar-h', Math.ceil(h) + 'px'); } catch (e) {}
    }
  }

  function ensureBar() {
    if (bar) return bar;
    if (!document.body) return null;

    var b = document.createElement('div');
    b.className = 'msc-bar';
    b.id = BAR_ID;
    b.setAttribute('role', 'dialog');
    b.setAttribute('aria-modal', 'false');
    b.setAttribute('aria-label', '隐私与 Cookie 选择');
    b.hidden = true;

    var p = document.createElement('p');
    p.className = 'msc-text';
    p.appendChild(document.createTextNode('本站默认只在你的浏览器本地保存数据；若你同意，我们才会启用第三方广告与匿名访问统计，用来维持这个免费工具。详见 '));
    var a = document.createElement('a');
    a.className = 'msc-link';
    a.href = 'privacy.html';
    a.textContent = '隐私说明';
    p.appendChild(a);
    p.appendChild(document.createTextNode('。'));
    b.appendChild(p);

    var actions = document.createElement('div');
    actions.className = 'msc-actions';

    var hint = document.createElement('span');
    hint.className = 'msc-state';
    hint.hidden = true;
    actions.appendChild(hint);
    stateEl = hint;

    var btnNo = document.createElement('button');
    btnNo.type = 'button';
    btnNo.className = 'msc-btn';
    btnNo.setAttribute('data-msc-choice', 'essential');
    btnNo.textContent = '仅必要';
    actions.appendChild(btnNo);

    var btnAll = document.createElement('button');
    btnAll.type = 'button';
    btnAll.className = 'msc-btn';
    btnAll.setAttribute('data-msc-choice', 'all');
    btnAll.textContent = '全部同意';
    actions.appendChild(btnAll);

    b.appendChild(actions);

    b.addEventListener('click', function (e) {
      var t = e.target;
      while (t && t !== b) {
        if (t.getAttribute && t.getAttribute('data-msc-choice')) break;
        t = t.parentNode;
      }
      if (!t || t === b || !t.getAttribute) return;
      var choice = t.getAttribute('data-msc-choice');
      if (choice === 'essential') set({ ads: false, analytics: false });
      else if (choice === 'all') set({ ads: true, analytics: true });
    });

    document.body.appendChild(b);
    bar = b;
    uiReady = true;
    watchSize();
    return bar;
  }

  function watchSize() {
    if (resizeObs || typeof window.ResizeObserver !== 'function' || !bar) return;
    try {
      resizeObs = new window.ResizeObserver(function () { measure(); });
      resizeObs.observe(bar);
    } catch (e) { resizeObs = null; }
  }

  function focusFirst() {
    if (!bar) return;
    var btn = bar.querySelector('.msc-btn');
    if (!btn) return;
    try { btn.focus({ preventScroll: true }); } catch (e) { try { btn.focus(); } catch (e2) {} }
  }

  function showBar(moveFocus) {
    if (!document.body) return;
    ensureStyle();
    if (!ensureBar()) return;
    if (bar.hidden) {
      lastFocus = document.activeElement || null;
      bar.hidden = false;
      try { root.classList.add('msc-open'); } catch (e) {}
      renderStateText();
      measure();
    }
    if (moveFocus === true) focusFirst();
  }

  function hideBar(restoreFocus) {
    if (!bar || bar.hidden) {
      try { root.classList.remove('msc-open'); } catch (e) {}
      return;
    }
    var hadFocus = !!(document.activeElement && bar.contains(document.activeElement));
    bar.hidden = true;
    try { root.classList.remove('msc-open'); } catch (e) {}
    try { root.style.removeProperty('--msc-bar-h'); } catch (e2) {}
    if (restoreFocus === true && hadFocus && lastFocus && lastFocus !== document.body && document.documentElement.contains(lastFocus) && typeof lastFocus.focus === 'function') {
      try { lastFocus.focus({ preventScroll: true }); } catch (e3) {}
    }
    lastFocus = null;
  }

  /* ------------------------------ 公开 API ------------------------------ */
  function get() {
    return snapshot();
  }

  /* set({ads, analytics})：显式写入选择（等同用户点「全部同意」/「仅必要」） */
  function set(choice) {
    choice = (choice && typeof choice === 'object') ? choice : {};
    var rec = {
      version: VERSION,
      ads: choice.ads === true,
      analytics: choice.analytics === true,
      ts: new Date().toISOString()
    };
    try {
      window.localStorage.setItem(STORE_KEY, JSON.stringify(rec));
    } catch (e) { /* 存储不可用：本次会话内仍按所选生效，刷新后需重新选择 */ }
    state = toState(rec);
    applyDataset();
    renderStateText();
    hideBar(true);
    emit();
    return snapshot();
  }

  function onChange(cb) {
    if (typeof cb !== 'function') return function () {};
    listeners.push(cb);
    return function () {
      var i = listeners.indexOf(cb);
      if (i !== -1) listeners.splice(i, 1);
    };
  }

  /* open()：重新显示同意条（页脚「隐私偏好」/ 隐私说明页按钮调用），并把焦点移到第一个按钮 */
  function open() {
    showBar(true);
  }

  /* close()：收起同意条，不改变已有选择 */
  function close() {
    hideBar(true);
  }

  /* ------------------------------ 启动 ------------------------------ */
  /* 委托监听 [data-consent-open]：页脚「隐私偏好」按钮或隐私页按钮只需写
     <button type="button" data-consent-open>隐私偏好</button>，无需任何额外脚本。 */
  function onDocClick(e) {
    var t = e.target;
    while (t && t !== document) {
      if (t.getAttribute && t.getAttribute('data-consent-open') !== null) {
        if (t.tagName === 'A') { try { e.preventDefault(); } catch (e2) {} }
        if (t.disabled === true) return;
        open();
        return;
      }
      t = t.parentNode;
    }
  }

  function init() {
    ensureStyle();
    state = toState(readRecord());
    applyDataset();
    document.addEventListener('click', onDocClick);
    if (state.decided !== true && autoShow) showBar(false);
  }

  /* 其他标签页更改选择：同步 dataset、提示文字并派发事件（storage 事件不会在本标签页触发） */
  window.addEventListener('storage', function (e) {
    if (e && e.key !== null && e.key !== STORE_KEY) return;
    var next = toState(readRecord());
    if (sameState(next, state)) return;
    state = next;
    applyDataset();
    renderStateText();
    if (state.decided === true) hideBar(false);
    emit();
  });

  window.addEventListener('resize', measure);

  var api = {
    version: VERSION,
    key: STORE_KEY,
    get: get,
    set: set,
    onChange: onChange,
    open: open,
    close: close,
    __msc: true
  };
  try { window.MingshiConsent = api; } catch (e) { window.MingshiConsent = api; }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window, document);

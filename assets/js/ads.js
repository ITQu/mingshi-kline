/* ==========================================================================
   命势 K-LINE · ads.js —— 广告位控制器（window.MingshiAds）
   --------------------------------------------------------------------------
   设计原则
     1. 默认离线可用、零第三方请求：window.MINGSHI_ADS 未定义 / enabled 非严格
        true / provider 不是 'adsense' 或 'custom' / 必填项缺失 → 只渲染占位
        「广告位 · 预留」，不创建任何 <script>/<iframe>/<img> 外部节点、不发请求。
     2. 任何真实广告（adsense / custom）都要先取得广告同意：
        localStorage['mingshi.consent'] 为 JSON 对象且 ads === true
        （或收到 CustomEvent 'mingshi:consent' 且 detail.ads 为布尔值）。
        撤回同意（ads !== true）立即移除 <ins>/自售内容并恢复占位。
     3. AdSense 懒加载：IntersectionObserver 进入视口 200px 内才加载脚本与推广告，
        每页最多渲染 maxLoads（默认 2）个 AdSense 容器；同一容器撤回/重新同意后复用，
       不占新名额；脚本只注入一次。
     4. 全部逻辑包在 try/catch 中静默失败，广告位永远不能影响主站功能。

   配置（放在 index.html 里、本文件之前；一行即可）：
     <script>
       window.MINGSHI_ADS = {
         enabled: true,                      // 必须严格为 true；缺省 false
         provider: 'adsense',                // 'placeholder'(默认) | 'adsense' | 'custom'
         client: 'ca-pub-1234567890123456',  // AdSense 发布商 ID
         slots: {                            // data-ad-slot → AdSense 广告单元 ID
           'landing-mid': '1234567890',
           'dash-verdict': '0987654321'
         }
       };
     </script>
     <script src="assets/js/ads.js"></script>

   可选配置（一般不用写）：
     consentKey: 'mingshi.consent'   同意记录键（JSON，{ ads: true } 表示同意广告）
     placeholderText: '广告位 · 预留'
     tagText: '广告'
     rootMargin: '200px'             IO 预加载边距
     maxLoads: 2                     每页最多在几个 .ad-slot 容器里渲染 AdSense（按容器计）
     collapseOnFail: true            加载失败/未填充时收起为 0 高；false 则保留占位
     fillTimeout: 12000              等待 AdSense 填充的超时（ms），0 = 不启用超时
     adsenseFormat: 'auto'           ins 的 data-ad-format
     fullWidthResponsive: true       ins 是否加 data-full-width-responsive="true"
     scriptSrc: 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js'

   provider:'custom'（自售 / 赞助位）——写在广告位容器上：
     <div class="ad-slot" data-ad-slot="landing-mid" role="complementary" aria-label="广告位"
          data-ad-img="assets/sponsor/tea.png"     <!-- https:// 或站内相对路径；也支持 data:image -->
          data-ad-href="https://sponsor.example/"  <!-- 仅允许 https:// -->
          data-ad-title="赞助商标题" data-ad-text="一句话说明" data-ad-cta="了解详情"
          data-ad-alt="图片替代文字"></div>
     或 data-ad-html="<p>…</p>"（白名单清洗后的简单图文，链接同样强制 https + sponsored）。
     外链统一 rel="sponsored noopener" target="_blank"。

   公开接口：
     MingshiAds.refresh()  重新扫描 .ad-slot[data-ad-slot] 并按当前配置/同意状态同步
                           （幂等：重复调用不会重复注入占位、ins 或重复 push）
     MingshiAds.state()    { enabled, provider, consent, script, pushes, slots:{…} } 只读快照
     MingshiAds.version    '1.0.0'
   也可在 window 上派发事件 'mingshi:ads-refresh' 触发一次异步 refresh。
   ========================================================================== */
(function (window, document) {
  'use strict';

  var VERSION = '1.0.0';
  var SLOT_SELECTOR = '.ad-slot[data-ad-slot]';
  var CONSENT_KEY = 'mingshi.consent';
  var AD_SCRIPT_PREFIX = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js';
  var SCRIPT_ID = 'mingshi-adsense-js';
  var SCRIPT_TIMEOUT = 15000;

  var CLIENT_RE = /^ca-pub-\d{10,20}$/;
  var SLOT_ID_RE = /^\d{5,20}$/;

  var DEFAULTS = {
    enabled: false,
    provider: 'placeholder',
    client: '',
    slots: null,
    consentKey: CONSENT_KEY,
    placeholderText: '广告位 · 预留',
    tagText: '广告',
    rootMargin: '200px',
    maxLoads: 2,
    collapseOnFail: true,
    fillTimeout: 12000,
    adsenseFormat: 'auto',
    fullWidthResponsive: true,
    scriptSrc: AD_SCRIPT_PREFIX
  };

  /* ------------------------------------------------------------------ *
   * 运行时状态
   * ------------------------------------------------------------------ */
  var rt = {
    started: false,
    scriptState: 'idle',   // idle | loading | loaded | failed
    scriptWaiters: [],
    pushCount: 0,          // 累计 push 次数（含撤回后重新同意造成的重复计数，仅作诊断）
    mounted: [],           // 已经 push 过 AdSense 的容器元素（用于 maxLoads 名额）
    records: [],           // 每个广告位容器一条记录
    eventConsent: null,    // 'mingshi:consent' 事件带来的临时同意（boolean | null）
    scheduled: false
  };

  /* ------------------------------------------------------------------ *
   * 小工具
   * ------------------------------------------------------------------ */
  function trim(s) { return String(s).replace(/^\s+|\s+$/g, ''); }

  function has(arr, item) {
    for (var i = 0; i < arr.length; i++) { if (arr[i] === item) return true; }
    return false;
  }

  function clearChildren(el) {
    while (el && el.firstChild) { el.removeChild(el.firstChild); }
  }

  function isConnected(el) {
    if (!el) { return false; }
    if (typeof el.isConnected === 'boolean') { return el.isConnected; }
    return !!(document.documentElement && document.documentElement.contains(el));
  }

  /* ------------------------------------------------------------------ *
   * 配置与同意
   * ------------------------------------------------------------------ */
  function readConfig() {
    var raw = (window.MINGSHI_ADS && typeof window.MINGSHI_ADS === 'object') ? window.MINGSHI_ADS : null;
    var cfg = {}, k;
    for (k in DEFAULTS) {
      if (Object.prototype.hasOwnProperty.call(DEFAULTS, k)) { cfg[k] = DEFAULTS[k]; }
    }
    if (raw) {
      for (k in DEFAULTS) {
        if (Object.prototype.hasOwnProperty.call(DEFAULTS, k) && raw[k] !== undefined && raw[k] !== null) {
          cfg[k] = raw[k];
        }
      }
    }
    cfg.enabled = cfg.enabled === true; // 必须严格为 true
    cfg.provider = (typeof cfg.provider === 'string' && trim(cfg.provider)) ? trim(cfg.provider).toLowerCase() : 'placeholder';
    cfg.client = (typeof cfg.client === 'string') ? trim(cfg.client) : '';
    cfg.slots = (cfg.slots && typeof cfg.slots === 'object') ? cfg.slots : {};
    cfg.consentKey = (typeof cfg.consentKey === 'string' && cfg.consentKey) ? cfg.consentKey : CONSENT_KEY;
    cfg.placeholderText = (typeof cfg.placeholderText === 'string' && cfg.placeholderText) ? cfg.placeholderText : DEFAULTS.placeholderText;
    cfg.tagText = (typeof cfg.tagText === 'string' && cfg.tagText) ? cfg.tagText : DEFAULTS.tagText;
    cfg.rootMargin = (typeof cfg.rootMargin === 'string' && cfg.rootMargin) ? cfg.rootMargin : DEFAULTS.rootMargin;
    cfg.maxLoads = (typeof cfg.maxLoads === 'number' && isFinite(cfg.maxLoads) && cfg.maxLoads >= 0) ? Math.floor(cfg.maxLoads) : DEFAULTS.maxLoads;
    cfg.collapseOnFail = cfg.collapseOnFail !== false;
    cfg.fillTimeout = (typeof cfg.fillTimeout === 'number' && isFinite(cfg.fillTimeout) && cfg.fillTimeout >= 0) ? cfg.fillTimeout : DEFAULTS.fillTimeout;
    cfg.adsenseFormat = (typeof cfg.adsenseFormat === 'string' && cfg.adsenseFormat) ? cfg.adsenseFormat : 'auto';
    cfg.fullWidthResponsive = cfg.fullWidthResponsive !== false;
    cfg.scriptSrc = (typeof cfg.scriptSrc === 'string' && cfg.scriptSrc) ? cfg.scriptSrc : AD_SCRIPT_PREFIX;
    return cfg;
  }

  // 广告同意：优先事件带来的最新值，其次 localStorage['mingshi.consent'] 的 ads === true
  function consentGranted(cfg) {
    if (rt.eventConsent === true) { return true; }
    if (rt.eventConsent === false) { return false; }
    try {
      var raw = window.localStorage.getItem(cfg.consentKey || CONSENT_KEY);
      if (raw === null || raw === undefined || raw === '') { return false; }
      var parsed = JSON.parse(raw);
      return !!(parsed && typeof parsed === 'object' && parsed.ads === true);
    } catch (e) {
      return false;
    }
  }

  function slotIdFromConfig(cfg, slotId) {
    var v = cfg.slots ? cfg.slots[slotId] : null;
    if (typeof v === 'number' && isFinite(v)) { v = String(v); }
    if (typeof v !== 'string') { return ''; }
    v = trim(v);
    return SLOT_ID_RE.test(v) ? v : '';
  }

  /* ------------------------------------------------------------------ *
   * URL / HTML 安全
   * ------------------------------------------------------------------ */
  // 外链只允许绝对 https://
  function safeHttpsUrl(raw) {
    if (typeof raw !== 'string') { return ''; }
    var s = trim(raw);
    if (!s || !/^https:\/\//i.test(s)) { return ''; }
    try {
      if (typeof window.URL === 'function') {
        var u = new window.URL(s);
        if (u.protocol !== 'https:') { return ''; }
        return u.href;
      }
    } catch (e) {
      return '';
    }
    return s;
  }

  // 图片地址：https://、data:image/*;base64 或站内相对路径（file:// 下也能用本地赞助图）
  function safeImgSrc(raw) {
    if (typeof raw !== 'string') { return ''; }
    var s = trim(raw);
    if (!s) { return ''; }
    if (/^https:\/\//i.test(s)) { return s; }
    if (/^data:image\/(?:png|jpe?g|webp|gif|avif);base64,[a-z0-9+\/=]+$/i.test(s)) { return s; }
    if (/^[a-z][a-z0-9+.\-]*:/i.test(s)) { return ''; } // 其它协议（http: / javascript: / data:text…）拒绝
    if (s.indexOf('//') === 0) { return ''; }            // 协议相对 URL 拒绝
    return s;                                            // 相对路径
  }

  var ALLOWED_TAGS = {
    A: 1, IMG: 1, P: 1, BR: 1, STRONG: 1, B: 1, EM: 1, I: 1, SMALL: 1, SPAN: 1, DIV: 1,
    H3: 1, H4: 1, UL: 1, OL: 1, LI: 1, FIGURE: 1, FIGCAPTION: 1
  };
  var ALLOWED_ATTRS = { href: 1, src: 1, alt: 1, title: 1, width: 1, height: 1 };
  var DROP_SUBTREE = {
    SCRIPT: 1, STYLE: 1, IFRAME: 1, OBJECT: 1, EMBED: 1, LINK: 1, META: 1, BASE: 1, FORM: 1,
    INPUT: 1, BUTTON: 1, SELECT: 1, TEXTAREA: 1, SVG: 1, MATH: 1, TEMPLATE: 1, NOSCRIPT: 1,
    VIDEO: 1, AUDIO: 1, CANVAS: 1, SOURCE: 1, TRACK: 1, PICTURE: 1
  };

  // 把一段不可信 HTML 拆成「只含白名单标签/属性」的 DOM 节点数组（在惰性文档里解析，不执行脚本、不加载资源）
  function collectSanitized(srcParent, out) {
    var kids = srcParent.childNodes;
    for (var i = 0; i < kids.length; i++) {
      var n = kids[i];
      if (n.nodeType === 3) {
        out.push(document.createTextNode(n.nodeValue));
        continue;
      }
      if (n.nodeType !== 1) { continue; }
      var tag = String(n.tagName || '').toUpperCase();
      if (DROP_SUBTREE[tag]) { continue; }
      if (!ALLOWED_TAGS[tag]) { collectSanitized(n, out); continue; } // 未知标签去壳留字
      var el = document.createElement(tag.toLowerCase());
      var attrs = n.attributes || [];
      for (var j = 0; j < attrs.length; j++) {
        var name = String(attrs[j].name || '').toLowerCase();
        var val = attrs[j].value;
        if (!ALLOWED_ATTRS[name]) { continue; } // 含所有 on* 事件、style、class、id…
        if (name === 'href') {
          var href = safeHttpsUrl(val);
          if (href) { el.setAttribute('href', href); }
        } else if (name === 'src') {
          var src = safeImgSrc(val);
          if (src) {
            el.setAttribute('src', src);
            el.setAttribute('alt', '');
            el.setAttribute('loading', 'lazy');
            el.setAttribute('decoding', 'async');
          }
        } else if (name === 'alt' || name === 'title') {
          el.setAttribute(name, String(val).slice(0, 200));
        } else if (name === 'width' || name === 'height') {
          if (/^\d{1,4}$/.test(trim(val))) { el.setAttribute(name, trim(val)); }
        }
      }
      if (tag === 'A') {
        if (!el.getAttribute('href')) { collectSanitized(n, out); continue; } // 无合法链接 → 去壳
        el.setAttribute('target', '_blank');
        el.setAttribute('rel', 'sponsored noopener');
      }
      if (tag === 'IMG' && !el.getAttribute('src')) { continue; }
      var kidsOut = [];
      collectSanitized(n, kidsOut);
      for (var k = 0; k < kidsOut.length; k++) { el.appendChild(kidsOut[k]); }
      out.push(el);
    }
  }

  function sanitizeHtml(html) {
    if (typeof html !== 'string' || !trim(html)) { return null; }
    var doc = null;
    try {
      if (typeof window.DOMParser === 'function') {
        doc = new window.DOMParser().parseFromString('<div id="mingshi-ad-root">' + html + '</div>', 'text/html');
      }
    } catch (e) { doc = null; }
    if (!doc) { return null; } // 老浏览器无 DOMParser：宁可不放，也不 innerHTML
    var root = doc.getElementById('mingshi-ad-root');
    if (!root) { return null; }
    var nodes = [];
    try { collectSanitized(root, nodes); } catch (e) { return null; }
    if (!nodes.length) { return null; }
    return nodes;
  }

  /* ------------------------------------------------------------------ *
   * 占位 / 空态
   * ------------------------------------------------------------------ */
  function removePlaceholder(rec) {
    if (rec.ph && rec.ph.parentNode) { rec.ph.parentNode.removeChild(rec.ph); }
    rec.ph = null;
  }

  function applyPlaceholder(rec, cfg, reason) {
    var el = rec.el;
    var why = reason || 'placeholder';
    // 幂等：已是占位态且 .ad-ph 仍在容器里 → 只同步文案与原因
    if (rec.phase === 'placeholder' && rec.ph && rec.ph.parentNode === el && el.childNodes.length === 1) {
      if (rec.ph.textContent !== cfg.placeholderText) { rec.ph.textContent = cfg.placeholderText; }
      if (rec.reason !== why) { rec.reason = why; el.setAttribute('data-ad-reason', why); }
      return;
    }
    cleanupWatchers(rec);
    clearChildren(el);
    rec.ins = null; rec.tag = null; rec.ph = null; rec.content = null;
    el.classList.remove('is-empty');
    el.setAttribute('data-ad-state', 'placeholder');
    el.setAttribute('data-ad-reason', why);
    var span = document.createElement('span');
    span.className = 'ad-ph';
    span.setAttribute('aria-hidden', 'true');
    span.textContent = cfg.placeholderText || DEFAULTS.placeholderText;
    el.appendChild(span);
    rec.ph = span;
    rec.phase = 'placeholder';
    rec.reason = why;
  }

  function collapse(rec, reason) {
    var el = rec.el;
    var why = reason || 'empty';
    cleanupWatchers(rec);
    if (rec.ins && rec.ins.parentNode) { rec.ins.parentNode.removeChild(rec.ins); }
    rec.ins = null;
    removePlaceholder(rec);
    rec.phase = 'empty';
    rec.reason = why;
    el.setAttribute('data-ad-state', 'empty');
    el.setAttribute('data-ad-reason', why);
    el.classList.add('is-empty');
  }

  function fail(rec, cfg, reason) {
    try {
      if (!rec || !rec.el) { return; }
      cleanupWatchers(rec);
      if (rec.ins && rec.ins.parentNode) { rec.ins.parentNode.removeChild(rec.ins); }
      rec.ins = null;
      rec.phase = 'failed';
      rec.reason = reason || 'failed';
      if (cfg && cfg.collapseOnFail === false) {
        // 不收起：视觉回到占位，但 rec.mode 不变（避免每次 refresh 反复重试）
        applyPlaceholder(rec, cfg, rec.reason);
      } else {
        collapse(rec, rec.reason);
      }
    } catch (e) { /* 静默 */ }
  }

  /* ------------------------------------------------------------------ *
   * 记录管理
   * ------------------------------------------------------------------ */
  function findRecord(el) {
    for (var i = 0; i < rt.records.length; i++) {
      if (rt.records[i].el === el) { return rt.records[i]; }
    }
    return null;
  }

  function isLive(rec) { return has(rt.records, rec); }

  // maxLoads 按「容器」计：同一容器在撤回同意后重新同意可复用名额；新容器才占名额
  function mountAllowed(rec, cfg) {
    if (has(rt.mounted, rec.el)) { return true; }
    return rt.mounted.length < cfg.maxLoads;
  }

  function cleanupWatchers(rec) {
    if (!rec) { return; }
    if (rec.io) { try { rec.io.disconnect(); } catch (e) {} rec.io = null; }
    if (rec.mo) { try { rec.mo.disconnect(); } catch (e) {} rec.mo = null; }
    if (rec.timer) { try { window.clearTimeout(rec.timer); } catch (e) {} rec.timer = null; }
  }

  function teardown(rec) {
    if (!rec) { return; }
    cleanupWatchers(rec);
    try {
      if (rec.ins && rec.ins.parentNode) { rec.ins.parentNode.removeChild(rec.ins); }
      clearChildren(rec.el);
      rec.el.classList.remove('is-empty');
      rec.el.removeAttribute('data-ad-state');
      rec.el.removeAttribute('data-ad-reason');
    } catch (e) { /* 静默 */ }
    rec.ins = null; rec.tag = null; rec.ph = null; rec.content = null;
    rec.phase = '';
  }

  function ensureTag(rec, cfg) {
    var el = rec.el;
    if (rec.tag && rec.tag.parentNode === el) {
      if (rec.tag.textContent !== cfg.tagText) { rec.tag.textContent = cfg.tagText; }
      return;
    }
    var tag = document.createElement('span');
    tag.setAttribute('data-ad-tag', '');
    tag.setAttribute('aria-hidden', 'true');
    tag.textContent = cfg.tagText || DEFAULTS.tagText;
    el.insertBefore(tag, el.firstChild);
    rec.tag = tag;
  }

  /* ------------------------------------------------------------------ *
   * 决策：这个槽位现在应该是什么模式
   * ------------------------------------------------------------------ */
  function hasCustomCreative(el) {
    if (trim(el.getAttribute('data-ad-html') || '')) { return true; }
    var href = safeHttpsUrl(el.getAttribute('data-ad-href') || '');
    var img = safeImgSrc(el.getAttribute('data-ad-img') || '');
    var title = trim(el.getAttribute('data-ad-title') || '');
    var text = trim(el.getAttribute('data-ad-text') || '');
    if (href && (img || title || text)) { return true; }
    return false;
  }

  function decide(cfg, slotId, el) {
    if (!cfg.enabled) { return { mode: 'placeholder', reason: 'disabled' }; }
    if (cfg.provider === 'adsense') {
      if (!cfg.client) { return { mode: 'placeholder', reason: 'no-client' }; }
      if (!CLIENT_RE.test(cfg.client)) { return { mode: 'placeholder', reason: 'bad-client' }; }
      if (!slotIdFromConfig(cfg, slotId)) { return { mode: 'placeholder', reason: 'no-slot-id' }; }
      if (!consentGranted(cfg)) { return { mode: 'placeholder', reason: 'no-consent' }; }
      return { mode: 'adsense', reason: 'ok' };
    }
    if (cfg.provider === 'custom') {
      if (!hasCustomCreative(el)) { return { mode: 'placeholder', reason: 'no-creative' }; }
      if (!consentGranted(cfg)) { return { mode: 'placeholder', reason: 'no-consent' }; }
      return { mode: 'custom', reason: 'ok' };
    }
    return { mode: 'placeholder', reason: cfg.provider === 'placeholder' ? 'placeholder' : 'unknown-provider' };
  }

  function sigOf(cfg, slotId, el) {
    var parts = [cfg.provider, cfg.client, slotIdFromConfig(cfg, slotId), cfg.adsenseFormat, cfg.fullWidthResponsive ? '1' : '0', cfg.scriptSrc];
    if (cfg.provider === 'custom' && el) {
      // 自售位的素材写在容器属性上：素材一变就重渲染
      parts.push(
        el.getAttribute('data-ad-html') || '',
        el.getAttribute('data-ad-img') || '',
        el.getAttribute('data-ad-href') || '',
        el.getAttribute('data-ad-title') || '',
        el.getAttribute('data-ad-text') || '',
        el.getAttribute('data-ad-cta') || '',
        el.getAttribute('data-ad-alt') || ''
      );
    }
    return parts.join('|');
  }

  /* ------------------------------------------------------------------ *
   * AdSense
   * ------------------------------------------------------------------ */
  function flushScriptWaiters(ok) {
    var list = rt.scriptWaiters.slice();
    rt.scriptWaiters.length = 0;
    for (var i = 0; i < list.length; i++) {
      try { list[i](ok); } catch (e) { /* 静默 */ }
    }
  }

  function loadAdsenseScript(cfg, cb) {
    if (rt.scriptState === 'loaded') { cb(true); return; }
    if (rt.scriptState === 'failed') { cb(false); return; }
    rt.scriptWaiters.push(cb);
    if (rt.scriptState === 'loading') { return; }
    rt.scriptState = 'loading';

    var base = String(cfg.scriptSrc || AD_SCRIPT_PREFIX);
    // 只允许 Google 官方 AdSense 脚本地址，防止配置被改写后加载任意脚本
    if (base.indexOf(AD_SCRIPT_PREFIX) !== 0) {
      rt.scriptState = 'failed';
      flushScriptWaiters(false);
      return;
    }
    var src = base + '?client=' + encodeURIComponent(cfg.client);
    var s = document.createElement('script');
    var settled = false;
    var timer = null;

    function finish(ok) {
      if (settled) { return; }
      settled = true;
      if (timer) { try { window.clearTimeout(timer); } catch (e) {} timer = null; }
      rt.scriptState = ok ? 'loaded' : 'failed';
      if (!ok && s.parentNode) { try { s.parentNode.removeChild(s); } catch (e) {} }
      flushScriptWaiters(ok);
    }

    try {
      s.id = SCRIPT_ID;
      s.async = true;
      if ('crossOrigin' in s) { s.crossOrigin = 'anonymous'; }
      else { s.setAttribute('crossorigin', 'anonymous'); }
      s.setAttribute('data-mingshi-ads', 'adsense');
      s.onload = function () { finish(true); };
      s.onerror = function () { finish(false); };
      s.src = src;
      timer = window.setTimeout(function () { finish(false); }, SCRIPT_TIMEOUT);
      (document.head || document.documentElement).appendChild(s);
    } catch (e) {
      finish(false);
    }
  }

  function startAdsense(rec, cfg) {
    var el = rec.el;
    el.classList.remove('is-empty');
    removePlaceholder(rec);
    ensureTag(rec, cfg);
    el.setAttribute('data-ad-state', 'loading');
    el.setAttribute('data-ad-reason', 'waiting-viewport');
    rec.phase = 'loading';
    rec.reason = 'waiting-viewport';

    // 懒加载：进入视口 rootMargin（默认 200px）后才加载
    if (typeof window.IntersectionObserver === 'function') {
      try {
        var io = new window.IntersectionObserver(function (entries, obs) {
          try {
            for (var i = 0; i < entries.length; i++) {
              if (entries[i] && entries[i].isIntersecting) {
                try { obs.disconnect(); } catch (e) {}
                if (rec.io === obs) { rec.io = null; }
                mountAdsense(rec, cfg);
                return;
              }
            }
          } catch (e) { /* 静默 */ }
        }, { root: null, rootMargin: cfg.rootMargin, threshold: 0.01 });
        rec.io = io;
        io.observe(el);
        return;
      } catch (e) {
        rec.io = null;
      }
    }
    // 不支持 IntersectionObserver → 直接进入加载流程
    mountAdsense(rec, cfg);
  }

  function mountAdsense(rec, cfg) {
    try {
      if (!isLive(rec) || rec.phase !== 'loading') { return; }
      if (!consentGranted(cfg)) { fail(rec, cfg, 'no-consent'); return; }
      if (!mountAllowed(rec, cfg)) { fail(rec, cfg, 'max-loads'); return; }
      rec.phase = 'requested';
      rec.reason = 'requesting';
      rec.el.setAttribute('data-ad-reason', 'requesting');
      loadAdsenseScript(cfg, function (ok) {
        try {
          if (!isLive(rec)) { return; }              // 期间被 teardown（撤回同意 / 配置变更）
          if (rec.phase !== 'requested') { return; } // 已被取消或已失败
          if (!ok) { fail(rec, cfg, 'script-failed'); return; }
          injectIns(rec, cfg);
        } catch (e) {
          fail(rec, cfg, 'inject-failed');
        }
      });
    } catch (e) {
      fail(rec, cfg, 'mount-failed');
    }
  }

  function injectIns(rec, cfg) {
    var el = rec.el;
    var slotId = rec.slotId;
    var adSlot = slotIdFromConfig(cfg, slotId);
    if (!adSlot) { fail(rec, cfg, 'no-slot-id'); return; }
    if (!mountAllowed(rec, cfg)) { fail(rec, cfg, 'max-loads'); return; }

    var ins = document.createElement('ins');
    ins.className = 'adsbygoogle';
    ins.setAttribute('data-ad-client', cfg.client);
    ins.setAttribute('data-ad-slot', adSlot);
    ins.setAttribute('data-ad-format', cfg.adsenseFormat || 'auto');
    if (cfg.fullWidthResponsive) { ins.setAttribute('data-full-width-responsive', 'true'); }
    rec.ins = ins;
    el.appendChild(ins);
    el.setAttribute('data-ad-state', 'loading');
    el.setAttribute('data-ad-reason', 'requesting');

    try {
      var q = window.adsbygoogle = window.adsbygoogle || [];
      q.push({});
    } catch (e) {
      fail(rec, cfg, 'push-failed');
      return;
    }
    rt.pushCount++;
    if (!has(rt.mounted, el)) { rt.mounted.push(el); }
    watchIns(rec, cfg);
  }

  function watchIns(rec, cfg) {
    var ins = rec.ins;
    if (!ins) { return; }
    var settled = false;

    function settle(kind) {
      if (settled) { return; }
      if (!isLive(rec) || rec.phase !== 'requested' || rec.ins !== ins) { return; }
      settled = true;
      cleanupWatchers(rec);
      if (kind === 'filled') {
        rec.phase = 'filled';
        rec.reason = 'filled';
        rec.el.setAttribute('data-ad-state', 'filled');
        rec.el.setAttribute('data-ad-reason', 'filled');
      } else {
        fail(rec, cfg, kind === 'unfilled' ? 'unfilled' : 'fill-timeout');
      }
    }

    function check() {
      if (settled) { return; }
      try {
        var status = ins.getAttribute('data-ad-status');
        if (status === 'filled') { settle('filled'); return; }
        if (status === 'unfilled') { settle('unfilled'); return; }
        if (ins.getElementsByTagName('iframe').length > 0) { settle('filled'); return; }
      } catch (e) { /* 静默 */ }
    }

    if (typeof window.MutationObserver === 'function') {
      try {
        var mo = new window.MutationObserver(check);
        mo.observe(ins, { attributes: true, attributeFilter: ['data-ad-status'], childList: true, subtree: true });
        rec.mo = mo;
      } catch (e) { rec.mo = null; }
    }
    if (cfg.fillTimeout > 0) {
      rec.timer = window.setTimeout(function () {
        rec.timer = null;
        if (settled) { return; }
        check();
        if (settled) { return; }
        settle('timeout');
      }, cfg.fillTimeout);
    }
    check(); // 同步检查一次（脚本可能已同步填充）
  }

  /* ------------------------------------------------------------------ *
   * 自售 / 赞助位（provider:'custom'）
   * ------------------------------------------------------------------ */
  function buildCustomCard(rec) {
    var el = rec.el;
    var href = safeHttpsUrl(el.getAttribute('data-ad-href') || '');
    var imgSrc = safeImgSrc(el.getAttribute('data-ad-img') || '');
    var title = trim(el.getAttribute('data-ad-title') || '').slice(0, 80);
    var text = trim(el.getAttribute('data-ad-text') || '').slice(0, 160);
    var cta = trim(el.getAttribute('data-ad-cta') || '').slice(0, 24);
    var alt = trim(el.getAttribute('data-ad-alt') || '').slice(0, 120) || title || text || '赞助推荐';
    if (!href) { return null; }
    if (!imgSrc && !title && !text) { return null; }

    var wrap = document.createElement('div');
    wrap.className = 'ad-custom';
    var a = document.createElement('a');
    a.className = 'ad-custom-link';
    a.setAttribute('href', href);
    a.setAttribute('rel', 'sponsored noopener');
    a.setAttribute('target', '_blank');
    var img = null;
    if (imgSrc) {
      img = document.createElement('img');
      img.className = 'ad-custom-img';
      img.setAttribute('alt', alt);
      img.setAttribute('loading', 'lazy');
      img.setAttribute('decoding', 'async');
      img.setAttribute('referrerpolicy', 'no-referrer');
      img.src = imgSrc;
      a.appendChild(img);
    }
    if (title || text || cta) {
      var body = document.createElement('div');
      body.className = 'ad-custom-body';
      if (title) {
        var b = document.createElement('b');
        b.className = 'ad-custom-title';
        b.textContent = title;
        body.appendChild(b);
      }
      if (text) {
        var p = document.createElement('span');
        p.className = 'ad-custom-text';
        p.textContent = text;
        body.appendChild(p);
      }
      if (cta) {
        var c = document.createElement('span');
        c.className = 'ad-custom-cta';
        c.textContent = cta;
        body.appendChild(c);
      }
      a.appendChild(body);
    }
    wrap.appendChild(a);
    return { node: wrap, img: img };
  }

  function startCustom(rec, cfg) {
    var el = rec.el;
    el.classList.remove('is-empty');
    removePlaceholder(rec);
    ensureTag(rec, cfg);
    el.setAttribute('data-ad-state', 'loading');
    el.setAttribute('data-ad-reason', 'requesting');
    rec.phase = 'requested';
    rec.reason = 'requesting';

    var built = null;
    var htmlNodes = null;
    try { htmlNodes = sanitizeHtml(el.getAttribute('data-ad-html') || ''); } catch (e) { htmlNodes = null; }

    if (htmlNodes && htmlNodes.length) {
      var box = document.createElement('div');
      box.className = 'ad-html';
      for (var i = 0; i < htmlNodes.length; i++) { box.appendChild(htmlNodes[i]); }
      built = { node: box, img: null };
    } else {
      try { built = buildCustomCard(rec); } catch (e) { built = null; }
    }
    if (!built) { fail(rec, cfg, 'bad-creative'); return; }

    el.appendChild(built.node);
    rec.content = built.node;
    rec.phase = 'filled';
    rec.reason = 'filled';
    el.setAttribute('data-ad-state', 'filled');
    el.setAttribute('data-ad-reason', 'filled');

    if (built.img) {
      var img = built.img;
      img.addEventListener('error', function () {
        try {
          if (isLive(rec) && rec.phase === 'filled' && rec.content === built.node) { fail(rec, cfg, 'img-failed'); }
        } catch (e) { /* 静默 */ }
      });
      // 已缓存且立即失败（naturalWidth 为 0）的图片：error 事件可能早于监听器
      if (img.complete && img.naturalWidth === 0) {
        window.setTimeout(function () {
          try {
            if (isLive(rec) && rec.phase === 'filled' && rec.content === built.node && img.naturalWidth === 0) { fail(rec, cfg, 'img-failed'); }
          } catch (e) { /* 静默 */ }
        }, 1500);
      }
    }
  }

  /* ------------------------------------------------------------------ *
   * 主循环：refresh
   * ------------------------------------------------------------------ */
  function refresh() {
    try {
      var cfg = readConfig();
      var nodes = document.querySelectorAll(SLOT_SELECTOR);
      var i, el, rec, want, sig;

      // 1) 清理已脱离文档的记录
      for (i = rt.records.length - 1; i >= 0; i--) {
        if (!isConnected(rt.records[i].el)) {
          teardown(rt.records[i]);
          rt.records.splice(i, 1);
        }
      }

      // 2) 逐个容器同步
      for (i = 0; i < nodes.length; i++) {
        el = nodes[i];
        if (!el || el.nodeType !== 1) { continue; }
        var slotId = trim(el.getAttribute('data-ad-slot') || '');
        if (!slotId) { continue; }
        want = decide(cfg, slotId, el);
        sig = sigOf(cfg, slotId, el);
        rec = findRecord(el);

        if (rec) {
          if (rec.mode === want.mode && rec.sig === sig) {
            // 模式与配置都没变：占位态同步文案/原因；广告态保持不动（幂等，不重复注入）
            if (want.mode === 'placeholder') { applyPlaceholder(rec, cfg, want.reason); }
            continue;
          }
          // 模式或配置变了（同意/撤回/换 provider/换 ID）→ 拆掉重来
          teardown(rec);
          rt.records.splice(rt.records.indexOf(rec), 1);
          rec = null;
        }

        rec = {
          el: el, slotId: slotId, mode: want.mode, sig: sig,
          phase: '', reason: want.reason || '',
          ins: null, io: null, mo: null, timer: null, tag: null, ph: null, content: null
        };
        rt.records.push(rec);

        if (want.mode === 'adsense') {
          startAdsense(rec, cfg);
        } else if (want.mode === 'custom') {
          startCustom(rec, cfg);
        } else {
          applyPlaceholder(rec, cfg, want.reason);
        }
      }
    } catch (e) { /* 静默：广告位永不影响主站 */ }
    return snapshot();
  }

  function scheduleRefresh() {
    if (rt.scheduled) { return; }
    rt.scheduled = true;
    window.setTimeout(function () {
      rt.scheduled = false;
      refresh();
    }, 0);
  }

  function snapshot() {
    var out = {
      version: VERSION, enabled: false, provider: 'placeholder', consent: false,
      script: rt.scriptState, pushes: rt.pushCount, units: rt.mounted.length, slots: {}
    };
    try {
      var cfg = readConfig();
      out.enabled = cfg.enabled;
      out.provider = cfg.provider;
      out.consent = consentGranted(cfg);
      for (var i = 0; i < rt.records.length; i++) {
        var r = rt.records[i];
        out.slots[r.slotId] = {
          mode: r.mode,
          phase: r.phase || '',
          reason: r.reason || '',
          state: (r.el && r.el.getAttribute('data-ad-state')) || '',
          empty: !!(r.el && r.el.classList && r.el.classList.contains('is-empty'))
        };
      }
    } catch (e) { /* 静默 */ }
    return out;
  }

  /* ------------------------------------------------------------------ *
   * 事件
   * ------------------------------------------------------------------ */
  function onConsentEvent(e) {
    try {
      var d = e && e.detail;
      if (d && typeof d === 'object' && typeof d.ads === 'boolean') {
        rt.eventConsent = d.ads;      // 事件里带了明确结论 → 以它为准
      } else {
        rt.eventConsent = null;       // 否则回落到读 localStorage
      }
      scheduleRefresh();
    } catch (err) { /* 静默 */ }
  }

  function onStorageEvent(e) {
    try {
      if (!e || e.key === null || e.key === undefined) { rt.eventConsent = null; scheduleRefresh(); return; }
      var cfg = readConfig();
      if (e.key === cfg.consentKey) { rt.eventConsent = null; scheduleRefresh(); }
    } catch (err) { /* 静默 */ }
  }

  function onRefreshEvent() { scheduleRefresh(); }

  /* ------------------------------------------------------------------ *
   * 启动
   * ------------------------------------------------------------------ */
  function start() {
    if (rt.started) { return; }
    rt.started = true;
    refresh();
  }

  try {
    window.addEventListener('mingshi:consent', onConsentEvent, false);
    window.addEventListener('storage', onStorageEvent, false);
    window.addEventListener('mingshi:ads-refresh', onRefreshEvent, false);
  } catch (e) { /* 静默 */ }

  window.MingshiAds = {
    version: VERSION,
    refresh: function () { return refresh(); },
    state: function () { return snapshot(); }
  };

  try {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', start, false);
    } else {
      start();
    }
  } catch (e) { /* 静默 */ }
})(window, document);

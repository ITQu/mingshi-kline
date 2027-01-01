/* ==========================================================================
   命势 K-LINE · 应用层
   落地页 → 起盘 → 命盘仪表盘 → 节点校准 → 实时重算与结论刷新
   依赖：window.MingshiEngine（engine.js）、window.LifeChart / window.HeroChart（chart.js）
   所有数据只保存在浏览器本机 localStorage，不上传。
   ========================================================================== */
(function () {
  'use strict';

  /* ======================================================================
     1. 常量与工具
     ====================================================================== */
  var Engine = window.MingshiEngine;

  var STORE_OWN = 'mingshi.kline.own.v2';
  var STORE_DEMO = 'mingshi.kline.demo.v2';
  var RING_C = 144.51; // 2π × 23
  var HEADER_OFFSET = 86;
  var TEXT_MAX = 220;
  var BIRTH_MIN = '1930-01-01';

  var DEMO_PROFILE = { name: '林见山', gender: 'male', birthDate: '1992-08-16', time: '10:30', timeKnown: true, focus: 'career' };
  var DEMO_PRESET = [
    { id: 'dy-2010', value: 'better', text: '从大厂离职后转行做产品，起初很焦虑，第三年遇到合伙人，收入翻了一倍。' },
    { id: 'dy-2020', value: 'flat', text: '换到新城市，工作稳定但压力很大，开始重新思考方向。' },
    { id: 'dy-2030', value: 'active', text: '正在攒钱和学习新技能，已经在接触新的机会。' }
  ];

  var FOCUS_LABELS = { general: '综合', career: '事业', wealth: '财富', relationship: '关系', wellbeing: '身心' };

  var EL_CLASS = { '木': 'wood', '火': 'fire', '土': 'earth', '金': 'metal', '水': 'water' };

  var PILLAR_DEFS = [
    { key: 'year', cn: '年柱', en: 'YEAR' },
    { key: 'month', cn: '月柱', en: 'MONTH' },
    { key: 'day', cn: '日柱', en: 'DAY' },
    { key: 'time', cn: '时柱', en: 'HOUR' }
  ];

  var TAG_THEME = {
    career: '工作、方向与能力，是你反复提起的坐标——它们决定你靠什么立身，也决定你在哪条曲线上积累。',
    wealth: '收入、回报与安全感，是你绕不开的议题——它们决定你敢不敢在机会来临时做决定。',
    relationship: '亲密、家庭与边界，是你叙述里最柔软的部分——它们决定你的能量是内耗还是回流。',
    wellbeing: '精力、情绪与恢复力，是这些标签里最该被优先对待的——它们是所有斜率的分母。',
    study: '知识、资格与认知升级，是你给自己开的另一条路——它改变的是选择权的数量。',
    mobility: '城市、居所与生活半径，对你不是背景板——换一个环境，往往就是换一条斜率。'
  };

  var XI_TRAIT = {
    '木': '木主生长，最适合你的策略是持续学习、开新枝，而不是在原地硬扛。',
    '火': '火主表达与影响力，把你的想法说出来、被人看见，比默默用力更有效。',
    '土': '土主承载与信用，稳扎稳打、把承诺兑现，是你最好的长期方式。',
    '金': '金主规则与边界，学会说“不”、把标准立起来，能帮你省下大量内耗。',
    '水': '水主流动与连接，保持学习与沟通的弹性，比死磕一条路更容易见到转机。'
  };

  var JI_CAUTION = {
    '木': '想得多、摊子铺得大',
    '火': '急躁、透支热情',
    '土': '求稳过头、行动变慢',
    '金': '对自己和他人过于苛刻',
    '水': '念头太多、方向漂浮'
  };

  var FOCUS_ACTION = {
    career: '用作品和可迁移的能力争取位置，而不是在消耗你的关系里硬撑',
    wealth: '先整理手头的钱与底线，再做决定；别把一次机会当成唯一的证明',
    relationship: '把需求说清楚，比让对方猜更有效',
    wellbeing: '先把睡眠与情绪出口找回来；其他事慢一点也没关系',
    general: '把重要动作放在顺势窗口，把休息与复盘写进日程'
  };

  function el(id) { return document.getElementById(id); }
  function pad2(n) { n = Number(n) || 0; return (n < 10 ? '0' : '') + n; }
  function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
  function stripTags(html) { return String(html == null ? '' : html).replace(/<[^>]*>/g, ''); }

  function signed(v, digits) {
    var d = digits == null ? 1 : digits;
    var n = Number(v);
    if (!isFinite(n)) n = 0;
    var abs = Math.abs(n).toFixed(d);
    return (n >= 0 ? '+' : '−') + abs;
  }
  function pct(v, digits) { return signed(v, digits) + '%'; }

  function prefersReduced() {
    try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
    catch (e) { return false; }
  }
  function isNarrow() {
    try { return window.matchMedia ? window.matchMedia('(max-width: 1024px)').matches : window.innerWidth <= 1024; }
    catch (e) { return window.innerWidth <= 1024; }
  }
  function scrollBehavior(smooth) { return (smooth && !prefersReduced()) ? 'smooth' : 'auto'; }

  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function isValidYmd(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
    if (!m) return false;
    var y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    var dt = new Date(y, mo - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d;
  }
  function parseDateSafe(iso) {
    var d = iso ? new Date(iso) : new Date();
    return isNaN(d.getTime()) ? new Date() : d;
  }
  function clockOf(iso) {
    var d = parseDateSafe(iso);
    return pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function dateTimeOf(iso) {
    var d = parseDateSafe(iso);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function normalizeProfile(p) {
    p = p || {};
    var name = Array.from(String(p.name == null ? '' : p.name).trim()).slice(0, 12).join('');
    var gender = p.gender === 'female' ? 'female' : 'male';
    var birthDate = String(p.birthDate == null ? '' : p.birthDate).trim();
    var timeKnown = p.timeKnown !== false;
    var time = String(p.time == null ? '12:00' : p.time).trim();
    if (!/^\d{2}:\d{2}$/.test(time) || time > '23:59') time = '12:00';
    if (!timeKnown) time = '12:00';
    var focus = FOCUS_LABELS[p.focus] ? p.focus : 'general';
    return { name: name, gender: gender, birthDate: birthDate, time: time, timeKnown: timeKnown, focus: focus };
  }

  function birthTextPlain(engine) {
    var p = engine.profile || {};
    var parts = String(p.birthDate || '').split('-').map(Number);
    var t = String(p.time || '12:00').split(':');
    return parts[0] + '年' + parts[1] + '月' + parts[2] + '日 ' + pad2(Number(t[0]) || 0) + ':' + pad2(Number(t[1]) || 0);
  }

  function findNode(engine, id) {
    if (!engine || !engine.nodes) return null;
    for (var i = 0; i < engine.nodes.length; i++) {
      if (engine.nodes[i].id === id) return engine.nodes[i];
    }
    return null;
  }
  function sortNodesAsc(nodes) {
    return nodes.slice().sort(function (a, b) {
      if (a.idx !== b.idx) return a.idx - b.idx;
      if (a.type === b.type) return 0;
      return a.type === 'dayun' ? -1 : 1;
    });
  }
  function predToneClass(node) {
    var t = node && node.predTone;
    if (t === 'strong-up' || t === 'up') return 'up';
    if (t === 'strong-down' || t === 'down') return 'down';
    return 'flat';
  }
  function toneByValue(v) {
    v = Number(v) || 0;
    return v >= 0.3 ? 'up' : (v <= -0.3 ? 'down' : 'flat');
  }
  function bandText(gz) { return (gz && gz !== '童限') ? (gz + '运') : '童限阶段'; }

  /* ======================================================================
     2. 运行时状态
     ====================================================================== */
  var state = {
    view: 'landing',
    profile: null,
    isDemo: false,
    engine: null,
    records: {},
    journal: [],
    derived: null,
    activeNodeId: null,
    nodeFilter: 'all',
    chart: null,
    lastFlash: null,
    lastStats: {},
    verdictModel: null,
    navToken: 0,
    booting: false,
    bootResolve: null,
    bootTimers: [],
    bootRaf: 0,
    revealObserver: null,
    modalLastFocus: null,
    storageWarned: false
  };

  /* ======================================================================
     3. 本地持久化
     ====================================================================== */
  function safeGet(key) {
    try {
      var raw = window.localStorage.getItem(key);
      if (!raw) return null;
      var obj = JSON.parse(raw);
      return (obj && typeof obj === 'object') ? obj : null;
    } catch (e) { return null; }
  }
  function safeSet(key, obj) {
    try { window.localStorage.setItem(key, JSON.stringify(obj)); return true; }
    catch (e) { return false; }
  }
  function safeRemove(key) {
    try { window.localStorage.removeItem(key); } catch (e) { /* ignore */ }
  }

  function readOwn() {
    var o = safeGet(STORE_OWN);
    if (!o || !o.profile || typeof o.profile !== 'object') return null;
    var p = o.profile;
    if (!isValidYmd(p.birthDate)) return null;
    var year = Number(String(p.birthDate).slice(0, 4));
    if (!(year >= 1930 && year <= new Date().getFullYear())) return null;
    return {
      profile: normalizeProfile(p),
      records: (o.records && typeof o.records === 'object') ? o.records : {},
      journal: Array.isArray(o.journal) ? o.journal : [],
      savedAt: o.savedAt || null
    };
  }

  function saveOwn() {
    if (state.isDemo || !state.engine) return;
    var p = state.engine.profile;
    var payload = {
      profile: { name: p.name || '', gender: p.gender, birthDate: p.birthDate, time: p.time, timeKnown: p.timeKnown !== false, focus: p.focus || 'general' },
      records: state.records,
      journal: state.journal,
      savedAt: new Date().toISOString()
    };
    var ok = safeSet(STORE_OWN, payload);
    if (!ok) toast('浏览器本机存储不可用：这次改动只在当前页面有效，刷新后会丢失', 'error');
    return ok;
  }

  function refreshResumeBtn() {
    var btn = el('resumeBtn');
    if (!btn) return;
    var saved = readOwn();
    if (saved) {
      btn.hidden = false;
      btn.classList.remove('hidden');
      btn.textContent = '我的命盘 · ' + (saved.profile.name || '无名氏');
    } else {
      btn.hidden = true;
      btn.classList.add('hidden');
      btn.textContent = '我的命盘';
    }
  }

  /* ======================================================================
     4. 提示条 / 滚动 / 弹窗
     ====================================================================== */
  function toast(message, type) {
    var wrap = el('toastWrap');
    if (!wrap) return;
    type = type || 'success';
    var t = document.createElement('div');
    t.className = 'toast toast-' + type;
    t.setAttribute('role', type === 'error' ? 'alert' : 'status');
    var icon = type === 'error' ? '!' : (type === 'info' ? 'i' : '✓');
    t.innerHTML = '<span class="toast-icon" aria-hidden="true">' + icon + '</span><span class="toast-msg">' + esc(message) + '</span>';
    while (wrap.children.length >= 3) { wrap.removeChild(wrap.firstChild); }
    wrap.appendChild(t);
    requestAnimationFrame(function () { t.classList.add('is-in'); });
    setTimeout(function () {
      t.classList.add('is-out');
      t.classList.remove('is-in');
      setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 420);
    }, 3600);
  }

  function scrollToY(y, smooth) {
    y = Math.max(0, Math.round(y || 0));
    try { window.scrollTo({ top: y, behavior: scrollBehavior(smooth) }); }
    catch (e) { window.scrollTo(0, y); }
  }
  function scrollToEl(target, smooth) {
    if (!target) return;
    var top = target.getBoundingClientRect().top + (window.pageYOffset || document.documentElement.scrollTop || 0) - HEADER_OFFSET;
    scrollToY(top, smooth !== false);
  }
  function scrollTop(smooth) { scrollToY(0, smooth !== false); }

  function onScroll() {
    var y = window.pageYOffset || document.documentElement.scrollTop || 0;
    var header = el('siteHeader');
    if (header) header.classList.toggle('is-scrolled', y > 24);
  }

  function setBackgroundInert(on) {
    ['siteHeader', 'main', 'siteFooter'].forEach(function (id) {
      var n = el(id) || (id === 'siteFooter' ? document.querySelector('.site-footer') : null);
      if (!n) return;
      try {
        if (on) { n.setAttribute('inert', ''); n.setAttribute('aria-hidden', 'true'); }
        else { n.removeAttribute('inert'); n.removeAttribute('aria-hidden'); }
      } catch (e) { /* ignore */ }
    });
  }

  function focusQuietly(node) {
    if (!node || !node.focus) return;
    try { node.focus({ preventScroll: true }); } catch (e) { try { node.focus(); } catch (e2) { /* ignore */ } }
  }

  function openModal() {
    var modal = el('modal');
    if (!modal) return;
    state.modalLastFocus = document.activeElement;
    var isDemo = state.isDemo;
    var title = el('modalTitle');
    var text = el('modalText');
    var confirmBtn = el('modalConfirm');
    if (title) title.textContent = isDemo ? '返回落地页？' : '重新起一张命盘？';
    if (text) {
      if (isDemo) text.textContent = '当前是示例命盘，返回后将不会保留你在示例里的调整。';
      else if (state.journal.length > 0) text.textContent = '当前命盘与 ' + state.journal.length + ' 段校准记录将从本机清除，无法恢复。';
      else text.textContent = '当前命盘将从本机清除，无法恢复。';
    }
    if (confirmBtn) confirmBtn.textContent = isDemo ? '返回落地页' : '清除并重新起盘';
    modal.classList.remove('hidden');
    modal.setAttribute('aria-hidden', 'false');
    setBackgroundInert(true);
    var cancel = modal.querySelector('.modal-actions .btn-ghost') || modal.querySelector('[data-action="modal-cancel"].btn');
    focusQuietly(cancel);
  }

  function closeModal(restoreFocus) {
    var modal = el('modal');
    if (modal) {
      modal.classList.add('hidden');
      modal.setAttribute('aria-hidden', 'true');
    }
    setBackgroundInert(false);
    var last = state.modalLastFocus;
    state.modalLastFocus = null;
    if (restoreFocus !== false && last && document.contains(last) && last.focus) focusQuietly(last);
  }

  function confirmRestart() {
    var wasDemo = state.isDemo;
    closeModal(false);
    if (!wasDemo) {
      safeRemove(STORE_OWN);
      refreshResumeBtn();
    }
    showLanding();
    if (!wasDemo) {
      var form = el('birthForm');
      if (form && form.reset) form.reset();
      clearFormError();
      syncTimeDisabled();
      applyTodayBounds();
      toast('已清空命盘，可以重新起盘了', 'success');
    } else {
      toast('已返回落地页，示例中的调整不会保留', 'info');
    }
  }

  /* ---- 分享：一句话文案与命势卡（弹窗） ---- */
  function buildShareCtx() {
    if (!state.engine || !state.derived) return null;
    var model = state.verdictModel || buildVerdictModel();
    state.verdictModel = model;
    return {
      model: model,
      summary: state.derived.summary,
      engine: state.engine,
      adjusted: state.derived.adjusted,
      isDemo: !!state.isDemo
    };
  }

  function copyWithFallback(text, onDone) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { onDone(true); }, function () { onDone(fallbackCopy(text)); });
    } else {
      onDone(fallbackCopy(text));
    }
  }

  function flashBtnLabel(btn, text) {
    if (!btn) return;
    var span = btn.querySelector('span');
    if (!span) return;
    if (!span.getAttribute('data-orig')) span.setAttribute('data-orig', span.textContent);
    span.textContent = text;
    btn.classList.add('is-copied');
    clearTimeout(btn._copyTimer);
    btn._copyTimer = setTimeout(function () {
      span.textContent = span.getAttribute('data-orig') || '';
      btn.classList.remove('is-copied');
    }, 1600);
  }

  function copyShareLine() {
    var ctx = buildShareCtx();
    if (!ctx) return;
    if (!window.MingshiShare || typeof window.MingshiShare.buildShareLine !== 'function') {
      toast('分享文案组件未加载，请刷新页面后重试', 'error');
      return;
    }
    var line = window.MingshiShare.buildShareLine(ctx);
    var btn = el('copyShareBtn');
    copyWithFallback(line, function (ok) {
      if (!ok) { toast('复制失败，请手动选择文本复制', 'error'); return; }
      toast('一句话分享已复制到剪贴板', 'success');
      flashBtnLabel(btn, '已复制 ✓');
    });
  }

  function shareCardData() {
    var ctx = buildShareCtx();
    if (!ctx || !window.MingshiShare || typeof window.MingshiShare.buildCardData !== 'function') return null;
    return window.MingshiShare.buildCardData(ctx);
  }

  function shareFileName() {
    var p = (state.engine && state.engine.profile) || {};
    var nm = String(p.name || '').replace(/[\\/:*?"<>|\s]+/g, '').slice(0, 12) || '命盘';
    return '命势K线-' + nm + '.png';
  }

  function openShareModal() {
    var card = window.MingshiShareCard;
    if (!card || typeof card.render !== 'function') {
      toast('命势卡组件未加载，请刷新页面后重试', 'error');
      return;
    }
    var data = shareCardData();
    if (!data) return;
    var modal = el('shareModal');
    var canvas = el('shareCanvas');
    if (!modal || !canvas) return;
    try {
      card.render(canvas, data);
    } catch (e) {
      toast('命势卡绘制失败，请刷新页面后重试', 'error');
      return;
    }
    state.modalLastFocus = document.activeElement;
    modal.classList.remove('hidden');
    modal.setAttribute('aria-hidden', 'false');
    setBackgroundInert(true);
    var focusTo = el('shareDownloadBtn') || modal.querySelector('[data-action="share-close"].btn');
    focusQuietly(focusTo);
  }

  function closeShareModal(restoreFocus) {
    var modal = el('shareModal');
    if (modal) {
      modal.classList.add('hidden');
      modal.setAttribute('aria-hidden', 'true');
    }
    setBackgroundInert(false);
    var last = state.modalLastFocus;
    state.modalLastFocus = null;
    if (restoreFocus !== false && last && document.contains(last) && last.focus) focusQuietly(last);
  }

  function downloadShareCard() {
    var card = window.MingshiShareCard;
    if (!card || typeof card.download !== 'function') {
      toast('命势卡组件未加载，请刷新页面后重试', 'error');
      return;
    }
    var data = shareCardData();
    if (!data) return;
    try {
      card.download(data, shareFileName());
      toast('命势卡 PNG 已生成，请查看浏览器下载', 'success');
    } catch (e) {
      toast('保存失败，请长按或右键预览图另存', 'error');
    }
  }

  /* ======================================================================
     5. 起盘 / 引导动画 / 视图切换
     ====================================================================== */
  function cancelBoot() {
    state.bootTimers.forEach(function (t) { clearTimeout(t); });
    state.bootTimers = [];
    if (state.bootRaf) { cancelAnimationFrame(state.bootRaf); state.bootRaf = 0; }
    var r = state.bootResolve;
    state.bootResolve = null;
    var boot = el('boot');
    if (boot) {
      boot.classList.add('hidden');
      boot.classList.remove('is-leaving');
    }
    if (r) r();
  }

  function bootSequence() {
    cancelBoot();
    return new Promise(function (resolve) {
      state.bootResolve = resolve;
      var boot = el('boot');
      var bar = el('bootBar');
      var pctEl = el('bootPct');
      var steps = boot ? Array.prototype.slice.call(boot.querySelectorAll('.boot-step')) : [];
      var reduced = prefersReduced();
      var total = reduced ? 300 : 1320;
      var leaveMs = reduced ? 40 : 280;
      if (boot) boot.classList.remove('hidden', 'is-leaving');
      if (bar) bar.style.width = '0%';
      if (pctEl) pctEl.textContent = '00%';
      steps.forEach(function (s) { s.classList.remove('is-on'); });

      var stepAt = reduced ? [0, 80, 160, 220] : [0, 300, 600, 900];
      steps.forEach(function (s, i) {
        state.bootTimers.push(setTimeout(function () { s.classList.add('is-on'); }, stepAt[i] == null ? 900 : stepAt[i]));
      });

      function nowMs() { return (window.performance && performance.now) ? performance.now() : Date.now(); }
      var start = nowMs();
      function tick() {
        if (!state.bootResolve) return;
        var p = clamp((nowMs() - start) / total, 0, 1);
        var eased = 1 - Math.pow(1 - p, 2.2);
        if (bar) bar.style.width = (eased * 100).toFixed(1) + '%';
        if (pctEl) pctEl.textContent = pad2(Math.round(eased * 100)) + '%';
        if (p < 1) state.bootRaf = requestAnimationFrame(tick);
      }
      tick();

      state.bootTimers.push(setTimeout(function () {
        steps.forEach(function (s) { s.classList.add('is-on'); });
        if (bar) bar.style.width = '100%';
        if (pctEl) pctEl.textContent = '100%';
        if (boot) boot.classList.add('is-leaving');
        state.bootTimers.push(setTimeout(function () {
          if (boot) { boot.classList.add('hidden'); boot.classList.remove('is-leaving'); }
          var r = state.bootResolve;
          state.bootResolve = null;
          if (r) r();
        }, leaveMs));
      }, total));
    });
  }

  function destroyChart() {
    if (state.chart) {
      try { if (typeof state.chart.destroy === 'function') state.chart.destroy(); } catch (e) { /* ignore */ }
      state.chart = null;
    }
    var tip = el('chartTip');
    if (tip) tip.classList.add('hidden');
  }

  function resetDashboardState() {
    state.engine = null;
    state.derived = null;
    state.verdictModel = null;
    state.profile = null;
    state.isDemo = false;
    state.records = {};
    state.journal = [];
    state.activeNodeId = null;
    state.nodeFilter = 'all';
    state.lastFlash = null;
    state.lastStats = {};
  }

  function showLanding() {
    state.navToken++;
    state.booting = false;
    cancelBoot();
    destroyChart();
    state.view = 'landing';
    resetDashboardState();
    document.body.classList.remove('view-dashboard');
    document.body.classList.add('view-landing');
    var dash = el('dashboard');
    var land = el('landing');
    if (dash) dash.classList.add('hidden');
    if (land) land.classList.remove('hidden');
    try { window.scrollTo(0, 0); } catch (e) { /* ignore */ }
    refreshResumeBtn();
    requestAnimationFrame(function () {
      if (state.view !== 'landing') return;
      if (window.HeroChart && typeof window.HeroChart.init === 'function') {
        try { window.HeroChart.init(el('heroChart')); } catch (err) { console.error('[app] HeroChart.init failed', err); }
      }
      setupReveal();
    });
  }

  function enterDashboardView() {
    state.view = 'dashboard';
    document.body.classList.remove('view-landing');
    document.body.classList.add('view-dashboard');
    var land = el('landing');
    var dash = el('dashboard');
    if (land) land.classList.add('hidden');
    if (dash) dash.classList.remove('hidden');
    if (state.revealObserver) {
      try { state.revealObserver.disconnect(); } catch (e) { /* ignore */ }
    }
    cleanHash();
    try { window.scrollTo(0, 0); } catch (e) { /* ignore */ }
    var mainEl = el('main');
    if (mainEl) {
      mainEl.setAttribute('tabindex', '-1');
      try { mainEl.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    }
  }

  function cleanHash() {
    try {
      if (window.history && history.replaceState) {
        history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    } catch (e) { /* file:// 等环境可能拒绝 */ }
  }

  function setupReveal() {
    var items = Array.prototype.slice.call(document.querySelectorAll('#landing .reveal'));
    if (!items.length) return;
    if (prefersReduced() || !('IntersectionObserver' in window)) {
      items.forEach(function (it) { it.classList.add('is-visible'); });
      return;
    }
    items.forEach(function (it) {
      if (it.classList.contains('is-visible')) return;
      var d = parseInt(it.getAttribute('data-delay'), 10);
      if (d > 0) it.style.transitionDelay = (d * 90) + 'ms';
    });
    if (state.revealObserver) {
      try { state.revealObserver.disconnect(); } catch (e) { /* ignore */ }
    }
    var obs = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          en.target.classList.add('is-visible');
          try { obs.unobserve(en.target); } catch (e) { /* ignore */ }
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    items.forEach(function (it) {
      if (!it.classList.contains('is-visible')) obs.observe(it);
    });
    state.revealObserver = obs;
  }

  /* ======================================================================
     6. 落地页交互：表单校验 / 示例 / 恢复
     ====================================================================== */
  function applyTodayBounds() {
    var fDate = el('fDate');
    if (!fDate) return;
    fDate.setAttribute('min', BIRTH_MIN);
    fDate.setAttribute('max', todayISO());
  }

  function syncTimeDisabled() {
    var fUnknown = el('fUnknown');
    var fTime = el('fTime');
    if (!fTime) return;
    var off = !!(fUnknown && fUnknown.checked);
    fTime.disabled = off;
    if (off) fTime.setAttribute('aria-disabled', 'true');
    else fTime.removeAttribute('aria-disabled');
  }

  function clearFormError() {
    var box = el('formErr');
    if (box) { box.textContent = ''; box.classList.remove('is-show'); }
    var form = el('birthForm');
    if (form) {
      Array.prototype.slice.call(form.querySelectorAll('[aria-invalid="true"]')).forEach(function (n) {
        n.removeAttribute('aria-invalid');
      });
    }
  }

  function showFormError(message, target) {
    var box = el('formErr');
    if (box) {
      box.textContent = message;
      box.classList.add('is-show');
    }
    if (target && target.setAttribute) target.setAttribute('aria-invalid', 'true');
    if (target) {
      scrollToEl(target, true);
      setTimeout(function () {
        if (!target.focus) return;
        try { target.focus({ preventScroll: true }); } catch (e) { try { target.focus(); } catch (e2) { /* ignore */ } }
      }, prefersReduced() ? 20 : 380);
    } else if (box) {
      scrollToEl(box, true);
    }
  }

  function validateBirthForm() {
    var fDate = el('fDate'), fTime = el('fTime'), fUnknown = el('fUnknown'), fName = el('fName');
    var dateStr = fDate ? String(fDate.value || '').trim() : '';
    var maxDate = todayISO();
    if (!dateStr) return { error: '请先填写出生日期（公历）。', target: fDate };
    if (!isValidYmd(dateStr)) return { error: '出生日期格式不正确，请重新选择。', target: fDate };
    if (dateStr < BIRTH_MIN) return { error: '目前只支持 1930 年 1 月 1 日之后的出生日期。', target: fDate };
    if (dateStr > maxDate) return { error: '出生日期不能晚于今天（' + maxDate + '）。', target: fDate };

    var unknown = !!(fUnknown && fUnknown.checked);
    var time = fTime ? String(fTime.value || '').trim() : '';
    if (unknown || !time) time = '12:00';
    if (!/^\d{2}:\d{2}$/.test(time) || time > '23:59') time = '12:00';

    var name = fName ? Array.from(String(fName.value || '').trim()).slice(0, 12).join('') : '';
    var genderEl = document.querySelector('#birthForm input[name="gender"]:checked');
    var focusEl = document.querySelector('#birthForm input[name="focus"]:checked');
    var gender = genderEl && genderEl.value === 'female' ? 'female' : 'male';
    var focus = focusEl && FOCUS_LABELS[focusEl.value] ? focusEl.value : 'general';

    return {
      profile: normalizeProfile({ name: name, gender: gender, birthDate: dateStr, time: time, timeKnown: !unknown, focus: focus })
    };
  }

  function startDemo() {
    if (state.view === 'dashboard' || state.booting) return;
    openDashboard(DEMO_PROFILE, { isDemo: true, boot: true });
  }

  function resumeOwn() {
    if (state.booting) return;
    var saved = readOwn();
    if (!saved) {
      refreshResumeBtn();
      toast('本机还没有找到命盘存档，可以先起一张', 'info');
      return;
    }
    openDashboard(saved.profile, { isDemo: false, boot: true, saved: saved });
  }

  function scrollToForm() {
    if (state.view !== 'landing') return;
    var start = el('start');
    scrollToEl(start, true);
    var fName = el('fName');
    if (fName) {
      setTimeout(function () {
        if (state.view !== 'landing') return;
        try { fName.focus({ preventScroll: true }); } catch (e) { try { fName.focus(); } catch (e2) { /* ignore */ } }
      }, prefersReduced() ? 30 : 520);
    }
  }

  // 示例模式里的"用我的生日起一张"：直接回落地页并滚到起盘表单（示例里的临时调整不保留）
  function goOwnFromDemo() {
    if (state.booting) return;
    showLanding();
    setTimeout(function () {
      if (state.view === 'landing') scrollToForm();
    }, 80);
  }

  function onBirthFormSubmit(e) {
    e.preventDefault();
    var res = validateBirthForm();
    if (res.error) {
      showFormError(res.error, res.target);
      return;
    }
    clearFormError();
    openDashboard(res.profile, { isDemo: false, boot: true });
  }

  /* ======================================================================
     7. 打开命盘（含示例预置 / 存档恢复）
     ====================================================================== */
  function makeJournalEntry(rec, node, idHint) {
    return {
      id: 'j' + Date.now().toString(36) + '_' + (idHint || Math.random().toString(36).slice(2, 7)),
      ts: rec.updatedAt,
      nodeId: rec.nodeId,
      nodeType: rec.nodeType,
      nodeYear: rec.nodeYear,
      nodeTitle: rec.nodeTitle,
      title: (node && node.fullTitle) ? node.fullTitle : ((rec.nodeYear || '') + ' · ' + (rec.nodeTitle || '节点')),
      optionValue: rec.optionValue,
      optionLabel: rec.optionLabel,
      score: rec.score,
      delta: rec.delta,
      mode: rec.mode,
      text: rec.text,
      effectText: rec.effectText || ''
    };
  }

  // 旧版体验模式五档（绝对体感）→ 新版相对体感的显示名；旧记录里的 delta 一并按新语义归一
  var LEGACY_EXP_LABEL = { plunge: '差很多', worse: '差一些', flat: '差不多', better: '好一些', surge: '好很多' };
  function migrateLabel(optionValue, optionLabel, mode) {
    if (mode !== 'foresight' && LEGACY_EXP_LABEL[optionValue]) return LEGACY_EXP_LABEL[optionValue];
    return optionLabel || '';
  }
  function normalizeAnalysis(a) {
    a = (a && typeof a === 'object') ? a : {};
    var tags = Array.isArray(a.tags) ? a.tags.filter(function (t) { return typeof t === 'string'; }) : [];
    var counts = (a.counts && typeof a.counts === 'object') ? a.counts : {};
    var n = Number(a.nuance);
    return { tags: tags, counts: counts, nuance: isFinite(n) ? clamp(n, -1, 1) : 0, length: Number(a.length) || 0 };
  }
  function normalizeJournalEntry(e) {
    var mode = e.mode || 'experience';
    return {
      id: e.id || ('j' + Math.random().toString(36).slice(2, 9)),
      ts: e.ts || new Date().toISOString(),
      nodeId: e.nodeId || '',
      nodeType: e.nodeType || 'key',
      nodeYear: e.nodeYear || 0,
      nodeTitle: e.nodeTitle || '',
      title: e.title || ((e.nodeYear || '') + ' · ' + (e.nodeTitle || '节点')),
      optionValue: e.optionValue || '',
      optionLabel: migrateLabel(e.optionValue, e.optionLabel, mode),
      score: Number(e.score) || 0,
      delta: Number(e.delta) || 0,
      mode: mode,
      text: String(e.text || ''),
      effectText: String(e.effectText || '')
    };
  }

  function buildDemoPreset(engine) {
    var records = {}, journal = [];
    var now = Date.now();
    DEMO_PRESET.forEach(function (item, i) {
      var node = findNode(engine, item.id);
      if (!node) return;
      var opts = Engine.getOptions(node) || [];
      var opt = null;
      for (var k = 0; k < opts.length; k++) {
        if (opts[k].value === item.value) { opt = opts[k]; break; }
      }
      if (!opt) return;
      var iso = new Date(now - (DEMO_PRESET.length - i) * 3600 * 1000).toISOString();
      var rec = Engine.makeRecord(node, opt, item.text, iso);
      records[node.id] = rec;
      journal.push(makeJournalEntry(rec, node, 'demo' + i));
    });
    return { records: records, journal: journal };
  }

  function migrateRecord(r, node) {
    var mode = (r.mode === 'foresight' ? 'foresight' : 'experience');
    var out = {
      v: 3,
      nodeId: node.id, nodeType: node.type, nodeTitle: node.title || node.title, nodeYear: node.year,
      nodeScore: node.predSentiment, mode: mode,
      optionValue: String(r.optionValue == null ? '' : r.optionValue),
      optionLabel: migrateLabel(r.optionValue, r.optionLabel, mode),
      optionDesc: typeof r.optionDesc === 'string' ? r.optionDesc : '',
      score: Number(r.score) || 0,
      delta: 0,
      text: String(r.text == null ? '' : r.text),
      analysis: normalizeAnalysis(r.analysis),
      updatedAt: (typeof r.updatedAt === 'string' && r.updatedAt) ? r.updatedAt : new Date().toISOString()
    };
    // 新语义：delta = 选项相对分（体验模式相对命盘原判，前瞻模式相对基准）
    out.delta = Math.round(out.score * 100) / 100;
    if (r.v !== 3) out.effectText = Engine.effectText(node, out);
    else out.effectText = typeof r.effectText === 'string' ? r.effectText : Engine.effectText(node, out);
    return out;
  }
  function adoptSaved(engine, saved) {
    var records = {};
    var src = (saved && saved.records) || {};
    engine.nodes.forEach(function (n) {
      var r = (Object.prototype.hasOwnProperty.call(src, n.id)) ? src[n.id] : null;
      if (r && typeof r === 'object' && r.optionValue != null && typeof r.text === 'string') {
        records[n.id] = migrateRecord(r, n);
      }
    });
    var journal = [];
    var rawJ = (saved && Array.isArray(saved.journal)) ? saved.journal : [];
    rawJ.forEach(function (e) {
      if (!e || typeof e !== 'object') return;
      if (!records[e.nodeId]) return;
      var ne = normalizeJournalEntry(e);
      var live = records[e.nodeId];
      ne.optionLabel = live.optionLabel;
      journal.push(ne);
    });
    if (!journal.length) {
      engine.nodes.forEach(function (n) {
        if (records[n.id]) journal.push(makeJournalEntry(records[n.id], n));
      });
      journal.sort(function (a, b) { return String(a.ts) < String(b.ts) ? -1 : 1; });
    }
    return { records: records, journal: journal };
  }

  async function openDashboard(profile, opts) {
    opts = opts || {};
    if (opts.boot && state.booting) return;
    var norm = normalizeProfile(profile);
    var token = (state.navToken = (state.navToken || 0) + 1);
    if (!opts.boot) cancelBoot();

    var engine;
    try {
      engine = Engine.buildEngine(norm, {});
    } catch (err) {
      console.error('[app] 排盘失败', err);
      toast('排盘失败，请检查出生日期与时间后重试', 'error');
      showLanding();
      return;
    }

    if (opts.boot) {
      state.booting = true;
      await bootSequence();
      state.booting = false;
      if (token !== state.navToken) return;
    }

    state.isDemo = !!opts.isDemo;
    state.profile = norm;
    state.engine = engine;
    state.records = {};
    state.journal = [];
    state.activeNodeId = null;
    state.lastFlash = null;
    state.nodeFilter = 'all';
    state.lastStats = {};
    state.derived = null;
    state.verdictModel = null;
    state.storageWarned = false;

    if (opts.isDemo) {
      var preset = buildDemoPreset(engine);
      state.records = preset.records;
      state.journal = preset.journal;
    } else if (opts.saved) {
      var adopted = adoptSaved(engine, opts.saved);
      state.records = adopted.records;
      state.journal = adopted.journal;
    }

    // 尚无任何记录时，自动选中最近一个已走完的关键流年，让用户一进仪表盘就能开始第一次校准
    if (!Object.keys(state.records).length) {
      var auto = null;
      engine.nodes.forEach(function (n) {
        if (n.mode !== 'experience' || n.type !== 'key' || n.status !== 'past') return;
        if (!auto || n.year > auto.year) auto = n;
      });
      if (!auto) {
        engine.nodes.forEach(function (n) {
          if (n.mode !== 'experience') return;
          if (!auto || n.idx > auto.idx) auto = n;
        });
      }
      state.activeNodeId = auto ? auto.id : null;
    }

    enterDashboardView();
    renderDashboard({ intro: true });
    onScroll();
    if (!state.isDemo) saveOwn();
  }

  /* ======================================================================
     8. 推演结果与图表数据
     ====================================================================== */
  function recompute() {
    var engine = state.engine;
    var adjusted = Engine.computeAdjusted(engine, state.records);
    var summary = Engine.computeSummary(engine, state.records, adjusted);
    state.derived = { adjusted: adjusted, summary: summary };
    return state.derived;
  }

  function buildChartPayload() {
    var engine = state.engine, d = state.derived;
    var nodeIdx = {}, calibratedIdx = {};
    engine.nodes.forEach(function (n) {
      nodeIdx[String(n.idx)] = n.id;
      if (state.records[n.id]) calibratedIdx[String(n.idx)] = (calibratedIdx[String(n.idx)] || 0) + 1;
    });
    return {
      candles: d.adjusted.candles,
      bands: d.adjusted.bands,
      baseCandles: engine.base.candles,
      currentIdx: engine.currentIdx,
      currentYear: engine.currentYear,
      currentAge: engine.currentAge,
      birthYear: engine.birthYear,
      maxAge: engine.maxAge,
      nodeIdx: nodeIdx,
      calibratedIdx: calibratedIdx,
      hasCalibration: Object.keys(state.records).length > 0
    };
  }

  function ensureChart() {
    var canvas = el('lifeChart');
    var tip = el('chartTip');
    if (!canvas || !window.LifeChart) return null;
    if (!state.chart) {
      try {
        state.chart = new window.LifeChart(canvas, tip, { onNodeClick: handleNodeClick });
      } catch (err) {
        console.error('[app] LifeChart 初始化失败', err);
        state.chart = null;
        return null;
      }
    }
    return state.chart;
  }

  function renderChart(intro) {
    if (!state.derived) return;
    var chart = ensureChart();
    if (!chart) return;
    try {
      chart.setData(buildChartPayload(), { animate: true, intro: !!intro });
    } catch (err) {
      console.error('[app] chart.setData 失败', err);
    }
  }

  /* ======================================================================
     9. 头部 / 统计条
     ====================================================================== */
  function renderHeader() {
    var engine = state.engine, s = state.derived.summary, fields = engine.fields, bazi = engine.bazi;
    var dashNo = el('dashNo');
    if (dashNo) dashNo.textContent = 'NO. ' + engine.birthYear + '·' + String(engine.seed % 9000 + 1000);
    var dashName = el('dashName');
    if (dashName) dashName.textContent = engine.profile.name || '无名氏';

    var demoPill = el('demoPill');
    if (demoPill) demoPill.classList.toggle('hidden', !state.isDemo);
    var chip = el('modeChip');
    if (chip) chip.textContent = state.isDemo ? '示例模式 · 演示数据' : '我的命盘 · 本机存档';

    var meta = el('dashMeta');
    if (meta) {
      var timeNote = (engine.profile.timeKnown === false) ? '（时辰不详 · 按午时暂排）' : '';
      var items = [
        fields.genderText,
        birthTextPlain(engine) + timeNote,
        fields.dayMaster + ' · ' + fields.strengthText,
        '当前 ' + engine.currentYear + ' 流年 · 虚岁 ' + engine.currentAge
      ];
      meta.innerHTML = items.map(function (t) {
        return '<span class="meta-item">' + esc(t) + '</span>';
      }).join('<i class="meta-sep">·</i>');
    }

    // 校准环
    var score = s.calibrationScore;
    var ringFg = el('ringFg');
    if (ringFg) {
      var offset = RING_C * (1 - clamp(score, 0, 100) / 100);
      ringFg.style.strokeDasharray = RING_C.toFixed(2);
      ringFg.style.strokeDashoffset = offset.toFixed(2);
    }
    var ringNum = el('ringNum');
    if (ringNum) ringNum.textContent = score + '%';
    var ringLabel = el('ringLabel');
    if (ringLabel) ringLabel.textContent = s.hasCalibration ? '完成度' : '起步';

    var head = el('statusHeadline');
    var sub = el('statusSub');
    var count = s.calibratedCount;
    if (head) {
      if (!s.hasCalibration) {
        head.textContent = '通用底稿 · 尚未校准';
      } else {
        head.textContent = '校准完成度 ' + score + '% · 已校准 ' + count + ' 个节点';
      }
    }
    if (sub) {
      if (!s.hasCalibration) {
        sub.textContent = s.pNeed === 0 ? '这张命盘只有前瞻节点，等你长大后再回来补经历' : '校准 2–3 个节点，让推演按你的经历重算';
      } else {
        var grade = score >= 90 ? '经历与前瞻都记得很实，模型已按你的版本重算'
          : (score >= 75 ? '关键节点大多有记录，再补 1–2 段会更完整' : (score >= 60 ? '已经写下几段关键经历，完成度还在上升' : '底稿仍偏通用，再补几段真实经历'));
        sub.textContent = count + '/' + s.totalNodes + ' 个节点已校准 · ' + grade + '（完成度≠准确率）';
      }
    }

    var legendBase = el('legendBase');
    if (legendBase) legendBase.classList.toggle('hidden', !s.hasCalibration);
    var chartSub = el('chartSub');
    if (chartSub) {
      chartSub.textContent = s.hasCalibration
        ? '命势指数 · 实线为校准后路径，虚线为原始推演 · 虚岁'
        : '命势指数 · 出生开盘 100.00 · 虚岁';
    }

    // 演示模式专属：换成"用我的生日起一张"入口
    var demoOwnBtn = el('demoOwnBtn');
    if (demoOwnBtn) demoOwnBtn.classList.toggle('hidden', !state.isDemo);
    var demoFootBtn = el('demoFootBtn');
    if (demoFootBtn) demoFootBtn.classList.toggle('hidden', !state.isDemo);
  }

  function animateNumber(node, from, to, formatter, duration) {
    if (!node) return;
    var reduced = prefersReduced();
    if (reduced || !isFinite(from) || !isFinite(to) || Math.abs(to - from) < 1e-9 || !(duration > 0)) {
      node.textContent = formatter(to);
      return;
    }
    if (typeof requestAnimationFrame !== 'function') {
      node.textContent = formatter(to);
      return;
    }
    var startTs = null;
    function step(ts) {
      if (startTs == null) startTs = ts;
      var p = clamp((ts - startTs) / duration, 0, 1);
      var e = 1 - Math.pow(1 - p, 3);
      node.textContent = formatter(from + (to - from) * e);
      if (p < 1) requestAnimationFrame(step);
      else node.textContent = formatter(to);
    }
    node.textContent = formatter(from);
    requestAnimationFrame(step);
  }

  function renderStats(opts) {
    var row = el('statRow');
    if (!row || !state.derived) return;
    var s = state.derived.summary;
    var intro = !!(opts && opts.intro);
    var prev = state.lastStats || {};
    var hasCal = s.hasCalibration;
    var count = s.calibratedCount;
    var score = s.calibrationScore;

    var closeDelta = s.baseCurrent ? ((s.currentClose / s.baseCurrent) - 1) * 100 : 0;
    var slopePct = s.futureSlope * 100;
    var baseSlopePct = s.baseSlope * 100;
    var slopeDelta = slopePct - baseSlopePct;
    var band = s.currentBand || {};
    var bandNode = s.currentBandNode;

    function dirCls(v, eps) { eps = eps == null ? 0.05 : eps; return v > eps ? 'up' : (v < -eps ? 'down' : 'flat'); }

    var closeFoot = hasCal
      ? '<span class="stat-delta ' + dirCls(closeDelta, 0.05) + '">较原始推演 ' + pct(closeDelta, 1) + '</span>'
      : '<span class="stat-note">出生开盘 100.00</span>';

    var bandValueHtml = band.gz
      ? esc(band.gz) + '<i class="stat-sub mono">' + band.startYear + '–' + band.endYear + '</i>'
      : '童限';
    var bandFoot = bandNode
      ? '<span class="stat-delta ' + predToneClass(bandNode) + '">原判 · ' + esc(bandNode.predLabel) + '</span>'
      : '<span class="stat-note">童限 · 尚未起运</span>';

    var slopeFoot;
    if (Math.abs(slopeDelta) >= 0.05) {
      // 当前命势被上修后基数抬高，年化斜率可能反而略降：用中性色并注明原因，避免"一片红里冒绿"
      var lifted = closeDelta > 0.5 && slopeDelta < 0;
      slopeFoot = '<span class="stat-delta ' + (lifted ? 'flat' : dirCls(slopeDelta, 0.05)) + '">较原始推演 ' + signed(slopeDelta, 1) + 'pct' + (lifted ? '（基数抬高）' : '') + '</span>';
    } else {
      slopeFoot = '<span class="stat-note">' + (hasCal ? '与原始推演基本持平' : '模型基准') + '</span>';
    }

    var scoreFoot = '<span class="stat-note">' + (hasCal ? (count + ' 段经历已计入') : '含 44 起步分') + '</span>';

    var slopeLabel = s.horizonYears >= 10 ? '十年斜率 · 年化' : ('剩余 ' + s.horizonYears + ' 年 · 年化');
    var defs = [
      {
        key: 'close', label: '当前命势', value: s.currentClose,
        from: intro ? 0 : (prev.close != null ? prev.close : s.currentClose),
        fmt: function (v) { return v.toFixed(2); }, foot: closeFoot, rawHtml: null
      },
      {
        key: 'band', label: '当前大运', value: 0, from: 0, fmt: null, foot: bandFoot, rawHtml: bandValueHtml
      },
      {
        key: 'slope', label: slopeLabel, value: slopePct,
        from: intro ? 0 : (prev.slope != null ? prev.slope : slopePct),
        fmt: function (v) { return signed(v, 1) + '%'; }, foot: slopeFoot, rawHtml: null
      },
      {
        key: 'score', label: '校准完成度', value: score,
        from: intro ? 0 : (prev.score != null ? prev.score : score),
        fmt: function (v) { return Math.round(v) + '%'; }, foot: scoreFoot, rawHtml: null
      }
    ];

    row.innerHTML = defs.map(function (d) {
      var valHtml = d.rawHtml != null ? d.rawHtml : esc(d.fmt(d.value));
      return '<div class="stat" data-stat="' + d.key + '">' +
        '<span class="stat-label">' + esc(d.label) + '</span>' +
        '<b class="stat-value" data-stat-key="' + d.key + '">' + valHtml + '</b>' +
        d.foot +
      '</div>';
    }).join('');

    defs.forEach(function (d) {
      if (d.rawHtml != null) return;
      var node = row.querySelector('[data-stat-key="' + d.key + '"]');
      animateNumber(node, Number(d.from), Number(d.value), d.fmt, intro ? 780 : 640);
    });

    state.lastStats = { close: s.currentClose, slope: slopePct, score: score };
  }

  /* ======================================================================
     10. 四柱原局
     ====================================================================== */
  function renderPillars() {
    var engine = state.engine, bazi = engine.bazi, fields = engine.fields;
    var grid = el('pillarsGrid');
    var note = el('pillarsNote');
    var row = el('strengthRow');
    var timeKnown = engine.profile.timeKnown !== false;

    if (note) {
      note.innerHTML = '<span class="note-chip">' + esc(fields.genderText) + '</span>' +
        '<span class="note-chip">属' + esc(bazi.zodiac || '') + '</span>' +
        '<span class="note-chip">' + esc(bazi.lunarText || '') + '</span>' +
        (bazi.lateZi ? '<span class="note-chip">晚子时 · 日柱按次日排</span>' : '');
    }

    if (grid) {
      grid.innerHTML = PILLAR_DEFS.map(function (def) {
        var p = bazi.pillars[def.key];
        if (!p) return '';
        var ganCls = EL_CLASS[p.ganEl] || 'earth';
        var zhiCls = EL_CLASS[p.zhiEl] || 'earth';
        var isDay = def.key === 'day';
        var hiddenHtml = (p.hidden || []).map(function (h) {
          var hEl = Engine.STEM_ELEMENT[h] || '土';
          return '<i class="el-' + (EL_CLASS[hEl] || 'earth') + '">' + esc(h) + '</i>';
        }).join('');
        return '<article class="pillar' + (isDay ? ' is-day' : '') + '">' +
          '<div class="p-head"><span class="p-name">' + def.cn + '</span>' +
            (def.key === 'time' && !timeKnown ? '<em class="p-flag">时柱暂排</em>' : '') +
            '<b class="mono p-en">' + def.en + '</b></div>' +
          '<div class="p-gz"><b class="el-' + ganCls + '">' + esc(p.gan) + '</b><b class="el-' + zhiCls + (isDay ? ' is-day' : '') + '">' + esc(p.zhi) + '</b></div>' +
          '<div class="p-gods"><span>' + esc(p.ganGod || '') + '</span><span>' + esc((p.zhiGods && p.zhiGods[0]) || '') + '</span></div>' +
          '<div class="p-hidden"><span class="mono">藏干</span><span class="p-hidden-list">' + hiddenHtml + '</span></div>' +
          '<div class="p-nayin"><span class="mono">纳音</span><em>' + esc(p.naYin || '') + '</em></div>' +
        '</article>';
      }).join('');
    }

    if (row) {
      var ratioPct = Math.round(clamp(Number(bazi.supportRatio) || 0, 0, 1) * 100);
      var pos = clamp(ratioPct, 4, 96);
      var xi = bazi.xi || [];
      var ji = bazi.ji || [];
      var qy = bazi.qiyun || {};
      var firstYun = bazi.daYunList && bazi.daYunList[1];
      var startAge = firstYun ? firstYun.startAge : ((bazi.daYunList && bazi.daYunList[0]) ? bazi.daYunList[0].startAge : '');
      var firstGz = qy.firstGz || (firstYun ? firstYun.gz : '');
      row.innerHTML =
        '<div class="strength-main">' +
          '<span class="sm-label">日主旺衰</span>' +
          '<b class="sm-value">' + esc(fields.strengthText) + '</b>' +
          '<div class="strength-meter"><i style="left:' + pos + '%"></i></div>' +
          '<em class="mono sm-ratio" title="生扶能量 = 比劫 + 印，按五行加权能量占比（不含日干本身）">生扶能量 ' + ratioPct + '%</em>' +
        '</div>' +
        '<div class="strength-copy"><p>' + esc(bazi.strengthLong || '') + '</p></div>' +
        '<div class="fav-chips">' +
          '<span class="fav-chip xi" title="按本站五行喜忌分（扶抑为主、月令寒暖微调）；本站不取格局，故称偏喜">偏喜 <b>' + esc(xi.join(' / ')) + (bazi.xiWeak ? '（优势不显著）' : '') + '</b></span>' +
          '<span class="fav-chip ji" title="按本站五行喜忌分：只收喜忌分为负的五行，展示前两个；调候五行（冬火/夏水）不列入">偏忌 <b>' + esc(ji.slice(0, 2).join(' / ')) + (ji.length > 2 || bazi.jiWeak ? '（相对）' : '') + '</b></span>' +
        '</div>' +
        '<div class="qiyun-line">起运 ' + esc(qy.date || '—') + ' · 出生后 ' + (qy.years || 0) + ' 年 ' + (qy.months || 0) + ' 个月 ' + (qy.days || 0) + ' 天入【' + esc(firstGz) + '】运（虚岁 ' + esc(startAge) + ' 岁起运）</div>';
    }
  }

  /* ======================================================================
     11. 结论（结构化模型 → HTML / 纯文本共用）
     ====================================================================== */
  function nodeLabelOf(node) {
    if (node.type === 'dayun') return node.startYear + '–' + node.endYear + ' · 入【' + (node.bandGz || node.gz) + '】运';
    return node.year + ' · 关键流年 ' + node.gz;
  }
  function nodeRangeText(node) {
    if (node.type === 'dayun') return node.startYear + '–' + node.endYear + ' 年';
    return node.year + ' 年起 6 年';
  }

  function verdictSection01(s, latest, recCount) {
    var node = latest.node, rec = latest.rec;
    var delta = Number(rec.delta) || 0;
    var parts = [];
    var label = nodeLabelOf(node);
    var range = nodeRangeText(node);
    var isFore = (rec.mode === 'foresight' || node.mode === 'foresight');
    var absD = Math.abs(delta);
    var neutral = absD < 0.05;

    if (isFore) {
      var rel = delta >= 1.5 ? '（已为下一程做准备）' : (delta > 0.5 ? '（有方向，也在积累）' : (delta < -0.5 ? '（更多是担心与阻力）' : '（还没有特别准备）'));
      parts.push('你对「' + label + '」的准备状态是「' + rec.optionLabel + '」' + rel + '。');
      if (neutral) {
        parts.push('模型据此把 ' + range + '的路径维持基准不变，只把这份“' + rec.optionLabel + '”记为一个中性信号。');
      } else {
        parts.push('模型据此把 ' + range + '的路径' + (delta > 0 ? '上修' : '下修') +
          (node.type === 'dayun' ? '，并把这股动量按年递减带到之后十年。' : '，影响按年递减，主要落在 ' + node.year + '–' + (node.year + 5) + ' 这六年。'));
      }
    } else {
      var relE = absD <= 0.2 ? '' : (delta > 0 ? '，比命盘原判更顺' : '，比命盘原判更吃力');
      var deltaNote = absD >= 0.1 ? '（比原判' + (delta > 0 ? '高 ' : '低 ') + Math.min(absD, 2).toFixed(1) + ' 档）' : '';
      parts.push('你把「' + label + '」判为「' + rec.optionLabel + '」' + relE + deltaNote + '。');
      if (neutral) {
        parts.push('模型核对后认为 ' + range + '的路径与原判一致，不做方向性修正，转而从你的叙述里提取主题信号。');
      } else {
        parts.push('模型已将 ' + range + '的路径' + (delta > 0 ? '上修' : '下修') + '，并外推到之后' + (node.type === 'dayun' ? '十年' : '六年') + '。');
      }
    }

    var curvePct = (Number(s.curveDelta) || 0) * 100;
    var slopeGap = ((Number(s.futureSlope) || 0) - (Number(s.baseSlope) || 0)) * 100;
    var curYear = state.engine ? state.engine.currentYear : 0;
    var bits = [];
    if (node.year <= curYear + 5 && Math.abs(curvePct) >= 0.05) {
      bits.push('五年后的命势较原始推演' + (curvePct > 0 ? '上修 ' : '下修 ') + Math.abs(curvePct).toFixed(1) + '%');
    }
    if (Math.abs(slopeGap) >= 0.05) {
      bits.push((node.type === 'dayun' ? '十年斜率' : '未来十年的年化斜率') + '由 ' + pct(s.baseSlope * 100, 1) + ' 变为 ' + pct(s.futureSlope * 100, 1));
    }
    if (bits.length) {
      var pre = recCount > 1 ? ('与其余 ' + (recCount - 1) + ' 段一起，') : '';
      parts.push(pre + bits.join('，') + '。');
    } else if (neutral) {
      parts.push('整体路径变化不大，说明你的实际体感与原判基本吻合——这种“照见”本身就是一种校准。');
    } else {
      parts.push('这段经历主要修正的是当时那一程的走势，对眼前路径的直接影响有限，但它会成为后续校准的基线。');
    }
    if (recCount === 1) parts.push('目前只校准了 1 个节点，结论仍会随着更多经历继续改写。');
    return { no: '01', title: '经历如何改写走势', text: parts.join('') };
  }

  function verdictSection02(model, s) {
    var tags = s.tags || [];
    if (!tags.length) {
      return {
        no: '02', title: '你正在经历的主线',
        text: '你写下的叙述里还没有出现足够清晰的主题词。下一段经历试着写具体的人、事与转折——哪怕只是“换城市”“转行”“很累”，模型也能据此找到你的主线。'
      };
    }
    var top = tags[0];
    var second = tags[1];
    var totalHits = tags.reduce(function (a, t) { return a + (Number(t.count) || 0); }, 0);
    var countStr = tags.slice(0, 4).map(function (t) { return t.label + '×' + t.count; }).join('、');
    var t1 = '你的叙述' + (totalHits > 1 ? '反复落在' : '落在') + '【' + top.label + '】' + (second ? ('与【' + second.label + '】') : '') + '上（' + countStr + '）。';
    var t2 = TAG_THEME[top.key] || '';
    var t3;
    if (model.focus === 'general') {
      t3 = '起盘时你选了“综合”，四维按默认顺序展示；你叙述里的权重，已经计入每一维的分值校准里。';
    } else if (top.key === model.focus) {
      t3 = '这与你起盘时选的「' + model.focusLabel + '」一致，四维势能已把' + model.focusLabel + '这一维排在首位。';
    } else {
      t3 = '你起盘时选的是「' + model.focusLabel + '」，但经历的重心落在「' + top.label + '」——这可能是比命盘更值得注意的信号；四维仍按你选定的「' + model.focusLabel + '」优先展示。';
    }
    return { no: '02', title: '你正在经历的主线', text: t1 + t2 + t3 };
  }

  function verdictSection03(engine, s, recCount) {
    var parts = [];
    var peak = s.peak || {};
    var curYear = engine.currentYear;
    var maxAge = engine.maxAge || 90;
    if (peak.year) {
      var yun = bandText(peak.bandGz);
      var peakClose = Number(peak.close).toFixed(0);
      if (peak.year < curYear) {
        parts.push('回望过去，' + peak.year + ' 年（' + peak.age + '岁，' + yun + '）附近是过去区间里相对高的一段，模型指数约 ' + peakClose +
          '；向前看，重点不是复刻那个高点，而是在新的窗口里守住斜率。');
      } else if (peak.age >= maxAge - 1) {
        parts.push('按当前斜率，指数到推演终点（' + peak.year + ' 年，' + peak.age + ' 岁，' + yun + '）仍在缓慢抬升——这是模型把每年约 1% 的漂移累积出来的曲线形状（推演曲线的高点只是模型值，不代表你的人生上限）；真正决定高度的，是下面这些窗口里你把力气放在哪里。');
      } else {
        parts.push('按当前模型，推演曲线的高点在 ' + peak.year + ' 年（' + peak.age + '岁，' + yun + '）附近，指数约 ' + peakClose + '（含每年约 1% 的漂移，只是模型值）。');
      }
    }
    var span = '未来 ' + (s.horizonYears || 0) + ' 年';
    function botPhrase(b) {
      var r = pct(b.ret * 100, 1);
      return b.ret > 0
        ? (b.year + ' 相对靠后（' + r + '，但仍高于长期均值）')
        : (b.year + ' 需要预留缓冲（' + r + '）');
    }
    var tops = s.topWins || [], bots = s.bottomWins || [];
    if (tops.length >= 2) {
      var t = span + '里，' + tops[0].year + ' 与 ' + tops[1].year + ' 是相对顺风的窗口（' + pct(tops[0].ret * 100, 1) + '、' + pct(tops[1].ret * 100, 1) + '）';
      if (bots.length) t += '，而 ' + botPhrase(bots[0]);
      parts.push(t + '。');
    } else if (tops.length === 1) {
      var t1 = span + '里，' + tops[0].year + ' 是相对顺风的窗口（' + pct(tops[0].ret * 100, 1) + '）';
      if (bots.length) t1 += '，而 ' + botPhrase(bots[0]);
      parts.push(t1 + '。');
    }
    parts.push('这不是预言，更像一张提醒：把重要动作放在顺风窗口、把余量与退路留在逆风年份，那几年少做决定也是一种安排。');
    var text = parts.join('');
    if (recCount === 1) text = '样本还只有 1 段，下面更适合当作方向而不是定论：' + text;
    return { no: '03', title: '校准后的前瞻', text: text };
  }

  function buildAdviceText(s, engine, latest) {
    var fields = engine.fields;
    var xi = fields.xi || [];
    var ji = fields.ji || [];
    var xiStr = xi.join('、');
    var xiLead = '按扶抑法的简化口径（月令寒暖微调，未按日干逐一取用），' +
      (xi.length > 1 ? ('你更适合借一点' + xi.join('、') + '的力量。') : ('你更适合借一点' + (xi[0] || '') + '的力量；另外四个五行里，' + (ji[0] || '偏忌') + '偏紧。'));
    var trait = XI_TRAIT[xi[0]] || '';
    var season;
    switch (s.trendWord) {
      case '偏强': season = '未来几年处在相对顺风的窗口，'; break;
      case '温和向上': season = '未来几年稳中求进，'; break;
      case '震荡分化': season = '未来几年起伏与变数偏多，'; break;
      default: season = '未来几年以蓄势为主，';
    }
    var action = FOCUS_ACTION[engine.profile.focus] || FOCUS_ACTION.general;
    var caution = JI_CAUTION[ji[0]] || '用力过猛';
    var risk = s.supportNeeded
      ? '当' + (ji[0] || '偏忌') + '这一面被用过头时，你会更累——那往往不是缺点，是耗竭，先把自己放回优先级。'
      : '需要留意的是' + (ji[0] || '偏忌') + '过旺时的惯性——' + caution + '，那通常是在这张图的逆风年份里最容易付出的隐性成本；它不是缺点，只是一种容易重复的用力方式。';

    var extras = [];
    var tc = s.tagCounts || {};
    var careerUp = false;
    (s.recordsList || []).forEach(function (x) {
      var an = x.rec && x.rec.analysis;
      if ((Number(x.rec.delta) || 0) > 0.05 && an && an.tags && an.tags.indexOf('career') !== -1) careerUp = true;
    });
    if (careerUp) extras.push('你写下的经历里，工作或方向的变化之后，结果比命盘原判更好——这份行动力已经计入模型。');
    if (tc.wellbeing) extras.push('你提到过身体或情绪的消耗——这不是需要被“优化掉”的弱点，而是模型必须认真计入的成本。');
    if (tc.mobility) extras.push('你写到的迁移，更像在为自己换一条更合适的路。');

    var text = xiLead + trait + season + '适合把力气花在“' + action + '”上；' + risk;
    if (extras.length) text += extras.slice(0, 2).join('');
    return text;
  }

  function buildVerdictModel() {
    var engine = state.engine, s = state.derived.summary;
    var bazi = engine.bazi, fields = engine.fields, profile = engine.profile;
    var focus = FOCUS_LABELS[profile.focus] ? profile.focus : 'general';
    var hasCal = !!s.hasCalibration;
    var count = s.calibratedCount || 0;
    var versionNo = state.journal.length;
    var version = 'v1.' + versionNo;

    var recList = (s.recordsList || []).slice().sort(function (a, b) {
      var ta = String(a.rec.updatedAt || ''), tb = String(b.rec.updatedAt || '');
      if (ta !== tb) return ta < tb ? 1 : -1;
      return Math.abs(Number(b.rec.delta) || 0) - Math.abs(Number(a.rec.delta) || 0);
    });
    var latest = recList[0] || null;

    var model = {
      version: version,
      versionLabel: version + (hasCal ? ' · 已校准' : ' · 原始推演'),
      hasCal: hasCal,
      count: count,
      focus: focus,
      focusLabel: FOCUS_LABELS[focus],
      statusText: (hasCal && latest)
        ? ('模型已吸收 ' + count + ' 段经历 · 最近更新于 ' + clockOf(latest.rec.updatedAt))
        : '通用底稿 · 尚未吸收你的经历',
      leadHtml: '',
      leadText: '',
      sections: [],
      tags: hasCal ? (s.tags || []).map(function (t) { return { key: t.key, label: t.label, count: t.count }; }) : [],
      adviceText: ''
    };

    if (!hasCal) {
      var xiStr = (fields.xi || []).join('、');
      var strengthLine;
      if (fields.strength === 'weak') strengthLine = '日主偏弱，得' + xiStr + '滋养方能舒展，在本站的简化模型里，属于“先蓄势、后开花”的结构';
      else if (fields.strength === 'strong') strengthLine = '日主偏旺，能量需要出口，在本站的简化模型里，作品与结果就是你的泄秀之道';
      else strengthLine = '日主中和，五行相对流通，在本站的简化模型里，更靠节奏而不是单点爆发';

      var slopeStr = pct(s.futureSlope * 100, 1);
      var hzWord = (s.horizonYears || 10) >= 10 ? '未来十年' : ('未来 ' + s.horizonYears + ' 年');
      var trendLine;
      switch (s.trendWord) {
        case '偏强': trendLine = hzWord + '的基准斜率约 ' + slopeStr + '/年，是适合主动布局的阶段'; break;
        case '温和向上': trendLine = '斜率约 ' + slopeStr + '/年，稳中求进比豪赌更合拍'; break;
        case '震荡分化': trendLine = hzWord + '节奏起伏偏大，选对方向比用力更重要'; break;
        default: trendLine = '斜率约 ' + slopeStr + '/年，先守住日常与身心，再等转机';
      }
      var curBand = s.currentBand || {};
      var bandPart;
      if (curBand.gz) {
        bandPart = '眼下正走<mark>【' + esc(curBand.gz) + '】运</mark>（' + curBand.startYear + '–' + curBand.endYear + '），' +
          esc(s.currentBandNode ? s.currentBandNode.predLabel : '气机平稳') + '——' + esc(trendLine) + '。';
      } else {
        bandPart = '眼下尚在童限阶段，尚无大运可论，只随流年小幅起伏——' + esc(trendLine) + '。';
      }
      var monthBranch = bazi.gz && bazi.gz.month ? bazi.gz.month[1] : '';
      model.leadHtml = '你是<mark>' + esc(fields.dayMaster) + ' · ' + esc(fields.strengthText) + '</mark>，生于' + esc(monthBranch) + '月，' +
        esc(strengthLine) + '。' + bandPart;
    } else {
      model.leadHtml = count === 1
        ? '你写下的 <mark>1 段经历</mark>，已经开始把这张命盘从“通用底稿”改写成<mark>“你的版本”</mark>。模型据此重算了之后的路径与斜率，下面三块，是它现在对你的理解。'
        : '你写下的 <mark>' + count + ' 段经历</mark>，已经把这张命盘从“通用底稿”改成了<mark>“你的版本”</mark>。每多一段真实经历，后面的斜率与结论就更靠近你一点。';
      var secs = [];
      if (latest) secs.push(verdictSection01(s, latest, count));
      secs.push(verdictSection02(model, s));
      secs.push(verdictSection03(engine, s, count));
      model.sections = secs;
    }
    model.leadText = stripTags(model.leadHtml);
    model.adviceText = buildAdviceText(s, engine, latest);
    return model;
  }

  function renderVerdict() {
    if (!state.derived) return;
    var s = state.derived.summary;
    var model = buildVerdictModel();
    state.verdictModel = model;

    var vp = el('versionPill');
    if (vp) vp.textContent = model.versionLabel;

    var body = el('verdictBody');
    if (body) {
      var h = '';
      h += '<div class="verdict-status' + (model.hasCal ? ' is-calibrated' : '') + '"><span class="vs-dot ' + (model.hasCal ? 'is-cal' : 'is-base') + '"></span><span>' + esc(model.statusText) + '</span></div>';
      h += '<p class="verdict-lead">' + model.leadHtml + '</p>';
      if (model.hasCal && model.sections.length) {
        h += '<div class="verdict-grid">';
        model.sections.forEach(function (sec) {
          h += '<div class="vg-item">' +
            '<div class="vg-head"><span class="vg-no mono">' + sec.no + '</span><h3 class="vg-title">' + esc(sec.title) + '</h3></div>' +
            '<p class="vg-text">' + esc(sec.text) + '</p>' +
          '</div>';
        });
        h += '</div>';
      }
      if (model.tags.length) {
        h += '<div class="verdict-tags">' + model.tags.map(function (t) {
          return '<span class="v-tag">' + esc(t.label) + '<sup>×' + t.count + '</sup></span>';
        }).join('') + '</div>';
      } else if (!model.hasCal) {
        h += '<div class="verdict-tags"><span class="v-tag is-muted">未校准 · 通用底稿</span></div>';
      }
      body.innerHTML = h;
    }

    // 四维势能
    var dg = el('domainGrid');
    if (dg) {
      var dh = '';
      s.domainOrder.forEach(function (key, i) {
        var info = Engine.DOMAIN_INFO[key] || { label: key };
        var score = s.domains[key];
        var base = s.baseDomains[key] || 0;
        var diff = score - base;
        var diffCls = diff > 0 ? 'up' : (diff < 0 ? 'down' : 'flat');
        var diffText = diff === 0 ? '校准 0' : '校准 ' + (diff > 0 ? '+' : '−') + Math.abs(diff);
        var isFocus = model.focus !== 'general' && key === model.focus && i === 0;
        dh += '<div class="domain' + (isFocus ? ' is-focus' : '') + '">' +
          '<div class="domain-head"><span class="domain-name">' + esc(info.label) + (isFocus ? '<em>你的关注</em>' : '') + '</span><b class="domain-score mono">' + score + '</b></div>' +
          '<div class="domain-bar"><i data-w="' + score + '" style="width:0%"></i></div>' +
          '<div class="domain-meta"><span class="domain-base">基础 <b class="mono">' + base + '</b></span><span class="domain-cal ' + diffCls + '">' + diffText + '</span></div>' +
          '<p class="domain-note">' + esc(s.domainNotes[key] || '') + '</p>' +
        '</div>';
      });
      dg.innerHTML = dh;
      var bars = Array.prototype.slice.call(dg.querySelectorAll('.domain-bar i'));
      var applyBars = function () {
        bars.forEach(function (b) { b.style.width = (b.getAttribute('data-w') || '0') + '%'; });
      };
      if (prefersReduced()) applyBars();
      else requestAnimationFrame(applyBars);
    }
    var dn = el('domainNote');
    if (dn) dn.textContent = s.hasCalibration ? ('已计入 ' + s.calibratedCount + ' 段经历') : '通用底稿 · 尚未计入经历';

    // 未来十年窗口
    var wg = el('windowGrid');
    if (wg) {
      var tops = s.topWins || [], bots = s.bottomWins || [];
      var wh = '';
      tops.forEach(function (w) {
        wh += '<div class="window is-up">' +
          '<span class="win-tag">顺势窗口</span>' +
          '<b class="win-year mono">' + w.year + '</b>' +
          '<span class="win-meta">' + w.age + '岁 · ' + esc(w.gz) + '年</span>' +
          '<strong class="win-val mono">' + pct(w.ret * 100, 1) + '</strong>' +
        '</div>';
      });
      bots.forEach(function (w) {
        var tag = w.ret > 0 ? '相对靠后' : '蓄力窗口';
        wh += '<div class="window ' + (w.ret > 0 ? 'is-flat' : 'is-down') + '">' +
          '<span class="win-tag">' + tag + '</span>' +
          '<b class="win-year mono">' + w.year + '</b>' +
          '<span class="win-meta">' + w.age + '岁 · ' + esc(w.gz) + '年</span>' +
          '<strong class="win-val mono">' + pct(w.ret * 100, 1) + '</strong>' +
        '</div>';
      });
      if (!wh) wh = '<div class="window-empty">未来 ' + (s.horizonYears || 0) + ' 年已超出当前推演区间。</div>';
      wg.innerHTML = wh;
    }
    var wn = el('windowNote');
    if (wn) wn.textContent = (s.hasCalibration ? '按校准后路径排序' : '按原始推演排序') + ' · 未来 ' + s.horizonYears + ' 年';

    // 建议
    var ab = el('adviceBlock');
    if (ab) {
      ab.innerHTML = '<div class="advice-card">' +
        '<div class="advice-head"><span class="advice-icon" aria-hidden="true">✦</span><h4 class="advice-title">给你的校准建议</h4></div>' +
        (s.supportNeeded ? '<p class="support-note">你写下的那段经历不容易。如果现在仍很难，找人聊聊比自己扛有用；若情绪持续困扰，请优先联系专业心理咨询或医生。命盘不解释你的痛苦，也不该为它背锅。</p>' : '') +
        '<p class="advice-text">' + esc(model.adviceText) + '</p>' +
        '<p class="advice-foot">以上是算法基于八字与你的叙述给出的隐喻，不是理财、医疗或人生决策建议；请把它当成一次自我复盘。</p>' +
      '</div>';
    }
  }

  /* ======================================================================
     12. 校准日志与文字版命书
     ====================================================================== */
  function renderJournal() {
    var card = el('journalCard');
    var list = el('journalList');
    var ver = el('journalVersion');
    if (!card || !list) return;
    var total = state.journal.length;
    if (!total) {
      card.classList.add('hidden');
      list.innerHTML = '';
      if (ver) ver.textContent = 'v1.0';
      return;
    }
    card.classList.remove('hidden');
    if (ver) ver.textContent = 'v1.' + total;

    var h = '';
    h += '<div class="journal-item journal-base">' +
      '<div class="ji-rail"><i></i><span class="mono">v1.0</span></div>' +
      '<div class="ji-main">' +
        '<div class="ji-head"><b>原始推演 · 出生开盘 100.00</b></div>' +
        '<p class="ji-text">命盘给出的初始底稿，等待你的经历来校准。</p>' +
      '</div>' +
    '</div>';

    var items = state.journal.slice().reverse();
    items.forEach(function (entry, i) {
      var verNo = total - i;
      var title = entry.title || ((entry.nodeYear || '') + ' · ' + (entry.nodeTitle || '节点'));
      var delta = Number(entry.delta) || 0;
      var score = Number(entry.score) || 0;
      var tone = score > 0 ? 'pos' : (score < 0 ? 'neg' : 'zero');
      var dCls = Math.abs(delta) < 0.05 ? 'flat' : (delta > 0 ? 'up' : 'down');
      var deltaHtml = Math.abs(delta) < 0.05
        ? '<span class="ji-delta flat mono">Δ 0.0</span>'
        : '<span class="ji-delta ' + dCls + ' mono">Δ ' + esc(signed(delta, 1)) + '</span>';
      h += '<div class="journal-item">' +
        '<div class="ji-rail"><i></i><span class="mono">v1.' + verNo + '</span></div>' +
        '<div class="ji-main">' +
          '<div class="ji-head">' +
            '<b>' + esc(title) + '</b>' +
            '<span class="ji-vibe' + (tone === 'neg' ? ' is-neg' : '') + '" data-tone="' + tone + '">' + esc(entry.optionLabel) + '</span>' +
            '<time class="mono" datetime="' + esc(entry.ts || '') + '">' + esc(clockOf(entry.ts)) + '</time>' +
          '</div>' +
          '<p class="ji-text">“' + esc(entry.text) + '”</p>' +
          '<div class="ji-foot">' +
            '<span class="ji-effect">' + esc(entry.effectText || '') + '</span>' +
            deltaHtml +
          '</div>' +
        '</div>' +
      '</div>';
    });
    list.innerHTML = h;
  }

  function buildTextReport() {
    var engine = state.engine, s = state.derived.summary, bazi = engine.bazi, fields = engine.fields, p = engine.profile;
    var model = buildVerdictModel();
    var rule = '────────────────────────────────';
    var lines = [];
    var closeDelta = s.baseCurrent ? ((s.currentClose / s.baseCurrent) - 1) * 100 : 0;

    lines.push('命势 K-LINE · 人生命书');
    lines.push('（' + (state.isDemo ? '示例命盘 · 演示数据' : '我的命盘 · 本机存档') + '）');
    lines.push('生成时间：' + dateTimeOf(new Date().toISOString()));
    lines.push('');
    lines.push(rule);
    lines.push('【基本档案】');
    lines.push('称呼：' + (p.name || '无名氏') + '（' + fields.genderText + '）');
    lines.push('出生：' + birthTextPlain(engine) + (p.timeKnown === false ? '（时辰不详 · 按午时暂排）' : ''));
    lines.push('四柱：' + PILLAR_DEFS.map(function (d) {
      var pl = bazi.pillars[d.key];
      return pl ? (pl.gan + pl.zhi) : '';
    }).join(' ') + '　（年柱 / 月柱 / 日柱 / 时柱）');
    lines.push('农历：' + (bazi.lunarText || '—') + ' · 属' + (bazi.zodiac || '—') + '（生肖与年柱以立春为界）');
    lines.push('日主：' + fields.dayMaster + ' · ' + fields.strengthText + '（生扶能量 ' + Math.round((Number(bazi.supportRatio) || 0) * 100) + '%，即比劫 + 印的五行加权占比；简化判断，非子平定论）');
    lines.push('偏喜（按本站五行喜忌分，扶抑为主、月令寒暖微调，未按日干逐一取用）：' + (fields.xi || []).join(' / ') + (fields.xiWeak ? '（优势不显著）' : '') +
      '　偏忌：' + (fields.ji || []).slice(0, 2).join(' / ') + ((fields.ji || []).length > 2 || fields.jiWeak ? '（相对）' : ''));
    lines.push('旺衰：' + (bazi.strengthLong || ''));
    var qy = bazi.qiyun || {};
    lines.push('起运：' + (qy.date || '—') + ' · 出生后 ' + (qy.years || 0) + ' 年 ' + (qy.months || 0) + ' 个月 ' + (qy.days || 0) + ' 天入【' + (qy.firstGz || '') + '】运');
    var band = s.currentBand || {};
    lines.push('当前大运：' + (band.gz ? (band.gz + '（' + band.startYear + '–' + band.endYear + '）') : '童限') +
      (s.currentBandNode ? ' · 原判「' + s.currentBandNode.predLabel + '」' : ''));
    lines.push('当前流年：' + engine.currentYear + ' 年 · 虚岁 ' + engine.currentAge);
    lines.push('');
    lines.push(rule);
    lines.push('【关键指标 · ' + model.versionLabel + '】');
    lines.push('当前命势：' + s.currentClose.toFixed(2) + '（' + (Math.abs(closeDelta) >= 0.05 ? ('较原始推演 ' + pct(closeDelta, 1)) : '与原始推演基本一致') + '）');
    lines.push((s.horizonYears >= 10 ? '十年斜率' : ('剩余 ' + s.horizonYears + ' 年年化')) + '：' + pct(s.futureSlope * 100, 1) + '/年（原始推演 ' + pct(s.baseSlope * 100, 1) + '/年）');
    lines.push('校准完成度：' + s.calibrationScore + '%（由经历覆盖、前瞻覆盖与叙述具体度合成，不等于预测准确率；已校准 ' + s.calibratedCount + ' / ' + s.totalNodes + ' 个节点；经历 ' +
      s.calibratedPast + '/' + s.pNeed + '，前瞻 ' + s.calibratedFuture + '/' + s.fNeed + '，叙述信号 ' + Math.round(s.textAvg * 100) + '%）');
    lines.push('四维势能：' + s.domainOrder.map(function (key) {
      var info = Engine.DOMAIN_INFO[key] || { label: key };
      var diff = s.domains[key] - (s.baseDomains[key] || 0);
      return info.label + ' ' + s.domains[key] + '（基础 ' + (s.baseDomains[key] || 0) + '，校准 ' + (diff === 0 ? '0' : ((diff > 0 ? '+' : '−') + Math.abs(diff))) + '）';
    }).join('；'));
    if (s.peak && s.peak.year) {
      lines.push('命势高点：' + s.peak.year + ' 年（' + s.peak.age + '岁，' + bandText(s.peak.bandGz) + '），指数约 ' + Number(s.peak.close).toFixed(0));
    }
    if (s.trough && s.trough.year) {
      lines.push('命势低点：' + s.trough.year + ' 年（' + s.trough.age + '岁，' + bandText(s.trough.bandGz) + '），指数约 ' + Number(s.trough.close).toFixed(0));
    }
    if ((s.topWins || []).length || (s.bottomWins || []).length) {
      lines.push('未来 ' + s.horizonYears + ' 年窗口：' + (s.topWins || []).map(function (w) { return '顺势 ' + w.year + '（' + pct(w.ret * 100, 1) + '）'; }).join('、') +
        ((s.bottomWins || []).length ? '；' + s.bottomWins.map(function (w) { return (w.ret > 0 ? '相对靠后 ' : '蓄力 ') + w.year + '（' + pct(w.ret * 100, 1) + '）'; }).join('、') : ''));
    }
    lines.push('');
    lines.push(rule);
    lines.push('【校准后结论】');
    lines.push(model.leadText);
    model.sections.forEach(function (sec) {
      lines.push('');
      lines.push(sec.no + ' · ' + sec.title);
      lines.push(sec.text);
    });
    if (model.tags.length) {
      lines.push('');
      lines.push('叙述标签：' + model.tags.map(function (t) { return t.label + '×' + t.count; }).join('、'));
    }
    lines.push('');
    lines.push('【给你的校准建议】');
    lines.push(model.adviceText);

    if (state.journal.length) {
      lines.push('');
      lines.push(rule);
      lines.push('【校准记录 · 共 ' + state.journal.length + ' 条】');
      state.journal.forEach(function (e, i) {
        var title = e.title || ((e.nodeYear || '') + ' · ' + (e.nodeTitle || '节点'));
        lines.push('v1.' + (i + 1) + '　' + title);
        lines.push('  体感：' + (e.optionLabel || '—') + '（Δ ' + signed(Number(e.delta) || 0, 1) + ' 档）　时间：' + dateTimeOf(e.ts));
        lines.push('  原文：' + (e.text || ''));
        lines.push('  效果：' + (e.effectText || ''));
        lines.push('');
      });
    }

    lines.push(rule);
    lines.push('免责声明：本命书由「命势 K-LINE」在你的浏览器本地生成，所有排盘、指数、涨跌与结论均为算法生成的隐喻，仅供文化娱乐与自我反思，不构成医疗、心理、投资、法律、财务或任何现实决策建议。');
    return lines.join('\n');
  }

  function fallbackCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.left = '-1000px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      try { ta.setSelectionRange(0, text.length); } catch (e) { /* ignore */ }
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return !!ok;
    } catch (e) { return false; }
  }

  function copyTextReport() {
    if (!state.engine || !state.derived) return;
    var text = buildTextReport();
    var btn = el('copyReportBtn');
    function finish(ok) {
      if (!ok) { toast('复制失败，请手动选择文本复制', 'error'); return; }
      toast('文字版命书已复制到剪贴板', 'success');
      if (!btn) return;
      var span = btn.querySelector('span');
      if (!span) return;
      if (!span.getAttribute('data-orig')) span.setAttribute('data-orig', span.textContent);
      span.textContent = '已复制 ✓';
      btn.classList.add('is-copied');
      clearTimeout(btn._copyTimer);
      btn._copyTimer = setTimeout(function () {
        span.textContent = span.getAttribute('data-orig') || '复制文字版命书';
        btn.classList.remove('is-copied');
      }, 1600);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { finish(true); }, function () { finish(fallbackCopy(text)); });
    } else {
      finish(fallbackCopy(text));
    }
  }

  /* ======================================================================
     13. 校准台（侧栏）与校准表单
     ====================================================================== */
  function hasRecord(id) { return !!state.records[id]; }

  function nodeVisibleUnderFilter(node) {
    var f = state.nodeFilter;
    if (f === 'done') return hasRecord(node.id);
    if (f === 'todo') return !hasRecord(node.id);
    return true;
  }

  function effectPreview(node) {
    var isDayun = node.type === 'dayun';
    if (node.mode === 'experience') {
      return isDayun
        ? ('提交后将重算 ' + node.startYear + '–' + node.endYear + ' 年的大运斜率，并外推至未来十年。')
        : ('提交后将重算 ' + node.year + ' 年起 6 年的流年斜率，并更新当前结论。');
    }
    return isDayun
      ? ('提交后将把当下的准备状态计入前瞻，重排 ' + node.startYear + '–' + node.endYear + ' 年及之后的推演路径。')
      : ('提交后将把当下的准备状态计入 ' + node.year + ' 年前后的路径，并更新结论。');
  }

  function calibFormHTML(node) {
    var rec = state.records[node.id] || null;
    var isRevision = !!rec;
    var opts = Engine.getOptions(node) || [];
    var sorted = sortNodesAsc(state.engine.nodes);
    var order = sorted.indexOf(node);
    var no = pad2(order + 1);
    var isDayun = node.type === 'dayun';
    var title = isDayun ? (node.startYear + ' · 入【' + (node.bandGz || node.gz) + '】运') : (node.year + ' · ' + node.gz + '年');
    var meta = isDayun
      ? ((node.startYear === node.endYear ? ('' + node.startYear) : (node.startYear + '–' + node.endYear)) + ' · ' + (node.startAge === node.endAge ? (node.startAge + '岁') : (node.startAge + '–' + node.endAge + '岁')) + ' · 原判「' + node.predLabel + '」')
      : (node.year + '年 · ' + node.age + '岁 · 行' + node.bandGz + '运 · 原判「' + node.predLabel + '」');
    var tone = toneByValue(node.predSentiment);
    var prompt = Engine.getPrompt(node);
    var tp = Engine.getTextPrompt(node) || { label: '', placeholder: '' };
    var scaleCls = opts.length === 4 ? 'cols-4' : 'cols-5';
    var checkedVal = rec ? rec.optionValue : null;

    var radios = '';
    opts.forEach(function (o) {
      radios += '<label class="vibe" title="' + esc(o.desc) + '">' +
        '<input type="radio" name="vibe" value="' + esc(o.value) + '"' + (checkedVal === o.value ? ' checked' : '') + '>' +
        '<span><b>' + esc(o.label) + '</b><i>' + esc(o.short) + '</i></span>' +
      '</label>';
    });

    var submitLabel = isRevision ? '更新校准 · 重算命盘' : (node.mode === 'foresight' ? '提交校准 · 重算前瞻' : '提交校准 · 重算命盘');

    var h = '';
    h += '<form class="calib-form' + (isRevision ? ' is-revision' : '') + '" data-form="calibrate" data-node-id="' + esc(node.id) + '" novalidate>';
    h += '<div class="cf-head"><div class="cf-head-main">' +
      '<div class="cf-kicker mono">NODE ' + no + ' · ' + esc(node.kindLabel || '') + (isRevision ? ' · 修订' : '') + '</div>' +
      '<h3 class="cf-title">' + esc(title) + '</h3>' +
      '<div class="cf-meta">' + esc(meta) + '</div>' +
    '</div>' +
    '<button type="button" class="icon-btn cf-close" data-action="close-node" aria-label="关闭校准表单">' +
      '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>' +
    '</button></div>';
    if (isRevision) {
      h += '<div class="cf-revise"><span class="mono">修订校准</span><span>这里已有一份记录，修改后会覆盖原结论并重新推演。</span></div>';
    }
    h += '<div class="cf-oracle"><span class="mono cf-oracle-tag">命盘原判 <b class="' + tone + '">' + esc(Engine.signText(node.predSentiment)) + '</b></span><p>' + esc(node.oracle || '') + '</p></div>';
    h += '<fieldset class="cf-fieldset"><legend>' + esc(prompt) + '</legend><div class="vibe-scale ' + scaleCls + '">' + radios + '</div></fieldset>';
    h += '<div class="cf-field">' +
      '<label class="cf-label" for="cfText">' + esc(tp.label) + ' <small>必填 · 越具体越贴近你</small></label>' +
      '<textarea class="cf-textarea" id="cfText" name="experience" rows="4" maxlength="' + TEXT_MAX + '" placeholder="' + esc(tp.placeholder) + '">' + (rec ? esc(rec.text) : '') + '</textarea>' +
      '<div class="cf-charcount mono"><b>0</b> / ' + TEXT_MAX + '</div>' +
    '</div>';
    h += '<div class="cf-effect"><span class="mono">校准将影响</span><p>' + esc(effectPreview(node)) + '</p></div>';
    h += '<div class="cf-error" role="alert" aria-live="assertive"></div>';
    h += '<button class="btn btn-primary btn-block cf-submit" type="submit">' + esc(submitLabel) + '</button>';
    h += '<p class="cf-foot">提交后立即在本机重算，无需刷新页面；这段经历只保存在这台设备的浏览器里。</p>';
    h += '</form>';
    return h;
  }

  function nodeRowHTML(n) {
    var rec = state.records[n.id];
    var isCal = !!rec;
    var isActive = state.activeNodeId === n.id;
    var isJust = !!(state.lastFlash && state.lastFlash.nodeId === n.id);
    var isDayun = n.type === 'dayun';
    var kindText = isDayun ? '运' : '年';
    var meta = isDayun
      ? (n.startYear + '–' + n.endYear + ' · ' + n.startAge + '–' + n.endAge + '岁')
      : (n.year + ' · ' + n.age + '岁 · ' + n.bandGz + '运');
    var tone = predToneClass(n);
    var stateText = isCal ? ('✓ ' + rec.optionLabel) : (n.mode === 'foresight' ? '前瞻 · 点击校准 ›' : '点击校准 ›');
    return '<button type="button" class="node-row' + (isCal ? ' is-calibrated' : '') + (isActive ? ' is-active' : '') + (isJust ? ' is-just' : '') + '"' +
      ' data-action="select-node" data-node-id="' + esc(n.id) + '" aria-pressed="' + (isActive ? 'true' : 'false') + '">' +
      '<span class="nr-kind ' + esc(n.type) + '">' + kindText + '</span>' +
      '<span class="nr-main"><span class="nr-title">' + esc(n.title) + '</span><span class="nr-meta">' + esc(meta) + '</span></span>' +
      '<span class="nr-side"><span class="nr-pred ' + tone + '">原判 ' + esc(n.predLabel) + '</span><span class="nr-state">' + esc(stateText) + '</span></span>' +
    '</button>';
  }

  function nodeGroupHTML(title, sub, rowsHtml, done, total) {
    return '<div class="node-group">' +
      '<div class="ng-head"><span>' + title + '</span><em>' + sub + '</em><b class="mono">' + done + '/' + total + '</b></div>' +
      '<div class="node-list">' + rowsHtml + '</div>' +
    '</div>';
  }

  function renderSidePanel() {
    var inner = el('sideInner');
    if (!inner || !state.engine || !state.derived) return;
    var s = state.derived.summary;
    var engine = state.engine;
    var nodes = engine.nodes || [];
    var total = nodes.length;
    var calCount = s.calibratedCount;
    var score = s.calibrationScore;
    var activeNode = state.activeNodeId ? findNode(engine, state.activeNodeId) : null;

    var h = '';
    // 头部
    h += '<div class="panel-head">' +
      '<div><div class="panel-kicker mono">CALIBRATION DESK</div><h2 class="panel-title" id="calibTitle">经历校准台</h2></div>' +
      '<span class="panel-count mono">已校准 ' + calCount + ' / ' + total + '</span>' +
    '</div>';
    h += '<p class="panel-desc">' + (s.pNeed === 0
      ? '这张命盘目前只有前瞻节点：等你长大后回来补上经历，校准完成度才会真正开始爬升。'
      : '在换大运与关键流年，告诉我们真实发生了什么。每一段经历，都会重算之后的斜率与结论。') + '</p>';

    // 进度
    h += '<div class="calib-progress">' +
      '<div class="cp-row" title="校准完成度 = 44% 起步分 + 经历覆盖 + 前瞻覆盖 + 叙述具体度，反映填写与校准的完成度，不代表预测准确率"><span>当前校准完成度</span><b class="mono">' + score + '%</b></div>' +
      '<div class="cp-bar"><i style="width:' + clamp(score, 0, 100) + '%"></i></div>' +
      '<div class="cp-meta">' +
        '<span>经历校准 <b class="mono">' + (s.pNeed === 0 ? '—' : (s.calibratedPast + '/' + s.pNeed)) + '</b></span>' +
        '<span>前瞻校准 <b class="mono">' + s.calibratedFuture + '/' + s.fNeed + '</b></span>' +
        '<span>叙述信号 <b class="mono">' + Math.round(s.textAvg * 100) + '%</b></span>' +
      '</div>' +
    '</div>';

    // 刚提交的闪卡
    if (state.lastFlash) {
      var fl = state.lastFlash;
      var dlt = Number(fl.delta) || 0;
      var deltaTag = Math.abs(dlt) >= 0.05 ? '<em class="cf-flash-delta mono">Δ ' + esc(signed(dlt, 1)) + '</em>' : '';
      var cmp = '';
      if (fl.beforeClose != null && fl.afterClose != null) {
        cmp = '<div class="cf-flash-cmp mono">' +
          '<span>当前命势 <b>' + Number(fl.beforeClose).toFixed(2) + '</b> <i>→</i> <b>' + Number(fl.afterClose).toFixed(2) + '</b></span>' +
          '<span>校准完成度 <b>' + Math.round(fl.beforeScore) + '%</b> <i>→</i> <b>' + Math.round(fl.afterScore) + '%</b></span>' +
        '</div>';
      }
      h += '<div class="calib-flash" role="status">' +
        '<b class="cf-flash-title">校准已生效' + deltaTag + '</b>' +
        '<p>' + esc(fl.effectText || '') + '</p>' +
        cmp +
        '<button type="button" class="cf-flash-link" data-action="goto-verdict">查看更新后的结论 ↓</button>' +
      '</div>';
    }

    // 表单 / 轻提示
    if (activeNode) {
      h += calibFormHTML(activeNode);
    } else if (!s.hasCalibration) {
      h += '<div class="panel-hint"><span class="mono">TIP</span><p>建议先点开「已走过」里离你最近的 1–2 个节点。没有标准答案，按真实体感选就好。</p></div>';
    } else {
      h += '<div class="panel-hint"><span class="mono">TIP</span><p>点开「已走过」或「待推演」里的任意节点，看看命盘当时怎么判，再告诉它真实发生了什么；已校准的记录可以随时修订。</p></div>';
    }

    // 节点列表
    var f = state.nodeFilter;
    var expAll = nodes.filter(function (n) { return n.mode === 'experience'; });
    var foreAll = nodes.filter(function (n) { return n.mode === 'foresight'; });
    var expSorted = expAll.slice().sort(function (a, b) {
      if (a.idx !== b.idx) return b.idx - a.idx;
      if (a.type === b.type) return 0;
      return a.type === 'dayun' ? -1 : 1;
    });
    var foreSorted = sortNodesAsc(foreAll);
    var expShown = expSorted.filter(nodeVisibleUnderFilter);
    var foreShown = foreSorted.filter(nodeVisibleUnderFilter);
    var calExpAll = expAll.filter(function (n) { return hasRecord(n.id); }).length;
    var calForeAll = foreAll.filter(function (n) { return hasRecord(n.id); }).length;

    h += '<div class="node-tools"><div class="node-filter" role="group" aria-label="按校准状态筛选">';
    [['all', '全部', total], ['todo', '待校准', total - calCount], ['done', '已校准', calCount]].forEach(function (it) {
      var on = f === it[0];
      h += '<button type="button" class="nt-btn' + (on ? ' is-active' : '') + '" data-action="filter" data-filter="' + it[0] + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
        it[1] + ' <b class="mono">' + it[2] + '</b></button>';
    });
    h += '</div></div>';

    var groupsHtml = '';
    if (expShown.length) {
      groupsHtml += nodeGroupHTML('已走过', '用真实经历校准', expShown.map(nodeRowHTML).join(''), calExpAll, expAll.length);
    }
    if (foreShown.length) {
      groupsHtml += nodeGroupHTML('待推演', '用当下准备校准', foreShown.map(nodeRowHTML).join(''), calForeAll, foreAll.length);
    }
    if (!expShown.length && !foreShown.length) {
      var emptyMsg = f === 'done'
        ? '还没有校准记录。切回「待校准」，挑一个离你最近、记得最清的节点开始吧。'
        : '所有节点都已校准，可以继续修订任意一条。';
      groupsHtml += '<div class="node-empty">' + emptyMsg + '</div>';
    }
    h += '<div class="node-groups">' + groupsHtml + '</div>';

    inner.innerHTML = h;

    // 回填字数
    var ta = inner.querySelector('#cfText');
    if (ta) updateCharCount(ta);
  }

  /* ---------------------------------------------------------------------
     侧栏交互
     --------------------------------------------------------------------- */
  function updateCharCount(ta) {
    if (!ta) return;
    var form = ta.closest ? ta.closest('form') : null;
    var b = form ? form.querySelector('.cf-charcount b') : null;
    if (b) b.textContent = String(Math.min(TEXT_MAX, ta.value.length));
  }

  function clearCalibError(form) {
    if (!form) return;
    var errEl = form.querySelector('.cf-error');
    if (errEl) errEl.textContent = '';
    form.classList.remove('is-shaking');
  }

  function failCalib(form, message, focusEl) {
    var errEl = form.querySelector('.cf-error');
    if (errEl) errEl.textContent = message;
    form.classList.add('is-shaking');
    setTimeout(function () { form.classList.remove('is-shaking'); }, 340);
    if (focusEl && focusEl.focus) {
      try { focusEl.focus({ preventScroll: true }); } catch (e) { try { focusEl.focus(); } catch (e2) { /* ignore */ } }
    }
  }

  function onSideSubmit(e) {
    var form = e.target;
    if (!form || !form.getAttribute || form.getAttribute('data-form') !== 'calibrate') return;
    e.preventDefault();
    if (!state.engine) return;
    var nodeId = form.getAttribute('data-node-id');
    var node = findNode(state.engine, nodeId);
    if (!node) return;

    var checked = form.querySelector('input[name="vibe"]:checked');
    var ta = form.querySelector('#cfText') || form.querySelector('textarea[name="experience"]');
    var text = ta ? String(ta.value || '').trim() : '';

    if (!checked) { failCalib(form, '先选一个最接近的体感／状态。', form.querySelector('input[name="vibe"]')); return; }
    if (text.length < 2) { failCalib(form, '写下至少 2 个字的关键经历，哪怕只是一个词。', ta); return; }
    if (!/[\u4e00-\u9fa5A-Za-z]{2,}/.test(text)) { failCalib(form, '这段更像随手记的符号——补两个具体的人或事吧，哪怕只写“那年换了工作”。', ta); return; }

    var opts = Engine.getOptions(node) || [];
    var option = null;
    for (var i = 0; i < opts.length; i++) {
      if (opts[i].value === checked.value) { option = opts[i]; break; }
    }
    if (!option) { failCalib(form, '选项似乎失效了，请重新选择一次。', checked); return; }

    var nowISO = new Date().toISOString();
    var rec = Engine.makeRecord(node, option, text, nowISO);
    state.records[node.id] = rec;
    state.journal.push(makeJournalEntry(rec, node, 'r' + state.journal.length));

    state.activeNodeId = null;
    var before = state.lastStats || {};
    state.lastFlash = {
      nodeId: node.id, effectText: rec.effectText || '', delta: rec.delta,
      beforeClose: before.close != null ? before.close : null, beforeScore: before.score != null ? before.score : null
    };

    var savedOk = state.isDemo ? true : saveOwn();
    refreshAfterCalibration({ fromSubmit: true });

    if (!savedOk) return; // saveOwn 已经用错误提示说明“只在当前页面有效”
    var delta = Number(rec.delta) || 0;
    var msg;
    if (Math.abs(delta) < 0.05) {
      msg = '校准已生效 · 路径与原判基本一致';
    } else {
      msg = '校准已生效 · ' + (node.type === 'dayun' ? ((node.bandGz || node.gz) + '运') : '关键流年') + '路径' + (delta > 0 ? '上修' : '下修');
    }
    toast(msg, 'success');
  }

  function onSideInput(e) {
    var t = e.target;
    if (!t) return;
    if (t.id === 'cfText') {
      updateCharCount(t);
      clearCalibError(t.closest ? t.closest('form') : null);
    } else if (t.name === 'vibe') {
      clearCalibError(t.closest ? t.closest('form') : null);
    }
  }

  function onSideChange(e) {
    var t = e.target;
    if (!t) return;
    if (t.name === 'vibe' || t.id === 'cfText') {
      clearCalibError(t.closest ? t.closest('form') : null);
    }
  }

  function selectNode(id) {
    if (state.view !== 'dashboard' || !state.engine) return;
    var node = findNode(state.engine, id);
    if (!node) return;
    state.lastFlash = null;
    state.activeNodeId = id;
    renderSidePanel();
    var inner = el('sideInner');
    if (inner) {
      inner.scrollTop = 0;
      var form = inner.querySelector('form.calib-form');
      if (form) {
        form.setAttribute('tabindex', '-1');
        try { form.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
        // 让「原判说明 + 体感选项 + 输入框」落进侧栏可视区，避免只看到标题
        var fs = form.querySelector('.cf-fieldset');
        if (fs && inner.scrollHeight > inner.clientHeight + 24) {
          var fr = fs.getBoundingClientRect(), ir = inner.getBoundingClientRect();
          if (fr.top > ir.bottom - 180 || fr.top < ir.top + 4) {
            inner.scrollTop += (fr.top - ir.top) - 10;
          }
        }
      }
    }
    if (isNarrow()) scrollToEl(el('calibPanel'), true);
  }

  function closeNodeForm() {
    if (!state.activeNodeId) return;
    var closingId = state.activeNodeId;
    var inner = el('sideInner');
    var top = inner ? inner.scrollTop : 0;
    state.activeNodeId = null;
    state.lastFlash = null;
    renderSidePanel();
    if (!inner) return;
    inner.scrollTop = top;
    var rows = inner.querySelectorAll('.node-row');
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].getAttribute('data-node-id') === closingId) {
        try { rows[i].focus({ preventScroll: true }); } catch (e) { /* ignore */ }
        break;
      }
    }
  }

  function setNodeFilter(filter) {
    if (['all', 'todo', 'done'].indexOf(filter) === -1) return;
    var inner = el('sideInner');
    var top = inner ? inner.scrollTop : 0;
    state.nodeFilter = filter;
    renderSidePanel();
    if (inner) {
      inner.scrollTop = top;
      var btn = inner.querySelector('.nt-btn[data-filter="' + filter + '"]');
      if (btn) { try { btn.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    }
  }

  function handleNodeClick(nodeId) {
    if (state.view !== 'dashboard' || !state.engine) return;
    var node = findNode(state.engine, nodeId);
    if (!node) return;
    if (state.nodeFilter !== 'all' && !nodeVisibleUnderFilter(node)) {
      state.nodeFilter = 'all';
    }
    selectNode(nodeId);
  }

  /* ======================================================================
     14. 仪表盘总渲染与校准后刷新
     ====================================================================== */
  function renderDashboard(opts) {
    opts = opts || {};
    if (!state.engine) return;
    recompute();
    renderHeader();
    renderStats({ intro: !!opts.intro });
    renderChart(!!opts.intro);
    renderPillars();
    renderVerdict();
    renderJournal();
    renderSidePanel();
  }

  function refreshAfterCalibration(opts) {
    opts = opts || {};
    if (!state.engine) return;
    recompute();
    // 给闪卡补上"之后"的数字（提交前状态已由 onSideSubmit 记入 beforeClose/beforeScore）
    if (state.lastFlash) {
      state.lastFlash.afterClose = state.derived.summary.currentClose;
      state.lastFlash.afterScore = state.derived.summary.calibrationScore;
    }
    renderHeader();
    renderStats({ intro: false });
    renderChart(false);
    renderSidePanel();
    renderVerdict();
    renderJournal();
    var inner = el('sideInner');
    if (opts.fromSubmit) {
      if (inner) {
        inner.scrollTop = 0;
        var flEl = inner.querySelector('.calib-flash');
        if (flEl) {
          flEl.setAttribute('tabindex', '-1');
          try { flEl.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
        }
      }
      if (isNarrow()) scrollToEl(el('calibPanel'), true);
    }
  }

  /* ======================================================================
     15. 全局事件委托
     ====================================================================== */
  function onClick(e) {
    var t = e.target;
    if (!t || !t.closest) return;

    // 导航锚点（仪表盘内滚动）
    var scrollLink = t.closest('a[data-scroll]');
    if (scrollLink) {
      if (state.view !== 'dashboard') return;
      e.preventDefault();
      var targetId = scrollLink.getAttribute('data-scroll');
      if (targetId === 'journalCard') {
        var jc = el('journalCard');
        if (jc && jc.classList.contains('hidden')) {
          toast('先完成一次节点校准，校准日志才会生成', 'info');
          scrollToEl(el('calibPanel'), true);
          return;
        }
      }
      scrollToEl(el(targetId), true);
      return;
    }

    var actionEl = t.closest('[data-action]');
    if (!actionEl) return;
    var action = actionEl.getAttribute('data-action');

    switch (action) {
      case 'scroll-form':
        e.preventDefault();
        scrollToForm();
        break;
      case 'load-demo':
        e.preventDefault();
        startDemo();
        break;
      case 'resume-own':
        e.preventDefault();
        resumeOwn();
        break;
      case 'demo-to-own':
        e.preventDefault();
        goOwnFromDemo();
        break;
      case 'restart':
        e.preventDefault();
        if (state.view === 'dashboard') openModal();
        break;
      case 'modal-cancel':
        e.preventDefault();
        closeModal();
        break;
      case 'modal-confirm':
        e.preventDefault();
        confirmRestart();
        break;
      case 'back-top':
        e.preventDefault();
        scrollTop(true);
        break;
      case 'go-home':
        e.preventDefault();
        if (state.view === 'dashboard') openModal();
        else scrollTop(true);
        break;
      case 'select-node':
        e.preventDefault();
        selectNode(actionEl.getAttribute('data-node-id'));
        break;
      case 'close-node':
        e.preventDefault();
        closeNodeForm();
        break;
      case 'filter':
        e.preventDefault();
        setNodeFilter(actionEl.getAttribute('data-filter'));
        break;
      case 'goto-verdict':
        e.preventDefault();
        scrollToEl(el('verdictCard'), true);
        break;
      case 'copy-report':
        e.preventDefault();
        copyTextReport();
        break;
      case 'copy-share':
        e.preventDefault();
        copyShareLine();
        break;
      case 'open-share-card':
        e.preventDefault();
        openShareModal();
        break;
      case 'share-close':
        e.preventDefault();
        closeShareModal();
        break;
      case 'share-download':
        e.preventDefault();
        downloadShareCard();
        break;
      default:
        break;
    }
  }

  function activeModalEl() {
    var share = el('shareModal');
    if (share && !share.classList.contains('hidden')) return share;
    var modal = el('modal');
    if (modal && !modal.classList.contains('hidden')) return modal;
    return null;
  }

  function onKeydown(e) {
    var key = e.key || e.keyCode;
    var modal = activeModalEl();
    // 弹窗打开时把 Tab 焦点锁在弹窗内（背景已设 inert，这里再兜底循环）
    if (modal && (key === 'Tab' || key === 9)) {
      var focusables = Array.prototype.slice.call(modal.querySelectorAll('button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'))
        .filter(function (n) { return n.offsetParent !== null || n === document.activeElement; });
      if (focusables.length) {
        var first = focusables[0], last = focusables[focusables.length - 1];
        var active = document.activeElement;
        if (e.shiftKey && (active === first || !modal.contains(active))) { e.preventDefault(); last.focus(); return; }
        if (!e.shiftKey && (active === last || !modal.contains(active))) { e.preventDefault(); first.focus(); return; }
      }
      return;
    }
    if (key !== 'Escape' && key !== 'Esc' && key !== 27) return;
    if (modal) {
      e.preventDefault();
      if (modal.id === 'shareModal') closeShareModal();
      else closeModal();
      return;
    }
    if (state.view === 'dashboard' && state.activeNodeId) {
      e.preventDefault();
      closeNodeForm();
    }
  }

  function onBirthFormInput(e) {
    clearFormError();
    if (e.target && e.target.id === 'fUnknown') syncTimeDisabled();
  }

  function bindEvents() {
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKeydown);
    window.addEventListener('scroll', onScroll, { passive: true });

    var form = el('birthForm');
    if (form) {
      form.addEventListener('submit', onBirthFormSubmit);
      form.addEventListener('input', onBirthFormInput);
      form.addEventListener('change', onBirthFormInput);
    }

    var inner = el('sideInner');
    if (inner) {
      inner.addEventListener('submit', onSideSubmit);
      inner.addEventListener('input', onSideInput);
      inner.addEventListener('change', onSideChange);
    }

    // 多标签页同开：另一个标签页写入新存档时提示，避免两边各自覆盖而不自知
    window.addEventListener('storage', function (e) {
      if (e.key !== STORE_OWN) return;
      if (state.view !== 'dashboard' || state.isDemo) return;
      toast('另一个标签页更新了这份命盘存档——当前页的改动可能覆盖它，建议先刷新或只保留一个标签页', 'info');
    });
  }

  /* ======================================================================
     16. 初始化
     ====================================================================== */
  function init() {
    if (!Engine) {
      console.error('[app] MingshiEngine 未加载');
      return;
    }
    applyTodayBounds();
    bindEvents();
    syncTimeDisabled();
    refreshResumeBtn();
    onScroll();

    var saved = readOwn();
    if (saved) {
      openDashboard(saved.profile, { isDemo: false, boot: false, saved: saved });
      return;
    }

    showLanding();
    var hash = String(window.location.hash || '').replace('#', '');
    if (hash) {
      var target = document.getElementById(hash);
      if (target && target.closest && target.closest('#landing')) {
        setTimeout(function () {
          if (state.view === 'landing') scrollToEl(target, false);
        }, 60);
      }
    }
  }

  /* 对外只读接口：供视频模块（video-bridge.js）取当前排盘与推演结果；不暴露可变 state */
  window.MingshiApp = window.MingshiApp || {};
  window.MingshiApp.getCurrent = function () {
    if (!state.engine || !state.derived) return null;
    return {
      engine: state.engine,
      adjusted: state.derived.adjusted,
      summary: state.derived.summary,
      isDemo: !!state.isDemo
    };
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

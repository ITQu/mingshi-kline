/* ==========================================================================
   命势 K-LINE · 图表渲染（原生 Canvas，无外部依赖）
   - window.LifeChart : 人生 K 线主图（可实例化）
   - window.HeroChart : 落地页装饰性行情预览 { init(canvas) }
   颜色 / 字体全部内置为常量（canvas 读不到 CSS 变量）。
   ========================================================================== */
(function (root) {
  'use strict';

  var IS_BROWSER = typeof root !== 'undefined' && typeof root.document !== 'undefined';

  /* ------------------------------ 常量 ------------------------------ */
  var COL = {
    paper: '#f1e8d4',
    muted: '#9b998d',
    faint: '#6e7168',
    gold: '#d3ad6e',
    goldBright: '#f1d59d',
    up: '#f0604f',
    down: '#36b48a',
    upRgb: '240,96,79',
    downRgb: '54,180,138',
    paperRgb: '241,232,212',
    goldRgb: '211,173,110',
    grid: 'rgba(238,226,201,0.08)',
    axisLine: 'rgba(238,226,201,0.08)'
  };
  var FONT_SERIF = '"Noto Serif SC","Songti SC","STSong","SimSun",serif';
  var FONT_MONO = '"DM Mono","Consolas",monospace';
  var FONT_SANS = '"Noto Sans SC","Microsoft YaHei",sans-serif';

  // 主图纵向分区（逻辑像素）
  var BAND_TOP = 8;
  var BAND_BOTTOM = 34;
  var MAIN_TOP = 62;
  var CHART_LEFT = 58;
  var CHART_RIGHT = 24;

  /* ------------------------------ 基础工具 ------------------------------ */
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function easeOutCubic(t) { var u = 1 - t; return 1 - u * u * u; }
  function rgba(rgb, a) { return 'rgba(' + rgb + ',' + a + ')'; }
  function round(v, d) { var p = Math.pow(10, d == null ? 2 : d); return Math.round(v * p) / p; }
  function font(weight, size, family) { return weight + ' ' + size + 'px ' + family; }

  var nowMs = (typeof root !== 'undefined' && root.performance && root.performance.now)
    ? function () { return root.performance.now(); }
    : function () { return Date.now(); };

  function raf(fn) {
    if (typeof root.requestAnimationFrame === 'function') return root.requestAnimationFrame(fn);
    return root.setTimeout(fn, 16);
  }
  function caf(id) {
    if (!id) return;
    if (typeof root.cancelAnimationFrame === 'function') root.cancelAnimationFrame(id);
    else root.clearTimeout(id);
  }
  function prefersReduced() {
    try {
      return !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) { return false; }
  }
  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (ch) {
      return ch === '&' ? '&amp;' : ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '"' ? '&quot;' : '&#39;';
    });
  }

  // 画布栅格比：上限 3（高分屏下细线 / 10px 刻度更清晰），并按像素总量做面积保护
  // （上限约 4.2M 像素 ≈ 16.8MB RGBA），超大容器自动降倍，避免移动端爆显存 / 内存
  var MAX_CANVAS_PIXELS = 4200000;
  function pickDpr(W, H) {
    var d = +root.devicePixelRatio || 1;
    if (!(d > 1)) d = 1;
    var r = Math.min(3, d);
    var area = Math.max(1, Math.round(W) || 1) * Math.max(1, Math.round(H) || 1);
    if (area * r * r > MAX_CANVAS_PIXELS) r = Math.max(1, Math.sqrt(MAX_CANVAS_PIXELS / area));
    return r;
  }

  // 圆角矩形路径（不依赖 ctx.roundRect，兼容性更好）
  function rrPath(ctx, x, y, w, h, r) {
    if (w < 0) { x += w; w = -w; }
    if (h < 0) { y += h; h = -h; }
    r = Math.max(0, Math.min(r == null ? 0 : r, w / 2, h / 2));
    ctx.beginPath();
    if (r <= 0.01) { ctx.rect(x, y, w, h); return; }
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function diamondPath(ctx, x, y, r) {
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r, y);
    ctx.lineTo(x, y + r);
    ctx.lineTo(x - r, y);
    ctx.closePath();
  }

  function cloneVals(arr) {
    var out = new Array(arr.length);
    for (var i = 0; i < arr.length; i++) {
      var c = arr[i];
      out[i] = { open: c.open, close: c.close, high: c.high, low: c.low, volume: c.volume };
    }
    return out;
  }

  /* ------------------------------ 对数刻度 ------------------------------ */
  var TICK_BASE = [1, 1.25, 1.6, 2, 2.5, 3.2, 4, 5, 6.3, 8];

  function pickTicks(vLo, vHi) {
    var all = [], k, j, v;
    var k0 = Math.floor(Math.log(vLo) / Math.LN10) - 1;
    var k1 = Math.ceil(Math.log(vHi) / Math.LN10) + 1;
    for (k = k0; k <= k1; k++) {
      var mul = Math.pow(10, k);
      for (j = 0; j < TICK_BASE.length; j++) {
        v = Math.round(TICK_BASE[j] * mul * 1000) / 1000;
        if (v >= vLo * 0.999 && v <= vHi * 1.001) all.push(v);
      }
    }
    all.sort(function (a, b) { return a - b; });
    var step = Math.max(1, Math.ceil(all.length / 7));
    var pick = [], i, attempt;
    for (attempt = 0; attempt < 4; attempt++) {
      pick = [];
      for (i = 0; i < all.length; i += step) pick.push(all[i]);
      if (pick.length >= 4 || step === 1) break;
      step = Math.max(1, step - 1);
    }
    if (all.indexOf(100) !== -1 && pick.indexOf(100) === -1) {
      pick.push(100);
      pick.sort(function (a, b) { return a - b; });
    }
    return pick;
  }

  function fmtTick(v, dataMin) {
    if (dataMin < 20) {
      if (v < 10) return String(Math.round(v * 100) / 100);
      return String(Math.round(v * 10) / 10);
    }
    return String(Math.round(v));
  }

  /* ------------------------------ 主图几何 ------------------------------ */
  function computeGeo(W, H, n) {
    var L = CHART_LEFT, R = CHART_RIGHT;
    var volBottom = H - 36;
    var volTop = volBottom - 60;
    var mainBottom = volTop - 22;
    var mainTop = MAIN_TOP;
    if (mainBottom - mainTop < 60) mainBottom = mainTop + 60; // 极端矮容器兜底
    var plotW = Math.max(20, W - L - R);
    var plotRight = L + plotW;
    n = Math.max(1, n || 1);
    var slot = plotW / n;
    return {
      W: W, H: H, L: L, R: R, plotW: plotW, plotRight: plotRight, slot: slot, n: n,
      bandTop: BAND_TOP, bandBottom: BAND_BOTTOM,
      mainTop: mainTop, mainBottom: mainBottom, volTop: volTop, volBottom: volBottom,
      bodyW: clamp(slot * 0.56, 3.4, 9),
      wickW: slot >= 10 ? 1.4 : 1.1,
      xOf: function (i) { return L + slot * (i + 0.5); }
    };
  }

  /* ==========================================================================
     LifeChart
     ========================================================================== */
  function LifeChart(canvas, tooltipEl, options) {
    if (!(this instanceof LifeChart)) return new LifeChart(canvas, tooltipEl, options);
    if (!canvas || !canvas.getContext) throw new Error('LifeChart: 需要有效的 canvas 元素');
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.tooltipEl = tooltipEl || null;
    this.options = options || {};

    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    if (tooltipEl) {
      tooltipEl.style.pointerEvents = 'none';
      if (!tooltipEl.classList.contains('hidden')) tooltipEl.classList.add('hidden');
    }

    this.data = null;
    this.targets = null;
    this.disp = null;
    this.hoverIdx = -1;
    this.hoverBand = -1;
    this._tipIdx = -1;
    this._touch = false;
    this._lastPos = null;
    this._anim = null;
    this._raf = 0;
    this._pending = null;
    this._destroyed = false;
    this._ro = null;
    this._keyHover = false;      // 当前悬停是否来自键盘（resize / setData 时需按新几何重算锚点）
    this._scrollerEl = undefined; // 最近横向滚动祖先的懒探测缓存

    var self = this;

    /* ---- 事件 ---- */
    this._onMove = function (e) { self._handleMove(e); };
    this._onLeave = function (e) { self._handleLeave(e); };
    this._onDown = function (e) { self._handleDown(e); };
    this._onClick = function (e) { self._handleClick(e); };
    this._onKey = function (e) { self._handleKey(e); };
    this._onBlur = function () { self._clearHover(); };
    this._onCancel = function () { self._clearHover(); };
    this._onScroll = function () { self._handleScroll(); };

    canvas.addEventListener('pointermove', this._onMove);
    canvas.addEventListener('pointerleave', this._onLeave);
    canvas.addEventListener('pointerdown', this._onDown);
    canvas.addEventListener('pointercancel', this._onCancel);
    canvas.addEventListener('click', this._onClick);
    canvas.addEventListener('keydown', this._onKey);
    canvas.addEventListener('blur', this._onBlur);
    canvas.style.touchAction = 'manipulation';

    /* ---- 横向滚动容器（.chart-scroll）：滚动时让浮层跟随或退场 ---- */
    var sc0 = this._scroller();
    if (sc0 && sc0.addEventListener) sc0.addEventListener('scroll', this._onScroll, { passive: true });

    /* ---- 尺寸监听：.chart-wrap ---- */
    var roTarget = canvas.parentElement || canvas;
    if (typeof root.ResizeObserver !== 'undefined') {
      this._ro = new root.ResizeObserver(function () { self.resize(); });
      this._ro.observe(roTarget);
    }
    this._winResize = function () { self.resize(); };
    if (typeof root.addEventListener === 'function') root.addEventListener('resize', this._winResize);

    /* ---- 字体到位后重绘一次 ---- */
    if (IS_BROWSER && root.document.fonts) {
      this._fontReady = function () { if (!self._destroyed) self.render(); };
      try {
        if (root.document.fonts.ready && root.document.fonts.ready.then) {
          root.document.fonts.ready.then(this._fontReady, this._fontReady);
        }
        if (root.document.fonts.addEventListener) {
          root.document.fonts.addEventListener('loadingdone', this._fontReady);
        }
      } catch (e) { /* ignore */ }
    }
  }

  LifeChart.prototype._geo = function () {
    return computeGeo(this.canvas.clientWidth, this.canvas.clientHeight, this.data ? this.data.n : 90);
  };

  /* ------------------------------ 数据 ------------------------------ */
  LifeChart.prototype.setData = function (payload, opts) {
    if (this._destroyed) return;
    opts = opts || {};
    if (!payload || !payload.candles || !payload.candles.length) {
      this._cancelAnim();
      this.data = null; this.targets = null; this.disp = null;
      this.hoverIdx = -1; this.hoverBand = -1;
      this._keyHover = false;
      this._lastPos = null;
      this._pending = null;
      this._hideTooltip();
      if (this.tooltipEl) { try { this.tooltipEl.innerHTML = ''; } catch (e) { /* ignore */ } }
      this.canvas.style.cursor = 'default';
      this.render();
      return;
    }

    var cds = payload.candles, n = cds.length, i;
    var targets = new Array(n);
    for (i = 0; i < n; i++) {
      var c = cds[i] || {};
      // 脏数据净化：非数值回退到前一根收盘价（首根回退 100），影线不得倒挂，量不得为负/NaN
      var fb = i > 0 ? targets[i - 1].close : NaN;
      if (!isFinite(fb) || !(fb > 0)) fb = 100;
      var o = +c.open, cl = +c.close, hi = +c.high, lo = +c.low, vol = +c.volume;
      if (!isFinite(o)) o = fb;
      if (!isFinite(cl)) cl = o;
      var mx = Math.max(o, cl), mn = Math.min(o, cl);
      if (!isFinite(hi) || hi < mx) hi = mx;
      if (!isFinite(lo) || lo > mn) lo = mn;
      if (!isFinite(vol) || vol < 0) vol = 0;
      targets[i] = { open: o, close: cl, high: hi, low: lo, volume: vol };
    }

    var prevN = this.data ? this.data.n : 0;
    var prevDisp = null;
    if (this.disp && this.disp.length === n) prevDisp = cloneVals(this.disp);

    var ci = Math.round(payload.currentIdx == null ? 0 : +payload.currentIdx);
    if (!isFinite(ci)) ci = 0;
    ci = clamp(ci, 0, n - 1);

    var bands = [];
    var srcBands = payload.bands || [];
    for (i = 0; i < srcBands.length; i++) {
      var b = srcBands[i];
      if (b && b.startIdx != null && b.endIdx != null) bands.push(b);
    }

    this.data = {
      candles: cds,
      n: n,
      bands: bands,
      baseCandles: (payload.baseCandles && payload.baseCandles.length >= n) ? payload.baseCandles : null,
      currentIdx: ci,
      currentYear: payload.currentYear != null ? +payload.currentYear : cds[ci].year,
      currentAge: payload.currentAge != null ? +payload.currentAge : cds[ci].age,
      birthYear: payload.birthYear != null ? +payload.birthYear : cds[0].year,
      // currentYear / maxAge：当前仅作契约保留字段（与 app.js 入参对齐），不参与绘制
      maxAge: payload.maxAge != null ? +payload.maxAge : n,
      nodeIdx: payload.nodeIdx || {},
      calibratedIdx: payload.calibratedIdx || {},
      hasCalibration: !!payload.hasCalibration
    };

    this.targets = targets;
    // 数据变短后悬停列越界：索引与浮层一并复位，避免旧 tooltip 残留到下一次指针事件
    var hoverReset = false;
    if (this.hoverIdx >= 0 && this.hoverIdx >= n) {
      this.hoverIdx = -1;
      this._keyHover = false;
      hoverReset = true;
    }
    if (this.hoverBand >= bands.length) this.hoverBand = -1;
    if (hoverReset) {
      this._hideTooltip();
      this._lastPos = null;
      if (this.tooltipEl) { try { this.tooltipEl.innerHTML = ''; } catch (e) { /* ignore */ } }
    }

    this._setAria();

    var reduce = prefersReduced();
    var wantIntro = !!opts.intro && !reduce;
    var wantTween = !wantIntro && !!opts.animate && !!prevDisp && prevN === n && !reduce;

    this._cancelAnim();

    if (this.canvas.clientWidth > 0 && this.canvas.clientHeight > 0) {
      this._pending = null;
      if (wantIntro) {
        this.disp = cloneVals(targets);
        this._startAnim('intro', null, 900);
      } else if (wantTween) {
        this._startAnim('tween', prevDisp, 650);
      } else {
        this.disp = cloneVals(targets);
        this.render();
      }
    } else {
      // 隐藏状态：等 ResizeObserver 触发后再画 / 再播入场动画
      this.disp = cloneVals(targets);
      this._pending = { intro: wantIntro };
      this.render();
    }

    // 若 tooltip 正处于显示状态，同步刷新内容
    if (this.hoverIdx >= 0) {
      this._fillTooltip(this.hoverIdx);
      var lp = this._lastPos;
      if (this._keyHover) { var lg = this._geo(); lp = { x: lg.xOf(this.hoverIdx), y: lg.mainTop + 34 }; this._lastPos = lp; }
      if (lp) this._placeTooltip(lp.x, lp.y, this._touch);
    } else if (this.hoverBand >= 0) {
      this._hideTooltip();
    }
    this._updateCursor();
  };

  LifeChart.prototype._setAria = function () {
    var d = this.data;
    if (!d) return;
    var count = 0, k;
    for (k in d.nodeIdx) { if (Object.prototype.hasOwnProperty.call(d.nodeIdx, k)) count++; }
    var lastYear = d.candles[d.n - 1] ? d.candles[d.n - 1].year : (d.birthYear + d.n - 1);
    var label = '人生K线图，共' + d.n + '年（' + d.birthYear + '–' + lastYear + '），当前第' + (d.currentIdx + 1) + '年 · ' +
      d.currentAge + '岁，' + count + '个可点击节点；左右方向键逐根浏览流年，回车或点击换大运、关键流年节点进行校准';
    try { this.canvas.setAttribute('aria-label', label); } catch (e) { /* ignore */ }
  };

  /* ------------------------------ 动画 ------------------------------ */
  LifeChart.prototype._cancelAnim = function () {
    if (this._raf) { caf(this._raf); this._raf = 0; }
    this._anim = null;
  };

  LifeChart.prototype._startAnim = function (type, from, dur) {
    var self = this;
    this._cancelAnim();
    var anim = { type: type, start: nowMs(), dur: dur, from: from, raw: 0, p: 0 };
    this._anim = anim;

    function step() {
      if (self._destroyed || self._anim !== anim) return;
      var t = (nowMs() - anim.start) / anim.dur;
      if (!(t > 0)) t = 0;
      if (t > 1) t = 1;
      anim.raw = t;
      anim.p = easeOutCubic(t);

      if (type === 'tween' && from && self.targets && self.disp && self.disp.length === self.targets.length) {
        var n = self.targets.length;
        for (var i = 0; i < n; i++) {
          var a = from[i], b = self.targets[i], o = self.disp[i];
          o.open = lerp(a.open, b.open, anim.p);
          o.close = lerp(a.close, b.close, anim.p);
          o.high = lerp(a.high, b.high, anim.p);
          o.low = lerp(a.low, b.low, anim.p);
          o.volume = lerp(a.volume, b.volume, anim.p);
        }
      }

      if (t >= 1) {
        self._anim = null;
        self._raf = 0;
        if (type === 'tween' && self.targets) self.disp = cloneVals(self.targets);
        self.render();
        return;
      }
      self.render();
      self._raf = raf(step);
    }

    // 首帧同步绘制，避免一帧空白（tween 起点即当前显示值，无需额外赋值）
    this.render();
    this._raf = raf(step);
  };

  /* ------------------------------ 尺寸 ------------------------------ */
  LifeChart.prototype.resize = function () {
    if (this._destroyed) return;
    var w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    if (this._pending && this._pending.intro && this.data && this.targets) {
      this._pending = null;
      this.disp = cloneVals(this.targets);
      this._startAnim('intro', null, 900);
      return;
    }
    this._pending = null;
    this.render();
    this._repositionTooltip();
  };

  // 容器尺寸/字体变化后按当前锚点重算浮层位置（键盘悬停按新几何重取锚点）
  LifeChart.prototype._repositionTooltip = function () {
    if (this._destroyed || this.hoverIdx < 0 || !this.data) return;
    if (!this.tooltipEl || this.tooltipEl.classList.contains('hidden')) return;
    var lp = this._lastPos;
    if (this._keyHover) {
      var g = this._geo();
      lp = { x: g.xOf(this.hoverIdx), y: g.mainTop + 34 };
      this._lastPos = lp;
    }
    if (lp) this._placeTooltip(lp.x, lp.y, this._touch);
  };

  LifeChart.prototype.destroy = function () {
    this._destroyed = true;
    this._cancelAnim();
    if (this._ro) { try { this._ro.disconnect(); } catch (e) { /* ignore */ } this._ro = null; }
    if (this._winResize && typeof root.removeEventListener === 'function') root.removeEventListener('resize', this._winResize);
    if (this._onScroll && this._scrollerEl && this._scrollerEl.removeEventListener) {
      try { this._scrollerEl.removeEventListener('scroll', this._onScroll); } catch (e) { /* ignore */ }
    }
    var cv = this.canvas;
    cv.removeEventListener('pointermove', this._onMove);
    cv.removeEventListener('pointerleave', this._onLeave);
    cv.removeEventListener('pointerdown', this._onDown);
    cv.removeEventListener('pointercancel', this._onCancel);
    cv.removeEventListener('click', this._onClick);
    cv.removeEventListener('keydown', this._onKey);
    cv.removeEventListener('blur', this._onBlur);
    if (IS_BROWSER && root.document.fonts && this._fontReady) {
      try {
        if (root.document.fonts.removeEventListener) root.document.fonts.removeEventListener('loadingdone', this._fontReady);
      } catch (e) { /* ignore */ }
    }
    this._hideTooltip();
    this.data = null; this.targets = null; this.disp = null;
    this._lastPos = null; this._keyHover = false;
    try {
      var ctx = this.ctx;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, cv.width, cv.height);
    } catch (e) { /* ignore */ }
  };

  /* ==========================================================================
     渲染
     ========================================================================== */
  LifeChart.prototype.render = function () {
    var cv = this.canvas, ctx = this.ctx;
    if (!cv || !ctx || this._destroyed) return;
    var W = cv.clientWidth, H = cv.clientHeight;
    if (!W || !H) return; // 隐藏状态：等 ResizeObserver

    var dpr = pickDpr(W, H);
    var pw = Math.round(W * dpr), ph = Math.round(H * dpr);
    if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    var d = this.data, disp = this.disp;
    if (!d || !d.n || !disp || disp.length !== d.n) return;

    var n = d.n, ci = d.currentIdx;
    var g = computeGeo(W, H, n);
    var L = g.L, plotRight = g.plotRight, slot = g.slot;
    var mainTop = g.mainTop, mainBottom = g.mainBottom, volTop = g.volTop, volBottom = g.volBottom;
    var plotH = mainBottom - mainTop;
    var xOf = g.xOf;

    var anim = this._anim;
    var intro = !!(anim && anim.type === 'intro');
    var revealN = intro ? anim.p * n : n;
    var introFade = intro ? clamp((anim.raw - 0.42) / 0.36, 0, 1) : 1;

    var showBase = !!(d.hasCalibration && d.baseCandles);
    var hoverIdx = this.hoverIdx, hoverBand = this.hoverBand;
    var i, c, xi, up, rgb, fut;

    /* ---------- 纵轴范围（对数，纳入原始推演虚线） ---------- */
    var lo = Infinity, hi = -Infinity;
    for (i = 0; i < n; i++) {
      c = disp[i];
      if (c.low < lo) lo = c.low;
      if (c.high > hi) hi = c.high;
    }
    if (showBase) {
      for (i = ci; i < n; i++) {
        var bv = +d.baseCandles[i].close;
        if (bv > 0) { if (bv < lo) lo = bv; if (bv > hi) hi = bv; }
      }
    }
    if (!isFinite(lo) || !(lo > 0)) lo = 1;
    if (!isFinite(hi) || hi <= lo) hi = lo * 1.08;
    var dataLo = lo;
    var lnLo = Math.log(lo), lnHi = Math.log(hi);
    var pad = (lnHi - lnLo) * 0.06;
    lnLo -= pad; lnHi += pad;
    var lnSpan = lnHi - lnLo;
    function yOf(v) {
      if (!(v > 0) || !isFinite(v)) v = 1e-6;
      // 非正价 / 极端值兜底：结果夹在主图区内，防止 K 线实体越界侵入量区或坐标轴
      var yy = mainBottom - (Math.log(v) - lnLo) / lnSpan * plotH;
      return yy < mainTop ? mainTop : (yy > mainBottom ? mainBottom : yy);
    }

    /* ---------- 1. 未来推演区底纹 ---------- */
    var xf = L + slot * (ci + 1);
    var regTop = g.bandBottom + 4;
    if (ci < n - 1 && xf < plotRight - 1) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(xf, regTop, plotRight - xf, volBottom - regTop);
      ctx.clip();
      var fg = ctx.createLinearGradient(0, regTop, 0, volBottom);
      fg.addColorStop(0, 'rgba(238,226,201,0.032)');
      fg.addColorStop(0.5, 'rgba(238,226,201,0.014)');
      fg.addColorStop(1, 'rgba(238,226,201,0.024)');
      ctx.fillStyle = fg;
      ctx.fillRect(xf, regTop, plotRight - xf, volBottom - regTop);
      // 极淡斜向纹理
      ctx.strokeStyle = 'rgba(238,226,201,0.028)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      var hStep = 10, regH = volBottom - regTop;
      for (var hx = xf - regH; hx < plotRight; hx += hStep) {
        ctx.moveTo(hx, volBottom);
        ctx.lineTo(hx + regH, regTop);
      }
      ctx.stroke();
      ctx.restore();
    }

    /* ---------- 2. 对数网格 + 刻度 ---------- */
    var vLo = Math.exp(lnLo), vHi = Math.exp(lnHi);
    var ticks = pickTicks(vLo, vHi);
    var has100 = (100 > vLo && 100 < vHi);
    var y100 = has100 ? yOf(100) : -1;

    ctx.lineWidth = 1;
    ctx.font = font('500', 10.5, FONT_MONO);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    for (i = 0; i < ticks.length; i++) {
      var tv = ticks[i];
      if (has100 && tv === 100) continue;
      var ty = yOf(tv);
      if (ty < mainTop - 1 || ty > mainBottom + 1) continue;
      if (has100 && Math.abs(ty - y100) < 13) continue;
      var yPix = Math.round(ty) + 0.5;
      ctx.strokeStyle = COL.grid;
      ctx.beginPath();
      ctx.moveTo(L, yPix);
      ctx.lineTo(plotRight, yPix);
      ctx.stroke();
      ctx.fillStyle = 'rgba(155,153,141,0.86)';
      ctx.fillText(fmtTick(tv, dataLo), L - 10, Math.round(ty));
    }

    /* ---------- 3. 100 基准线 ---------- */
    if (has100) {
      var y100p = Math.round(y100) + 0.5;
      ctx.save();
      ctx.strokeStyle = 'rgba(211,173,110,0.34)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(L, y100p);
      ctx.lineTo(plotRight, y100p);
      ctx.stroke();
      ctx.restore();
      ctx.font = font('700', 10.5, FONT_MONO);
      ctx.fillStyle = COL.goldBright;
      ctx.fillText('100', L - 10, Math.round(y100));
    }

    /* ---------- 4. 悬停高亮列（在大运带或 K 线上） ---------- */
    if (hoverBand >= 0 && d.bands[hoverBand]) {
      var hb = d.bands[hoverBand];
      if (this._bandClickable(hb)) {
        var bx0 = Math.max(L, L + slot * hb.startIdx);
        var bx1 = Math.min(plotRight, L + slot * (hb.endIdx + 1));
        if (bx1 > bx0) {
          ctx.fillStyle = 'rgba(211,173,110,0.06)';
          ctx.fillRect(bx0, mainTop - 6, bx1 - bx0, volBottom - (mainTop - 6));
          ctx.fillStyle = 'rgba(211,173,110,0.38)';
          ctx.fillRect(bx0, mainTop - 6, bx1 - bx0, 1);
        }
      }
    }
    if (hoverIdx >= 0 && hoverIdx < n) {
      var hxc = xOf(hoverIdx);
      var colW = Math.max(slot, 6);
      ctx.fillStyle = 'rgba(238,226,201,0.045)';
      ctx.fillRect(hxc - colW / 2, mainTop - 6, colW, volBottom - (mainTop - 6));
      ctx.fillStyle = 'rgba(241,232,212,0.16)';
      ctx.fillRect(Math.round(hxc - 0.5) + 0.5, mainTop - 6, 1, volBottom - (mainTop - 6));
    }

    /* ---------- 5. 成交量分隔线 + VOL 标签 ---------- */
    ctx.strokeStyle = COL.axisLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(L, Math.round(volTop) + 0.5);
    ctx.lineTo(plotRight, Math.round(volTop) + 0.5);
    ctx.stroke();
    ctx.font = font('600', 9, FONT_MONO);
    ctx.fillStyle = COL.faint;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText('VOL', L - 10, volTop + 9);

    /* ---------- 6. 数据层（入场动画时用 x 方向擦除揭示） ---------- */
    ctx.save();
    if (intro && revealN < n) {
      ctx.beginPath();
      ctx.rect(0, 0, L + slot * revealN + 1, H);
      ctx.clip();
    }

    // 6.1 成交量
    var maxV = 1;
    for (i = 0; i < n; i++) { if (disp[i].volume > maxV) maxV = disp[i].volume; }
    var volH = Math.max(10, volBottom - volTop - 3);
    var bw = g.bodyW, halfBw = bw / 2;
    for (i = 0; i < n; i++) {
      c = disp[i];
      up = c.close >= c.open;
      rgb = up ? COL.upRgb : COL.downRgb;
      fut = i > ci;
      var vh = Math.max(1, (c.volume / maxV) * volH);
      ctx.fillStyle = rgba(rgb, fut ? 0.25 : 0.42);
      ctx.fillRect(Math.round((xOf(i) - halfBw) * 2) / 2, volBottom - vh, bw, vh);
    }

    // 6.2 K 线
    var gradUp = ctx.createLinearGradient(0, mainTop, 0, mainBottom);
    gradUp.addColorStop(0, '#fb715e');
    gradUp.addColorStop(1, '#e5503f');
    var gradDown = ctx.createLinearGradient(0, mainTop, 0, mainBottom);
    gradDown.addColorStop(0, '#41c19b');
    gradDown.addColorStop(1, '#2ea680');

    var radius = Math.min(1.1, bw * 0.2);
    var wickW = g.wickW;
    for (i = 0; i < n; i++) {
      c = disp[i];
      up = c.close >= c.open;
      rgb = up ? COL.upRgb : COL.downRgb;
      fut = i > ci;
      xi = Math.round(xOf(i) * 2) / 2;

      // 影线
      var yh = yOf(c.high), yl = yOf(c.low);
      if (yl - yh < 1) { yh -= 0.5; yl += 0.5; }
      ctx.strokeStyle = fut ? rgba(rgb, 0.55) : rgba(rgb, 1);
      ctx.lineWidth = wickW;
      ctx.beginPath();
      ctx.moveTo(xi, yh);
      ctx.lineTo(xi, yl);
      ctx.stroke();

      // 实体
      var yo = yOf(c.open), yc = yOf(c.close);
      var top = Math.min(yo, yc), bot = Math.max(yo, yc);
      var bh = bot - top;
      if (bh < 1.6) { var mid = (top + bot) / 2; top = mid - 0.8; bh = 1.6; }
      top = Math.round(top * 2) / 2;
      bh = Math.max(1.5, Math.round(bh * 2) / 2);
      var bx = xi - halfBw;

      rrPath(ctx, bx, top, bw, bh, radius);
      if (fut) {
        ctx.fillStyle = rgba(rgb, 0.34);
        ctx.fill();
        ctx.strokeStyle = rgba(rgb, 0.74);
        ctx.lineWidth = 1;
        ctx.stroke();
      } else {
        ctx.fillStyle = up ? gradUp : gradDown;
        ctx.fill();
      }
    }

    // 6.3 MA5
    ctx.strokeStyle = 'rgba(211,173,110,0.85)';
    ctx.lineWidth = 1.5;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    var sum = 0, started = false;
    for (i = 0; i < n; i++) {
      sum += disp[i].close;
      if (i >= 5) sum -= disp[i - 5].close;
      if (i >= 4) {
        var mx = xOf(i), my = yOf(sum / 5);
        if (!started) { ctx.moveTo(mx, my); started = true; } else { ctx.lineTo(mx, my); }
      }
    }
    ctx.stroke();

    // 6.4 原始推演虚线
    if (showBase) {
      ctx.save();
      ctx.strokeStyle = 'rgba(241,232,212,0.38)';
      ctx.lineWidth = 1.3;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'butt';
      ctx.setLineDash([3, 5]);
      ctx.beginPath();
      ctx.moveTo(xOf(ci), yOf(+d.baseCandles[ci].close));
      for (i = ci + 1; i < n; i++) {
        ctx.lineTo(xOf(i), yOf(+d.baseCandles[i].close));
      }
      ctx.stroke();
      ctx.restore();
    }

    // 6.5 已校准菱形 / 未校准节点小点（主图下沿与量区之间）
    var rowY = Math.round(mainBottom + 9) + 0.5;
    for (i = 0; i < n; i++) {
      var calCount = +(d.calibratedIdx[i] || 0);
      var hasNode = !!d.nodeIdx[String(i)];
      if (!hasNode && !(calCount >= 1)) continue;
      xi = xOf(i);
      if (xi < L - 2 || xi > plotRight + 2) continue;
      if (calCount >= 1) {
        ctx.fillStyle = 'rgba(241,213,157,0.20)';
        diamondPath(ctx, xi, rowY, 5.8);
        ctx.fill();
        ctx.fillStyle = COL.goldBright;
        diamondPath(ctx, xi, rowY, 3.3);
        ctx.fill();
      } else if (hasNode) {
        ctx.fillStyle = 'rgba(211,173,110,0.55)';
        ctx.beginPath();
        ctx.arc(xi, rowY, 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore(); // 结束擦除裁剪

    /* ---------- 7. 当下：竖虚线 + 胶囊 ---------- */
    if (introFade > 0) {
      var xc = Math.round(xOf(ci)) + 0.5;
      ctx.save();
      ctx.globalAlpha = introFade;
      ctx.strokeStyle = 'rgba(241,232,212,0.32)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(xc, mainTop - 4);
      ctx.lineTo(xc, volBottom);
      ctx.stroke();
      ctx.setLineDash([]);

      var capLabel = '当下 · ' + d.currentAge + '岁';
      ctx.font = font('600', 10.5, FONT_SANS);
      var capTw = ctx.measureText(capLabel).width;
      var capW = Math.ceil(capTw + 18), capH = 19;
      var capX = clamp(xc - capW / 2, L, Math.max(L, plotRight - capW));
      var capY = mainTop + 2;
      rrPath(ctx, capX, capY, capW, capH, capH / 2);
      ctx.fillStyle = 'rgba(10,13,12,0.92)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(211,173,110,0.62)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = COL.goldBright;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(capLabel, capX + capW / 2, capY + capH / 2 + 0.5);
      ctx.restore();
    }

    /* ---------- 8. 大运色带 ---------- */
    var bands = d.bands;
    for (i = 0; i < bands.length; i++) {
      var b = bands[i];
      var s = Math.max(0, Math.min(n - 1, b.startIdx));
      var e = Math.max(s, Math.min(n - 1, b.endIdx));
      var x0 = L + slot * s + 1;
      var x1 = L + slot * (e + 1) - 1;
      var wBand = Math.max(2, x1 - x0);
      var isCur = ci >= b.startIdx && ci <= b.endIdx;
      var isChild = !b.gz;
      var clickable = this._bandClickable(b);
      var isHov = i === hoverBand;

      rrPath(ctx, x0, g.bandTop, wBand, g.bandBottom - g.bandTop, 4);
      if (isCur) {
        ctx.fillStyle = 'rgba(211,173,110,0.14)';
      } else if (isChild) {
        ctx.fillStyle = 'rgba(155,153,141,0.07)';
      } else {
        ctx.fillStyle = i % 2 ? 'rgba(238,226,201,0.07)' : 'rgba(238,226,201,0.035)';
      }
      ctx.fill();
      if (isCur) {
        ctx.strokeStyle = 'rgba(211,173,110,0.55)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      if (isHov && clickable) {
        rrPath(ctx, x0 + 0.5, g.bandTop + 0.5, Math.max(1, wBand - 1), g.bandBottom - g.bandTop - 1, 3.5);
        ctx.strokeStyle = 'rgba(241,213,157,0.88)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }

      // 文案：当前 · 干支 年龄 → 逐级降级
      var gz = b.gz || '童限';
      var prefix = isCur ? '当前 · ' : '';
      ctx.font = font(isCur ? '700' : '600', 10.5, FONT_SERIF);
      var tFull = prefix + gz + ' ' + b.startAge + '–' + b.endAge;
      var tMid = prefix + gz;
      var txt = tFull;
      if (ctx.measureText(txt).width > wBand - 8) txt = tMid;
      if (ctx.measureText(txt).width > wBand - 6) txt = gz;
      if (ctx.measureText(txt).width > wBand - 4) txt = '';
      if (txt) {
        ctx.fillStyle = isCur ? COL.goldBright : ((isHov && clickable) ? 'rgba(241,213,157,0.95)' : (isChild ? 'rgba(155,153,141,0.9)' : 'rgba(241,232,212,0.72)'));
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(txt, x0 + wBand / 2, (g.bandTop + g.bandBottom) / 2 + 0.5, wBand - 2);
      }
    }

    /* ---------- 9. 推演区标签 ---------- */
    if (ci < n - 1 && introFade > 0) {
      ctx.save();
      ctx.globalAlpha = introFade;
      ctx.font = font('600', 9.5, FONT_SANS);
      var ftTxt = '推演区 →';
      var ftW = ctx.measureText(ftTxt).width;
      var fx = xf + 6;
      if (fx + ftW > plotRight - 2) fx = plotRight - ftW - 2;
      if (fx >= xf - 0.5 && plotRight - fx > ftW * 0.6) {
        ctx.fillStyle = 'rgba(211,173,110,0.58)';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(ftTxt, fx, (g.bandBottom + mainTop) / 2 + 1);
      }
      ctx.restore();
    }

    /* ---------- 10. X 轴：年龄刻度 ---------- */
    ctx.strokeStyle = 'rgba(238,226,201,0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(L, Math.round(volBottom) + 0.5);
    ctx.lineTo(plotRight, Math.round(volBottom) + 0.5);
    ctx.stroke();

    ctx.font = font('500', 10, FONT_MONO);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    var axisY = volBottom + 19;
    for (i = 0; i < n; i += 10) {
      xi = Math.round(xOf(i)) + 0.5;
      ctx.strokeStyle = 'rgba(238,226,201,0.18)';
      ctx.beginPath();
      ctx.moveTo(xi, volBottom);
      ctx.lineTo(xi, volBottom + 4);
      ctx.stroke();
      ctx.fillStyle = 'rgba(155,153,141,0.72)';
      ctx.fillText((i + 1) + '岁', xi, axisY);
    }
    if (slot * 5 >= 34) {
      for (i = 5; i < n; i += 10) {
        ctx.fillStyle = 'rgba(238,226,201,0.22)';
        ctx.beginPath();
        ctx.arc(xOf(i), volBottom + 4, 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  };

  /* ==========================================================================
     命中测试与交互
     ========================================================================== */
  LifeChart.prototype._bandClickable = function (b) {
    if (!b || !b.gz || !this.data) return false;
    return !!this.data.nodeIdx[String(b.startIdx)];
  };

  LifeChart.prototype._pos = function (e) {
    var cv = this.canvas;
    var rect = cv.getBoundingClientRect();
    var w = cv.clientWidth || rect.width || 1;
    var h = cv.clientHeight || rect.height || 1;
    var sx = rect.width ? w / rect.width : 1;
    var sy = rect.height ? h / rect.height : 1;
    return { x: (e.clientX - rect.left) * sx, y: (e.clientY - rect.top) * sy };
  };

  LifeChart.prototype._bandAt = function (x, y, g) {
    if (!this.data) return -1;
    if (y < g.bandTop - 3 || y > g.bandBottom + 3) return -1;
    var bands = this.data.bands, n = this.data.n;
    for (var i = 0; i < bands.length; i++) {
      var b = bands[i];
      // 与渲染口径一致：起止索引先夹到 [0, n-1]，越界 band 的可点区不延伸到 plotRight 之外
      var s = Math.max(0, Math.min(n - 1, b.startIdx));
      var e = Math.max(s, Math.min(n - 1, b.endIdx));
      var x0 = g.L + g.slot * s;
      var x1 = g.L + g.slot * (e + 1);
      if (x >= x0 && x < x1) return i;
    }
    return -1;
  };

  LifeChart.prototype._idxAt = function (x, g) {
    if (!this.data) return -1;
    if (x < g.L || x > g.plotRight) return -1;
    var idx = Math.floor((x - g.L) / g.slot);
    if (idx < 0 || idx >= this.data.n) return -1;
    return idx;
  };

  LifeChart.prototype._inDataRegion = function (y, g) {
    return y > g.bandBottom && y <= g.volBottom + 14;
  };

  LifeChart.prototype._nodeAt = function (idx) {
    if (!this.data || idx < 0) return null;
    var id = this.data.nodeIdx[String(idx)];
    return id ? id : null;
  };

  LifeChart.prototype._updateCursor = function () {
    var cur = 'default';
    if (this.data) {
      if (this.hoverBand >= 0 && this._bandClickable(this.data.bands[this.hoverBand])) cur = 'pointer';
      else if (this.hoverIdx >= 0 && this._nodeAt(this.hoverIdx)) cur = 'pointer';
    }
    this.canvas.style.cursor = cur;
  };

  LifeChart.prototype._emit = function (nodeId) {
    var fn = (this.options && typeof this.options.onNodeClick === 'function') ? this.options.onNodeClick : this.onNodeClick;
    if (typeof fn === 'function') {
      try { fn.call(this.options || null, nodeId); } catch (e) { /* 回调异常不影响绘制 */ }
    }
  };

  LifeChart.prototype._applyHover = function (idx, band, p, isTouch) {
    if (!this.data) return;
    var prevIdx = this.hoverIdx, prevBand = this.hoverBand;
    this.hoverIdx = idx;
    this.hoverBand = band;
    this._touch = !!isTouch;
    if (p) { this._lastPos = { x: p.x, y: p.y }; this._keyHover = false; }
    this._updateCursor();

    var changed = (idx !== prevIdx) || (band !== prevBand);
    if (idx >= 0) {
      if (changed || this._tipIdx !== idx) this._fillTooltip(idx);
      if (p) this._placeTooltip(p.x, p.y, this._touch);
    } else {
      this._hideTooltip();
    }
    if (changed) this.render();
  };

  LifeChart.prototype._clearHover = function () {
    var had = this.hoverIdx >= 0 || this.hoverBand >= 0 || this._tipIdx >= 0;
    this.hoverIdx = -1;
    this.hoverBand = -1;
    this._keyHover = false;
    this._lastPos = null;
    this._hideTooltip();
    this._updateCursor();
    if (had) this.render();
  };

  LifeChart.prototype._handleMove = function (e) {
    if (!this.data) return;
    var p = this._pos(e);
    var g = this._geo();
    var band = this._bandAt(p.x, p.y, g);
    var idx = -1;
    if (band < 0 && this._inDataRegion(p.y, g)) idx = this._idxAt(p.x, g);
    this._applyHover(idx, band, p, e.pointerType === 'touch');
  };

  LifeChart.prototype._handleLeave = function (e) {
    // 触屏抬手后浏览器也会派发 pointerleave；此时保留 tooltip，直到点按别处
    if (e && e.pointerType === 'touch') return;
    this._clearHover();
    this._lastPos = null;
  };

  LifeChart.prototype._handleDown = function (e) {
    if (!this.data) return;
    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      var p = this._pos(e);
      var g = this._geo();
      var band = this._bandAt(p.x, p.y, g);
      var idx = -1;
      if (band < 0 && this._inDataRegion(p.y, g)) idx = this._idxAt(p.x, g);
      // 触屏：先显示 tooltip；若命中节点，随后的 click 会直接触发回调
      this._applyHover(idx, band, p, true);
    }
  };

  LifeChart.prototype._handleClick = function (e) {
    if (!this.data) return;
    var p = this._pos(e);
    var g = this._geo();

    // a) 大运色带
    var band = this._bandAt(p.x, p.y, g);
    if (band >= 0) {
      var b = this.data.bands[band];
      if (this._bandClickable(b)) this._emit(this.data.nodeIdx[String(b.startIdx)]);
      return;
    }
    // b) K 线 / 成交量区域
    if (this._inDataRegion(p.y, g)) {
      var idx = this._idxAt(p.x, g);
      if (idx >= 0) {
        var nid = this._nodeAt(idx);
        if (nid) this._emit(nid);
      }
    }
  };

  LifeChart.prototype._handleKey = function (e) {
    if (!this.data) return;
    var k = e.key;
    if (k === 'Escape') {
      this._clearHover();
      return;
    }
    if (k === 'ArrowLeft' || k === 'ArrowRight') {
      if (e.preventDefault) e.preventDefault();
      var n = this.data.n;
      var cur = this.hoverIdx;
      if (cur < 0 || cur >= n) cur = this.data.currentIdx;
      else cur += (k === 'ArrowLeft' ? -1 : 1);
      cur = clamp(cur, 0, n - 1);
      this.hoverIdx = cur;
      this.hoverBand = -1;
      this._touch = false;
      this._keyHover = true;
      var g = this._geo();
      var p = { x: g.xOf(cur), y: g.mainTop + 34 };
      this._lastPos = p;
      this._updateCursor();
      this._fillTooltip(cur);
      // 目标列若在横向滚动视口外/贴边，先驱动 .chart-scroll 滚动使其可见，再按新位置摆放浮层
      this._revealIdx(cur, g);
      this._placeTooltip(p.x, p.y, false);
      this.render();
      return;
    }
    if (k === 'Enter') {
      if (this.hoverIdx >= 0) {
        var nid = this._nodeAt(this.hoverIdx);
        if (nid) {
          if (e.preventDefault) e.preventDefault();
          this._emit(nid);
        }
      }
    }
  };

  /* ------------------------------ Tooltip ------------------------------ */
  LifeChart.prototype._nodeTypeLabel = function (idx, nodeId) {
    if (String(nodeId).indexOf('dy-') === 0) return '换大运';
    if (String(nodeId).indexOf('key-') === 0) return '关键流年';
    // 兜底：位于大运起点且该 band 非童限 → 换大运
    var bands = this.data.bands;
    for (var i = 0; i < bands.length; i++) {
      if (bands[i].startIdx === idx && bands[i].gz) return '换大运';
    }
    return '关键流年';
  };

  LifeChart.prototype._fillTooltip = function (idx) {
    var tip = this.tooltipEl;
    if (!tip || !this.data) return;
    var c = this.data.candles[idx];
    if (!c) { this._hideTooltip(); return; }

    // 脏数据兜底：非数值不让 "NaN" 进文案
    var open = +c.open, close = +c.close, high = +c.high, low = +c.low;
    if (!isFinite(open)) open = isFinite(close) ? close : 0;
    if (!isFinite(close)) close = open;
    if (!isFinite(high)) high = Math.max(open, close);
    if (!isFinite(low)) low = Math.min(open, close);
    var ret = (c.ret != null && isFinite(c.ret)) ? +c.ret : (open ? (close / open - 1) : 0);
    if (!isFinite(ret)) ret = 0;
    var up = ret >= 0;
    var sign = up ? '+' : '−';
    var pct = Math.abs(ret * 100).toFixed(2);
    var vol = Math.round(+c.volume || 0);
    if (!isFinite(vol)) vol = 0;

    var html = '';
    html += '<div class="ct-head"><b class="mono">' + escapeHtml(c.year) + '</b><span>' + escapeHtml(c.age) + '岁 · ' + escapeHtml(c.gz || '') + '年</span></div>';
    html += '<div class="ct-sub">行' + escapeHtml(c.dayunGz || '童限') + '运 · ' + (up ? '流入' : '回撤') + '</div>';
    html += '<div class="ct-grid">';
    html += '<span>开盘</span><b class="mono">' + open.toFixed(2) + '</b>';
    html += '<span>收盘</span><b class="mono">' + close.toFixed(2) + '</b>';
    html += '<span>最高</span><b class="mono">' + high.toFixed(2) + '</b>';
    html += '<span>最低</span><b class="mono">' + low.toFixed(2) + '</b>';
    html += '<span>涨跌</span><b class="mono ct-ret ' + (up ? 'up' : 'down') + '">' + sign + pct + '%</b>';
    html += '<span>机缘量</span><b class="mono">' + vol + '</b>';
    html += '</div>';

    var nodeId = this.data.nodeIdx[String(idx)];
    var calCount = +(this.data.calibratedIdx[idx] || 0);
    var cal = calCount >= 1;
    if (nodeId) {
      var tLabel = this._nodeTypeLabel(idx, nodeId);
      html += '<div class="ct-note">' + tLabel + '节点 · 点击' + (cal ? '查看' : '校准') + '</div>';
    }
    if (cal) {
      html += '<div class="ct-cal">已校准 · 点击修订经历</div>';
    }

    this._tipIdx = idx;
    tip.innerHTML = html;
    tip.classList.remove('hidden');
  };

  LifeChart.prototype._hideTooltip = function () {
    if (this.tooltipEl) {
      if (!this.tooltipEl.classList.contains('hidden')) this.tooltipEl.classList.add('hidden');
    }
    this._tipIdx = -1;
  };

  // 最近的横向可滚动祖先（.chart-scroll / overflow-x:auto|scroll）；没有则返回 null
  LifeChart.prototype._scroller = function () {
    var el = this._scrollerEl;
    var doc = (IS_BROWSER && root.document) ? root.document : null;
    if (el && doc && doc.contains && doc.contains(el)) return el;
    el = null;
    var p = this.canvas ? this.canvas.parentElement : null;
    while (p && p.nodeType === 1 && (!doc || (p !== doc.body && p !== doc.documentElement))) {
      try {
        var cs = root.getComputedStyle ? root.getComputedStyle(p) : null;
        var ox = cs ? (cs.overflowX || cs.overflow) : '';
        if (ox === 'auto' || ox === 'scroll' || ox === 'overlay') { el = p; break; }
      } catch (e) { break; }
      p = p.parentElement;
    }
    this._scrollerEl = el;
    return el;
  };

  // 键盘逐根浏览：目标列若在滚动视口外或贴边，驱动最近滚动容器把它滚到视口中央；已舒适可见则不动
  LifeChart.prototype._revealIdx = function (idx, g) {
    var sc = this._scroller();
    if (!sc) return;
    var cv = this.canvas;
    var cr = cv.getBoundingClientRect();
    var sr = sc.getBoundingClientRect();
    var visW = sc.clientWidth;
    if (!(visW > 0)) return;
    var sx = cv.clientWidth ? cr.width / cv.clientWidth : 1;
    var viewX = (cr.left - sr.left) + g.xOf(idx) * sx; // 目标列相对滚动视口左缘的屏幕 x
    var hold = Math.max(g.slot * sx * 2.5, 28);         // 贴边余量：约 2.5 个 slot
    if (viewX >= hold && viewX <= visW - hold) return;
    var contentX = viewX + sc.scrollLeft;
    var maxSL = Math.max(0, sc.scrollWidth - visW);
    var want = clamp(contentX - visW / 2, 0, maxSL);
    if (Math.abs(want - sc.scrollLeft) > 0.5) sc.scrollLeft = want;
  };

  // 横向滚动容器滚动时：锚点仍在视口内则重摆浮层（按新可视区夹取），滚出视口则清掉悬停与浮层
  LifeChart.prototype._handleScroll = function () {
    if (this._destroyed || !this.data || this.hoverIdx < 0) return;
    var tip = this.tooltipEl;
    if (!tip || tip.classList.contains('hidden')) return;
    var sc = this._scroller();
    if (!sc) return;
    var cv = this.canvas;
    var cr = cv.getBoundingClientRect();
    var sr = sc.getBoundingClientRect();
    var sx = cv.clientWidth ? cr.width / cv.clientWidth : 1;
    var px = this._keyHover ? this._geo().xOf(this.hoverIdx) : (this._lastPos ? this._lastPos.x : null);
    if (px == null) { this._clearHover(); return; }
    var ax = cr.left + px * sx;
    if (ax < sr.left + 2 || ax > sr.right - 2) { this._clearHover(); return; }
    if (this._keyHover) { var g = this._geo(); this._lastPos = { x: g.xOf(this.hoverIdx), y: g.mainTop + 34 }; }
    if (this._lastPos) this._placeTooltip(this._lastPos.x, this._lastPos.y, this._touch);
  };

  LifeChart.prototype._placeTooltip = function (px, py, isTouch) {
    var tip = this.tooltipEl;
    if (!tip) return;
    var cv = this.canvas;
    var wrap = cv.parentElement || cv;
    var cr = cv.getBoundingClientRect();
    var wr = wrap.getBoundingClientRect();

    // canvas 逻辑坐标 → .chart-wrap 坐标系（tooltip 为 wrap 内绝对定位）
    var sx = cv.clientWidth ? cr.width / cv.clientWidth : 1;
    var sy = cv.clientHeight ? cr.height / cv.clientHeight : 1;
    var ax = (cr.left - wr.left) + px * sx;
    var ay = (cr.top - wr.top) + py * sy;

    var ww = wrap.clientWidth || wr.width || 900;
    var wh = wrap.clientHeight || wr.height || 560;

    // 浮层可见区 = wrap ∩ 最近的横向滚动祖先（.chart-scroll 会裁切溢出内容）∩ 浏览器视口
    var vL = 0, vT = 0, vR = ww, vB = wh;
    var sc = this._scroller();
    if (sc && sc !== wrap && sc.getBoundingClientRect) {
      var sr = sc.getBoundingClientRect();
      vL = Math.max(vL, sr.left - wr.left);
      vT = Math.max(vT, sr.top - wr.top);
      vR = Math.min(vR, sr.right - wr.left);
      vB = Math.min(vB, sr.bottom - wr.top);
    }
    if (IS_BROWSER && root.innerWidth && root.innerHeight && wr.width) {
      // 与视口求交；若视口裁切后剩余空间过小（如容器大半在屏外），该轴退回上一步的边界
      var pL = Math.max(vL, -wr.left + 4), pR = Math.min(vR, root.innerWidth - wr.left - 4);
      var pT = Math.max(vT, -wr.top + 4), pB = Math.min(vB, root.innerHeight - wr.top - 4);
      if (pR - pL >= 120) { vL = pL; vR = pR; }
      if (pB - pT >= 120) { vT = pT; vB = pB; }
    }

    var tw = tip.offsetWidth, th = tip.offsetHeight;
    var pad = 6;
    var left = vL + pad, right = Math.max(left, vR - tw - pad);
    var top = vT + pad, bottom = Math.max(top, vB - th - pad);
    var x, y;

    if (isTouch) {
      x = ax - tw / 2;
      y = ay - th - 20;
      if (y < top) y = ay + 24;
    } else {
      x = ax + 16;
      if (x > right) x = ax - tw - 16; // 右侧放不下 → 翻到光标左侧
      y = ay - th - 12;
      if (y < top) y = ay + 20;
    }
    x = clamp(x, left, right);
    y = clamp(y, top, bottom);
    tip.style.left = Math.round(x) + 'px';
    tip.style.top = Math.round(y) + 'px';
  };

  /* ==========================================================================
     HeroChart · 落地页装饰性行情预览
     ========================================================================== */
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function randn(rng) {
    var u = 0, v = 0;
    while (u === 0) u = rng();
    while (v === 0) v = rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  var HERO_N = 42;
  var HERO_SHIFT = 19;
  var HERO_LAST_RET = 0.0284;
  // 默认最新价与落地页终端头部报价（index.html .t-index）保持一致；可用 HeroChart.init(canvas, { price }) 覆盖
  var HERO_LAST_CLOSE = 124.30;

  // 确定性生成一段“先震荡下探 → 换挡主升 → 高位震荡 → 再上台阶”的示例行情
  function heroSeries(lastClose) {
    var targetLast = (typeof lastClose === 'number' && isFinite(lastClose) && lastClose > 0) ? lastClose : HERO_LAST_CLOSE;
    var rng = mulberry32(0x20270101);
    var N = HERO_N, SHIFT = HERO_SHIFT;
    var raw = [];
    var price = 100;
    var i, drift, vol;

    for (i = 0; i < N - 1; i++) {
      if (i < 8) { drift = -0.0155; vol = 0.0125; }                 // 震荡下探（含反抽）
      else if (i < SHIFT) { drift = i < 13 ? -0.0035 : 0.0042; vol = 0.0112; } // 筑底整理
      else if (i < 31) { drift = 0.0455; vol = 0.0150; }             // 换挡后主升
      else if (i < 36) { drift = 0.0030; vol = 0.0125; }             // 高位震荡
      else { drift = 0.0285; vol = 0.0115; }                         // 再上台阶

      var open = price;
      var ret = clamp(drift + randn(rng) * vol, -0.085, 0.10);
      if (i === SHIFT) ret = 0.066 + rng() * 0.014;                  // 换挡大阳
      // 关键位置手工干预，让节奏更像真实行情（不是均匀锯齿）
      if (i === 2) ret = 0.0085;        // 下探途中的反抽
      if (i === 5) ret = 0.0040;        // 二次反抽
      if (i === 24) ret = -0.0135;      // 主升途中的获利回吐
      if (i === 28) ret = -0.0155;      // 主升途中的洗盘
      if (i === 38) ret = -0.0065;      // 上台阶途中的整理
      var close = open * (1 + ret);

      var upWick = (0.26 + rng() * 0.9) * vol * 0.95 + 0.0028;
      var dnWick = (0.26 + rng() * 0.9) * vol * 0.95 + 0.0028;
      if (i === SHIFT) { upWick = 0.008; dnWick = 0.006; }
      if (i === 24 || i === 28 || i === 38) { dnWick += 0.004; }     // 回调日留一点下影
      var high = Math.max(open, close) * (1 + upWick);
      var low = Math.min(open, close) * (1 - dnWick);

      var volume = 18 + rng() * 18 + Math.abs(ret) * 430;
      if (i === SHIFT) volume += 34;
      else if (i > SHIFT && i < 31) volume += 12 + rng() * 8;
      else if (i >= 36) volume += 6 + rng() * 8;

      raw.push({ open: open, close: close, high: high, low: low, volume: volume });
      price = close;
    }

    // 缩放：让倒数第二根收盘 = 最新价 / (1 + 2.84%)，最后一根恰为 +2.84%、收于最新价
    var openLast = targetLast / (1 + HERO_LAST_RET);
    var sc = openLast / raw[N - 2].close;
    var out = [];
    for (i = 0; i < raw.length; i++) {
      var r = raw[i];
      out.push({
        open: round(r.open * sc, 2), close: round(r.close * sc, 2),
        high: round(r.high * sc, 2), low: round(r.low * sc, 2),
        volume: r.volume
      });
    }
    // 最后一根：上涨红烛 + 稍长上影线
    out.push({
      open: round(openLast, 2),
      close: round(targetLast, 2),
      high: round(targetLast * 1.0086, 2),
      low: round(openLast * 0.9974, 2),
      volume: 34
    });
    return out;
  }

  var heroStore = typeof WeakMap !== 'undefined' ? new WeakMap() : null;

  function heroMetrics(W, H, n) {
    var L = 4, R = 58;
    var volBottom = H - 6;
    var volH = 30;
    var volTop = volBottom - volH;
    var mainBottom = volTop - 8;
    var mainTop = 26;
    if (mainBottom - mainTop < 50) mainBottom = mainTop + 50;
    var plotW = Math.max(20, W - L - R);
    var plotRight = L + plotW;
    var slot = plotW / Math.max(1, n);
    return {
      L: L, R: R, plotW: plotW, plotRight: plotRight, slot: slot, n: n,
      volTop: volTop, volBottom: volBottom, mainTop: mainTop, mainBottom: mainBottom,
      bodyW: clamp(slot * 0.58, 3, 8),
      xOf: function (i) { return L + slot * (i + 0.5); }
    };
  }

  function heroDraw(st) {
    var cv = st.canvas, ctx = st.ctx;
    if (!cv || !ctx) return;
    var W = cv.clientWidth, H = cv.clientHeight;
    if (!W || !H) return;
    var dpr = pickDpr(W, H);
    var pw = Math.round(W * dpr), ph = Math.round(H * dpr);
    if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    var series = st.series, N = series.length;
    var m = heroMetrics(W, H, N);
    var L = m.L, plotRight = m.plotRight, slot = m.slot;
    var mainTop = m.mainTop, mainBottom = m.mainBottom, volTop = m.volTop, volBottom = m.volBottom;
    var plotH = mainBottom - mainTop;
    var xOf = m.xOf;
    var revealN = clamp(st.reveal, 0, N);
    var i, c, xi, up, rgb;

    // 纵轴范围
    var lo = Infinity, hi = -Infinity;
    for (i = 0; i < N; i++) {
      if (series[i].low < lo) lo = series[i].low;
      if (series[i].high > hi) hi = series[i].high;
    }
    var padV = (hi - lo) * 0.10;
    lo -= padV; hi += padV * 0.9;
    var span = hi - lo || 1;
    function yOf(v) { return mainBottom - (v - lo) / span * plotH; }

    // 1. 极淡水平网格（4 条）
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(238,226,201,0.07)';
    ctx.beginPath();
    for (i = 1; i <= 4; i++) {
      var gy = Math.round(mainTop + (plotH * i) / 5) + 0.5;
      ctx.moveTo(L, gy);
      ctx.lineTo(plotRight, gy);
    }
    ctx.stroke();

    // 2. 数据层（从左向右揭示）
    ctx.save();
    if (revealN < N) {
      ctx.beginPath();
      ctx.rect(0, 0, L + slot * revealN + 1, H);
      ctx.clip();
    }

    // 2.1 成交量
    var maxV = 1;
    for (i = 0; i < N - 1; i++) { if (series[i].volume > maxV) maxV = series[i].volume; }
    var halfBw = m.bodyW / 2;
    for (i = 0; i < N; i++) {
      c = series[i];
      up = c.close >= c.open;
      rgb = up ? COL.upRgb : COL.downRgb;
      var vh = Math.max(1, Math.sqrt(c.volume / maxV) * 28);
      ctx.fillStyle = rgba(rgb, 0.18);
      ctx.fillRect(Math.round((xOf(i) - halfBw) * 2) / 2, volBottom - vh, m.bodyW, vh);
    }

    // 2.2 蜡烛
    var gradUp = ctx.createLinearGradient(0, mainTop, 0, mainBottom);
    gradUp.addColorStop(0, '#fc7a66');
    gradUp.addColorStop(1, '#e4513f');
    var gradDown = ctx.createLinearGradient(0, mainTop, 0, mainBottom);
    gradDown.addColorStop(0, '#45c69f');
    gradDown.addColorStop(1, '#2fa982');

    for (i = 0; i < N; i++) {
      c = series[i];
      up = c.close >= c.open;
      rgb = up ? COL.upRgb : COL.downRgb;
      xi = Math.round(xOf(i) * 2) / 2;

      ctx.strokeStyle = rgba(rgb, 0.9);
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(xi, yOf(c.high));
      ctx.lineTo(xi, yOf(c.low));
      ctx.stroke();

      var yo = yOf(c.open), yc = yOf(c.close);
      var top = Math.min(yo, yc), bot = Math.max(yo, yc);
      var bh = bot - top;
      if (bh < 1.6) { var mid = (top + bot) / 2; top = mid - 0.8; bh = 1.6; }
      top = Math.round(top * 2) / 2;
      bh = Math.max(1.6, Math.round(bh * 2) / 2);
      rrPath(ctx, xi - halfBw, top, m.bodyW, bh, Math.min(1.1, m.bodyW * 0.22));
      ctx.fillStyle = up ? gradUp : gradDown;
      ctx.fill();
    }

    // 2.3 MA5
    ctx.strokeStyle = 'rgba(211,173,110,0.9)';
    ctx.lineWidth = 1.6;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    var sum = 0, started = false;
    for (i = 0; i < N; i++) {
      sum += series[i].close;
      if (i >= 5) sum -= series[i - 5].close;
      if (i >= 4) {
        var mx = xOf(i), my = yOf(sum / 5);
        if (!started) { ctx.moveTo(mx, my); started = true; } else { ctx.lineTo(mx, my); }
      }
    }
    ctx.stroke();

    ctx.restore(); // 结束揭示裁剪

    // 3. 换挡点：竖虚线 + 标签
    var fx = clamp((revealN - HERO_SHIFT) / 3, 0, 1);
    if (fx > 0) {
      var xs = Math.round(xOf(HERO_SHIFT)) + 0.5;
      ctx.save();
      ctx.globalAlpha = fx;
      ctx.strokeStyle = 'rgba(211,173,110,0.46)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(xs, mainTop - 8);
      ctx.lineTo(xs, volBottom);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.font = font('600', 10, FONT_SANS);
      var sTxt = '换挡 · 大运';
      var sW = ctx.measureText(sTxt).width;
      var sX = xs + 6;
      if (sX + sW > plotRight) sX = xs - sW - 6;
      ctx.fillStyle = 'rgba(211,173,110,0.96)';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(sTxt, sX, 13);

      // 小菱形锚点
      ctx.fillStyle = COL.gold;
      diamondPath(ctx, xs, 13, 2.6);
      ctx.fill();
      ctx.restore();
    }

    // 4. 最新价：金色虚线 + 右端价格标签
    var last = series[N - 1];
    var pFade = clamp((revealN - (N - 8)) / 5, 0, 1);
    if (pFade > 0) {
      var yl = yOf(last.close);
      ctx.save();
      ctx.globalAlpha = pFade;
      ctx.strokeStyle = 'rgba(211,173,110,0.62)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(L, Math.round(yl) + 0.5);
      ctx.lineTo(W - 2, Math.round(yl) + 0.5);
      ctx.stroke();
      ctx.setLineDash([]);

      var pTxt = last.close.toFixed(2);
      ctx.font = font('700', 9.5, FONT_MONO);
      var pW = Math.ceil(ctx.measureText(pTxt).width) + 12;
      var pH = 15;
      var pX = W - pW - 2;
      var pY = clamp(Math.round(yl - pH / 2), 2, Math.max(2, H - pH - 2));
      rrPath(ctx, pX, pY, pW, pH, 3);
      ctx.fillStyle = COL.gold;
      ctx.fill();
      ctx.fillStyle = '#0b0e0d';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pTxt, pX + pW / 2, pY + pH / 2 + 0.5);
      ctx.restore();
    }
  }

  function heroStart(st) {
    if (st.raf) caf(st.raf);
    var start = nowMs(), dur = 1200;
    var anim = { start: start, dur: dur };
    st.anim = anim;
    st.p = 0;
    st.reveal = 0;
    heroDraw(st);

    function step() {
      if (st.destroyed || st.anim !== anim) return;
      var t = (nowMs() - anim.start) / anim.dur;
      if (!(t > 0)) t = 0;
      if (t > 1) t = 1;
      st.p = t;
      st.reveal = easeOutCubic(t) * st.series.length;
      if (t >= 1) {
        st.anim = null;
        st.raf = 0;
        st.reveal = st.series.length;
        heroDraw(st);
        return;
      }
      heroDraw(st);
      st.raf = raf(step);
    }
    st.raf = raf(step);
  }

  function heroResize(st) {
    if (st.destroyed) return;
    var cv = st.canvas;
    var w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) return; // 不可见：等 ResizeObserver
    if (!st.started) {
      st.started = true;
      if (st.reduce) {
        st.p = 1;
        st.reveal = st.series.length;
        heroDraw(st);
      } else {
        heroStart(st);
      }
      return;
    }
    heroDraw(st);
  }

  function heroDestroy(st) {
    st.destroyed = true;
    if (st.raf) { caf(st.raf); st.raf = 0; }
    st.anim = null;
    if (st.ro) { try { st.ro.disconnect(); } catch (e) { /* ignore */ } st.ro = null; }
    if (st.winResize && typeof root.removeEventListener === 'function') root.removeEventListener('resize', st.winResize);
    if (heroStore) heroStore.delete(st.canvas);
  }

  function heroInit(canvas, options) {
    if (!canvas || typeof canvas.getContext !== 'function') return null;
    var wantPrice = (options && typeof options.price === 'number' && isFinite(options.price) && options.price > 0) ? options.price : null;
    if (heroStore) {
      var exist = heroStore.get(canvas);
      if (exist) {
        if (wantPrice != null && wantPrice !== exist.price) {
          exist.price = wantPrice;
          exist.series = heroSeries(wantPrice);
          exist.reveal = exist.series.length;
          exist.p = 1;
          if (exist.anim) { if (exist.raf) caf(exist.raf); exist.raf = 0; exist.anim = null; }
        }
        heroResize(exist);
        return exist.api;
      }
    } else if (canvas.__heroChartState) {
      heroResize(canvas.__heroChartState);
      return canvas.__heroChartState.api;
    }

    var price = wantPrice != null ? wantPrice : HERO_LAST_CLOSE;
    var st = {
      canvas: canvas,
      ctx: canvas.getContext('2d'),
      series: heroSeries(price),
      price: price,
      reveal: 0, p: 0, started: false, reduce: prefersReduced(),
      anim: null, raf: 0, ro: null, destroyed: false, api: null,
      winResize: null
    };
    st.api = {
      canvas: canvas,
      resize: function () { heroResize(st); },
      replay: function () {
        if (st.destroyed) return;
        st.started = false;
        heroResize(st);
      },
      destroy: function () { heroDestroy(st); },
      _state: st
    };
    if (heroStore) heroStore.set(canvas, st);
    else canvas.__heroChartState = st;

    // 尺寸完全交给 CSS（宽 100% / 高 260px），这里只保证它是块级元素、不产生基线空隙
    if (canvas.style.display !== 'block') canvas.style.display = 'block';

    if (typeof root.ResizeObserver !== 'undefined') {
      st.ro = new root.ResizeObserver(function () { heroResize(st); });
      st.ro.observe(canvas);
    }
    st.winResize = function () { heroResize(st); };
    if (typeof root.addEventListener === 'function') root.addEventListener('resize', st.winResize);

    if (IS_BROWSER && root.document.fonts) {
      try {
        if (root.document.fonts.ready && root.document.fonts.ready.then) {
          root.document.fonts.ready.then(function () {
            var cur = heroStore ? heroStore.get(canvas) : canvas.__heroChartState;
            if (cur === st && !st.destroyed) heroDraw(st);
          }, function () {});
        }
      } catch (e) { /* ignore */ }
    }

    heroResize(st);
    return st.api;
  }

  /* ------------------------------ 导出 ------------------------------ */
  root.LifeChart = LifeChart;
  root.HeroChart = { init: heroInit, _series: heroSeries };
})(typeof window !== 'undefined' ? window : globalThis);

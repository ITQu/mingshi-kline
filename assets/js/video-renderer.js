/* 命势 K-LINE · 视频画面渲染器（Canvas 2D · 逻辑 1080 × 1920 竖屏）
   window.MingshiVideoRenderer = { create(canvas, opts) }
   create(canvas, { watermark, reduced, theme }) → { setStory(story, script), duration, drawAt(t), dispose() }
   纯函数式：drawAt(t) 不依赖上一帧，同一 t 永远画出同一帧（随机量来自确定性哈希/LCG）。
   不加载外部资源、不发请求、不读写 localStorage/DOM 状态；字体只用本地族名；ES5。 */
(function (root) {
  'use strict';
  var W = 1080, H = 1920;
  var SERIF = '"Noto Serif SC","Songti SC","STSong","SimSun",serif';
  var SANS = '"Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif';
  var MONO = '"DM Mono","SFMono-Regular",Consolas,monospace';
  var INK = '#f0eadc', INK_DIM = 'rgba(240,234,220,0.68)', INK_SOFT = 'rgba(240,234,220,0.86)', INK_FAINT = 'rgba(240,234,220,0.42)';
  // 三套主题：深色底 + 金 #d3ad6e 系 + 朱红 #e9523f + 绿 #3f8f6b（蜡烛始终红涨绿跌）
  var THEMES = {
    ember: { bg0: '#1c0e0a', bg1: '#070404', glow: '#e9523f', glowA: 0.26, glow2: '#d3ad6e', glow2A: 0.12, grid: '#f0eadc', up: '#e9523f', up2: '#ff7a66', down: '#3f8f6b', down2: '#62c498', ink: '#f0eadc', gold: '#d3ad6e', gold2: '#f1d59d' },
    jade: { bg0: '#0b1e1a', bg1: '#030908', glow: '#3f8f6b', glowA: 0.32, glow2: '#d3ad6e', glow2A: 0.10, grid: '#e9f2ec', up: '#e9523f', up2: '#ff7a66', down: '#3f9e78', down2: '#6fd0a6', ink: '#f0eadc', gold: '#d3ad6e', gold2: '#f1d59d' },
    gold: { bg0: '#1e170a', bg1: '#080603', glow: '#d3ad6e', glowA: 0.24, glow2: '#e9523f', glow2A: 0.10, grid: '#f0eadc', up: '#e9523f', up2: '#ff7a66', down: '#3f8f6b', down2: '#62c498', ink: '#f0eadc', gold: '#d3ad6e', gold2: '#f1d59d' }
  };
  var TYPES = ['hook', 'dawn', 'chart', 'node', 'turn', 'outro', 'brand'];
  var CLOSERS = '，。、；：！？,.!?;:）》」』”’';
  function isObj(v) { return !!v && typeof v === 'object'; }
  function isArr(v) { return Object.prototype.toString.call(v) === '[object Array]'; }
  function txt(v) { return v == null ? '' : String(v); }
  function num(v) { if (v === '' || v == null) return null; var n = Number(v); return isFinite(n) ? n : null; }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function eoc(t) { t = clamp(t, 0, 1); var u = 1 - t; return 1 - u * u * u; }
  function eio(t) { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function hash(n) { var x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  var RGBC = {};
  function rgb(hex) {
    var c = RGBC[hex];
    if (!c) { c = [parseInt(hex.substr(1, 2), 16), parseInt(hex.substr(3, 2), 16), parseInt(hex.substr(5, 2), 16)]; RGBC[hex] = c; }
    return c;
  }
  function rgba(hex, a) { var c = rgb(hex); a = a < 0 ? 0 : (a > 1 ? 1 : a); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
  var A = null;
  function setFont(ctx, weight, size, family) { ctx.font = weight + ' ' + size + 'px ' + family; }
  function rrect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function spacedWidth(ctx, s, sp) {
    s = txt(s); var w = 0, i;
    for (i = 0; i < s.length; i++) w += ctx.measureText(s.charAt(i)).width + (i < s.length - 1 ? sp : 0);
    return w;
  }
  function spacedText(ctx, s, x, y, sp, align) {
    s = txt(s);
    var total = spacedWidth(ctx, s, sp), cx = x, i;
    if (align === 'center') cx = x - total / 2; else if (align === 'right') cx = x - total;
    for (i = 0; i < s.length; i++) { ctx.fillText(s.charAt(i), cx, y); cx += ctx.measureText(s.charAt(i)).width + sp; }
    return total;
  }
  function wrapText(ctx, text, maxW, maxLines) {
    var s = txt(text).replace(/\s+/g, ' ').trim();
    if (!s) return [];
    var lines = [], cur = '', i, ch;
    for (i = 0; i < s.length; i++) {
      ch = s.charAt(i);
      if (cur && ctx.measureText(cur + ch).width > maxW && CLOSERS.indexOf(ch) < 0) {
        if (lines.length + 1 >= maxLines) break;
        lines.push(cur); cur = ch;
      } else cur += ch;
    }
    if (cur) lines.push(cur);
    return lines;
  }
  function fitSize(ctx, text, weight, family, maxW, base, min) {
    setFont(ctx, weight, base, family);
    var w = ctx.measureText(txt(text)).width;
    if (w <= maxW) return base;
    var size = Math.max(min, Math.floor(base * maxW / w) - 2);
    setFont(ctx, weight, size, family);
    var guard = 0;
    while (size > min && ctx.measureText(txt(text)).width > maxW && guard < 60) { size -= 2; guard++; setFont(ctx, weight, size, family); }
    return size;
  }
  function fitBlockBalanced(ctx, text, weight, family, maxW, sizes, maxLines, minSize) {
    var fallback = null, i;
    for (i = 0; i < sizes.length; i++) {
      setFont(ctx, weight, sizes[i], family);
      var lines = wrapText(ctx, text, maxW, 99);
      if (lines.length > maxLines) continue;
      if (!fallback) fallback = { size: sizes[i], lines: lines };
      var last = lines[lines.length - 1] || '';
      var prev = lines.length > 1 ? (lines[lines.length - 2] || '') : '';
      if (minSize && sizes[i] < minSize) continue;
      if (lines.length === 1 || last.length >= 5 || prev.length <= last.length + 1) return { size: sizes[i], lines: lines };
    }
    if (fallback) return fallback;
    setFont(ctx, weight, sizes[sizes.length - 1], family);
    return { size: sizes[sizes.length - 1], lines: wrapText(ctx, text, maxW, maxLines) };
  }
  function buildBg(pal, reduced) {
    var c = root.document.createElement('canvas'); c.width = W; c.height = H;
    var g = c.getContext('2d'), i;
    var lg = g.createLinearGradient(0, 0, W * 0.35, H);
    lg.addColorStop(0, pal.bg0); lg.addColorStop(1, pal.bg1);
    g.fillStyle = lg; g.fillRect(0, 0, W, H);
    var rg = g.createRadialGradient(880, 100, 10, 880, 100, 1000);
    rg.addColorStop(0, rgba(pal.glow, pal.glowA)); rg.addColorStop(0.5, rgba(pal.glow, pal.glowA * 0.34)); rg.addColorStop(1, rgba(pal.glow, 0));
    g.fillStyle = rg; g.fillRect(0, 0, W, H);
    var rg2 = g.createRadialGradient(120, 1720, 10, 120, 1720, 900);
    rg2.addColorStop(0, rgba(pal.glow2, pal.glow2A)); rg2.addColorStop(1, rgba(pal.glow2, 0));
    g.fillStyle = rg2; g.fillRect(0, 0, W, H);
    g.strokeStyle = rgba(pal.grid, 0.032); g.lineWidth = 1;
    g.beginPath();
    for (i = 36; i < W; i += 56) { g.moveTo(i + 0.5, 0); g.lineTo(i + 0.5, H); }
    for (i = 36; i < H; i += 56) { g.moveTo(0, i + 0.5); g.lineTo(W, i + 0.5); }
    g.stroke();
    // 颗粒（确定性 LCG 噪声瓦片，reduced 时省略）
    if (!reduced) {
      var TS = 128, t = root.document.createElement('canvas'); t.width = TS; t.height = TS;
      var tg = t.getContext('2d');
      if (tg && tg.createImageData && tg.putImageData) {
        var id = tg.createImageData(TS, TS), d = id.data, seed = 20270101;
        for (i = 0; i < d.length; i += 4) {
          seed = (seed * 1103515245 + 12345) & 0x7fffffff;
          var r = seed / 0x80000000;
          d[i] = 255; d[i + 1] = 238; d[i + 2] = 214; d[i + 3] = r < 0.58 ? 0 : Math.floor((r - 0.58) * 56);
        }
        tg.putImageData(id, 0, 0);
        try { var pat = g.createPattern(t, 'repeat'); if (pat) { g.fillStyle = pat; g.fillRect(0, 0, W, H); } } catch (e) { /* noop */ }
      }
    }
    var vg = g.createRadialGradient(540, 930, 420, 540, 930, 1330);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(0.7, 'rgba(0,0,0,0.26)'); vg.addColorStop(1, 'rgba(0,0,0,0.72)');
    g.fillStyle = vg; g.fillRect(0, 0, W, H);
    var t2 = g.createLinearGradient(0, 0, 0, 230); t2.addColorStop(0, 'rgba(0,0,0,0.34)'); t2.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = t2; g.fillRect(0, 0, W, 230);
    var b2 = g.createLinearGradient(0, H - 280, 0, H); b2.addColorStop(0, 'rgba(0,0,0,0)'); b2.addColorStop(1, 'rgba(0,0,0,0.46)');
    g.fillStyle = b2; g.fillRect(0, H - 280, W, 280);
    return c;
  }
  function buildGlow() {
    var S = 640, c = root.document.createElement('canvas'); c.width = S; c.height = S;
    var g = c.getContext('2d');
    var rg = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    rg.addColorStop(0, 'rgba(255,233,192,0.55)'); rg.addColorStop(0.3, 'rgba(228,188,126,0.26)');
    rg.addColorStop(0.65, 'rgba(211,173,110,0.08)'); rg.addColorStop(1, 'rgba(211,173,110,0)');
    g.fillStyle = rg; g.fillRect(0, 0, S, S);
    return c;
  }
  function drawGlow(ctx, glow, cx, cy, scale, alpha) {
    alpha = clamp(alpha, 0, 1); if (alpha <= 0.001) return;
    var size = 640 * scale;
    ctx.save(); ctx.globalAlpha = alpha;
    ctx.drawImage(glow, cx - size / 2, cy - size / 2, size, size);
    ctx.restore();
  }
  function buildModel(story) {
    var s = isObj(story) ? story : {};
    var m = {
      kind: s.kind === 'user' ? 'user' : 'figure',
      name: txt(s.name).trim() || '无名氏',
      title: txt(s.title).trim(), era: txt(s.era).trim(),
      hook: txt(s.hook).trim(), turn: txt(s.turn).trim(), outro: txt(s.outro).trim(),
      source: txt(s.source).trim(),
      years: { start: null, end: null }, nodes: [], candles: [], min: 0, max: 1, hasYear: false
    };
    var ys = isObj(s.years) ? s.years : {};
    m.years.start = num(ys.start); m.years.end = num(ys.end);
    var raw = isArr(s.nodes) ? s.nodes : [], i, n, o;
    for (i = 0; i < raw.length && i < 14; i++) {
      o = raw[i]; if (!isObj(o)) continue;
      m.nodes.push({
        year: num(o.year), age: num(o.age), score: num(o.score), label: txt(o.label).trim(),
        text: txt(o.text).trim(), tag: txt(o.tag).trim()
      });
    }
    n = m.nodes.length;
    var price = 100, mn = 1e9, mx = -1e9;
    for (i = 0; i < n; i++) {
      var nd = m.nodes[i], sc = clamp(nd.score == null ? 0 : nd.score, -2, 2);
      var open = price, close = open;
      if (sc > 0.02) close = open + Math.max(10, sc * 28);
      else if (sc < -0.02) close = open - Math.max(10, -sc * 28);
      var hi = Math.max(open, close) + 9 + 20 * hash(i * 7.3 + 1.1);
      var lo = Math.min(open, close) - 9 - 20 * hash(i * 3.7 + 5.3);
      price = close;
      var yr = nd.year;
      if (yr == null && m.years.start != null && m.years.end != null && n > 1) yr = Math.round(lerp(m.years.start, m.years.end, i / (n - 1)));
      if (yr != null) m.hasYear = true;
      var age = nd.age;
      if (age == null && yr != null && m.years.start != null) age = yr - m.years.start + 1;
      m.candles.push({ year: yr, age: age, score: sc, open: open, close: close, high: hi, low: lo, up: close >= open, label: nd.label, text: nd.text, idx: i });
      if (hi > mx) mx = hi; if (lo < mn) mn = lo;
    }
    if (n === 0) { mn = 0; mx = 1; }
    var pad = (mx - mn) * 0.08 || 1; m.min = mn - pad; m.max = mx + pad;
    return m;
  }
  function fallbackScenes(m) {
    var cds = m.candles, n = cds.length, arr = [], i, order = [], k;
    arr.push({ type: 'hook', dur: 3, lines: [m.hook || ('如果把' + m.name + '的一生画成 K 线')] });
    arr.push({ type: 'dawn', dur: 3, lines: [] });
    arr.push({ type: 'chart', dur: 5.5, lines: [] });
    for (i = 0; i < n; i++) order.push(i);
    order.sort(function (a, b) { var d = Math.abs(cds[b].score) - Math.abs(cds[a].score); return d !== 0 ? d : a - b; });
    var pick = order.slice(0, Math.min(3, n)).sort(function (a, b) { return a - b; });
    for (k = 0; k < pick.length; k++) arr.push({ type: 'node', dur: 3, focus: pick[k], lines: [] });
    arr.push({ type: 'turn', dur: 2.8, lines: [m.turn || '然后，命运砸出了一根下影线'], accent: 'down' });
    arr.push({ type: 'outro', dur: 3.2, lines: [m.outro || '人生是长线，别在最低点清仓'] });
    arr.push({ type: 'brand', dur: 2.8, lines: [] });
    return arr;
  }
  function normScript(script, model) {
    var src = isObj(script) && isArr(script.scenes) && script.scenes.length ? script.scenes : fallbackScenes(model);
    var out = [], t = 0, i, j;
    for (i = 0; i < src.length; i++) {
      var raw = src[i]; if (!isObj(raw)) continue;
      var type = txt(raw.type).toLowerCase();
      if (TYPES.indexOf(type) < 0) type = 'outro';
      var dur = clamp(num(raw.dur) == null ? 3 : num(raw.dur), 0.6, 40);
      var lines = [];
      if (isArr(raw.lines)) { for (j = 0; j < raw.lines.length; j++) { var ln = txt(raw.lines[j]).replace(/\s+/g, ' ').trim(); if (ln) lines.push(ln); } }
      var fo = num(raw.focus);
      out.push({
        type: type, dur: dur, start: t, lines: lines,
        focus: fo == null ? null : Math.round(fo),
        accent: raw.accent === 'down' ? 'down' : (raw.accent === 'up' ? 'up' : ''),
        title: txt(raw.title).trim(), source: txt(raw.source).trim()
      });
      t += dur;
      if (out.length >= 24) break;
    }
    if (!out.length) { out.push({ type: 'brand', dur: 2, start: 0, lines: [], focus: null, accent: '', title: '' }); t = 2; }
    return { scenes: out, total: t };
  }
  function brandRow(ctx, rightText) {
    ctx.save();
    ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
    ctx.fillStyle = A.gold2; setFont(ctx, 700, 30, SERIF);
    ctx.fillText('命势', 64, 120);
    var w = ctx.measureText('命势').width;
    ctx.fillStyle = A.gold; setFont(ctx, 700, 26, MONO);
    spacedText(ctx, 'K-LINE', 64 + w + 10, 119, 2, 'left');
    if (rightText) { ctx.textAlign = 'right'; ctx.fillStyle = INK_FAINT; setFont(ctx, 500, 28, SERIF); ctx.fillText(rightText, 1016, 119); }
    ctx.restore();
  }
  function drawEmbers(ctx, lt, count, alphaScale) {
    ctx.save();
    for (var i = 0; i < count; i++) {
      var sx = hash(i * 11.3 + 0.7) * W;
      var speed = 60 + hash(i * 5.1 + 2.3) * 90;
      var span = H + 240;
      var y = H + 120 - (((lt * speed + hash(i * 3.7 + 1.9) * span) % span) + span) % span;
      var x = sx + Math.sin(lt * (0.6 + hash(i + 9) * 0.9) + i * 1.7) * 46;
      var r = 3 + hash(i * 7.7) * 5;
      var a = (0.16 + hash(i * 2.2) * 0.3) * alphaScale * (0.62 + 0.38 * Math.sin(lt * 2 + i));
      if (a <= 0.01) continue;
      ctx.fillStyle = rgba(i % 3 === 0 ? A.up : A.gold2, a);
      ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill();
    }
    ctx.restore();
  }
  function drawRiseLines(ctx, lines, o) {
    if (!lines || !lines.length) return;
    var total = 0, i, j, chs = [];
    for (i = 0; i < lines.length; i++) { chs.push(lines[i].split('')); total += chs[i].length; }
    var k = 0;
    ctx.save();
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    setFont(ctx, o.weight, o.size, o.family);
    for (i = 0; i < chs.length; i++) {
      var arr = chs[i], w = 0, ws = [];
      for (j = 0; j < arr.length; j++) { var cw = ctx.measureText(arr[j]).width; ws.push(cw); w += cw; }
      var x = o.align === 'center' ? o.x - w / 2 : o.x;
      var by = o.baselines[i];
      var fill = o.col || INK;
      if (o.colors && o.colors[i]) fill = o.colors[i];
      if (o.grad && o.grad.line === i) {
        var gr = ctx.createLinearGradient(x, 0, x + w, 0);
        gr.addColorStop(0, o.grad.c0); gr.addColorStop(1, o.grad.c1); fill = gr;
      }
      ctx.fillStyle = fill;
      for (j = 0; j < arr.length; j++) {
        var t0 = o.delay0 + o.span * (k / Math.max(1, total));
        var p = eoc(clamp((o.lt - t0) / o.cdur, 0, 1));
        if (p > 0) { ctx.globalAlpha = p; ctx.fillText(arr[j], x, by + Math.round((1 - p) * o.rise)); }
        x += ws[j]; k++;
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }
  // 兼容两种 script 约定：主文案可能在 lines（旧）或在 title（新）；较长者为主文案，另一条作辅文
  var GENERIC = { '转折': 1, '转折句': 1, '尾声': 1, '金句': 1, '收尾': 1, 'hook': 1, 'turn': 1, 'outro': 1, 'brand': 1 };
  function pickCopy(sc, fallback, name) {
    var t = txt(sc.title).trim(), lines = sc.lines;
    var joined = lines.length > 1 ? lines.join('，') : (lines[0] || '');
    var flat = lines.join(''), main = '', sub = '';
    function meta(x) { return (name && x.indexOf(name) === 0) || (x.indexOf('·') >= 0 && /\d{3,4}/.test(x)); }
    if (t && flat) {
      if (GENERIC[t]) { main = joined; }
      else if (meta(flat) && !meta(t)) { main = t; sub = joined; }
      else if (meta(t) && !meta(flat)) { main = joined; sub = t; }
      else if (t.length >= flat.length) { main = t; sub = joined; }
      else { main = joined; sub = t; }
    } else if (t && !GENERIC[t]) main = t;
    else if (flat) main = joined;
    if (!main) main = fallback || '';
    return { main: main, sub: sub };
  }
  function drawHook(ctx, sc, lt, st) {
    var m = st.model, dur = sc.dur;
    var cp = pickCopy(sc, m.hook || ('如果' + m.name + '的一生是一根 K 线'), m.name);
    var text = cp.main;
    var eyebrow = cp.sub || ('人生 K 线 · ' + m.name);
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    setFont(ctx, 900, 780, SERIF); ctx.fillStyle = rgba(A.gold, 0.05);
    ctx.fillText(m.name.charAt(0) || '命', 560, 900);
    ctx.restore();
    if (!st.reduced) {
      var sp = clamp(lt / Math.max(0.5, dur * 0.86), 0, 1);
      var sy = -160 + sp * (H + 320);
      var g = ctx.createLinearGradient(0, sy - 200, 0, sy);
      g.addColorStop(0, rgba(A.gold, 0)); g.addColorStop(1, rgba(A.gold, 0.075));
      ctx.fillStyle = g; ctx.fillRect(0, sy - 200, W, 200);
      ctx.fillStyle = rgba(A.gold2, 0.32 * (1 - sp * 0.55)); ctx.fillRect(0, Math.round(sy) - 1, W, 3);
    }
    if (!st.reduced) drawEmbers(ctx, lt, 16, 0.6);
    var ea = eoc(clamp((lt - 0.04) / 0.4, 0, 1));
    ctx.save();
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    setFont(ctx, 500, 38, SANS);
    var ew0 = spacedWidth(ctx, eyebrow, 6), efs = ew0 > 780 ? Math.max(24, Math.floor(38 * 780 / ew0)) : 38;
    setFont(ctx, 500, efs, SANS);
    var ew = spacedWidth(ctx, eyebrow, 6);
    ctx.fillStyle = rgba(A.gold, 0.94 * ea);
    spacedText(ctx, eyebrow, 540, 500, 6, 'center');
    ctx.fillStyle = rgba(A.gold, 0.5 * ea);
    ctx.fillRect(540 - ew / 2 - 24 - 84 * ea, 487, 84 * ea, 2);
    ctx.fillRect(540 + ew / 2 + 24, 487, 84 * ea, 2);
    ctx.restore();
    var lay = st.getLay(sc, 'hook', function () {
      var b = fitBlockBalanced(ctx, text, 900, SERIF, 904, [134, 128, 122, 116, 110, 104, 98, 92, 86, 80], 3, 96);
      var lh = Math.round(b.size * 1.34), n = b.lines.length, i;
      var first = 868 - (n - 1) * lh / 2;
      var minFirst = 598 + Math.round(b.size * 0.92);
      if (first < minFirst) first = minFirst;
      var base = [];
      for (i = 0; i < n; i++) base.push(Math.round(first + i * lh));
      return { size: b.size, lines: b.lines, base: base, lh: lh };
    });
    var colors = [], i;
    for (i = 0; i < lay.lines.length; i++) colors.push(i === lay.lines.length - 1 && lay.lines.length > 1 ? A.gold2 : INK);
    drawRiseLines(ctx, lay.lines, { size: lay.size, weight: 900, family: SERIF, align: 'center', x: 540, baselines: lay.base, colors: colors, lt: lt, delay0: 0.06, span: 0.24, cdur: 0.2, rise: 44 });
  }
  function drawDawn(ctx, sc, lt, st) {
    var m = st.model;
    brandRow(ctx, null);
    var e = eoc(clamp(lt / 0.45, 0, 1));
    ctx.save();
    var lg = ctx.createLinearGradient(0, 320, 0, 1400);
    lg.addColorStop(0, rgba(A.gold, 0)); lg.addColorStop(0.2, rgba(A.gold, 0.34 * e)); lg.addColorStop(0.8, rgba(A.gold, 0.34 * e)); lg.addColorStop(1, rgba(A.gold, 0));
    ctx.fillStyle = lg; ctx.fillRect(84, 320, 2, 1080); ctx.fillRect(994, 320, 2, 1080);
    ctx.restore();
    var eyebrow = m.kind === 'user' ? (m.title || '我 的 人 生 K 线') : (m.era && m.title ? m.era + ' · ' + m.title : (m.title || m.era || '人 物'));
    ctx.save();
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    setFont(ctx, 500, 54, SERIF); ctx.fillStyle = rgba(A.gold, 0.96 * e);
    var ew = spacedWidth(ctx, eyebrow, 14);
    spacedText(ctx, eyebrow, 540, 524, 14, 'center');
    ctx.fillStyle = rgba(A.gold, 0.55 * e);
    ctx.fillRect(540 - Math.min(250, ew / 2 + 80) * e, 566, Math.min(250, ew / 2 + 80) * 2 * e, 2);
    ctx.restore();
    var hasY = m.years.start != null && m.years.end != null;
    var lay = st.getLay(sc, 'dawn', function () {
      var size = fitSize(ctx, m.name, 900, SERIF, 920, 300, 140);
      setFont(ctx, 500, 56, SERIF);
      var bits = [], i;
      for (i = 0; i < sc.lines.length; i++) {
        var ln = sc.lines[i];
        if (ln.indexOf(m.name) === 0) continue;
        if (hasY && ln.indexOf('年人生') >= 0) continue;
        if (ln.indexOf('开盘') >= 0) continue;
        if (/^\d{3,4}\s*年/.test(ln)) continue;
        bits.push(ln);
      }
      var posText = bits.join(' · ');
      var plines = posText ? wrapText(ctx, posText, 860, 2) : [];
      var cap = (!plines.length && sc.title && !/^认识/.test(sc.title)) ? sc.title : '';
      return { size: size, plines: plines, caption: cap };
    });
    drawRiseLines(ctx, [m.name], { size: lay.size, weight: 900, family: SERIF, align: 'center', x: 540, baselines: [866], col: INK, lt: lt, delay0: 0.06, span: 0.2, cdur: 0.34, rise: 78 });
    var rw = 520 * eoc(clamp((lt - 0.12) / 0.5, 0, 1));
    ctx.fillStyle = rgba(A.gold, 0.5); ctx.fillRect(540 - rw / 2, 946, rw, 2);
    var ys = m.years.start, ye = m.years.end;
    if (ys != null || ye != null) {
      var ra = eoc(clamp((lt - 0.18) / 0.4, 0, 1));
      var roll = eio(clamp((lt - 0.22) / 0.95, 0, 1));
      var s1 = ys != null ? String(Math.round(ys)) : '—';
      var s2 = ye != null ? String(Math.round(lerp(ys != null ? ys : ye, ye, roll))) : '—';
      var rangeStr = s1 + ' — ' + s2;
      ctx.save();
      setFont(ctx, 700, 80, MONO); var wr = ctx.measureText(rangeStr).width;
      setFont(ctx, 500, 44, SERIF); var wp = ctx.measureText('公元').width, ws = ctx.measureText('年').width;
      var gap = 20, x0 = 540 - (wp + gap + wr + gap + ws) / 2, yb = 1056;
      ctx.globalAlpha = ra;
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = rgba(A.gold, 0.92); setFont(ctx, 500, 44, SERIF); ctx.fillText('公元', x0, yb - 6);
      ctx.fillStyle = INK; setFont(ctx, 700, 80, MONO); ctx.fillText(rangeStr, x0 + wp + gap, yb);
      ctx.fillStyle = rgba(A.gold, 0.92); setFont(ctx, 500, 44, SERIF); ctx.fillText('年', x0 + wp + gap + wr + gap, yb - 6);
      ctx.restore();
    }
    if (lay.plines.length) {
      drawRiseLines(ctx, lay.plines, { size: 56, weight: 500, family: SERIF, align: 'center', x: 540, baselines: [1196, 1270], col: 'rgba(240,234,220,0.78)', lt: lt, delay0: 0.5, span: 0.3, cdur: 0.36, rise: 26 });
    } else if (lay.caption) {
      var ca2 = eoc(clamp((lt - 0.5) / 0.4, 0, 1));
      ctx.save();
      ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      setFont(ctx, 500, fitSize(ctx, lay.caption, 500, SERIF, 880, 52, 36), SERIF);
      ctx.fillStyle = 'rgba(240,234,220,' + (0.72 * ca2) + ')';
      ctx.fillText(lay.caption, 540, 1206 + (1 - ca2) * 18);
      ctx.restore();
    }
  }
  function paintCandle(ctx, x, yO, yC, yH, yL, bw, ww, up, hl) {
    var base = up ? A.up : A.down;
    var bx = Math.round(x - bw / 2), bwi = Math.max(4, Math.round(bw));
    var wTop = Math.min(yH, yL), wH = Math.max(3, Math.abs(yL - yH));
    ctx.fillStyle = base;
    ctx.fillRect(Math.round(x - ww / 2), Math.round(wTop), Math.max(2, Math.round(ww)), Math.round(wH));
    var bTop = Math.min(yO, yC), bBot = Math.max(yO, yC), bH = bBot - bTop;
    if (bH < 6) { bTop = (yO + yC) / 2 - 3; bH = 6; }
    ctx.fillStyle = base;
    rrect(ctx, bx, bTop, bwi, bH, Math.min(6, bwi * 0.16)); ctx.fill();
    ctx.fillStyle = up ? 'rgba(255,170,150,0.30)' : 'rgba(170,240,210,0.22)';
    ctx.fillRect(bx + 2, bTop + 1, Math.max(2, bwi - 4), Math.max(2, Math.min(bH * 0.24, 12)));
    if (hl && hl > 0.01) {
      ctx.fillStyle = rgba(up ? A.up2 : A.down2, 0.92 * hl);
      ctx.beginPath(); ctx.arc(x, yC, Math.max(4, bw * 0.16), 0, 6.2832); ctx.fill();
      ctx.fillStyle = rgba(up ? A.up2 : A.down2, 0.22 * hl);
      ctx.beginPath(); ctx.arc(x, yC, Math.max(10, bw * 0.46), 0, 6.2832); ctx.fill();
    }
  }
  var CH = { x0: 80, x1: 1000, yT: 478, yB: 1168 };
  function chartGeom(m) {
    var n = m.candles.length, w = CH.x1 - CH.x0, slot = w / Math.max(1, n);
    return { n: n, slot: slot, bw: Math.min(48, slot * 0.52), ww: 5 };
  }
  function chartSub(m) {
    var bits = [];
    if (m.kind === 'figure') { if (m.title) bits.push(m.title); if (m.era) bits.push(m.era); }
    if (m.years.start != null && m.years.end != null) bits.push(m.years.start + ' — ' + m.years.end);
    if (m.candles.length) bits.push(m.candles.length + ' 个节点');
    return bits.join(' · ');
  }
  function drawChart(ctx, sc, lt, st) {
    var m = st.model, dur = sc.dur, cds = m.candles, n = cds.length, i;
    brandRow(ctx, '人 生 K 线');
    var e = eoc(clamp((lt - 0.02) / 0.32, 0, 1));
    // 标题：script.title 含「K线」→ 统一成「人物 · 一生 K 线」，其余信息（年份等）挪到副题；无 title 用默认
    var rawT = sc.title || '', hasK = /K\s*线/i.test(rawT);
    var title = hasK ? (m.name + ' · 一生 K 线') : (rawT ? (rawT.indexOf(m.name) >= 0 ? rawT : m.name + ' · ' + rawT) : (m.name + ' · 人生 K 线'));
    var ts = fitSize(ctx, title, 900, SERIF, 940, 96, 54);
    var subParts = [], rest = '';
    if (hasK) { rest = rawT.replace(/^.*?K\s*线\s*[·:：\-—]?\s*/i, '').trim(); if (rest) subParts.push(rest); }
    for (i = 0; i < sc.lines.length; i++) subParts.push(sc.lines[i]);
    var subT = subParts.length ? subParts.join(' · ') : chartSub(m);
    ctx.save();
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    setFont(ctx, 900, ts, SERIF); ctx.fillStyle = INK; ctx.globalAlpha = e;
    ctx.fillText(title, 72, 326 + (1 - e) * 22);
    ctx.globalAlpha = e * 0.68;
    setFont(ctx, 500, fitSize(ctx, subT, 500, SERIF, 936, 44, 30), SERIF); ctx.fillStyle = INK;
    ctx.fillText(subT, 72, 392 + (1 - e) * 18);
    ctx.restore();
    ctx.save();
    rrect(ctx, 52, 434, 976, 836, 24);
    ctx.fillStyle = 'rgba(255,255,255,0.028)'; ctx.fill();
    ctx.strokeStyle = rgba(A.gold, 0.16); ctx.lineWidth = 2; ctx.stroke();
    ctx.restore();
    if (!n) {
      ctx.save(); ctx.textAlign = 'center'; setFont(ctx, 500, 46, SERIF); ctx.fillStyle = INK_FAINT;
      ctx.fillText('暂无节点数据', 540, 880); ctx.restore();
      return;
    }
    var g = chartGeom(m), span = m.max - m.min;
    function yOf(v) { return CH.yB - (v - m.min) / span * (CH.yB - CH.yT); }
    ctx.save();
    ctx.fillStyle = 'rgba(240,234,220,0.062)';
    for (i = 0; i <= 4; i++) ctx.fillRect(CH.x0, Math.round(CH.yT + (CH.yB - CH.yT) * i / 4), CH.x1 - CH.x0, 1);
    ctx.restore();
    // 生长时间表
    var gs = 0.34, ge = Math.max(gs + 1.0, dur * 0.66), gd = (ge - gs) * 0.3;
    var stepG = n > 1 ? (ge - gs - gd) / (n - 1) : 0;
    var frontier = -1, frProg = 0;
    var maPts = [];
    for (i = 0; i < n; i++) {
      var c = cds[i], t0 = gs + i * stepG;
      var raw = clamp((lt - t0) / gd, 0, 1);
      if (raw <= 0) continue;
      var p = eoc(raw);
      frontier = i; frProg = p;
      var x = CH.x0 + g.slot * (i + 0.5);
      var curC = lerp(c.open, c.close, p);
      var curHi = Math.max(c.open, curC) + (c.high - Math.max(c.open, c.close)) * p;
      var curLo = Math.min(c.open, curC) - (Math.min(c.open, c.close) - c.low) * p;
      var yO = yOf(c.open), yC = yOf(curC), yH = yOf(curHi), yL = yOf(curLo);
      var hl = raw < 1 ? Math.sin(raw * 3.1416) : 0;
      paintCandle(ctx, x, yO, yC, yH, yL, g.bw, g.ww, c.up, hl);
      maPts.push([x, yC]);
      var ya = clamp(raw * 3, 0, 1);
      var lab = c.year != null ? String(c.year) : '';
      if (lab) {
        ctx.save();
        ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
        setFont(ctx, 500, 30, MONO);
        ctx.fillStyle = raw < 1 ? rgba(A.gold2, 0.95 * ya) : 'rgba(240,234,220,0.48)';
        ctx.fillText(lab, x, 1246);
        ctx.restore();
      }
    }
    if (maPts.length >= 2) {
      ctx.save();
      ctx.strokeStyle = rgba(A.gold, 0.82); ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.beginPath();
      for (i = 0; i < maPts.length; i++) { if (i === 0) ctx.moveTo(maPts[i][0], maPts[i][1]); else ctx.lineTo(maPts[i][0], maPts[i][1]); }
      ctx.stroke();
      ctx.restore();
    }
    if (sc.focus != null && sc.focus >= 0 && sc.focus < n && frontier >= sc.focus) {
      var cf = cds[sc.focus], xf = CH.x0 + g.slot * (sc.focus + 0.5);
      var yyO = yOf(cf.open), yyC = yOf(cf.close);
      var rr = Math.max(g.bw, Math.abs(yyO - yyC) / 2) + 34 + (st.reduced ? 0 : 5 * Math.sin(lt * 3.4));
      ctx.save();
      ctx.strokeStyle = rgba(A.gold2, 0.9); ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(xf, (yyO + yyC) / 2, rr, 0, 6.2832); ctx.stroke();
      ctx.strokeStyle = rgba(A.gold2, 0.2); ctx.lineWidth = 16;
      ctx.beginPath(); ctx.arc(xf, (yyO + yyC) / 2, rr, 0, 6.2832); ctx.stroke();
      ctx.restore();
    }
    var ly2 = 1318;
    ctx.save();
    setFont(ctx, 400, 36, SANS);
    var t1 = '涨', t2 = '跌', t3 = ' · 势能艺术化评分';
    var w1 = ctx.measureText(t1).width, w2 = ctx.measureText(t2).width, w3 = ctx.measureText(t3).width;
    var box = 18, gap = 12, gap2 = 34;
    var totalW = box + gap + w1 + gap2 + box + gap + w2 + w3;
    var sx = 540 - totalW / 2;
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = A.up; ctx.fillRect(sx, ly2 - 24, box, box);
    ctx.fillStyle = 'rgba(240,234,220,0.62)'; ctx.fillText(t1, sx + box + gap, ly2);
    var sx2 = sx + box + gap + w1 + gap2;
    ctx.fillStyle = A.down; ctx.fillRect(sx2, ly2 - 24, box, box);
    ctx.fillStyle = 'rgba(240,234,220,0.62)'; ctx.fillText(t2, sx2 + box + gap, ly2);
    ctx.fillStyle = 'rgba(240,234,220,0.46)'; ctx.fillText(t3, sx2 + box + gap + w2, ly2);
    ctx.restore();
    var fa = eoc(clamp((lt - gs) / 0.3, 0, 1));
    ctx.save();
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    if (frontier >= 0 && m.hasYear) {
      var fc = cds[frontier], prevY = frontier > 0 && cds[frontier - 1].year != null ? cds[frontier - 1].year : (fc.year != null ? fc.year : 0);
      var curY = fc.year != null ? fc.year : prevY;
      var val = Math.round(lerp(prevY, curY, frProg));
      var numStr = String(val);
      setFont(ctx, 700, 86, MONO); var wn = ctx.measureText(numStr).width;
      setFont(ctx, 500, 46, SERIF); var wp2 = ctx.measureText('公元').width, ws2 = ctx.measureText('年').width;
      var gp = 18, tot = wp2 + gp + wn + gp + ws2, x0 = 540 - tot / 2, yb = 1392;
      ctx.globalAlpha = fa;
      setFont(ctx, 500, 46, SERIF); ctx.fillStyle = rgba(A.gold, 0.9); ctx.fillText('公元', x0, yb - 8);
      setFont(ctx, 700, 86, MONO); ctx.fillStyle = A.gold2; ctx.fillText(numStr, x0 + wp2 + gp, yb);
      setFont(ctx, 500, 46, SERIF); ctx.fillStyle = rgba(A.gold, 0.9); ctx.fillText('年', x0 + wp2 + gp + wn + gp, yb - 8);
    } else if (frontier >= 0) {
      var ns = pad2(frontier + 1) + ' / ' + pad2(n);
      setFont(ctx, 700, 72, MONO); ctx.fillStyle = A.gold2; ctx.globalAlpha = fa; ctx.textAlign = 'center';
      ctx.fillText(ns, 540, 1388);
    }
    ctx.restore();
  }
  function drawNode(ctx, sc, lt, st) {
    var m = st.model, cds = m.candles, n = cds.length, i;
    var fi = sc.focus == null ? 0 : Math.round(sc.focus);
    fi = clamp(fi, 0, Math.max(0, n - 1));
    brandRow(ctx, n ? '节 点 ' + pad2(fi + 1) + ' / ' + pad2(n) : '');
    if (!n) {
      ctx.save(); ctx.textAlign = 'center'; setFont(ctx, 500, 46, SERIF); ctx.fillStyle = INK_FAINT;
      ctx.fillText('暂无节点数据', 540, 880); ctx.restore();
      return;
    }
    var c = cds[fi];
    var e = eoc(clamp(lt / 0.42, 0, 1));
    var PX0 = 56, PY0 = 250, PW0 = 968, PH0 = 398;
    var g = chartGeom(m), span = m.max - m.min;
    var mT = 288, mB = 606;
    function myOf(v) { return mB - (v - m.min) / span * (mB - mT); }
    var xf = CH.x0 + g.slot * (fi + 0.5), yO = myOf(c.open), yC = myOf(c.close), yMid = (mT + mB) / 2;
    var z = 1 + 0.085 * eoc(clamp(lt / Math.max(0.6, sc.dur * 0.5), 0, 1));
    ctx.save();
    rrect(ctx, PX0, PY0, PW0, PH0, 24);
    ctx.fillStyle = 'rgba(255,255,255,0.026)'; ctx.fill();
    ctx.strokeStyle = rgba(A.gold, 0.15); ctx.lineWidth = 2; ctx.stroke();
    ctx.save();
    rrect(ctx, PX0 + 2, PY0 + 2, PW0 - 4, PH0 - 4, 22);
    ctx.clip();
    ctx.translate(xf, yMid); ctx.scale(z, z); ctx.translate(-xf, -yMid);
    var sg = ctx.createLinearGradient(xf - g.slot * 0.9, 0, xf + g.slot * 0.9, 0);
    sg.addColorStop(0, rgba(A.gold, 0)); sg.addColorStop(0.5, rgba(A.gold, 0.15 * e)); sg.addColorStop(1, rgba(A.gold, 0));
    ctx.fillStyle = sg; ctx.fillRect(xf - g.slot * 0.9, mT - 36, g.slot * 1.8, mB - mT + 72);
    ctx.save();
    ctx.globalAlpha = 0.24;
    for (i = 0; i < n; i++) {
      if (i === fi) continue;
      var ci = cds[i], xi = CH.x0 + g.slot * (i + 0.5);
      paintCandle(ctx, xi, myOf(ci.open), myOf(ci.close), myOf(ci.high), myOf(ci.low), g.bw, g.ww, ci.up, 0);
    }
    ctx.restore();
    paintCandle(ctx, xf, yO, yC, myOf(c.high), myOf(c.low), g.bw, g.ww, c.up, 0);
    ctx.save();
    ctx.strokeStyle = rgba(A.gold2, 0.5 * e); ctx.lineWidth = 2;
    ctx.setLineDash([8, 10]);
    ctx.beginPath(); ctx.moveTo(PX0, Math.round(yC) + 0.5); ctx.lineTo(PX0 + PW0, Math.round(yC) + 0.5); ctx.stroke();
    ctx.restore();
    var rr = Math.max(g.bw, Math.abs(yO - yC) / 2) + 40;
    var pulse = st.reduced ? 0 : 4 * Math.sin(lt * 3.4);
    var r1 = rr * (0.68 + 0.32 * e) + pulse;
    ctx.strokeStyle = rgba(A.gold2, 0.22 * e); ctx.lineWidth = 16;
    ctx.beginPath(); ctx.arc(xf, (yO + yC) / 2, r1, 0, 6.2832); ctx.stroke();
    ctx.strokeStyle = rgba(A.gold2, 0.92 * e); ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(xf, (yO + yC) / 2, r1, 0, 6.2832); ctx.stroke();
    ctx.restore();
    ctx.restore();
    var PX = 72, PY = 672, PW = 300, PH = 488;
    ctx.save();
    rrect(ctx, PX, PY, PW, PH, 24);
    ctx.fillStyle = 'rgba(255,255,255,0.035)'; ctx.fill();
    ctx.strokeStyle = rgba(A.gold, 0.32 * e); ctx.lineWidth = 2; ctx.stroke();
    ctx.restore();
    var cx = PX + PW / 2, iT = PY + 74, iB = PY + PH - 58;
    var lo = c.low, hi = c.high, pd = (hi - lo) * 0.14 || 1; lo -= pd; hi += pd;
    function ly(v) { return iB - (v - lo) / (hi - lo) * (iB - iT); }
    var gp = eoc(clamp(lt / 0.5, 0, 1));
    var yOp = ly(c.open), curC = lerp(c.open, c.close, gp), yCl = ly(curC);
    var curHi = Math.max(c.open, curC) + (c.high - Math.max(c.open, c.close)) * gp;
    var curLo = Math.min(c.open, curC) - (Math.min(c.open, c.close) - c.low) * gp;
    var bwB = 112, wwB = 10;
    drawGlow(ctx, st.glow, cx, (iT + iB) / 2, 0.95, 0.22 * gp * (st.reduced ? 1 : 0.85 + 0.15 * Math.sin(lt * 2.6)));
    ctx.fillStyle = c.up ? A.up : A.down;
    ctx.fillRect(Math.round(cx - wwB / 2), Math.round(ly(curHi)), wwB, Math.max(3, Math.round(ly(curLo) - ly(curHi))));
    var bT = Math.min(yOp, yCl), bB = Math.max(yOp, yCl), bH = bB - bT;
    if (bH < 10) { bT = (yOp + yCl) / 2 - 5; bH = 10; }
    var bg2 = ctx.createLinearGradient(0, bT, 0, bT + bH);
    if (c.up) { bg2.addColorStop(0, A.up2); bg2.addColorStop(1, '#c93a28'); }
    else { bg2.addColorStop(0, A.down2); bg2.addColorStop(1, '#296b50'); }
    ctx.fillStyle = bg2;
    rrect(ctx, cx - bwB / 2, bT, bwB, bH, 9); ctx.fill();
    ctx.save();
    rrect(ctx, cx - bwB / 2, bT, bwB, bH, 9); ctx.clip();
    var hg = ctx.createLinearGradient(cx - bwB / 2, 0, cx + bwB / 2, 0);
    hg.addColorStop(0, 'rgba(255,255,255,0)'); hg.addColorStop(0.35, 'rgba(255,255,255,0.22)'); hg.addColorStop(0.6, 'rgba(255,255,255,0)');
    ctx.fillStyle = hg; ctx.fillRect(cx - bwB / 2, bT, bwB, Math.min(bH, 26));
    ctx.restore();
    var rrB = 136 * (0.72 + 0.28 * eoc(clamp(lt / 0.55, 0, 1))) + (st.reduced ? 0 : 3 * Math.sin(lt * 3.2));
    ctx.strokeStyle = rgba(A.gold2, 0.16 * e); ctx.lineWidth = 18;
    ctx.beginPath(); ctx.arc(cx, (iT + iB) / 2, rrB, 0, 6.2832); ctx.stroke();
    ctx.strokeStyle = rgba(A.gold2, 0.88 * e); ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(cx, (iT + iB) / 2, rrB, 0, 6.2832); ctx.stroke();
    ctx.save();
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    setFont(ctx, 500, 26, SERIF); ctx.fillStyle = rgba(A.gold, 0.7 * e);
    spacedText(ctx, '放大烛线', PX + 24, PY + 44, 4, 'left');
    ctx.textAlign = 'right'; ctx.fillStyle = rgba(c.up ? A.up2 : A.down2, 0.95 * e);
    setFont(ctx, 700, 28, MONO); ctx.fillText(c.up ? '▲' : '▼', PX + PW - 24, PY + 44);
    ctx.restore();
    var RX = 420, RW = 596;
    var e1 = eoc(clamp((lt - 0.06) / 0.4, 0, 1));
    var e2 = eoc(clamp((lt - 0.18) / 0.4, 0, 1));
    var e3 = eoc(clamp((lt - 0.3) / 0.45, 0, 1));
    var e4 = eoc(clamp((lt - 0.42) / 0.4, 0, 1));
    ctx.save();
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.globalAlpha = e1; ctx.fillStyle = rgba(A.gold, 0.95);
    setFont(ctx, 500, 40, SERIF); spacedText(ctx, c.year != null ? '公元' : '节点', RX, 706, 8, 'left');
    var yrStr = c.year != null ? String(c.year) : pad2(fi + 1);
    var ys2 = fitSize(ctx, yrStr, 700, MONO, RW - 110, 156, 96);
    setFont(ctx, 700, ys2, MONO); ctx.fillStyle = A.gold2;
    ctx.globalAlpha = e1; ctx.fillText(yrStr, RX, 856 + (1 - e1) * 30);
    var yw = ctx.measureText(yrStr).width;
    if (c.year != null) {
      ctx.fillStyle = INK_DIM; setFont(ctx, 500, 54, SERIF);
      ctx.fillText('年', RX + yw + 16, 852 + (1 - e1) * 30);
    }
    var meta = [];
    if (c.age != null) meta.push('时年 ' + Math.round(c.age) + ' 岁');
    meta.push('节点 ' + pad2(fi + 1) + ' / ' + pad2(n));
    ctx.globalAlpha = e1; ctx.fillStyle = INK_DIM; setFont(ctx, 500, 44, SERIF);
    ctx.fillText(meta.join(' · '), RX, 928 + (1 - e1) * 16);
    var label = c.label || sc.title || ('节点 ' + pad2(fi + 1));
    var ls = fitSize(ctx, label, 900, SERIF, RW, 90, 54);
    ctx.globalAlpha = e2; ctx.fillStyle = INK; setFont(ctx, 900, ls, SERIF);
    ctx.fillText(label, RX, 1042 + (1 - e2) * 34);
    var tl = st.getLay(sc, 'node' + fi, function () {
      var txtv = c.text, szs = [50, 46], k, ls, last;
      if (!txtv) return { size: 50, lines: [] };
      for (k = 0; k < szs.length; k++) {
        setFont(ctx, 500, szs[k], SERIF);
        ls = wrapText(ctx, txtv, RW + 4, 2);
        last = ls[ls.length - 1] || '';
        if (ls.length === 1 || last.length >= 3) return { size: szs[k], lines: ls };
      }
      return { size: 46, lines: ls };
    });
    ctx.fillStyle = 'rgba(240,234,220,0.84)'; setFont(ctx, 500, tl.size, SERIF);
    for (i = 0; i < tl.lines.length; i++) { ctx.globalAlpha = e3; ctx.fillText(tl.lines[i], RX, 1114 + i * 62 + (1 - e3) * 16); }
    ctx.restore();
    ctx.save();
    var small = Math.abs(c.score) < 0.05;
    var dirWord = small ? '十字星' : (c.up ? '阳线' : '阴线');
    var tagText = dirWord + ' · 势能 ' + (c.score > 0 ? '+' : '') + c.score.toFixed(1);
    var tsz = fitSize(ctx, tagText, 700, SANS, RW - 60, 40, 30);
    setFont(ctx, 700, tsz, SANS);
    var tw = Math.min(RW, ctx.measureText(tagText).width + 64), th = 68, tx = RX, ty = 1222;
    var tb = c.up ? A.up : A.down, tc = c.up ? A.up2 : A.down2;
    ctx.globalAlpha = e4;
    rrect(ctx, tx, ty + (1 - e4) * 14, tw, th, 34);
    ctx.fillStyle = rgba(tb, 0.18); ctx.fill();
    ctx.strokeStyle = rgba(tb, 0.82); ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = tc; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(tagText, tx + tw / 2, ty + th / 2 + 2 + (1 - e4) * 14);
    ctx.restore();
    ctx.save();
    var dotsW = (n - 1) * 34, dx0 = 540 - dotsW / 2;
    for (i = 0; i < n; i++) {
      var active = i === fi;
      ctx.fillStyle = active ? A.gold2 : rgba(A.ink, 0.22);
      ctx.beginPath(); ctx.arc(dx0 + i * 34, 1348, active ? 9 * (0.7 + 0.3 * e) : 5, 0, 6.2832); ctx.fill();
    }
    ctx.restore();
  }
  function drawTurn(ctx, sc, lt, st) {
    var m = st.model, dur = sc.dur;
    ctx.save(); ctx.fillStyle = 'rgba(3,3,4,0.54)'; ctx.fillRect(0, 0, W, H); ctx.restore();
    var pulse = st.reduced ? 0.8 : (0.72 + 0.28 * Math.sin(lt * 2.4));
    var rg = ctx.createRadialGradient(280, 900, 20, 280, 900, 820);
    rg.addColorStop(0, rgba(A.up, 0.30 * pulse)); rg.addColorStop(0.55, rgba(A.up, 0.10 * pulse)); rg.addColorStop(1, rgba(A.up, 0));
    ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H);
    drawGlow(ctx, st.glow, 820, 1120, 2.0, 0.22 * pulse);
    brandRow(ctx, null);
    var e0 = eoc(clamp(lt / 0.32, 0, 1));
    ctx.save();
    ctx.textBaseline = 'alphabetic';
    setFont(ctx, 700, 44, SANS); ctx.fillStyle = rgba(A.up2, 0.96 * e0);
    var wl = spacedWidth(ctx, '转 折', 10);
    spacedText(ctx, '转 折', 540, 384, 10, 'center');
    ctx.fillStyle = rgba(A.gold, 0.6 * e0);
    ctx.fillRect(540 - wl / 2 - 30 - 96 * e0, 370, 96 * e0, 2);
    ctx.fillRect(540 + wl / 2 + 30, 370, 96 * e0, 2);
    ctx.restore();
    var cp = pickCopy(sc, m.turn || '然后，命运砸出了一根长下影线', m.name);
    var text = cp.main, ctxLine = cp.sub;
    var lay = st.getLay(sc, 'turn', function () {
      var b = fitBlockBalanced(ctx, text, 900, SERIF, 880, [124, 114, 104, 94, 86, 78], 3, 94);
      var lh = Math.round(b.size * 1.46), n = b.lines.length, base = [], i;
      var top = 842 - (n - 1) * lh / 2;
      for (i = 0; i < n; i++) base.push(Math.round(top + i * lh));
      setFont(ctx, 900, b.size, SERIF);
      var wlast = ctx.measureText(b.lines[n - 1]).width;
      return { size: b.size, lines: b.lines, base: base, lh: lh, wlast: wlast };
    });
    ctx.save();
    setFont(ctx, 900, 250, SERIF); ctx.fillStyle = rgba(A.gold, 0.13 * e0);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillText('“', 70, lay.base[0] - lay.size * 0.52);
    ctx.restore();
    var nl = lay.lines.length;
    drawRiseLines(ctx, lay.lines, {
      size: lay.size, weight: 900, family: SERIF, align: 'center', x: 540, baselines: lay.base,
      col: INK, grad: { line: nl - 1, c0: A.up2, c1: A.gold2 },
      colors: (function () { var cs = [], i; for (i = 0; i < nl; i++) cs.push(i === nl - 1 ? A.gold2 : INK); return cs; })(),
      lt: lt, delay0: 0.1, span: 0.48, cdur: 0.24, rise: 36
    });
    var u = eoc(clamp((lt - 0.72) / 0.6, 0, 1));
    if (u > 0) {
      var ulY = lay.base[nl - 1] + Math.round(lay.size * 0.3);
      var uw = lay.wlast * u, ux = 540 - lay.wlast / 2;
      var ug = ctx.createLinearGradient(ux, 0, ux + lay.wlast, 0);
      ug.addColorStop(0, A.up2); ug.addColorStop(1, A.gold2);
      ctx.fillStyle = rgba(A.gold2, 0.14); ctx.fillRect(ux, ulY + 12, uw, 18);
      ctx.fillStyle = ug; rrect(ctx, ux, ulY, uw, 9, 4.5); ctx.fill();
      if (u < 1 && !st.reduced) {
        ctx.fillStyle = 'rgba(255,236,200,0.95)';
        ctx.beginPath(); ctx.arc(ux + uw, ulY + 4.5, 10, 0, 6.2832); ctx.fill();
        ctx.fillStyle = rgba(A.gold2, 0.28);
        ctx.beginPath(); ctx.arc(ux + uw, ulY + 4.5, 26, 0, 6.2832); ctx.fill();
      }
    }
    // 语境行（新 script 把转折语境放在辅文，如「758 年，长流夜郎」）
    if (ctxLine) {
      var ca = eoc(clamp((lt - 0.9) / 0.45, 0, 1));
      if (ca > 0) {
        ctx.save();
        ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
        setFont(ctx, 500, fitSize(ctx, ctxLine, 500, SERIF, 880, 46, 34), SERIF);
        ctx.fillStyle = 'rgba(240,234,220,' + (0.66 * ca) + ')';
        var cyT = Math.min(1352, lay.base[nl - 1] + Math.round(lay.size * 0.3) + 108);
        ctx.fillText(ctxLine, 540, cyT + (1 - ca) * 14);
        ctx.restore();
      }
    }
  }
  function drawOutro(ctx, sc, lt, st) {
    var m = st.model;
    var ga = st.reduced ? 0.5 : 0.46 + 0.1 * Math.sin(lt * 1.5);
    drawGlow(ctx, st.glow, 540, 820, 2.7, ga);
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    setFont(ctx, 900, 760, SERIF); ctx.fillStyle = rgba(A.gold, 0.045);
    ctx.fillText(m.name.charAt(0) || '命', 540, 930);
    ctx.restore();
    if (!st.reduced) drawEmbers(ctx, lt + 3.3, 14, 0.5);
    var e0 = eoc(clamp(lt / 0.4, 0, 1));
    var lab = m.kind === 'figure' && m.name ? (m.name + (m.title ? ' · ' + m.title : '')) : (m.name && m.kind === 'user' ? m.name + (m.title ? ' · ' + m.title : '') : '金 句');
    ctx.save();
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    setFont(ctx, 500, 48, SERIF); ctx.fillStyle = rgba(A.gold, 0.95 * e0);
    spacedText(ctx, lab, 540, 404, 10, 'center');
    ctx.restore();
    var cp = pickCopy(sc, m.outro || '人生是长线，别在最低点清仓', m.name);
    var text = cp.main, ctxLine = cp.sub;
    var lay = st.getLay(sc, 'outro', function () {
      var lines = null, size = 0, i, n, lh, base, top, k, ci = -1;
      // 若逗号居中：从逗号处断成两行对仗（金句感更强）
      for (k = 0; k < text.length; k++) {
        var ch = text.charAt(k);
        if (ch === '，' || ch === ',') { var r = k / Math.max(1, text.length - 1); if (r >= 0.28 && r <= 0.72) { ci = k; break; } }
      }
      if (ci > 0 && ci < text.length - 1) {
        var a = text.slice(0, ci + 1), b2 = text.slice(ci + 1);
        var sa = fitSize(ctx, a, 900, SERIF, 880, 128, 92), sb = fitSize(ctx, b2, 900, SERIF, 880, 128, 92);
        var sm = Math.min(sa, sb);
        setFont(ctx, 900, sm, SERIF);
        if (ctx.measureText(a).width <= 880 && ctx.measureText(b2).width <= 880) { size = sm; lines = [a, b2]; }
      }
      if (!lines) {
        var bb = fitBlockBalanced(ctx, text, 900, SERIF, 864, [132, 124, 116, 108, 100, 92, 84, 76], 4, 96);
        size = bb.size; lines = bb.lines;
      }
      n = lines.length; lh = Math.round(size * 1.42);
      top = 812 - (n - 1) * lh / 2;
      base = [];
      for (i = 0; i < n; i++) base.push(Math.round(top + i * lh));
      return { size: size, lines: lines, base: base, lh: lh };
    });
    var nl = lay.lines.length, cs = [], i;
    for (i = 0; i < nl; i++) cs.push(nl === 1 ? A.gold2 : (i === nl - 1 ? A.gold2 : INK));
    drawRiseLines(ctx, lay.lines, { size: lay.size, weight: 900, family: SERIF, align: 'center', x: 540, baselines: lay.base, colors: cs, lt: lt, delay0: 0.1, span: 0.5, cdur: 0.26, rise: 40 });
    var bottom = lay.base[nl - 1] + Math.round(lay.size * 0.42);
    var rw = 300 * eoc(clamp((lt - 0.72) / 0.5, 0, 1));
    if (rw > 0) {
      ctx.save();
      var lg = ctx.createLinearGradient(540 - 150, 0, 540 + 150, 0);
      lg.addColorStop(0, rgba(A.gold, 0)); lg.addColorStop(0.5, rgba(A.gold, 0.85)); lg.addColorStop(1, rgba(A.gold, 0));
      ctx.fillStyle = lg; ctx.fillRect(540 - rw / 2, bottom + 26, rw, 3);
      var de = eoc(clamp((lt - 0.86) / 0.4, 0, 1));
      ctx.translate(540, bottom + 27.5); ctx.rotate(Math.PI / 4);
      ctx.fillStyle = rgba(A.gold2, 0.9 * de); ctx.fillRect(-7 * de, -7 * de, 14 * de, 14 * de);
      ctx.restore();
    }
    // 语境行（新 script 把人物收束语境放在辅文，如「寄居当涂，病逝于族叔家中」）
    if (ctxLine) {
      var xa = eoc(clamp((lt - 0.8) / 0.45, 0, 1));
      if (xa > 0) {
        ctx.save();
        ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
        setFont(ctx, 500, fitSize(ctx, ctxLine, 500, SERIF, 860, 46, 34), SERIF);
        ctx.fillStyle = 'rgba(240,234,220,' + (0.66 * xa) + ')';
        ctx.fillText(ctxLine, 540, bottom + 100 + (1 - xa) * 14);
        ctx.restore();
      }
    }
    var sa = eoc(clamp((lt - 0.9) / 0.5, 0, 1));
    if (sa > 0) {
      var sig = '—— ' + (m.name || '') + (m.kind === 'figure' && m.era ? ' · ' + m.era : (m.title ? ' · ' + m.title : ''));
      ctx.save();
      ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      var ss = fitSize(ctx, sig, 500, SERIF, 880, 56, 40);
      setFont(ctx, 500, ss, SERIF); ctx.fillStyle = rgba(A.gold2, 0.94 * sa);
      ctx.fillText(sig, 540, bottom + (ctxLine ? 190 : 122) + (1 - sa) * 16);
      ctx.restore();
    }
  }
  function drawBrand(ctx, sc, lt, st) {
    var m = st.model;
    drawGlow(ctx, st.glow, 540, 860, 2.5, st.reduced ? 0.42 : 0.40 + 0.08 * Math.sin(lt * 1.6));
    var e = eoc(clamp(lt / 0.5, 0, 1));
    var e2 = eoc(clamp((lt - 0.2) / 0.45, 0, 1));
    ctx.save();
    ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
    var s1 = '命势', s2 = 'K-LINE', sz1 = 156, sz2 = 116, sp2 = 6, gap = 30;
    setFont(ctx, 900, sz1, SERIF); var w1 = ctx.measureText(s1).width;
    setFont(ctx, 700, sz2, MONO); var w2 = spacedWidth(ctx, s2, sp2);
    var tot = w1 + gap + w2, x0 = 540 - tot / 2, yb = 842 + (1 - e) * 26;
    ctx.globalAlpha = e;
    ctx.fillStyle = A.gold2; setFont(ctx, 900, sz1, SERIF); ctx.fillText(s1, x0, yb);
    ctx.fillStyle = A.gold; setFont(ctx, 700, sz2, MONO); spacedText(ctx, s2, x0 + w1 + gap, yb - 6, sp2, 'left');
    ctx.globalAlpha = e * 0.9;
    ctx.fillStyle = 'rgba(240,234,220,0.44)'; setFont(ctx, 500, 30, MONO);
    spacedText(ctx, 'BAZI × LIFE K-LINE', 540, 908, 8, 'center');
    ctx.restore();
    var rw = 560 * e2;
    if (rw > 0) {
      ctx.save();
      var lg = ctx.createLinearGradient(540 - 280, 0, 540 + 280, 0);
      lg.addColorStop(0, rgba(A.gold, 0)); lg.addColorStop(0.5, rgba(A.gold, 0.9)); lg.addColorStop(1, rgba(A.gold, 0));
      ctx.fillStyle = lg; ctx.fillRect(540 - rw / 2, 952, rw, 3);
      ctx.restore();
    }
    var l0 = sc.lines[0] || '人生是长线';
    var lay = st.getLay(sc, 'brand', function () {
      var b = fitBlockBalanced(ctx, l0, 900, SERIF, 912, [118, 108, 98, 92, 86, 80, 74], 2, 0);
      return b;
    });
    var bl = [], i;
    for (i = 0; i < lay.lines.length; i++) bl.push(1110 + i * Math.round(lay.size * 1.3));
    drawRiseLines(ctx, lay.lines, { size: lay.size, weight: 900, family: SERIF, align: 'center', x: 540, baselines: bl, col: INK, lt: lt, delay0: 0.22, span: 0.32, cdur: 0.3, rise: 34 });
    var lastBase = bl[bl.length - 1];
    var l1 = sc.lines[1] || '';
    if (l1) {
      var s1a = eoc(clamp((lt - 0.5) / 0.45, 0, 1));
      ctx.save();
      ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      var l1s = fitSize(ctx, l1, 500, SERIF, 880, 52, 38);
      setFont(ctx, 500, l1s, SERIF); ctx.fillStyle = 'rgba(240,234,220,' + (0.68 * s1a) + ')';
      ctx.fillText(l1, 540, lastBase + 96 + (1 - s1a) * 16);
      ctx.restore();
      lastBase += 96;
    }
    // 来源 / 主张小字（script 的 scene.source 优先）
    var note = sc.source || m.source || '把一生的起伏，画成一张 K 线';
    var na = eoc(clamp((lt - 0.55) / 0.5, 0, 1));
    if (na > 0) {
      ctx.save();
      ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      setFont(ctx, 400, 30, SANS);
      var nl2 = wrapText(ctx, note, 980, 3);
      var ny = Math.min(Math.max(lastBase + 92, 1284), 1344 - (nl2.length - 1) * 44);
      ctx.fillStyle = 'rgba(240,234,220,' + (0.44 * na) + ')';
      for (i = 0; i < nl2.length; i++) ctx.fillText(nl2[i], 540, ny + i * 44);
      ctx.restore();
    }
    if (!st.reduced) {
      var sw = clamp((lt - 0.6) / 0.9, 0, 1);
      if (sw > 0 && sw < 1) {
        var sx = 180 + sw * 760;
        var sg = ctx.createLinearGradient(sx - 90, 0, sx + 90, 0);
        sg.addColorStop(0, 'rgba(255,240,210,0)'); sg.addColorStop(0.5, 'rgba(255,240,210,0.12)'); sg.addColorStop(1, 'rgba(255,240,210,0)');
        ctx.save(); ctx.fillStyle = sg; ctx.fillRect(sx - 90, 690, 180, 250); ctx.restore();
      }
    }
  }
  function drawFooter(ctx, st, isBrand) {
    ctx.save();
    ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
    if (!isBrand) {
      setFont(ctx, 700, 30, SERIF); ctx.fillStyle = rgba(A.gold, 0.78);
      ctx.fillText('命势 K-LINE', 64, 1848);
    }
    if (st.watermark) {
      ctx.textAlign = 'right';
      setFont(ctx, 500, 34, SANS); ctx.fillStyle = 'rgba(240,234,220,0.56)';
      ctx.fillText(st.watermark, 1016, 1848);
      var wm = ctx.measureText(st.watermark).width, dx = 1016 - wm - 26;
      if (dx > 120) { ctx.save(); ctx.translate(dx, 1836); ctx.rotate(Math.PI / 4); ctx.fillStyle = rgba(A.gold, 0.6); ctx.fillRect(-5, -5, 10, 10); ctx.restore(); }
    }
    ctx.restore();
  }
  function drawScene(ctx, sc, lt, si, st) {
    switch (sc.type) {
      case 'hook': drawHook(ctx, sc, lt, st); break;
      case 'dawn': drawDawn(ctx, sc, lt, st); break;
      case 'chart': drawChart(ctx, sc, lt, st); break;
      case 'node': drawNode(ctx, sc, lt, st); break;
      case 'turn': drawTurn(ctx, sc, lt, st); break;
      case 'outro': drawOutro(ctx, sc, lt, st); break;
      case 'brand': drawBrand(ctx, sc, lt, st); break;
      default: drawOutro(ctx, sc, lt, st);
    }
  }
  function create(canvas, opts) {
    opts = isObj(opts) ? opts : {};
    var noopApi = { setStory: function () {}, duration: 0, drawAt: function () {}, dispose: function () {}, version: 1 };
    if (!canvas || typeof canvas.getContext !== 'function') return noopApi;
    var ctx = null;
    try {
      if (canvas.width !== W) canvas.width = W;
      if (canvas.height !== H) canvas.height = H;
      ctx = canvas.getContext('2d');
    } catch (e) { ctx = null; }
    if (!ctx) return noopApi;
    var st = {
      ctx: ctx, canvas: canvas,
      reduced: !!opts.reduced,
      watermark: txt(opts.watermark).trim(),
      themeOpt: txt(opts.theme).toLowerCase(),
      disposed: false, ready: false,
      duration: 0, scenes: [], model: null, pal: null, bg: null, glow: null,
      layoutCache: null, err: null
    };
    st.layoutCache = {};
    function getLay(sc, key, fn) {
      var k = sc.start.toFixed(3) + '|' + sc.type + '|' + key;
      if (st.layoutCache[k] === undefined) st.layoutCache[k] = fn();
      return st.layoutCache[k];
    }
    st.getLay = getLay;
    function setStory(story, script) {
      if (st.disposed) return;
      var t0 = (root.performance && root.performance.now) ? root.performance.now() : 0;
      var model = buildModel(story);
      var pal0 = isObj(story) ? txt(story.theme).toLowerCase() : '';
      var themeName = (opts.theme && THEMES[txt(opts.theme).toLowerCase()]) ? txt(opts.theme).toLowerCase()
        : (THEMES[pal0] ? pal0 : 'ember');
      var pal = THEMES[themeName];
      var ns = normScript(script, model);
      st.model = model;
      st.pal = pal;
      st.scenes = ns.scenes;
      st.duration = ns.total;
      st.layoutCache = {};
      st.theme = themeName;
      try {
        st.bg = buildBg(pal, st.reduced);
        st.glow = buildGlow();
      } catch (e) {
        st.bg = null; st.glow = null;
      }
      st.ready = true;
      st.t0 = t0;
      var t1 = (root.performance && root.performance.now) ? root.performance.now() : 0;
      setFont(ctx, 900, 96, SERIF); ctx.measureText('命势K线');
      setFont(ctx, 700, 96, MONO); ctx.measureText('0123456789');
      st.buildMs = t1 - t0;
    }
    function drawAt(t) {
      if (st.disposed) return;
      t = Number(t); if (!isFinite(t)) t = 0;
      if (!st.ready || !st.model || !st.scenes.length) {
        try { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#070505'; ctx.fillRect(0, 0, W, H); ctx.restore(); } catch (e) { /* noop */ }
        return;
      }
      A = st.pal;
      st.watermark = txt(opts.watermark).trim();
      var dur = st.duration;
      t = clamp(t, 0, dur);
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      ctx.setLineDash && ctx.setLineDash([]);
      ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
      try {
        if (st.bg) ctx.drawImage(st.bg, 0, 0, W, H);
        else { ctx.fillStyle = st.pal.bg1; ctx.fillRect(0, 0, W, H); }
        var scs = st.scenes, n = scs.length, idx = 0, i;
        for (i = 0; i < n; i++) { if (t >= scs[i].start - 1e-9) idx = i; }
        var sc = scs[idx], lt = t - sc.start, sd = sc.dur;
        try { drawScene(ctx, sc, lt, idx, st); }
        catch (e) {
          st.err = e;
          if (root.console && root.console.warn) root.console.warn('[video-renderer] scene ' + sc.type + ': ' + (e && e.message));
        }
        ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
        if (idx > 0 && lt < 0.16) {
          var a = Math.pow(1 - lt / 0.16, 1.5);
          ctx.fillStyle = 'rgba(3,3,4,' + a.toFixed(4) + ')'; ctx.fillRect(0, 0, W, H);
        }
        if (sc.type === 'turn' && lt < 0.25) {
          var fa = Math.pow(1 - lt / 0.25, 2.2) * 0.92;
          ctx.fillStyle = 'rgba(255,246,232,' + fa.toFixed(4) + ')'; ctx.fillRect(0, 0, W, H);
        }
        if (idx < n - 1 && lt > sd - 0.12) {
          var b = Math.pow(clamp((lt - (sd - 0.12)) / 0.12, 0, 1), 1.4);
          ctx.fillStyle = 'rgba(3,3,4,' + b.toFixed(4) + ')'; ctx.fillRect(0, 0, W, H);
        }
        drawFooter(ctx, st, sc.type === 'brand');
      } catch (e2) {
        st.err = e2;
        if (root.console && root.console.warn) root.console.warn('[video-renderer] ' + (e2 && e2.message));
      }
      ctx.restore();
    }
    function dispose() {
      if (st.disposed) return;
      st.disposed = true; st.ready = false;
      try { if (st.bg) { st.bg.width = 0; st.bg.height = 0; } } catch (e) { /* noop */ }
      try { if (st.glow) { st.glow.width = 0; st.glow.height = 0; } } catch (e2) { /* noop */ }
      st.bg = null; st.glow = null; st.model = null; st.scenes = []; st.layoutCache = {};
      st.duration = 0;
    }
    var api = { setStory: setStory, drawAt: drawAt, dispose: dispose, version: 1, _state: st };
    try {
      Object.defineProperty(api, 'duration', { get: function () { return st.duration; }, enumerable: true });
    } catch (e3) { api.duration = 0; }
    return api;
  }
  var API = { create: create, WIDTH: W, HEIGHT: H, THEMES: ['ember', 'jade', 'gold'], version: 1 };
  root.MingshiVideoRenderer = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);

/*! 命势 K-LINE · video-script.js (m-script) → window.MingshiVideoScript = { version, build }
 * 契约 docs/VIDEO-SPEC.md §2.3/§3.3；build(story, opts) → { title, subtitle, total, scenes, caption, hashtags, freeCut, theme, music }
 * Scene = { type, dur, title, lines[], focus?, accent? }；opts = { targetTotal, previewLimit, maxNodes, minNodes }；{preview:true} 为 12–14s 速览版
 * 幕序 hook→dawn→chart→node×3–5→outro→brand；纯函数/ES5/零副作用；nodes<3 → throw Error('故事缺少节点') */
(function (root) {
 'use strict';
 var VERSION = 2, MAXT = 24, MAXLEN = 24, MAXEM = 16;   // title≤24字；line≤24字符且≤16em
 var FREE_MAX = 120, FREE_MIN = 105, SHORT_T = 134;     // 0.1s 单位；短版 13.4s
 // 各幕时长 [min,base,max]（0.1s）
 var DS = { hook: [24, 28, 32], dawn: [18, 22, 26], chart: [38, 42, 52], node: [20, 0, 32], turn: [24, 28, 32], outro: [22, 28, 30], brand: [16, 20, 24] };
 var SHORT = { hook: [14, 16, 18], chart: [20, 21, 24], node: [16, 18, 20], turn: [16, 18, 20], outro: [16, 18, 20], brand: [13, 15, 17] };
 var FB = { // 兜底文案
  hook: '如果一生是根 K 线', turn: '命运在这里拐了一个弯', outro: '人生是长线，别在最低点清仓',
  turnLine: '那年最难的一根，就在这里', outroLine: '把图拉长，起伏都是过程',
  dawnTitle: '出生 · 开盘 100.00', door: '开盘 100.00', slogan: '命盘只写底稿，经历改斜率', brand: '命势 K-LINE'
 };
 var DEF_TAGS = ['命势K线', 'K线', '人生'];
 function str(v) {
  if (v === null || v === undefined || typeof v === 'object' || typeof v === 'function') return '';
  return String(v).replace(/^\s+|\s+$/g, '');
 }
 function num(v) {
  if (typeof v === 'number') return isFinite(v) ? v : null;
  if (typeof v !== 'string' || v.replace(/\s+/g, '') === '') return null;
  var n = Number(v);
  return isFinite(n) ? n : null;
 }
 function clean(v) { var s = str(v); return s ? s.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '') : ''; }
 function cps(s) { // 按码点拆分
  var out = [], i, c;
  for (i = 0; i < s.length; i++) {
   c = s.charCodeAt(i);
   if (c >= 0xD800 && c <= 0xDBFF && i + 1 < s.length) { out.push(s.substr(i, 2)); i++; } else out.push(s.charAt(i));
  }
  return out;
 }
 var WIDE2 = '—…·–−×“”‘’';   // 宽标点按全角
 function wide(c) { return (c.length > 1 || c.charCodeAt(0) >= 0x2E80 || WIDE2.indexOf(c) >= 0) ? 1 : 0; }
 function emW(s) { var a = cps(s), w = 0, i; for (i = 0; i < a.length; i++) w += wide(a[i]) ? 1 : 0.56; return w; }
 function fits(s) { return cps(s).length <= MAXLEN && emW(s) <= MAXEM + 1e-9; }
 function clipN(s, n) { var a = cps(s); return a.length <= n ? s : a.slice(0, n - 1).join('') + '…'; }
 function clipW(s) { // 超限截断补 …
  s = clean(s);
  var a = cps(s), out = '', w = 0, k = 0, i, c, cw;
  if (a.length <= MAXLEN && emW(s) <= MAXEM + 1e-9) return s;
  for (i = 0; i < a.length; i++) {
   c = a[i]; cw = wide(c) ? 1 : 0.56;
   if (k + 1 > MAXLEN - 1 || w + cw + 1 > MAXEM + 1e-9) break;
   out += c; w += cw; k++;
  }
  out = out.replace(/[，,、；;：:。.！!？? ]+$/, '');
  return out ? out + '…' : '';
 }
 function fmtScore(v) { var r = Math.round(v * 10) / 10, neg = r < 0; return (neg ? '−' : '+') + (neg ? -r : r).toFixed(1); }
 function scOf(nd) { return nd.score === null ? 0 : nd.score; }
 function clampI(v, d, lo, hi) { var n = num(v); if (n === null) n = d; n = Math.round(n); return n < lo ? lo : (n > hi ? hi : n); }
 function norm(o) {
  var raw = (o && typeof o === 'object' && Array.isArray(o.nodes)) ? o.nodes : null;
  if (!raw || raw.length < 3) throw new Error('故事缺少节点');
  var nodes = [], ys = [], i, nd, y;
  for (i = 0; i < raw.length; i++) {
   nd = (raw[i] && typeof raw[i] === 'object') ? raw[i] : {};
   y = num(nd.year);
   nodes.push({ year: y, age: num(nd.age), score: num(nd.score), label: clean(nd.label), text: clean(nd.text), tag: str(nd.tag) });
   if (y !== null) ys.push(y);
  }
  var yr = (o.years && typeof o.years === 'object') ? o.years : {}, y0 = num(yr.start), y1 = num(yr.end);
  if (ys.length) { ys.sort(function (a, b) { return a - b; }); if (y0 === null) y0 = ys[0]; if (y1 === null) y1 = ys[ys.length - 1]; }
  return {
   kind: str(o.kind), name: clean(o.name) || '他', title: clean(o.title), era: clean(o.era),
   y0: y0 === null ? null : Math.round(y0), y1: y1 === null ? null : Math.round(y1),
   nodes: nodes, hook: str(o.hook), turn: str(o.turn), outro: str(o.outro),
   caption: clean(o.caption), hashtags: o.hashtags, theme: str(o.theme), music: str(o.music)
  };
 }
 /* 选点 §2.3-9：max/min 必选 → |score−中位数| 降序（并列取早）→ year 升序 */
 function pick(nodes, k) {
  var n = nodes.length, i, out = [], used = [], rest = [], sc = [], mx = 0, mn = 0, med, sd;
  if (n <= k) { for (i = 0; i < n; i++) out.push(i); }
  else {
   for (i = 0; i < n; i++) { used.push(0); sc.push(scOf(nodes[i])); }
   sd = sc.slice().sort(function (a, b) { return a - b; });
   med = n % 2 ? sd[(n - 1) / 2] : (sd[n / 2 - 1] + sd[n / 2]) / 2;
   for (i = 1; i < n; i++) { if (sc[i] > sc[mx]) mx = i; if (sc[i] < sc[mn]) mn = i; }
   out.push(mx); used[mx] = 1;
   if (!used[mn]) { out.push(mn); used[mn] = 1; }
   for (i = 0; i < n; i++) if (!used[i]) rest.push({ i: i, d: Math.round(Math.abs(sc[i] - med) * 1e6) / 1e6 });
   rest.sort(function (a, b) { return b.d - a.d || a.i - b.i; });
   for (i = 0; i < rest.length && out.length < k; i++) { out.push(rest[i].i); used[rest[i].i] = 1; }
  }
  out.sort(function (a, b) {
   var ya = nodes[a].year, yb = nodes[b].year;
   if (ya === null) ya = Infinity;
   if (yb === null) yb = Infinity;
   return (ya - yb) || (a - b);
  });
  return out;
 }

/* theme/music §2.3-10：opts > story 显式 > auto */
var THEMES = ['ember', 'jade', 'gold'], MUSICS = ['war', 'poem', 'silk'];
function oneOf(v, list) { v = str(v); for (var i = 0; i < list.length; i++) if (v === list[i]) return v; return ''; }
function resolve(s, picks, opts) {
  var tg = {}, i, cnt = 0, th, mu;
  for (i = 0; i < picks.length; i++) tg['$' + s.nodes[picks[i]].tag] = 1;
  function has(list) { for (var j = 0; j < list.length; j++) if (tg['$' + list[j]]) return true; return false; }
  th = oneOf(opts.theme, THEMES) || oneOf(s.theme, THEMES);
  if (!th) {
   if (s.kind === 'user') th = 'ember';
   else if (has(['power', 'reform', 'honor']) && !tg.$wander) th = 'gold';
   else if (has(['wander', 'love', 'friend', 'home', 'release']) && !tg.$power) th = 'jade';
   else th = 'ember';
  }
  mu = oneOf(opts.music, MUSICS) || oneOf(s.music, MUSICS);
  if (!mu) {
   if (s.kind === 'user') mu = 'silk';
   else {
    var WL = ['war', 'trouble', 'exile', 'loss'];
    for (i = 0; i < picks.length; i++) if (WL.indexOf(s.nodes[picks[i]].tag) >= 0) cnt++;
    if (cnt >= 2) mu = 'war';
    else if (has(['love', 'friend', 'awake', 'work']) && !tg.$war) mu = 'silk';
    else mu = 'poem';
   }
  }
  return { theme: th, music: mu };
}
 function hookMeta(s) { // 逐级退化
  var c = [], i, y = (s.y0 !== null && s.y1 !== null) ? s.y0 + '–' + s.y1 : '';
  if (s.era && y) c.push(s.name + ' · ' + s.era + ' · ' + y);
  if (s.title && s.era) c.push(s.name + ' · ' + s.title + ' · ' + s.era);
  if (s.era) c.push(s.name + ' · ' + s.era);
  if (s.title) c.push(s.name + ' · ' + s.title);
  c.push(s.name);
  for (i = 0; i < c.length; i++) if (fits(c[i])) return c[i];
  return clipW(s.name);
 }
 function chartTitle(s) {
  if (s.kind === 'user' && s.y0 !== null && s.y1 !== null) return clipN((s.y1 - s.y0 + 1) + ' 年 · ' + s.nodes.length + ' 个节点', MAXT);
  if (s.y0 !== null && s.y1 !== null) return clipN('一生 K 线 · ' + s.y0 + '–' + s.y1, MAXT);
  return clipN('一生 K 线 · ' + s.nodes.length + ' 个节点', MAXT);
 }
 function nodeLines(s, idx) { // [元信息, text]，超宽退化
  var nd = s.nodes[idx], out = [], i, j, parts, line, sp;
  var yp = nd.year !== null ? String(nd.year) : '';
  var ap = (nd.age !== null && nd.age >= 0) ? (s.kind === 'user' ? '虚岁 ' + Math.round(nd.age) : Math.round(nd.age) + ' 岁') : '';
  sp = nd.score !== null ? '势能 ' + fmtScore(nd.score) : '';
  var tries = [[yp, ap, sp], [yp, ap, sp.replace('势能 ', '')], [yp, ap], [yp, sp], [yp]];
  for (i = 0; i < tries.length; i++) {
   parts = [];
   for (j = 0; j < tries[i].length; j++) if (tries[i][j]) parts.push(tries[i][j]);
   line = parts.join(' · ');
   if (line && fits(line)) { out.push(line); break; }
  }
  line = nd.text ? clipW(nd.text) : '';
  if (line) out.push(line);
  if (!out.length) out.push(clipW(nd.label || '关键节点'));
  return out;
 }
 function turnLine(s, idx) { // {year} 年，{label}
  var nd = s.nodes[idx], c = [], i, y = nd.year !== null ? nd.year + ' 年，' : '';
  if (nd.year !== null && nd.label) c.push(y + nd.label);
  if (nd.label) c.push(nd.label);
  if (nd.year !== null) c.push(nd.year + ' 年');
  for (i = 0; i < c.length; i++) if (fits(c[i])) return c[i];
  return FB.turnLine;
 }
 function outroLine(s) { // {末年} 年，{末节点 text}
  var best = s.nodes[0], i, nd, end, j, c;
  for (i = 1; i < s.nodes.length; i++) { nd = s.nodes[i]; if (nd.year !== null && (best.year === null || nd.year >= best.year)) best = nd; }
  end = s.y1 !== null ? s.y1 : best.year;
  if (end !== null && best.text) { j = end + ' 年，' + best.text; if (fits(j)) return j; }
  if (best.text && fits(best.text)) return best.text;
  if (end !== null && best.text) { c = clipW(end + ' 年，' + best.text); if (cps(c).length >= 6) return c; }
  if (end !== null) return end + ' 年';
  return FB.outroLine;
 }
 function pickTags(s) {
  var out = [], seen = {}, i, t, parts, src = Array.isArray(s.hashtags) ? s.hashtags : [];
  if (!src.length && s.caption) {
   parts = s.caption.split(/[\s,，、;；]+/);
   for (i = 0; i < parts.length; i++) if (parts[i].charAt(0) === '#') src.push(parts[i]);
  }
  for (i = 0; i < src.length && out.length < 8; i++) {
   t = str(src[i]).replace(/[\s#]+/g, '');
   if (t && !seen['$' + t]) { seen['$' + t] = 1; out.push('#' + t); }
  }
  for (i = 0; out.length < 3 && i < DEF_TAGS.length; i++) {
   t = DEF_TAGS[i];
   if (!seen['$' + t]) { seen['$' + t] = 1; out.push('#' + t); }
  }
  return out;
 }
 function captionOf(s, tags) {
  var c = clean(s.caption), span = (s.y0 !== null && s.y1 !== null && s.y1 > s.y0) ? (s.y1 - s.y0) : null;
  return c ? c : '把' + s.name + '的' + (span !== null ? span + ' 年' : '一生') + '做成 K 线，起落都在图上。 ' + tags.join(' ');
 }
 function subtitleOf(s) {
  var y = (s.y0 !== null && s.y1 !== null) ? (s.y0 === s.y1 ? String(s.y0) : s.y0 + '–' + s.y1) : (s.y0 !== null ? s.y0 + '–' : (s.y1 !== null ? String(s.y1) : ''));
  return s.era && y ? s.era + ' · ' + y : (s.era || y || '一生');
 }
 function build(story, opts) {
  opts = (opts && typeof opts === 'object') ? opts : {};
  var s = norm(story), preview = !!opts.preview, n = s.nodes.length, i, t;
  var maxNodes = clampI(opts.maxNodes, 5, 3, 5), minNodes = clampI(opts.minNodes, 3, 3, maxNodes);
  var kFull = Math.max(Math.min(minNodes, n), Math.min(maxNodes, n));
  var picksAll = pick(s.nodes, kFull);
  var picks = preview ? pick(s.nodes, Math.min(3, n)) : picksAll;
  var rm = resolve(s, picksAll, opts), table = preview ? SHORT : DS;
  // turn：score 最小（并列取前）
  var tPos = 0, tSc = scOf(s.nodes[picks[0]]), v;
  for (i = 1; i < picks.length; i++) { v = scOf(s.nodes[picks[i]]); if (v < tSc) { tSc = v; tPos = i; } }
  var list = [], firstNode = false;
  function add(type, obj) {
   var rg = table[type], ds;
   obj.type = type; obj.lo = rg[0]; obj.hi = rg[2];
   // node 基准 2.2 + min(0.6, round(|score|*0.3, 1))
   ds = (type === 'node' && !preview) ? 22 + Math.min(6, Math.round(Math.abs(obj.score) * 3)) : rg[1];
   obj.ds = Math.max(rg[0], Math.min(rg[2], ds));
   obj.pre = (type === 'hook' || type === 'dawn' || type === 'chart' || (type === 'node' && !firstNode));
   if (type === 'node') firstNode = true;
   list.push(obj);
  }
  add('hook', { title: clipN(s.hook || FB.hook, MAXT), lines: [hookMeta(s)] });
  if (!preview) add('dawn', { title: FB.dawnTitle, lines: [s.y0 !== null ? s.y0 + ' 年，' + FB.door : FB.door] });
  add('chart', { title: chartTitle(s), lines: [clipW(s.nodes.length + ' 个节点：起落全在一张图里')] });
  for (i = 0; i < picks.length; i++) {
   var ix = picks[i], nd = s.nodes[ix], sc = scOf(nd);
   add('node', { title: clipN(nd.label || (nd.year !== null ? nd.year + ' 年' : '关键节点'), MAXT), lines: nodeLines(s, ix), focus: ix, accent: sc >= 0 ? 'up' : 'down', score: sc });
   if (i === tPos) add('turn', { title: clipN(s.turn || FB.turn, MAXT), lines: [turnLine(s, ix)], focus: ix, accent: 'down' });
  }
  add('outro', { title: clipN(s.outro || FB.outro, MAXT), lines: [outroLine(s)] });
  add('brand', { title: FB.brand, lines: [opts.slogan ? (clipW(str(opts.slogan)) || FB.slogan) : FB.slogan] });
  // 时长归一：Σ→targetTotal
  var freeMax = FREE_MAX, pl = num(opts.previewLimit);
  if (!preview && pl !== null) freeMax = Math.max(FREE_MIN, Math.min(FREE_MAX, Math.round(pl * 10)));
  var T = preview ? SHORT_T : Math.max(240, Math.min(340, Math.round((num(opts.targetTotal) === null ? 30 : num(opts.targetTotal)) * 10)));
  var S = 0, preSum = 0;
  for (i = 0; i < list.length; i++) { S += list[i].ds; if (list[i].pre) preSum += list[i].ds; }
  if (!preview && preSum > freeMax) { // previewLimit 收紧：压缩前缀
   for (i = list.length - 1; i >= 0 && preSum > freeMax; i--) {
    t = list[i];
    if (!t.pre) continue;
    while (t.ds > t.lo && preSum > freeMax) { t.ds--; preSum--; S--; }
   }
  }
  if (S < T) { // 先长尾巴（非前缀），不够再长前缀
   var tail = [], head = [], ord, grew = true, g1 = 0;
   for (i = 0; i < list.length; i++) (list[i].pre ? head : tail).push(list[i]);
   ord = tail.concat(head);
   while (S < T && grew && g1++ < 80) {
    grew = false;
    for (i = 0; i < ord.length && S < T; i++) {
     t = ord[i];
     if (t.ds >= t.hi) continue;
     if (t.pre && !preview && preSum >= freeMax - 1) continue;
     t.ds++; S++; if (t.pre) preSum++; grew = true;
    }
   }
  } else if (S > T) { // 先从尾巴回收
   var tailR = [], headR = [], ord2, shr = true, g2 = 0;
   for (i = list.length - 1; i >= 0; i--) (list[i].pre ? headR : tailR).push(list[i]);
   ord2 = tailR.concat(headR);
   while (S > T && shr && g2++ < 80) {
    shr = false;
    for (i = 0; i < ord2.length && S > T; i++) {
     t = ord2[i];
     if (t.ds <= t.lo) continue;
     if (t.pre && !preview && preSum <= FREE_MIN) continue;
     t.ds--; S--; if (t.pre) preSum--; shr = true;
    }
   }
  }
  var scenes = [], acc = 0, cut = 0, o;
  for (i = 0; i < list.length; i++) {
   t = list[i];
   o = { type: t.type, dur: t.ds / 10, title: t.title, lines: t.lines };
   if (t.focus !== undefined) { o.focus = t.focus; o.accent = t.accent; }
   scenes.push(o);
  }
  for (i = 0; i < list.length; i++) { // freeCut：遇 turn/outro/brand 停，取 ≤ freeMax 最大前缀和
   if (list[i].type === 'turn' || list[i].type === 'outro' || list[i].type === 'brand') break;
   if (acc + list[i].ds > freeMax) break;
   acc += list[i].ds; cut = acc;
  }
  var tags = pickTags(s);
  return {
   title: clipN(s.name + (s.title ? ' · ' + s.title : ''), 16), subtitle: subtitleOf(s),
   total: S / 10, scenes: scenes, caption: captionOf(s, tags), hashtags: tags,
   freeCut: cut / 10, theme: rm.theme, music: rm.music
  };
 }
 var API = { version: VERSION, build: build };
 root.MingshiVideoScript = API;
 if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));

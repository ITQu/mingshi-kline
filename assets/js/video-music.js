/* 命势 K-LINE · video-music.js — WebAudio 程序化配乐（实时合成，零素材）；window.MingshiVideoMusic={styles,create(style[,ctx])}；返回 {style,duration,start(ctx,when),stop(),output} */
(function (global) {
  'use strict';
  var D = 32; // 乐句总长（秒）；渲染切到 24–30s 时多出部分由 stop() 截断
  var MASTER = 0.9;
  var MIX = { war: 0.95, poem: 1.0, silk: 1.38 };
  function hz(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function noise(R) {
    if (R.nb) { return R.nb; }
    var c = R.ctx, len = Math.floor(c.sampleRate * 2), b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0), s = 987654321, i;
    for (i = 0; i < len; i++) { s = (s * 16807) % 2147483647; d[i] = s / 1073741823.5 - 1; }
    R.nb = b; return b;
  }
  // 鼓：正弦下扫 + 低通噪声击点（大鼓 / 手鼓 / 轻鼓）
  function drum(R, t, o) {
    var c = R.ctx, a = c.createOscillator(), g = c.createGain(), d = o.dec || 0.5;
    a.type = 'sine';
    a.frequency.setValueAtTime(o.f0 || 110, t);
    a.frequency.exponentialRampToValueAtTime(o.f1 || 42, t + (o.gl || 0.14));
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(o.v, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    a.connect(g); g.connect(R.dst);
    a.start(t); a.stop(t + d + 0.05);
    R.src.push(a); R.reg.push(a, g);
    var ck = o.click == null ? 1 : o.click;
    if (ck > 0) { nz(R, t, { type: 'lowpass', f: o.cf || 420, q: 0.7, dur: 0.09, att: 0.002, v: o.v * 0.8 * ck }); }
  }
  // 滤波噪声击打（军鼓 / 沙锤 / 手鼓 tek / 拨片声 / riser）
  function nz(R, t, o) {
    var c = R.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(),
      d = o.dur || 0.1, a = Math.min(o.att || 0.004, d * 0.9);
    s.buffer = noise(R); s.loop = true;
    f.type = o.type || 'bandpass';
    f.frequency.setValueAtTime(o.f || 1800, t);
    f.Q.setValueAtTime(o.q == null ? 1 : o.q, t);
    if (o.f2) { f.frequency.exponentialRampToValueAtTime(o.f2, t + d); }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(o.v, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    s.connect(f); f.connect(g); g.connect(R.dst);
    s.start(t, ((o.f || 1800) * 0.00037) % 1.5);
    s.stop(t + d + 0.04);
    R.src.push(s); R.reg.push(s, f, g);
  }
  // 拨弦（古筝/弹拨）：锯齿 + 高八度三角，低通快速合拢 + 指数衰减
  function pluck(R, t, o) {
    var c = R.ctx, a = c.createOscillator(), b = c.createOscillator(), g = c.createGain(), g2 = c.createGain(), lp = c.createBiquadFilter(),
      d = o.dec || 0.8, br = o.bright || 3200;
    a.type = o.type || 'sawtooth'; a.frequency.setValueAtTime(o.f, t);
    b.type = 'triangle'; b.frequency.setValueAtTime(o.f * 2 + 1.5, t);
    g2.gain.value = o.h2 == null ? 0.25 : o.h2;
    lp.type = 'lowpass'; lp.Q.setValueAtTime(1.1, t);
    lp.frequency.setValueAtTime(br, t);
    lp.frequency.exponentialRampToValueAtTime(Math.max(380, br * 0.18), t + d);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(o.v, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    a.connect(lp); b.connect(g2); g2.connect(lp); lp.connect(g); g.connect(R.dst);
    a.start(t); b.start(t); a.stop(t + d + 0.06); b.stop(t + d + 0.06);
    R.src.push(a, b); R.reg.push(a, b, g, g2, lp);
    if (o.pick) { nz(R, t, { type: 'highpass', f: 3400, q: 0.7, dur: 0.032, att: 0.002, v: o.v * (o.pick === 1 ? 0.5 : o.pick) }); }
  }
  // 铜管感 / 铺底：双锯齿（或三角）失谐 → 低通起伏 → 缓起缓落
  function brass(R, t, o) {
    var c = R.ctx, g = c.createGain(), lp = c.createBiquadFilter(), a = c.createOscillator(), b = c.createOscillator(), mx = c.createGain(),
      d = o.dur || 1, at = o.att || 0.1, cut = o.cut || 1400,
      r = Math.min(o.rel == null ? 0.3 : o.rel, Math.max(0.02, d - at * 1.7));
    a.type = o.type || 'sawtooth'; b.type = o.type || 'sawtooth';
    a.frequency.setValueAtTime(o.f, t); b.frequency.setValueAtTime(o.f, t);
    b.detune.setValueAtTime(o.det || 8, t);
    mx.gain.value = 0.5;
    lp.type = 'lowpass'; lp.Q.setValueAtTime(o.q == null ? 0.9 : o.q, t);
    lp.frequency.setValueAtTime(cut * 0.4, t);
    lp.frequency.linearRampToValueAtTime(cut, t + at * 1.5);
    lp.frequency.setValueAtTime(cut, t + d - r);
    lp.frequency.linearRampToValueAtTime(cut * 0.45, t + d);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(o.v, t + at);
    g.gain.setValueAtTime(o.v, t + d - r);
    g.gain.linearRampToValueAtTime(0.0001, t + d);
    a.connect(mx); b.connect(mx); mx.connect(lp); lp.connect(g); g.connect(R.dst);
    a.start(t); b.start(t); a.stop(t + d + 0.06); b.stop(t + d + 0.06);
    R.src.push(a, b); R.reg.push(a, b, mx, lp, g);
  }
  // 贝斯：锯齿 → 低通；可选正弦 sub
  function bass(R, t, o) {
    var c = R.ctx, g = c.createGain(), lp = c.createBiquadFilter(), a = c.createOscillator(),
      d = o.dur || 1, at = o.att || 0.04, r = Math.min(o.rel == null ? 0.2 : o.rel, Math.max(0.02, d - at * 1.6));
    a.type = o.type || 'sawtooth'; a.frequency.setValueAtTime(o.f, t);
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(o.cut || 220, t); lp.Q.setValueAtTime(0.7, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(o.v, t + at);
    g.gain.setValueAtTime(o.v, t + d - r);
    g.gain.linearRampToValueAtTime(0.0001, t + d);
    a.connect(lp); lp.connect(g); g.connect(R.dst);
    a.start(t); a.stop(t + d + 0.05);
    R.src.push(a); R.reg.push(a, lp, g);
    if (o.sub) {
      var s = c.createOscillator(), sg = c.createGain();
      s.type = 'sine'; s.frequency.setValueAtTime(o.f, t);
      sg.gain.setValueAtTime(0.0001, t);
      sg.gain.linearRampToValueAtTime(o.v * 0.85, t + at);
      sg.gain.setValueAtTime(o.v * 0.85, t + d - r);
      sg.gain.linearRampToValueAtTime(0.0001, t + d);
      s.connect(sg); sg.connect(R.dst); s.start(t); s.stop(t + d + 0.05);
      R.src.push(s); R.reg.push(s, sg);
    }
  }
  // 箫 / 笛：正弦 + 弱三角 + 颤音 LFO，缓起缓落，可叠气声
  function wind(R, t, o) {
    var c = R.ctx, g = c.createGain(), a = c.createOscillator(), b = c.createOscillator(), bg = c.createGain(),
      lfo = c.createOscillator(), lg = c.createGain(),
      d = o.dur || 1.2, at = o.att || 0.16, r = Math.min(o.rel == null ? 0.3 : o.rel, Math.max(0.03, d - at * 1.6));
    a.type = 'sine'; b.type = 'triangle';
    a.frequency.setValueAtTime(o.f, t); b.frequency.setValueAtTime(o.f, t);
    bg.gain.value = 0.2;
    lfo.type = 'sine'; lfo.frequency.setValueAtTime(o.vib || 4.8, t);
    lg.gain.setValueAtTime(0, t);
    lg.gain.linearRampToValueAtTime(o.f * (o.depth == null ? 0.011 : o.depth), t + Math.min(0.6, d * 0.5));
    lfo.connect(lg); lg.connect(a.frequency); lg.connect(b.frequency);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(o.v, t + at);
    g.gain.setValueAtTime(o.v, t + d - r);
    g.gain.linearRampToValueAtTime(0.0001, t + d);
    a.connect(g); b.connect(bg); bg.connect(g); g.connect(R.dst);
    a.start(t); b.start(t); lfo.start(t);
    a.stop(t + d + 0.08); b.stop(t + d + 0.08); lfo.stop(t + d + 0.08);
    R.src.push(a, b, lfo); R.reg.push(a, b, bg, lfo, lg, g);
    if (o.breath) { nz(R, t, { type: 'bandpass', f: o.f * 2.02, q: 2.6, dur: d * 0.92, att: at * 1.4, v: o.v * 0.17 }); }
  }
  // 渐强 whoosh（转场 riser）
  function rise(R, t, d, v) {
    nz(R, t, { type: 'bandpass', f: 240, f2: 4800, q: 1.4, dur: d, att: d * 0.94, v: v });
    nz(R, t + d * 0.5, { type: 'highpass', f: 3000, q: 0.7, dur: d * 0.5, att: d * 0.47, v: v * 0.5 });
  }
  // ===== 一、war —— 战鼓/史诗（五声羽调式 A 羽：A C D E G） =====
  function war(R, T) {
    var S = 0.5, i, k, b, t, pt, ac;
    var RTS = [33, 33, 36, 38, 33, 31, 33, 33]; // 根音（A1 A1 C2 D2 A1 G1 A1 A1）
    var pent = [0, 3, 5, 7, 10];
    function m(i) { return 69 + 12 * Math.floor(i / 5) + pent[i % 5]; } // 主旋律八度 A4 起
    // 铜管铺底 + 贝斯长音（4s 一块）
    for (i = 0; i < 8; i++) {
      t = T + i * 4;
      var r = RTS[i], pv = i === 0 ? 0.055 : (i > 5 ? 0.07 : 0.085);
      brass(R, t, { f: hz(r + 24), v: pv, dur: 4.25, att: 0.75, rel: 1.0, cut: 760, det: 8 });
      brass(R, t, { f: hz(r + 31), v: pv * 0.8, dur: 4.25, att: 0.85, rel: 1.1, cut: 700, det: 11 });
      brass(R, t, { f: hz(r + 36), v: pv * 0.62, dur: 4.25, att: 0.95, rel: 1.1, cut: 900, det: 7 });
      bass(R, t, { f: hz(r), v: i === 0 ? 0.085 : 0.11, dur: 4.02, att: 0.15, rel: 0.5, cut: 210, sub: 1 });
    }
    // 大鼓：2s 一小节，四段递进
    var DR = [[0, 1], [0, 0.5, 1, 1.5], [0, 0.5, 0.75, 1, 1.5, 1.75], [0, 0.25, 0.5, 0.75, 1, 1.5, 1.75]];
    var AC = [[1, 0.8], [1, 0.55, 0.85, 0.6], [1, 0.6, 0.45, 0.9, 0.62, 0.5], [1, 0.55, 0.7, 0.5, 0.9, 0.62, 0.55]];
    for (b = 0; b < 15; b++) {
      var bt = T + b * 2, grp = b < 4 ? 0 : (b < 8 ? 1 : (b < 12 ? 2 : 3));
      var gv = grp === 0 ? 0.2 + 0.03 * b : (grp === 1 ? 0.28 : (grp === 2 ? 0.335 : 0.36));
      pt = DR[grp]; ac = AC[grp];
      for (k = 0; k < pt.length; k++) {
        drum(R, bt + pt[k], { v: gv * ac[k], f0: 108 + (k % 2 ? 4 : 0), f1: 41, dec: 0.5 + 0.14 * ac[k], gl: 0.15, cf: 400 });
      }
    }
    // 尾小节（30–32s）三记重鼓收束
    drum(R, T + 30.0, { v: 0.34, f0: 112, f1: 40, dec: 0.85, gl: 0.16, cf: 380 });
    drum(R, T + 30.75, { v: 0.26, f0: 104, f1: 42, dec: 0.6, gl: 0.14, cf: 360 });
    drum(R, T + 31.45, { v: 0.36, f0: 100, f1: 38, dec: 1.0, gl: 0.18, cf: 340 });
    // 军鼓滚奏（16 分滚，渐强收在每个转场前）
    var rolls = [[6.75, 8], [11.0, 12], [14.75, 16], [19.0, 20], [22.75, 24], [27.0, 28]];
    for (k = 0; k < rolls.length; k++) {
      var s0 = rolls[k][0], s1 = rolls[k][1], n = Math.round((s1 - s0) / 0.125), j;
      for (j = 0; j < n; j++) {
        var pj = j / n, vv = (0.04 + 0.115 * pj) * (j % 4 === 0 ? 1.3 : 0.78);
        nz(R, T + s0 + j * 0.125, { type: 'bandpass', f: 1750 + 500 * pj, q: 0.9, dur: 0.075, att: 0.003, v: vv });
      }
    }
    // 铜管主旋律（五声羽调式，16–30s）
    var LA = [[0, 1.5, 0], [1.5, 0.5, 1], [2, 1, 2], [3, 0.5, 1], [3.5, 0.5, 3], [4, 2, 4], [6, 0.5, 3], [6.5, 0.5, 2], [7, 1, 0]];
    var LB = [[0, 1, 5], [1, 0.5, 4], [1.5, 0.5, 3], [2, 1.5, 2], [3.5, 0.5, 1], [4, 1, 3], [5, 0.5, 2], [5.5, 0.5, 1], [6, 1.5, 0]];
    var LC = [[0, 1, 5], [1, 1, 4], [2, 2, 3], [4, 3.2, 0]];
    var seq = [[16, LA], [20, LB], [24, LA], [28, LC]];
    for (k = 0; k < seq.length; k++) {
      var st = seq[k][0], ph = seq[k][1];
      for (i = 0; i < ph.length; i++) {
        var off = ph[i][0] * S, du = ph[i][1] * S, m0 = m(ph[i][2]);
        brass(R, T + st + off, { f: hz(m0), v: 0.115, dur: du + 0.16, att: 0.06, rel: 0.14, cut: 1650, det: 6, q: 1.3 });
        brass(R, T + st + off, { f: hz(m0 - 12), v: 0.06, dur: du + 0.16, att: 0.07, rel: 0.14, cut: 950, det: 5, q: 1.1 });
      }
    }
    // 转场 riser
    rise(R, T + 6.4, 1.6, 0.09); rise(R, T + 14.2, 1.8, 0.12);
    rise(R, T + 22.3, 1.7, 0.1); rise(R, T + 28.2, 1.6, 0.09);
  }
  // ===== 二、poem —— 古风清雅（五声宫调式 D 宫：D E F# A B） =====
  function poem(R, T) {
    var pent = [0, 2, 4, 7, 9], i, k;
    function m(i) { return 62 + 12 * Math.floor(i / 5) + pent[i % 5]; } // D4 起
    function gz(t, idx, v, dec, oct) {
      pluck(R, T + t, { f: hz(m(idx) + (oct || 0) * 12), v: v, dec: dec || 1.1, bright: 3400, pick: 1 });
    }
    // 柔和铺底 + 低音（5s 一块）
    var blocks = [50, 47, 45, 50, 47, 50];
    for (i = 0; i < 6; i++) {
      var t = T + i * 5, r = blocks[i];
      brass(R, t, { type: 'triangle', f: hz(r), v: 0.075, dur: 5.3, att: 1.1, rel: 1.6, cut: 820, det: 6, q: 0.6 });
      brass(R, t, { type: 'triangle', f: hz(r + 7), v: 0.055, dur: 5.3, att: 1.3, rel: 1.6, cut: 900, det: 7, q: 0.6 });
      brass(R, t, { type: 'triangle', f: hz(r + 12), v: 0.05, dur: 5.3, att: 1.5, rel: 1.6, cut: 1100, det: 5, q: 0.6 });
      bass(R, t, { f: hz(r - 12), v: i === 0 ? 0.075 : 0.095, dur: 4.9, att: 0.5, rel: 0.9, cut: 170 });
    }
    // 低音拨弦（每小节头）
    for (i = 0; i < 12; i++) {
      pluck(R, T + i * 2.5 + 0.02, { f: hz(blocks[Math.floor(i / 2)] - 12), v: i < 4 ? 0.17 : 0.12, dec: 1.8, bright: 2400, pick: 1 });
    }
    // 古筝 · 第一段（0–10s，疏朗单音）
    gz(0.35, 0, 0.2, 1.6, 1); gz(0.35, 0, 0.12, 1.8, 0);
    gz(1.6, 2, 0.16, 1.3); gz(2.85, 3, 0.17, 1.4); gz(4.1, 4, 0.155, 1.3);
    gz(5.35, 3, 0.16, 1.3); gz(6.6, 2, 0.15, 1.2); gz(7.85, 1, 0.15, 1.2);
    gz(8.45, 5, 0.15, 1.4); gz(9.1, 3, 0.14, 1.2);
    // 古筝 · 第二段（10–20s，八分分解）
    var AP = [[0, 2, 3, 4, 3, 2, 4, 5], [0, 3, 4, 2, 3, 1, 2, 0], [2, 4, 5, 4, 3, 2, 4, 2], [0, 2, 4, 3, 2, 4, 5, 4]];
    var AV = [0.17, 0.105, 0.115, 0.15, 0.105, 0.115, 0.14, 0.16];
    for (i = 0; i < 4; i++) {
      for (k = 0; k < 8; k++) { gz(10 + i * 2.5 + k * 0.3125, AP[i][k], AV[k] * 0.95, 0.9); }
    }
    // 古筝 · 第三段（20–30s，分解变轻 + 高音旋律）
    var AP2 = [1, 3, 0, 2];
    for (i = 0; i < 4; i++) {
      for (k = 0; k < 8; k++) { gz(20 + i * 2.5 + k * 0.3125, AP[AP2[i]][k], AV[k] * 0.52, 0.85); }
    }
    var MEL = [[20.0, 5, 0.2], [21.25, 6, 0.17], [22.5, 4, 0.18], [23.75, 5, 0.19], [25.0, 3, 0.17], [26.25, 4, 0.16], [27.5, 2, 0.16], [28.75, 1, 0.15], [29.4, 0, 0.19]];
    for (i = 0; i < MEL.length; i++) { gz(MEL[i][0], MEL[i][1], MEL[i][2], 1.5); }
    // 收音
    gz(30.2, 0, 0.19, 2.2); gz(30.2, 5, 0.1, 2.0); gz(31.15, 0, 0.12, 1.6, 1);
    // 箫（10s 起长音，带颤音与气声）
    var XI = [[10.0, 5, 2.4, 0.085], [12.6, 6, 1.2, 0.08], [13.9, 5, 1.1, 0.075], [15.1, 4, 2.4, 0.085],
      [17.6, 3, 1.1, 0.08], [18.8, 2, 1.2, 0.075], [20.1, 3, 2.4, 0.09], [22.6, 4, 1.2, 0.085],
      [23.9, 5, 1.2, 0.09], [25.2, 6, 2.4, 0.095], [27.7, 5, 1.1, 0.085], [28.9, 3, 1.3, 0.08], [30.2, 5, 1.8, 0.08]];
    for (k = 0; k < XI.length; k++) {
      wind(R, T + XI[k][0], { f: hz(m(XI[k][1])), v: XI[k][3], dur: XI[k][2], att: 0.22, rel: 0.35, vib: 4.7, depth: 0.01, breath: 1 });
    }
    // 轻鼓点（10s 起）
    for (i = 0; i < 8; i++) {
      var bt = 10 + i * 2.5;
      drum(R, T + bt, { v: 0.115, f0: 128, f1: 74, dec: 0.32, gl: 0.09, cf: 330, click: 0.5 });
      if (i >= 2) { drum(R, T + bt + 1.25, { v: 0.065, f0: 120, f1: 78, dec: 0.25, gl: 0.08, cf: 300, click: 0.4 }); }
      if (i >= 4) { drum(R, T + bt + 0.625, { v: 0.05, f0: 134, f1: 84, dec: 0.2, gl: 0.07, cf: 320, click: 0.35 }); }
    }
    // 高音泛音点缀
    var gl = [3.2, 13.0, 23.2, 31.0];
    for (k = 0; k < gl.length; k++) { pluck(R, T + gl[k], { type: 'sine', f: hz(86 + (k % 2 ? 5 : 0)), v: 0.034, dec: 2.2, bright: 5200, h2: 0.4 }); }
  }
  // ===== 三、silk —— 丝路律动（五声羽调式 E 羽：E G A B D） =====
  function silk(R, T) {
    var pent = [0, 3, 5, 7, 10], i, k, t;
    function m(i) { return 64 + 12 * Math.floor(i / 5) + pent[i % 5]; } // E4 起
    // 沙锤：0–8s 八分，8s 后十六分
    for (k = 0; k < 240; k++) {
      t = k * 0.125;
      if (t >= 30) { break; }
      if (t < 8 && (k % 2)) { continue; }
      var sg = t < 8 ? 0.82 : (t < 16 ? 0.92 : (t < 24 ? 1 : 1.05));
      var sv = (k % 4 === 2 ? 0.098 : (k % 4 === 0 ? 0.07 : 0.046)) * sg;
      nz(R, T + t, { type: 'highpass', f: 6200, q: 0.8, dur: 0.04, att: 0.004, v: sv });
    }
    // 手鼓（DUM / tek）：4s 起
    var HP = [0, 1, -1, 1, 0, -1, 1, -1];
    for (i = 0; i < 14; i++) {
      t = 2 + i * 2;
      var gd = t < 4 ? 0.6 : (t < 8 ? 0.8 : 1.0);
      for (k = 0; k < 8; k++) {
        var h = HP[k];
        if (h < 0) { continue; }
        if (h === 0) {
          drum(R, T + t + k * 0.25, { v: (k === 0 ? 0.26 : 0.21) * gd, f0: 116, f1: 60, dec: 0.3, gl: 0.1, cf: 340, click: 0.55 });
        } else {
          nz(R, T + t + k * 0.25, { type: 'bandpass', f: 1450, q: 1.1, dur: 0.085, att: 0.004, v: (k === 3 || k === 6 ? 0.115 : 0.085) * gd });
        }
      }
      if (i % 4 === 3) { // 句尾加花
        drum(R, T + t + 1.375, { v: 0.15 * gd, f0: 112, f1: 62, dec: 0.22, gl: 0.08, cf: 320, click: 0.4 });
        drum(R, T + t + 1.5625, { v: 0.18 * gd, f0: 112, f1: 62, dec: 0.2, gl: 0.08, cf: 320, click: 0.4 });
        nz(R, T + t + 1.875, { type: 'bandpass', f: 1650, q: 1.2, dur: 0.07, att: 0.003, v: 0.09 * gd });
      }
    }
    // 低音脉冲：切分八分
    var roots = [40, 40, 45, 43], BP = [1, 0, 1, 0, 1, 1, 0, 1];
    for (i = 0; i < 15; i++) {
      t = i * 2;
      var rt = roots[i % 4], gb = t < 8 ? 0.1 : (t < 24 ? 0.115 : 0.125);
      for (k = 0; k < 8; k++) {
        if (!BP[k]) { continue; }
        bass(R, T + t + k * 0.25, { f: hz(rt), v: gb * (k === 0 ? 1 : 0.8), dur: 0.17, att: 0.008, rel: 0.09, cut: 250 });
      }
    }
    // 拨弦固定音型：8s 起
    var OP = [[0, -1, 2, 1, 0, -1, 3, 2], [0, -1, 2, 4, 3, -1, 2, 1], [0, 2, -1, 1, 3, 2, 0, -1], [2, 0, -1, 3, 1, -1, 2, 0]];
    for (i = 0; i < 11; i++) {
      t = 8 + i * 2;
      var op = OP[i % 4], gp = t < 16 ? 0.08 : (t < 24 ? 0.1 : 0.105);
      for (k = 0; k < 8; k++) {
        if (op[k] < 0) { continue; }
        pluck(R, T + t + k * 0.25, { f: hz(m(op[k])), v: gp * (k % 2 ? 0.85 : 1), dec: 0.42, bright: 2300, h2: 0.3 });
      }
    }
    // 暖垫（8s 起）
    var PB = [52, 52, 52, 55, 52, 57, 55, 52];
    for (i = 0; i < 8; i++) {
      t = T + i * 4;
      var pp = i < 2 ? 0.066 : 0.05;
      brass(R, t, { f: hz(PB[i]), v: pp, dur: 4.2, att: i < 2 ? 1.2 : 0.7, rel: 0.9, cut: i < 2 ? 540 : 640, det: 9, q: 0.7 });
      brass(R, t, { f: hz(PB[i] + 7), v: pp * 0.8, dur: 4.2, att: i < 2 ? 1.4 : 0.8, rel: 0.9, cut: i < 2 ? 580 : 720, det: 10, q: 0.7 });
    }
    // 苇笛 / 唢呐感主奏：16s 起
    var RD = [[16.0, 2, 0.9, 0.1], [16.9, 3, 0.45, 0.085], [17.35, 4, 0.9, 0.095], [18.3, 3, 0.45, 0.085], [18.75, 2, 1.15, 0.09],
      [20.0, 1, 0.45, 0.08], [20.45, 2, 0.45, 0.085], [20.9, 4, 0.9, 0.1], [21.8, 5, 1.15, 0.105],
      [23.0, 4, 0.45, 0.09], [23.45, 3, 0.45, 0.085], [23.9, 4, 0.5, 0.09], [24.5, 3, 0.9, 0.09], [25.45, 2, 1.1, 0.09],
      [26.6, 1, 0.45, 0.08], [27.1, 2, 0.45, 0.085], [27.6, 3, 0.9, 0.095], [28.6, 2, 0.5, 0.085], [29.2, 1, 0.5, 0.08], [29.8, 0, 1.9, 0.095]];
    for (k = 0; k < RD.length; k++) {
      brass(R, T + RD[k][0], { f: hz(m(RD[k][1])), v: RD[k][3], dur: RD[k][2] + 0.1, att: 0.05, rel: 0.12, cut: 2000, det: 5, q: 1.7 });
    }
    // 收束
    drum(R, T + 30.05, { v: 0.3, f0: 112, f1: 56, dec: 0.9, gl: 0.14, cf: 340, click: 0.7 });
    bass(R, T + 30.05, { f: hz(40), v: 0.1, dur: 1.5, att: 0.02, rel: 0.9, cut: 240 });
    pluck(R, T + 30.05, { f: hz(m(0)), v: 0.14, dec: 1.9, bright: 2600, h2: 0.3 });
    pluck(R, T + 30.05, { f: hz(m(5)), v: 0.08, dec: 1.7, bright: 2600, h2: 0.3 });
    rise(R, T + 14.6, 1.4, 0.055);
    rise(R, T + 28.0, 1.2, 0.05);
  }
  var SCHED = { war: war, poem: poem, silk: silk };
  // ===== 实例管理 =====
  function mkCtx() {
    var A = global.AudioContext || global.webkitAudioContext;
    if (!A) { throw new Error('当前浏览器不支持 WebAudio'); }
    return new A();
  }
  function kill(self) {
    var i;
    for (i = 0; i < self.src.length; i++) { try { self.src[i].stop(0); } catch (e) { /* 已结束 */ } }
    for (i = 0; i < self.reg.length; i++) { try { self.reg[i].disconnect(); } catch (e2) { /* ignore */ } }
    self.src = []; self.reg = [];
    if (self.mn) { for (i = 0; i < self.mn.length; i++) { try { self.mn[i].disconnect(); } catch (e3) { /* ignore */ } } self.mn = null; }
    if (self.timer) { clearTimeout(self.timer); self.timer = 0; }
    self.started = false;
    self.bus = null; self.comp = null; self.fade = null;
  }
  // 在主 ctx 上搭母线：bus → comp → fade → out
  function master(self, c) {
    if (self.out && self.outCtx === c && self.bus) { return; }
    if (!self.out || self.outCtx !== c) {
      self.out = c.createGain();
      self.out.gain.value = MASTER;
      self.outCtx = c;
    }
    var bus = c.createGain(), comp = c.createDynamicsCompressor(), fade = c.createGain();
    bus.gain.value = MIX[self.style] || 1;
    comp.threshold.value = -14; comp.knee.value = 16; comp.ratio.value = 6;
    comp.attack.value = 0.004; comp.release.value = 0.22;
    fade.gain.value = 0.0001;
    bus.connect(comp); comp.connect(fade); fade.connect(self.out);
    self.bus = bus; self.comp = comp; self.fade = fade; self.ctx = c;
    self.mn = [bus, comp, fade];
  }
  function create(style, ctx0) {
    var st = SCHED[style] ? style : 'war';
    var self = { style: st, ctx: null, out: null, outCtx: null, bus: null, comp: null, fade: null, mn: null, src: [], reg: [], started: false, timer: 0, when: 0 };
    function start(ctx, when) {
      var c = ctx || self.ctx || mkCtx();
      kill(self);
      master(self, c);
      if (!c.startRendering && c.state === 'suspended' && c.resume) { try { var pr = c.resume(); if (pr && pr.catch) { pr.catch(function () { }); } } catch (e) { /* ignore */ } }
      var now = c.currentTime || 0;
      var t = (when === undefined || when === null) ? now + 0.05 : when;
      if (t < now + 0.02) { t = now + 0.02; }
      self.when = t;
      var rig = { ctx: c, dst: self.bus, reg: self.reg, src: self.src, nb: null };
      SCHED[self.style](rig, t);
      var f = self.fade.gain;
      f.setValueAtTime(0.0001, t);
      f.linearRampToValueAtTime(1, t + 0.35);
      f.setValueAtTime(1, t + D - 1.8);
      f.linearRampToValueAtTime(0.0001, t + D - 0.03);
      self.started = true;
      if (!c.startRendering) { // 实时 ctx：曲终自动清理（非节拍驱动，仅收尾）
        self.timer = setTimeout(function () { try { kill(self); } catch (e) { /* ignore */ } }, Math.max(80, (t + D + 0.4 - now) * 1000));
      }
    }
    function stop() {
      try { kill(self); } catch (e) { /* ignore */ }
    }
    var api = { style: st, duration: D, start: start, stop: stop };
    Object.defineProperty(api, 'output', {
      enumerable: true,
      get: function () {
        if (!self.out) { master(self, self.ctx || mkCtx()); }
        return self.out;
      }
    });
    if (ctx0) { master(self, ctx0); }
    return api;
  }
  global.MingshiVideoMusic = { version: '1.0', styles: ['war', 'poem', 'silk'], duration: D, create: create };
})(typeof window !== 'undefined' ? window : this);

/* ==========================================================================
   命势 K-LINE · 分享卡绘制（Canvas 2D，900 × 1200 · 3:4 竖版）
   API：window.MingshiShareCard = { render(canvas, data), toBlob(data, cb), download(data, filename) }
   data 来自 share.js 的 buildCardData(ctx)；本文件不读写 localStorage、不改页面状态。
   ========================================================================== */
(function (root) {
  'use strict';

  var W = 900, H = 1200;
  var C = {
    bg0: '#0d1210', bg1: '#080b0a',
    ink: '#f0eadc', inkDim: 'rgba(240,234,220,0.60)', inkFaint: 'rgba(240,234,220,0.36)',
    gold: '#d3ad6e', gold2: '#f1d59d', goldFaint: 'rgba(211,173,110,0.22)',
    up: '#f0604f', down: '#36b48a', panel: 'rgba(255,255,255,0.032)'
  };
  var F = {
    serif: '"Noto Serif SC", "Songti SC", "STSong", "SimSun", serif',
    sans: '"Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif',
    mono: '"DM Mono", "SFMono-Regular", Consolas, monospace'
  };

  function isObj(v) { return !!v && typeof v === 'object'; }
  function txt(v) { return v == null ? '' : String(v); }
  function num(v) { var n = Number(v); return isFinite(n) ? n : null; }

  function font(ctx, weight, size, family) {
    ctx.font = weight + ' ' + size + 'px ' + family;
  }
  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function spacedText(ctx, s, x, y, spacing) {
    // 手写逐字间距（部分浏览器不支持 ctx.letterSpacing）
    var cx = x;
    var arr = Array.from ? Array.from(s) : s.split('');
    for (var i = 0; i < arr.length; i++) {
      ctx.fillText(arr[i], cx, y);
      cx += ctx.measureText(arr[i]).width + spacing;
    }
    return cx;
  }
  function ellipsize(ctx, s, maxW) {
    s = txt(s).replace(/\s+/g, ' ').trim();
    if (ctx.measureText(s).width <= maxW) return s;
    var arr = Array.from ? Array.from(s) : s.split('');
    var out = '';
    for (var i = 0; i < arr.length; i++) {
      if (ctx.measureText(out + arr[i] + '…').width > maxW) break;
      out += arr[i];
    }
    return out ? out + '…' : '';
  }
  function wrapLines(ctx, s, maxW, maxLines) {
    s = txt(s).replace(/\s+/g, ' ').trim();
    if (!s) return [];
    var arr = Array.from ? Array.from(s) : s.split('');
    var lines = [], cur = '';
    for (var i = 0; i < arr.length; i++) {
      var ch = arr[i];
      if (ctx.measureText(cur + ch).width > maxW && cur) {
        lines.push(cur);
        cur = ch;
        if (lines.length >= maxLines) break;
      } else {
        cur += ch;
      }
    }
    if (lines.length < maxLines && cur) lines.push(cur);
    else if (lines.length >= maxLines) {
      // 已到行数上限：最后一行补省略号（截断尾部）
      var last = lines[maxLines - 1];
      var consumed = lines.join('').length;
      if (consumed < arr.length) {
        var trimmed = '';
        for (var k = 0; k < last.length; k++) {
          if (ctx.measureText(trimmed + last[k] + '…').width > maxW) break;
          trimmed += last[k];
        }
        lines[maxLines - 1] = trimmed + '…';
      }
    }
    return lines.slice(0, maxLines);
  }

  /* ------------------------------ 背景与边框 ------------------------------ */
  function drawBackdrop(ctx) {
    var g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, C.bg0);
    g.addColorStop(1, C.bg1);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // 右上角暖光
    var rg = ctx.createRadialGradient(760, 60, 10, 760, 60, 520);
    rg.addColorStop(0, 'rgba(211,173,110,0.16)');
    rg.addColorStop(1, 'rgba(211,173,110,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, W, H);

    // 细网格
    ctx.save();
    ctx.strokeStyle = 'rgba(240,234,220,0.035)';
    ctx.lineWidth = 1;
    for (var x = 28; x < W; x += 46) { ctx.beginPath(); ctx.moveTo(x + 0.5, 28); ctx.lineTo(x + 0.5, H - 28); ctx.stroke(); }
    for (var y = 28; y < H; y += 46) { ctx.beginPath(); ctx.moveTo(28, y + 0.5); ctx.lineTo(W - 28, y + 0.5); ctx.stroke(); }
    ctx.restore();

    // 外框
    ctx.save();
    roundRect(ctx, 28, 28, W - 56, H - 56, 22);
    ctx.strokeStyle = 'rgba(211,173,110,0.34)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    roundRect(ctx, 40, 40, W - 80, H - 80, 14);
    ctx.strokeStyle = 'rgba(211,173,110,0.12)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  function hline(ctx, y, x0, x1, alpha) {
    ctx.save();
    ctx.strokeStyle = 'rgba(211,173,110,' + (alpha == null ? 0.22 : alpha) + ')';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x0, y + 0.5);
    ctx.lineTo(x1, y + 0.5);
    ctx.stroke();
    ctx.restore();
  }

  /* ------------------------------ 头部 ------------------------------ */
  function drawHeader(ctx, d) {
    // 品牌
    ctx.save();
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    font(ctx, 700, 34, F.serif);
    ctx.fillStyle = C.gold2;
    ctx.fillText('命势 K-LINE', 64, 104);
    font(ctx, 400, 14, F.mono);
    ctx.fillStyle = C.inkFaint;
    spacedText(ctx, 'BAZI × LIFE K-LINE', 66, 132, 2.2);

    // 右上角胶囊
    var badge = d.isDemo ? '示例数据' : '我的命盘';
    font(ctx, 500, 16, F.mono);
    var bw = ctx.measureText(badge).width + 36;
    var bx = 836 - bw, by = 82, bh = 38;
    roundRect(ctx, bx, by, bw, bh, 19);
    ctx.strokeStyle = 'rgba(211,173,110,0.55)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = C.gold;
    ctx.textAlign = 'center';
    ctx.fillText(badge, bx + bw / 2, by + 25);

    // 称呼
    ctx.textAlign = 'left';
    font(ctx, 900, 62, F.serif);
    ctx.fillStyle = C.ink;
    var name = ellipsize(ctx, txt(d.name) || '无名氏', 560);
    ctx.fillText(name, 64, 214);

    // 一句话定位（右侧）
    var strength = ellipsize(ctx, txt(d.dayMaster) + (d.strengthText ? ' · ' + d.strengthText : ''), 300);
    if (strength) {
      font(ctx, 500, 18, F.serif);
      ctx.fillStyle = C.gold;
      ctx.textAlign = 'right';
      ctx.fillText(strength, 836, 208);
      ctx.textAlign = 'left';
    }

    // 元信息
    font(ctx, 400, 17, F.mono);
    ctx.fillStyle = C.inkDim;
    ctx.fillText(ellipsize(ctx, txt(d.meta), 772), 64, 246);
    ctx.restore();
  }

  /* ------------------------------ 三个数字 ------------------------------ */
  function drawStats(ctx, d) {
    var stats = (d && Array.isArray(d.stats) ? d.stats : []).slice(0, 3);
    while (stats.length < 3) stats.push({ label: '—', value: '—', sub: '—' });
    var xs = [64, 328, 592], cw = 244;
    ctx.save();
    ctx.textAlign = 'left';
    for (var i = 0; i < stats.length; i++) {
      var st = stats[i] || {};
      var x = xs[i];
      font(ctx, 500, 15, F.mono);
      ctx.fillStyle = C.inkDim;
      spacedText(ctx, txt(st.label), x, 296, 1.2);
      var val = ellipsize(ctx, txt(st.value), cw - 26);
      font(ctx, 700, 46, F.serif);
      ctx.fillStyle = i === 1 ? C.gold2 : C.ink;
      ctx.fillText(val, x, 350);
      font(ctx, 400, 14, F.mono);
      ctx.fillStyle = C.inkFaint;
      ctx.fillText(ellipsize(ctx, txt(st.sub), cw - 26), x, 376);
      if (i > 0) {
        ctx.strokeStyle = 'rgba(211,173,110,0.18)';
        ctx.beginPath();
        ctx.moveTo(x - 24.5, 280);
        ctx.lineTo(x - 24.5, 380);
        ctx.stroke();
      }
    }
    ctx.restore();
    hline(ctx, 400, 64, 836, 0.2);
  }

  /* ------------------------------ K 线 ------------------------------ */
  function drawCandles(ctx, d) {
    var list = (Array.isArray(d.series) ? d.series : []).filter(function (p) { return p && num(p.close) != null; });
    var px = 64, py = 420, pw = 772, ph = 352;
    ctx.save();
    roundRect(ctx, px, py, pw, ph, 16);
    ctx.fillStyle = C.panel;
    ctx.fill();
    ctx.strokeStyle = 'rgba(240,234,220,0.07)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // 标题
    font(ctx, 700, 19, F.serif);
    ctx.fillStyle = C.ink;
    ctx.textAlign = 'left';
    var yrs = list.length;
    ctx.fillText('人生 K 线 · 虚岁 1–' + (yrs || '—'), px + 24, py + 36);
    font(ctx, 400, 13, F.mono);
    ctx.fillStyle = C.inkFaint;
    ctx.textAlign = 'right';
    ctx.fillText((d.calibratedCount || 0) > 0 ? '红 = 升 · 绿 = 降 · 校准后路径' : '红 = 升 · 绿 = 降 · 原始推演', px + pw - 24, py + 35);

    if (!yrs) {
      ctx.textAlign = 'center';
      ctx.fillStyle = C.inkFaint;
      font(ctx, 400, 16, F.serif);
      ctx.fillText('暂无可绘制的推演数据', px + pw / 2, py + ph / 2);
      ctx.restore();
      return;
    }

    var plotL = px + 26, plotR = px + pw - 26, plotT = py + 64, plotB = py + ph - 44;
    var closes = list.map(function (p) { return Number(p.close); });
    var mn = Math.min.apply(null, closes), mx = Math.max.apply(null, closes);
    if (!(mx > mn)) { var base = mn || 100; mn = base * 0.98; mx = base * 1.02; }
    var pad = (mx - mn) * 0.08;
    mn -= pad; mx += pad;
    var yOf = function (v) { return plotB - (v - mn) / (mx - mn) * (plotB - plotT); };
    var step = (plotR - plotL) / yrs;
    var bw = Math.max(2, Math.min(11, step * 0.62));

    // 横网格
    for (var g = 0; g <= 3; g++) {
      var gy = plotT + (plotB - plotT) * g / 3;
      ctx.strokeStyle = 'rgba(240,234,220,0.06)';
      ctx.beginPath();
      ctx.moveTo(plotL, gy + 0.5);
      ctx.lineTo(plotR, gy + 0.5);
      ctx.stroke();
    }

    // 区间上沿刻度（只标上沿，下沿留给年份刻度，避免右下角重叠）
    font(ctx, 400, 13, F.mono);
    ctx.fillStyle = C.inkFaint;
    ctx.textAlign = 'right';
    ctx.fillText('高 ' + mx.toFixed(mx >= 100 ? 0 : 1), plotR, plotT - 6);

    // 未来区底色（自当前柱起向右）
    var idx = Math.max(0, Math.min(yrs - 1, Math.floor(num(d.currentIdx) || 0)));
    var curX = plotL + step * (idx + 0.5);
    ctx.fillStyle = 'rgba(211,173,110,0.055)';
    ctx.fillRect(curX, plotT - 8, plotR - curX + 4, plotB - plotT + 16);

    // 蜡烛
    for (var i = 0; i < yrs; i++) {
      var c = Number(closes[i]);
      var o = i === 0 ? c * 0.992 : Number(closes[i - 1]);
      var up = c >= o;
      var x = plotL + step * (i + 0.5);
      var yO = yOf(o), yC = yOf(c);
      var top = Math.min(yO, yC), hh = Math.max(1.2, Math.abs(yO - yC));
      ctx.fillStyle = up ? C.up : C.down;
      ctx.globalAlpha = i <= idx ? 0.95 : 0.78;
      ctx.fillRect(x - bw / 2, top, bw, hh);
      // 影线（用开收二价近似，不加随机）
      ctx.globalAlpha = 0.6;
      ctx.fillRect(x - 0.6, top - Math.min(6, hh * 0.5 + 2), 1.2, hh + Math.min(12, hh + 4));
      ctx.globalAlpha = 1;
      if (list[i] && list[i].calibrated) {
        ctx.fillStyle = C.gold2;
        ctx.beginPath();
        ctx.arc(x, plotB + 8, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 当下标线
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = 'rgba(211,173,110,0.7)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(curX, plotT - 10);
    ctx.lineTo(curX, plotB + 10);
    ctx.stroke();
    ctx.restore();
    // 当下标签
    var curLabel = '当下';
    font(ctx, 500, 13, F.mono);
    var lw = ctx.measureText(curLabel).width + 16;
    var lx = Math.min(curX - lw / 2, plotR - lw);
    lx = Math.max(plotL, lx);
    roundRect(ctx, lx, plotT - 26, lw, 20, 10);
    ctx.fillStyle = C.gold;
    ctx.fill();
    ctx.fillStyle = '#14110b';
    ctx.textAlign = 'center';
    ctx.fillText(curLabel, lx + lw / 2, plotT - 12);

    // 年份刻度：首年 / 当年 / 末年
    font(ctx, 400, 13, F.mono);
    ctx.fillStyle = C.inkFaint;
    var y0 = list[0] && list[0].year, y1 = list[yrs - 1] && list[yrs - 1].year;
    if (y0) { ctx.textAlign = 'left'; ctx.fillText(txt(y0), plotL, plotB + 24); }
    if (y1 && y1 !== y0) { ctx.textAlign = 'right'; ctx.fillText(txt(y1), plotR, plotB + 24); }
    if (d.currentYear) {
      ctx.textAlign = 'center';
      ctx.fillStyle = C.gold;
      ctx.fillText(txt(d.currentYear), Math.min(plotR - 16, Math.max(plotL + 16, curX)), plotB + 24);
    }
    ctx.restore();
  }

  /* ------------------------------ 完成度 / 结论摘要 ------------------------------ */
  function drawBody(ctx, d) {
    ctx.save();
    ctx.textAlign = 'left';
    var y = 806;
    var scoreTxt = (d.score != null ? ('校准完成度 ' + d.score + '%') : '校准完成度 —');
    font(ctx, 500, 18, F.mono);
    ctx.fillStyle = C.ink;
    ctx.fillText(scoreTxt, 64, y);
    var sw = ctx.measureText(scoreTxt).width;
    var calTxt = '已校准 ' + (d.calibratedCount || 0) + ' / ' + (d.totalNodes || 0) + ' 个节点';
    font(ctx, 400, 16, F.mono);
    ctx.fillStyle = C.inkDim;
    ctx.fillText('｜ ' + calTxt, 64 + sw + 10, y);
    font(ctx, 400, 15, F.mono);
    ctx.fillStyle = C.inkFaint;
    ctx.textAlign = 'right';
    ctx.fillText(ellipsize(ctx, txt(d.versionLabel), 260), 836, y);
    ctx.textAlign = 'left';

    var yy = 862;
    var secs = (Array.isArray(d.sections) ? d.sections : []).filter(function (s) { return s && txt(s.text).trim(); }).slice(0, 2);
    if (secs.length) {
      for (var i = 0; i < secs.length; i++) {
        var s = secs[i];
        var head = (s.no ? s.no + ' / ' : '') + txt(s.title || '');
        if (i > 0) yy += 12;
        if (head.replace(/[^0-9A-Za-z\u4e00-\u9fa5]/g, '')) {
          font(ctx, 700, 22, F.serif);
          ctx.fillStyle = C.gold;
          ctx.fillText(ellipsize(ctx, head, 772), 64, yy);
          yy += 34;
        }
        font(ctx, 500, 19, F.serif);
        ctx.fillStyle = 'rgba(240,234,220,0.90)';
        var lines = wrapLines(ctx, s.text, 772, 2);
        for (var k = 0; k < lines.length; k++) { ctx.fillText(lines[k], 64, yy); yy += 30; }
        yy += 6;
      }
    } else {
      var lead = txt(d.leadText).replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
      if (!lead) lead = '命盘只写底稿，经历改斜率。写下真实经历后，路径与结论都会随之重算。';
      font(ctx, 500, 20, F.serif);
      ctx.fillStyle = 'rgba(240,234,220,0.90)';
      var ll = wrapLines(ctx, lead, 772, 4);
      for (var j = 0; j < ll.length; j++) { ctx.fillText(ll[j], 64, yy); yy += 32; }
    }

    // 喜用 / 主题词（贴底一行；与上文挤在一起时宁可不画，避免压字）
    var tags = (Array.isArray(d.tags) ? d.tags : []).map(function (t) { return isObj(t) ? txt(t.label) : txt(t); }).filter(Boolean);
    var xiStr = (Array.isArray(d.xi) ? d.xi : []).join('');
    var chipLine = [];
    if (xiStr) chipLine.push('偏喜 ' + xiStr);
    if (tags.length) chipLine.push(tags.slice(0, 3).join(' · '));
    if (chipLine.length && yy + 4 <= 1056) {
      var ty = Math.max(yy + 4, 1052);
      if (ty <= 1058) {
        font(ctx, 400, 15, F.mono);
        ctx.fillStyle = C.inkDim;
        ctx.fillText(ellipsize(ctx, chipLine.join('　｜　'), 772), 64, ty);
      }
    }
    ctx.restore();
  }

  function drawFooter(ctx, d) {
    hline(ctx, 1082, 64, 836, 0.2);
    ctx.save();
    ctx.textAlign = 'left';
    font(ctx, 400, 14, F.mono);
    ctx.fillStyle = C.inkDim;
    ctx.fillText(ellipsize(ctx, '生成于 ' + txt(d.generatedAt) + ' · 命盘只写底稿，经历改斜率。', 772), 64, 1112);
    font(ctx, 400, 13, F.sans);
    ctx.fillStyle = C.inkFaint;
    ctx.fillText('算法生成的隐喻，仅供文化娱乐与自我反思，不代表预测准确率，不构成任何现实决策建议。', 64, 1138);
    ctx.restore();
  }

  /* ------------------------------ 渲染入口 ------------------------------ */
  function render(canvas, data) {
    if (!canvas || typeof canvas.getContext !== 'function') return canvas;
    var ctx = canvas.getContext('2d');
    if (!ctx) return canvas;
    var d = isObj(data) ? data : {};
    var cw = Math.max(1, Math.round(num(canvas.width) || W));
    var ch = Math.max(1, Math.round(num(canvas.height) || H));
    if (cw !== W || ch !== H) { canvas.width = W; canvas.height = H; }
    ctx.save();
    try {
      ctx.clearRect(0, 0, W, H);
      drawBackdrop(ctx);
      drawHeader(ctx, d);
      drawStats(ctx, d);
      drawCandles(ctx, d);
      drawBody(ctx, d);
      drawFooter(ctx, d);
    } catch (e) {
      // 绘制失败时至少保留底色与一句话，避免整张空白
      try { ctx.fillStyle = C.bg1; ctx.fillRect(0, 0, W, H); ctx.fillStyle = C.gold; ctx.font = '500 24px ' + F.serif; ctx.fillText('命势 K-LINE · 命盘只写底稿，经历改斜率。', 64, 600); } catch (e2) { /* noop */ }
    }
    ctx.restore();
    return canvas;
  }

  function makeCanvas(data) {
    var c = document.createElement('canvas');
    c.width = W; c.height = H;
    render(c, data);
    return c;
  }

  function toBlob(data, cb) {
    var c;
    try { c = makeCanvas(data); } catch (e) { if (typeof cb === 'function') cb(null); return; }
    if (typeof c.toBlob === 'function') {
      c.toBlob(function (blob) { if (typeof cb === 'function') cb(blob || null); }, 'image/png');
    } else {
      try {
        var url = c.toDataURL('image/png');
        var bin = atob(url.split(',')[1]);
        var arr = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        if (typeof cb === 'function') cb(new Blob([arr], { type: 'image/png' }));
      } catch (e) { if (typeof cb === 'function') cb(null); }
    }
  }

  function download(data, filename) {
    var name = filename || '命势K线.png';
    toBlob(data, function (blob) {
      if (!blob) return;
      try {
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = name;
        a.style.position = 'fixed';
        a.style.left = '-1000px';
        document.body.appendChild(a);
        a.click();
        setTimeout(function () {
          try { document.body.removeChild(a); } catch (e) { /* noop */ }
          try { URL.revokeObjectURL(url); } catch (e) { /* noop */ }
        }, 2000);
      } catch (e) { /* noop */ }
    });
  }

  var API = { render: render, toBlob: toBlob, download: download, WIDTH: W, HEIGHT: H };
  root.MingshiShareCard = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);

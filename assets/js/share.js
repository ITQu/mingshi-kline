/* ==========================================================================
   命势 K-LINE · 分享文案与分享卡数据（纯函数）
   buildShareLine(ctx) -> 一句话分享文案（≤ 90 字）
   buildCardData(ctx)  -> 分享卡数据对象（供 sharecard.js 绘制）
   ctx = { model, summary, engine, adjusted, isDemo }
   本文件不读写 DOM / localStorage / 全局状态；任何字段缺失都回退到安全文案。
   ========================================================================== */
(function (root) {
  'use strict';

  var MAX_LINE = 90;
  var NAMED_SUFFIX = '的命盘：';
  var TITLE = '【命势 K-LINE】';
  var TITLE_DEMO = '【命势 K-LINE · 示例】';
  var SLOGAN = '命盘只写底稿，经历改斜率。';
  var FALLBACK_LINE = TITLE + '我的命盘：' + SLOGAN;
  var DEFAULT_VERSION = 'v1.0 · 原始推演';
  var DEFAULT_NAME = '我';
  var BRANCHES = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];

  /* ------------------------------ 基础工具 ------------------------------ */
  function isObj(v) { return !!v && typeof v === 'object'; }
  function isArr(v) { return Object.prototype.toString.call(v) === '[object Array]'; }

  function textOf(v) {
    if (v == null) return '';
    try { return String(v); } catch (e) { return ''; }
  }

  function trimText(v) {
    return textOf(v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function num(v) {
    if (v == null || v === '' || typeof v === 'boolean') return null;
    var n = Number(v);
    return isFinite(n) ? n : null;
  }

  function int0(v) {
    var n = num(v);
    return n == null ? 0 : Math.max(0, Math.round(n));
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  // 与 app.js 的 signed() 同口径：负号用 U+2212，保留一位小数
  function signed1(v) {
    var n = Number(v);
    if (!isFinite(n)) n = 0;
    return (n >= 0 ? '+' : '−') + Math.abs(n).toFixed(1);
  }

  function shareName(v) {
    var s = trimText(v);
    if (!s) return DEFAULT_NAME;
    return s.slice(0, 12);
  }

  function textList(v) {
    var arr = isArr(v) ? v : (typeof v === 'string' ? v.split(/[、,，\s]+/) : []);
    var out = [];
    for (var i = 0; i < arr.length; i++) {
      var s = trimText(arr[i]);
      if (s) out.push(s);
    }
    return out;
  }

  function xiText(v) {
    var arr = textList(v);
    var out = '';
    for (var i = 0; i < arr.length; i++) out += arr[i];
    return out.slice(0, 8);
  }

  function fmtDateTime(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) +
      ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  /* ------------------------------ 上下文归一 ------------------------------ */
  function safeCtx(ctx) {
    var c = isObj(ctx) ? ctx : {};
    var engine = isObj(c.engine) ? c.engine : {};
    return {
      isDemo: !!c.isDemo,
      model: isObj(c.model) ? c.model : {},
      summary: isObj(c.summary) ? c.summary : {},
      engine: engine,
      fields: isObj(engine.fields) ? engine.fields : {},
      bazi: isObj(engine.bazi) ? engine.bazi : {},
      profile: isObj(engine.profile) ? engine.profile : {},
      adjusted: isObj(c.adjusted) ? c.adjusted : null,
      band: isObj(c.summary) && isObj(c.summary.currentBand) ? c.summary.currentBand : {}
    };
  }

  /* ------------------------------ 指标提取 ------------------------------ */
  function metricsOf(c) {
    var adjList = c.adjusted && isArr(c.adjusted.candles) ? c.adjusted.candles : null;
    var baseObj = isObj(c.engine.base) ? c.engine.base : {};
    var baseList = isArr(baseObj.candles) ? baseObj.candles : null;
    var list = adjList || baseList || [];

    var idxRaw = num(c.engine.currentIdx);
    var idx = idxRaw == null ? 0 : Math.floor(idxRaw);
    if (idx < 0) idx = 0;
    if (list.length && idx > list.length - 1) idx = list.length - 1;

    var curCandle = list.length ? list[idx] : null;
    var baseCandle = baseList && baseList.length ? baseList[Math.min(idx, baseList.length - 1)] : null;

    var close = num(c.summary.currentClose);
    if (close == null && isObj(curCandle)) close = num(curCandle.close);
    var baseClose = num(c.summary.baseCurrent);
    if (baseClose == null && isObj(baseCandle)) baseClose = num(baseCandle.close);

    var deltaPct = null;
    if (close != null && baseClose != null && baseClose !== 0) deltaPct = (close / baseClose - 1) * 100;

    var score = num(c.summary.calibrationScore);
    if (score != null) score = Math.round(score);

    var birthYear = num(c.engine.birthYear);
    if (birthYear == null) {
      var bm = /^(\d{4})/.exec(textOf(c.profile.birthDate));
      if (bm) birthYear = Number(bm[1]);
    }
    var currentYear = num(c.engine.currentYear);
    if (currentYear == null && birthYear != null && list.length) currentYear = birthYear + idx;
    var currentAge = num(c.engine.currentAge);
    if (currentAge == null && currentYear != null && birthYear != null) currentAge = currentYear - birthYear + 1;

    return {
      list: list, idx: idx, close: close, baseClose: baseClose, deltaPct: deltaPct,
      score: score, birthYear: birthYear, currentYear: currentYear, currentAge: currentAge
    };
  }

  /* ------------------------------ 一句话分享文案 ------------------------------ */
  function fitShareLine(prefix, rawName, parts) {
    var name = rawName;
    var list = parts.slice();
    var headLen = prefix.length + NAMED_SUFFIX.length;

    function assemble(nm, arr) { return prefix + nm + NAMED_SUFFIX + arr.join(''); }
    function budget(arr) { return MAX_LINE - headLen - arr.join('').length; }

    var out = assemble(name, list);
    if (out.length <= MAX_LINE) return out;

    // 先压缩称呼，保留完整信息
    var room = budget(list);
    if (room >= 1) return assemble(name.slice(0, room), list);

    // 称呼压到 1 字仍放不下：从尾部依次舍弃 口号 → 大运句 → 日主/喜用句
    for (var i = list.length - 1; i >= 1; i--) {
      list[i] = '';
      room = budget(list);
      if (room >= 1) return assemble(name.slice(0, room), list);
    }

    out = assemble(name, list);
    return out.length > MAX_LINE ? out.slice(0, MAX_LINE - 1) + '…' : out;
  }

  function composeShareLine(ctx) {
    var c = safeCtx(ctx);
    var m = metricsOf(c);
    var prefix = c.isDemo ? TITLE_DEMO : TITLE;
    var name = shareName(c.profile.name);

    var parts = [];

    // 1) 现状：当前命势（较原始推演 pct），校准完成度 N%。
    var head = '';
    if (m.close != null) {
      head += '当前命势 ' + m.close.toFixed(2);
      if (m.deltaPct != null) {
        head += Math.abs(m.deltaPct) < 0.05
          ? '，与原始推演基本一致'
          : '（较原始推演 ' + signed1(m.deltaPct) + '%）';
      }
      head += m.score != null ? '，校准完成度 ' + m.score + '%。' : '。';
    } else if (m.score != null) {
      head += '校准完成度 ' + m.score + '%。';
    }
    parts.push(head);

    // 2) 日主 / 旺衰 / 喜用：甲木身弱，喜水木；
    var dm = trimText(c.fields.dayMaster);
    var st = trimText(c.fields.strengthText);
    var xi = xiText(c.fields.xi);
    var core = dm + st;
    if (xi) core += (core ? '，' : '') + '偏喜' + xi;
    parts.push(core ? core + '；' : '');

    // 3) 当前大运：眼下行辛亥运。/ 眼下尚在童限。
    var gz = trimText(c.band.gz);
    var bandLine = '';
    if (gz) bandLine = '眼下行' + gz + '运。';
    else if (isObj(c.summary.currentBand) || isObj(c.engine.base)) bandLine = '眼下尚在童限。';
    parts.push(bandLine);

    // 4) 口号
    parts.push(SLOGAN);

    return fitShareLine(prefix, name, parts);
  }

  function buildShareLine(ctx) {
    try {
      var line = composeShareLine(ctx);
      return typeof line === 'string' && line ? line : FALLBACK_LINE;
    } catch (e) {
      return FALLBACK_LINE;
    }
  }

  /* ------------------------------ 分享卡数据 ------------------------------ */
  function hourName(c) {
    var gz = c.bazi && isObj(c.bazi.gz) ? c.bazi.gz : {};
    var gzTime = trimText(gz.time);
    if (gzTime.length >= 2) return gzTime.charAt(1) + '时';
    var t = textOf(c.profile.time).split(':');
    var hh = num(t[0]);
    if (hh == null) return '';
    hh = ((Math.floor(hh) % 24) + 24) % 24;
    return BRANCHES[Math.floor(((hh + 1) % 24) / 2)] + '时';
  }

  function birthDisplay(c) {
    var raw = textOf(c.profile.birthDate).trim();
    if (!raw) {
      var st = trimText(c.bazi.solarText);
      return st ? '公历 ' + st : '';
    }
    var p = raw.split('-').map(Number);
    if (p.length < 3 || !isFinite(p[0]) || !isFinite(p[1]) || !isFinite(p[2])) return '公历 ' + raw;
    var shichen = c.profile.timeKnown === false ? '时辰不详（按午时暂排）' : hourName(c);
    return '公历 ' + p[0] + '.' + p[1] + '.' + p[2] + (shichen ? ' ' + shichen : '');
  }

  function buildSeries(list) {
    var series = [];
    for (var i = 0; i < list.length; i++) {
      var cd = isObj(list[i]) ? list[i] : {};
      var cl = num(cd.close);
      series.push({
        year: num(cd.year),
        close: cl == null ? 0 : Math.round(cl * 100) / 100,
        calibrated: !!cd.calibrated
      });
    }
    return series;
  }

  function composeCardData(ctx) {
    var c = safeCtx(ctx);
    var m = metricsOf(c);
    var now = new Date();

    var name = shareName(c.profile.name);
    var genderText = trimText(c.fields.genderText);
    var birth = birthDisplay(c);
    var currentYear = m.currentYear;
    var currentAge = m.currentAge;

    var metaParts = [];
    if (genderText) metaParts.push(genderText);
    if (birth) metaParts.push(birth);
    if (currentYear != null && currentAge != null) metaParts.push('当前 ' + currentYear + ' 流年 · 虚岁 ' + currentAge);
    else if (currentAge != null) metaParts.push('虚岁 ' + currentAge);
    var meta = metaParts.join(' · ') || '命盘';

    var versionLabel = trimText(c.model.versionLabel) || DEFAULT_VERSION;
    var score = m.score;
    var calibratedCount = int0(c.summary.calibratedCount);
    var totalNodes = int0(c.summary.totalNodes);
    if (!totalNodes && isArr(c.engine.nodes)) totalNodes = c.engine.nodes.length;

    var gz = trimText(c.band.gz);
    var hasBandInfo = !!(gz || isObj(c.summary.currentBand) || isObj(c.engine.base) || isObj(c.engine.fields) || isArr(c.engine.nodes));
    var bandGz = gz || (hasBandInfo ? '童限' : '—');
    var sYear = num(c.band.startYear), eYear = num(c.band.endYear);
    var bandRange = (sYear != null && eYear != null) ? (sYear + '–' + eYear) : '';

    var stats = [
      {
        label: '当前命势',
        value: m.close != null ? m.close.toFixed(2) : '—',
        sub: m.deltaPct != null ? ('较原始推演 ' + signed1(m.deltaPct) + '%') : '—'
      },
      {
        label: '校准完成度',
        value: score != null ? (score + '%') : '—',
        sub: versionLabel
      },
      {
        label: '当前大运',
        value: bandGz,
        sub: bandRange || '—'
      }
    ];

    return {
      name: name,
      meta: meta,
      dayMaster: trimText(c.fields.dayMaster),
      strengthText: trimText(c.fields.strengthText),
      xi: textList(c.fields.xi),
      ji: textList(c.fields.ji),
      versionLabel: versionLabel,
      score: score,
      calibratedCount: calibratedCount,
      totalNodes: totalNodes,
      leadText: textOf(c.model.leadText),
      sections: isArr(c.model.sections) ? c.model.sections.slice() : [],
      tags: isArr(c.model.tags) ? c.model.tags.slice() : [],
      stats: stats,
      series: buildSeries(m.list),
      currentIdx: m.idx,
      currentYear: currentYear,
      currentAge: currentAge,
      bandGz: bandGz,
      bandRange: bandRange,
      generatedAt: fmtDateTime(now),
      isDemo: c.isDemo
    };
  }

  function fallbackCard(ctx) {
    var isDemo = false;
    try { isDemo = !!ctx.isDemo; } catch (e) { /* noop */ }
    return {
      name: DEFAULT_NAME,
      meta: '命盘',
      dayMaster: '',
      strengthText: '',
      xi: [],
      ji: [],
      versionLabel: DEFAULT_VERSION,
      score: null,
      calibratedCount: 0,
      totalNodes: 0,
      leadText: '',
      sections: [],
      tags: [],
      stats: [
        { label: '当前命势', value: '—', sub: '—' },
        { label: '校准完成度', value: '—', sub: DEFAULT_VERSION },
        { label: '当前大运', value: '—', sub: '—' }
      ],
      series: [],
      currentIdx: 0,
      currentYear: null,
      currentAge: null,
      bandGz: '—',
      bandRange: '',
      generatedAt: fmtDateTime(new Date()),
      isDemo: isDemo
    };
  }

  function buildCardData(ctx) {
    try {
      return composeCardData(ctx);
    } catch (e) {
      return fallbackCard(ctx);
    }
  }

  /* ------------------------------ 导出 ------------------------------ */
  var API = {
    buildShareLine: buildShareLine,
    buildCardData: buildCardData
  };

  root.MingshiShare = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);

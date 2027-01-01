/* ==========================================================================
   命势 K-LINE · 视频故事桥（video-bridge.js）
   把当前排盘结果（window.MingshiApp.getCurrent()）转成视频模块共用的 Story 模型。
   只读：不修改任何排盘状态，不发请求，不写存储。
   导出：window.MingshiVideoBridge = { getCurrent(), hasResult() }
   ========================================================================== */
(function () {
  'use strict';

  function clampScore(v) {
    v = Number(v);
    if (!isFinite(v)) return 0;
    if (v < -2) v = -2;
    if (v > 2) v = 2;
    return Math.round(v * 100) / 100;
  }

  /* 从大运节点里均匀挑最多 8 个（保留首尾），不足则全取 */
  function pickDayunNodes(nodes, maxN) {
    var list = [];
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (n && n.type === 'dayun' && n.bandGz) list.push(n);
    }
    if (list.length <= maxN) return list;
    var out = [], step = (list.length - 1) / (maxN - 1);
    for (var k = 0; k < maxN; k++) out.push(list[Math.round(k * step)]);
    return out;
  }

  function buildStory() {
    if (typeof window.MingshiApp === 'undefined' || !window.MingshiApp || typeof window.MingshiApp.getCurrent !== 'function') return null;
    var cur = null;
    try { cur = window.MingshiApp.getCurrent(); } catch (e) { cur = null; }
    if (!cur || !cur.engine) return null;
    var engine = cur.engine, summary = cur.summary || {};
    var profile = engine.profile || {};
    var name = String(profile.name || '').replace(/^\s+|\s+$/g, '') || '我';
    var genderText = profile.gender === 'female' ? '坤造' : '乾造';
    var strengthText = engine.strengthText || '';
    var xi = (engine.xi && engine.xi.length) ? engine.xi.join('、') : '';

    var picked = pickDayunNodes(engine.nodes || [], 8);
    if (picked.length < 3) {
      // 大运节点异常少时，退用关键流年节点补齐
      var extra = [];
      var all = engine.nodes || [];
      for (var i = 0; i < all.length && extra.length < 6; i++) {
        if (all[i] && all[i].type !== 'dayun' && all[i].bandGz) extra.push(all[i]);
      }
      picked = picked.concat(extra).slice(0, 8);
    }
    var nodes = [];
    for (var j = 0; j < picked.length; j++) {
      var n = picked[j];
      var year = Number(n.startYear || n.year) || 0;
      var age = Number(n.startAge != null ? n.startAge : n.age) || 0;
      var label = String(n.shortTitle || n.title || '转折').slice(0, 10);
      var head = String(n.predLabel || '');
      var span = (n.startYear && n.endYear && n.startYear !== n.endYear) ? (n.startYear + '–' + n.endYear) : String(n.startYear || n.year || '');
      var text = (head ? head + ' · ' : '') + span;
      nodes.push({
        year: year,
        age: age,
        score: clampScore(n.predSentiment),
        label: label,
        text: text.slice(0, 22),
        tag: (n.predSentiment > 0.3 ? 'up' : (n.predSentiment < -0.3 ? 'down' : 'flat'))
      });
    }

    var y0 = Number(engine.birthYear) || 0;
    var y1 = y0 + (Number(engine.maxAge) || 98);
    var calScore = Number(summary.calibrationScore) || 0;
    var hasCal = !!summary.hasCalibration;

    var hook = '如果把这一生，画成一根根 K 线';

    var caption = '用 K 线看一生：' + name + '，' + (strengthText || '命盘一张') +
      (xi ? '，偏喜 ' + xi : '') +
      (hasCal ? '；校准完成度 ' + calScore + '%，曲线已按真实经历重算' : '；校准完成度 ' + calScore + '%') +
      '。你人生最高的那根 K 线，落在哪一年？';

    return {
      kind: 'user',
      id: 'user',
      name: name,
      title: genderText + (strengthText ? ' · ' + strengthText : ''),
      era: '今',
      years: { start: y0, end: y1 },
      nodes: nodes,
      hook: hook,
      turn: '大运一转，斜率就换了个方向',
      outro: '人生是长线，别在最低点清仓',
      caption: caption,
      hashtags: ['#命势K线', '#人生K线', '#K线', '#传统文化'],
      music: 'auto',
      theme: 'gold',
      source: ''
    };
  }

  window.MingshiVideoBridge = {
    getCurrent: function () {
      try { return buildStory(); } catch (e) { return null; }
    },
    hasResult: function () {
      try { return !!buildStory(); } catch (e) { return false; }
    }
  };
})();

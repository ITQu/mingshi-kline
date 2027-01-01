/* 命势 K-LINE · video-share.js — 视频文案/话题/平台发布引导（ES5，零依赖，零网络）
   window.MingshiVideoShare: captionFor(story), platforms(), platformById(id), stepsFor(id),
   copyText(text)->Promise<boolean>, copyCaption(story), isMobile(), shareTargets(), fallbackNote()
   不读写 localStorage、不发请求、不代登录或发布；导出见 video-export.js。 */
(function (root) {
  'use strict';

  var VERSION = 1;
  var QUESTION = '你人生最低的那根 K 线是哪一年？';
  var MAIN_MAX = 60, TOTAL_MAX = 160, TAG_MAX = 8, TAG_MIN = 3, TAG_BODY_MAX = 10;
  var BRAND_TAGS = ['#命势K线', '#人生K线'];
  var FIGURE_TAGS = ['#历史人物'], USER_TAGS = ['#命盘', '#人生复盘'];

  // 禁用词 → 安全替换（替换结果本身不含禁用词）
  var BAN = ['最准', '百分百', '必涨', '稳赚', '改运', '改命', '保证', '震惊', '必看', '速看', '稳赢', '躺赢'];
  var SAFE = ['更贴近', '往往', '上行', '长期', '调整', '改写', '力求', '意外', '值得看', '先看', '稳健', '顺势'];

  var PLATFORMS = [
    {
      id: 'douyin', name: '抖音', aspect: '9:16',
      howTo: '保存视频 → 点系统分享 → 选抖音上传',
      note: '发布入口在抖音 App 内最稳（创作者网页端对账号有限制）；竖屏 9:16，前 3 秒定钩子。',
      steps: [
        '点「保存视频」存到手机（电脑上先传到手机）',
        '相册里选中视频，点系统分享 → 选抖音',
        '抖音内点「+」→ 相册 → 选该视频',
        '粘贴复制的文案与话题，选封面后发布'
      ]
    },
    {
      id: 'xiaohongshu', name: '小红书', aspect: '9:16',
      howTo: '保存视频 → 打开小红书 → 发布笔记选视频',
      note: '创作服务平台网页端可上传视频笔记，单条建议 ≤ 60 秒；封面用首帧或命势卡。',
      steps: [
        '点「保存视频」存到本地',
        '小红书点「+」→ 选视频（网页端进创作服务平台）',
        '粘贴文案与话题（留 3–6 个），选封面后发布'
      ]
    },
    {
      id: 'wechat-channels', name: '视频号', aspect: '9:16',
      howTo: '保存视频 → 微信内打开视频号 → 发表视频',
      note: '需在微信内或视频号助手上传，普通浏览器网页不能直接发布；描述前两行写钩子。',
      steps: [
        '点「保存视频」存到手机',
        '微信 → 发现 → 视频号 → 右上角「发表视频」',
        '相册选视频，填描述与话题后发布'
      ]
    },
    {
      id: 'bilibili', name: 'B站', aspect: '9:16',
      howTo: '保存视频 → 打开 B 站投稿页 → 上传视频',
      note: 'member.bilibili.com 投稿页可直接上传；竖屏建议投「短视频」或知识·人文历史分区。',
      steps: [
        '点「保存视频」存到电脑或手机',
        '电脑开 B 站投稿页（手机用 App 内「投稿」）',
        '上传视频，标题用钩子句，简介粘贴文案与话题',
        '选分区与封面，提交审核'
      ]
    },
    {
      id: 'kuaishou', name: '快手', aspect: '9:16',
      howTo: '保存视频 → 打开快手 → 「+」选相册上传',
      note: '发布需在快手 App 内；文案与话题可直接粘贴，封面别堆大段文字。',
      steps: [
        '点「保存视频」存到手机',
        '快手右上角「+」→ 相册 → 选视频',
        '粘贴文案与话题，选封面后发布'
      ]
    }
  ];
  var MOBILE_ORDER = ['douyin', 'kuaishou', 'xiaohongshu', 'wechat-channels', 'bilibili'];
  var DESKTOP_ORDER = ['xiaohongshu', 'wechat-channels', 'bilibili', 'douyin', 'kuaishou'];

  function isArr(v) { return Object.prototype.toString.call(v) === '[object Array]'; }
  function str(v) { return v == null ? '' : String(v); }
  function chars(s) { return typeof Array.from === 'function' ? Array.from(s) : s.split(''); }
  function clen(s) { return chars(s).length; }
  function cut(s, max) {
    var a = chars(s);
    if (a.length <= max) return s;
    return max <= 1 ? (a[0] || '') : a.slice(0, max - 1).join('') + '…';
  }
  function hasBan(s) {
    for (var i = 0; i < BAN.length; i++) { if (s.indexOf(BAN[i]) >= 0) return true; }
    return false;
  }
  // 去禁用词并压成单行
  function scrub(v) {
    var out = str(v), i, guard;
    for (i = 0; i < BAN.length; i++) {
      guard = 0;
      while (out.indexOf(BAN[i]) >= 0 && guard++ < 20) out = out.replace(BAN[i], SAFE[i]);
    }
    return out.replace(/[\u0000-\u001f\u007f\u200b-\u200f\ufeff]/g, ' ')
      .replace(/[ \t\u3000]+/g, ' ').replace(/\s*\n\s*/g, ' ').trim();
  }

  // 话题
  function cleanTag(raw) {
    var s = str(raw).replace(/^[#＃\s]+/, '').replace(/[#＃\s]+$/, '')
      .replace(/[，,。.、;；:：!！?？'"“”‘’()（）\[\]【】<>《》]/g, '');
    if (!s || clen(s) > TAG_BODY_MAX || hasBan(s) || /^\d+$/.test(s)) return '';
    return '#' + s;
  }
  function parseTags(input) {
    var raw = isArr(input) ? input : (typeof input === 'string' ? [input] : []);
    var out = [], i, k, parts, t;
    for (i = 0; i < raw.length; i++) {
      parts = str(raw[i]).split(/[#＃,，、;；\s]+/);
      for (k = 0; k < parts.length; k++) { t = cleanTag(parts[k]); if (t) out.push(t); }
    }
    return out;
  }

  // 文案
  function mainFromStory(s) {
    var rawCap = str(s.caption);
    var inline = rawCap.match(/#[^\s#＃]+/g) || [];
    var cap = scrub(rawCap.replace(/#[^\s#＃]+/g, ' ')).replace(/[\s，,、；;：:]+$/, '');
    var out = cap;
    if (!out) {
      var name = cut(scrub(s.name) || (s.kind === 'figure' ? '这位古人' : '我'), 10);
      var hook = scrub(s.hook), turn = scrub(s.turn), outro = scrub(s.outro);
      if (hook) out = '把「' + name + '」的一生做成 K 线：' + hook;
      else if (turn) out = '把「' + name + '」的一生做成 K 线，然后，' + turn;
      else if (outro) out = '把「' + name + '」的一生做成 K 线：' + outro;
      else out = '把「' + name + '」的一生做成 K 线，红是上行，绿是回落';
    }
    return { text: cut(out, MAIN_MAX), inlineTags: inline };
  }
  function tagListFor(s, inlineTags) {
    var src = [];
    if (isArr(inlineTags)) src = src.concat(inlineTags);
    if (isArr(s.hashtags)) src = src.concat(s.hashtags);
    else if (typeof s.hashtags === 'string') src = src.concat(parseTags(s.hashtags));
    var incoming = parseTags(src);
    var preset = BRAND_TAGS.concat(s.kind === 'user' ? USER_TAGS : FIGURE_TAGS);
    var out = [], seen = {}, i;
    function push(t) {
      var key = t.toLowerCase();
      if (seen[key] || out.length >= TAG_MAX) return;
      seen[key] = true;
      out.push(t);
    }
    for (i = 0; i < incoming.length && out.length < Math.min(incoming.length, 5); i++) push(incoming[i]);
    for (i = 0; i < preset.length; i++) push(preset[i]);
    var filler = FIGURE_TAGS.concat(['#人生K线', '#命势K线']);
    for (i = 0; i < filler.length && out.length < TAG_MIN; i++) push(filler[i]);
    return out;
  }
  function captionFor(story) {
    try {
      var s = (story && typeof story === 'object') ? story : {};
      var main = mainFromStory(s);
      var tags = tagListFor(s, main.inlineTags);
      var text = main.text;
      var tagLine = tags.join(' ');
      var total = clen(text) + clen(QUESTION) + tagLine.length + 2;
      while (total > TOTAL_MAX && tags.length > TAG_MIN) {
        tags.pop();
        tagLine = tags.join(' ');
        total = clen(text) + clen(QUESTION) + tagLine.length + 2;
      }
      if (total > TOTAL_MAX) text = cut(text, Math.max(8, clen(text) - (total - TOTAL_MAX) - 1));
      return text + '\n' + QUESTION + '\n' + tagLine;
    } catch (e) {
      return '把一生做成 K 线，起落都是经历\n' + QUESTION + '\n' + BRAND_TAGS.join(' ') + ' ' + FIGURE_TAGS[0];
    }
  }

  // 平台表
  function clone(p) {
    return { id: p.id, name: p.name, aspect: p.aspect, howTo: p.howTo, note: p.note, steps: p.steps.slice() };
  }
  function platformById(id) {
    var want = str(id).toLowerCase();
    for (var i = 0; i < PLATFORMS.length; i++) { if (PLATFORMS[i].id === want) return clone(PLATFORMS[i]); }
    return null;
  }
  function platforms() {
    var out = [];
    for (var i = 0; i < PLATFORMS.length; i++) out.push(clone(PLATFORMS[i]));
    return out;
  }
  function stepsFor(id) {
    var p = platformById(id);
    if (p) return p.steps;
    return [
      '点「保存视频」，把成片存到本地相册或电脑',
      '打开目标平台 App（或创作平台网页），选择上传视频',
      '粘贴已复制的文案与话题，选封面后发布'
    ];
  }

  // 复制
  function legacyCopy(s) {
    var doc = root.document;
    try {
      if (!doc || !doc.body || typeof doc.createElement !== 'function') return false;
      var ta = doc.createElement('textarea');
      ta.value = s;
      if (typeof ta.setAttribute === 'function') ta.setAttribute('readonly', 'readonly');
      if (ta.style) { ta.style.position = 'fixed'; ta.style.top = '-1000px'; ta.style.left = '-1000px'; ta.style.opacity = '0'; }
      doc.body.appendChild(ta);
      var ok = false;
      try {
        if (typeof ta.focus === 'function') ta.focus();
        if (typeof ta.select === 'function') ta.select();
        if (typeof ta.setSelectionRange === 'function') { try { ta.setSelectionRange(0, s.length); } catch (e1) { /* noop */ } }
        ok = !!(doc.execCommand && doc.execCommand('copy'));
      } catch (e2) { ok = false; }
      try { doc.body.removeChild(ta); } catch (e3) { /* noop */ }
      return !!ok;
    } catch (e) { return false; }
  }
  // Promise<boolean>：navigator.clipboard.writeText 优先，失败降级 textarea + execCommand
  function copyText(text) {
    var s = str(text);
    if (!s) return Promise.resolve(false);
    return new Promise(function (resolve) {
      var done = false;
      function finish(v) { if (!done) { done = true; resolve(!!v); } }
      var cb = root.navigator && root.navigator.clipboard;
      if (cb && typeof cb.writeText === 'function') {
        var p = null;
        try { p = cb.writeText(s); } catch (e) { p = null; }
        if (p && typeof p.then === 'function') {
          p.then(function () { finish(true); }, function () { finish(legacyCopy(s)); });
          return;
        }
      }
      finish(legacyCopy(s));
    });
  }
  function copyCaption(story) { return copyText(captionFor(story)); }

  // 环境
  function isMobile() {
    try {
      var nav = root.navigator;
      if (nav && nav.userAgentData && nav.userAgentData.mobile === true) return true;
      return /Android|iPhone|iPad|iPod|Mobile|HarmonyOS|Windows Phone/i.test(str(nav && nav.userAgent));
    } catch (e) { return false; }
  }
  function shareTargets() {
    var order = isMobile() ? MOBILE_ORDER : DESKTOP_ORDER;
    var out = [];
    for (var i = 0; i < order.length; i++) { var p = platformById(order[i]); if (p) out.push(p); }
    return out;
  }
  function fallbackNote() {
    return '导出格式取决于浏览器：Chrome/Edge 一般导出 WebM，较新的 iOS Safari 可能存为 MP4 或只能调起系统分享；旧浏览器不支持站内录制时，请改用「命势卡」PNG 分享。系统分享（navigator.share）需 HTTPS，主要手机浏览器可用；桌面端请先保存到本地，再到各平台 App 或网页上传。本站不代登录，也不会替你发布。';
  }

  var API = {
    version: VERSION, QUESTION: QUESTION, captionFor: captionFor, platforms: platforms,
    platformById: platformById, stepsFor: stepsFor, copyText: copyText, copyCaption: copyCaption,
    isMobile: isMobile, shareTargets: shareTargets, fallbackNote: fallbackNote
  };
  root.MingshiVideoShare = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);

/* 命势 K-LINE · 视频录制导出与系统分享 → window.MingshiVideoExport
   纯原生零依赖，不读写存储、不加载外部资源，仅 download 内临时建 <a>。
   对接：renderer.canvas / drawAt(t) / duration；music.output(AudioNode) / start(ctx, when) / stop()。 */
(function (root) {
  'use strict';
  if (!root) { return; }

  var REASON_NO_MIME = '当前浏览器不支持在站内生成视频，请用 Chrome / Edge / 安卓浏览器，或保存命势卡图片分享';
  var REASON_NO_API = '当前浏览器不支持在站内生成视频（缺少 MediaRecorder 或 canvas.captureStream），请用 Chrome / Edge / Safari，或保存命势卡图片分享';

  var CANDIDATES = [
    { mime: 'video/webm;codecs=vp9,opus', ext: 'webm' },
    { mime: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { mime: 'video/mp4', ext: 'mp4' }
  ];

  var VIDEO_BPS = 6000000, AUDIO_BPS = 128000;
  var TAIL = 0.15;       /* 到点后再录 150ms */
  var LEAD = 0.05;       /* 配乐延后 50ms 起播，对齐 t=0 */
  var TIMESLICE = 500;   /* 数据块间隔 */
  var REPORT_GAP = 100;  /* 进度节流约 10 次/秒 */

  var cached = null, busy = false; /* 探测缓存 / 单路录制锁 */

  function isFn(v) { return typeof v === 'function'; }
  function now() {
    return (typeof performance !== 'undefined' && isFn(performance.now)) ? performance.now() : Date.now();
  }
  function hasChinese(s) { return /[\u4e00-\u9fff]/.test(s); }

  /* 中文业务消息原样保留，否则加前缀 */
  function toError(prefix, err) {
    var m = (err && err.message) ? String(err.message) : '';
    if (m && hasChinese(m)) { return (err instanceof Error) ? err : new Error(m); }
    return new Error(prefix + (m ? '：' + m : ''));
  }

  function probe() {
    var MR = root.MediaRecorder;
    var hasMR = typeof MR !== 'undefined' && MR !== null && isFn(MR.isTypeSupported);
    var hasCap = typeof root.HTMLCanvasElement !== 'undefined' && root.HTMLCanvasElement &&
      root.HTMLCanvasElement.prototype && isFn(root.HTMLCanvasElement.prototype.captureStream);
    var hasMS = isFn(root.MediaStream);
    if (!hasMR || !hasCap || !hasMS) { return { ok: false, mime: '', ext: '', reason: REASON_NO_API }; }
    for (var i = 0; i < CANDIDATES.length; i++) {
      var c = CANDIDATES[i], yes = false;
      try { yes = MR.isTypeSupported(c.mime) === true; } catch (e) { yes = false; }
      if (yes) { return { ok: true, mime: c.mime, ext: c.ext, reason: '' }; }
    }
    return { ok: false, mime: '', ext: '', reason: REASON_NO_MIME };
  }
  function supported() {
    if (!cached) { cached = probe(); }
    return { ok: cached.ok, mime: cached.mime, ext: cached.ext, reason: cached.reason };
  }

  /* resume() 可能永远 pending，最多等 ms 毫秒 */
  function resumeCtx(ac, ms) {
    return new Promise(function (resolve) {
      var settled = false;
      function fin() { if (!settled) { settled = true; resolve(); } }
      try {
        var p = ac.resume();
        if (p && isFn(p.then)) { p.then(fin, fin); }
      } catch (e) { fin(); return; }
      setTimeout(fin, ms || 500);
    });
  }

  async function record(opts) {
    opts = opts || {};
    var sup = supported();
    if (!sup.ok) { throw new Error(sup.reason || REASON_NO_MIME); }
    if (busy) { throw new Error('正在生成视频，请稍候再试'); }

    var renderer = opts.renderer || null;
    if (!renderer || !isFn(renderer.drawAt)) { throw new Error('录制失败：缺少画面渲染器（renderer.drawAt）'); }
    var canvas = opts.canvas || renderer.canvas || null;
    if (!canvas || !isFn(canvas.captureStream)) { throw new Error('录制失败：找不到可录制的画布（需要 canvas.captureStream）'); }
    if (!(canvas.width > 0) || !(canvas.height > 0)) { throw new Error('录制失败：画布尺寸为 0，无法录制'); }

    var duration = Number(opts.duration);
    if (!(duration > 0) || !isFinite(duration)) { duration = Number(renderer.duration); }
    if (!(duration > 0) || !isFinite(duration)) { throw new Error('录制失败：视频时长无效'); }
    duration = Math.round(duration * 1000) / 1000;

    var fps = Math.round(Number(opts.fps) || 30);
    if (!(fps >= 1)) { fps = 30; }
    if (fps > 60) { fps = 60; }

    var onProgress = isFn(opts.onProgress) ? opts.onProgress : null;
    var signal = opts.signal || null;
    var music = opts.music || null;
    var MR = root.MediaRecorder;
    if (signal && signal.aborted) { throw new Error('录制已取消'); }

    var closed = false, done = false, raf = 0, watchdog = 0;
    var recorder = null, stream = null, videoTrack = null;
    var ac = null, ownCtx = false, msDest = null, monitor = null, src = null;
    var audioUsed = false, chunks = [];
    var abortHandler = null;

    /* 幂等清理：停配乐→停录制器→断连→停轨→关 ctx */
    function teardown() {
      if (closed) { return; }
      closed = true;
      busy = false;
      try { if (watchdog) { clearTimeout(watchdog); watchdog = 0; } } catch (e0) {}
      try { if (raf && isFn(root.cancelAnimationFrame)) { root.cancelAnimationFrame(raf); } raf = 0; } catch (e1) {}
      if (signal && abortHandler && isFn(signal.removeEventListener)) {
        try { signal.removeEventListener('abort', abortHandler); } catch (e2) {}
      }
      try { if (music && isFn(music.stop)) { music.stop(); } } catch (e3) {}
      try {
        if (recorder) {
          recorder.ondataavailable = null; recorder.onstop = null; recorder.onerror = null;
          if (recorder.state && recorder.state !== 'inactive') { recorder.stop(); }
        }
      } catch (e4) {}
      try { if (src && msDest && isFn(src.disconnect)) { src.disconnect(msDest); } } catch (e5) {}
      try { if (src && monitor && isFn(src.disconnect)) { src.disconnect(monitor); } } catch (e6) {}
      try { if (monitor) { if (isFn(monitor.disconnect)) { monitor.disconnect(); } monitor = null; } } catch (e7) {}
      try {
        if (msDest && msDest.stream) {
          var ats = msDest.stream.getAudioTracks();
          for (var i = 0; i < ats.length; i++) { try { ats[i].stop(); } catch (e8) {} }
        }
      } catch (e9) {}
      try { if (videoTrack) { videoTrack.stop(); } } catch (e10) {}
      try {
        if (stream) {
          var trs = stream.getTracks();
          for (var j = 0; j < trs.length; j++) { try { trs[j].stop(); } catch (e11) {} }
        }
      } catch (e12) {}
      /* 只关自建 ctx，配乐模块的 ctx 归它自己 */
      try {
        if (ac && ownCtx && ac.state !== 'closed' && isFn(ac.close)) {
          var p = ac.close();
          if (p && isFn(p.catch)) { p.catch(function () {}); }
        }
      } catch (e13) {}
      ac = null; msDest = null; src = null; recorder = null; stream = null; videoTrack = null;
    }

    busy = true;
    try {
      /* 1) 视频轨 */
      var cap = canvas.captureStream(fps);
      videoTrack = (cap && isFn(cap.getVideoTracks)) ? cap.getVideoTracks()[0] : null;
      if (!videoTrack) { throw new Error('录制失败：画布没有输出视频轨'); }
      stream = new root.MediaStream([videoTrack]);

      /* 2) 音频轨：output → MediaStreamDestination + 0 增益监听位 */
      if (music) {
        try { if (music.output) { src = music.output; } } catch (eA) { src = null; }
        if (src) {
          /* 跨 ctx 不可连线：复用 output 的 ctx，否则新建 */
          try { if (src.context) { ac = src.context; ownCtx = false; } } catch (eB) { ac = null; }
          if (!ac) {
            var AC = root.AudioContext || root.webkitAudioContext;
            if (isFn(AC)) { try { ac = new AC(); ownCtx = true; } catch (eC) { ac = null; ownCtx = false; } }
          }
          if (ac && ac.state === 'suspended' && isFn(ac.resume)) { await resumeCtx(ac, 500); }
          if (ac && ac.state === 'running') {
            try {
              msDest = ac.createMediaStreamDestination();
              monitor = ac.createGain();
              monitor.gain.value = 0;
              src.connect(msDest);
              src.connect(monitor);
              monitor.connect(ac.destination);
              var ats = msDest.stream.getAudioTracks();
              for (var a = 0; a < ats.length; a++) { stream.addTrack(ats[a]); }
              audioUsed = ats.length > 0;
            } catch (eE) { audioUsed = false; }
          }
        }
      }

      /* 3) 录制器 */
      var ropts = { mimeType: sup.mime, videoBitsPerSecond: VIDEO_BPS, audioBitsPerSecond: AUDIO_BPS };
      try {
        recorder = new MR(stream, ropts);
      } catch (eG) {
        try { recorder = new MR(stream, { mimeType: sup.mime }); }
        catch (eH) { throw new Error('录制失败：无法创建录制器（' + ((eG && eG.message) || '参数不被支持') + '）'); }
      }
      if (!recorder || !isFn(recorder.start) || !isFn(recorder.stop)) { throw new Error('录制失败：无法创建录制器'); }

      /* 4) 先画 t=0 首帧 */
      renderer.drawAt(0);
    } catch (err) {
      teardown();
      throw toError('录制失败', err);
    }
    if (signal && signal.aborted) { teardown(); throw new Error('录制已取消'); }

    return await new Promise(function (resolve, reject) {
      function fail(msg) {
        if (done) { return; }
        done = true;
        teardown();
        reject(new Error(msg));
      }

      abortHandler = function () { fail('录制已取消'); };
      if (signal && isFn(signal.addEventListener)) {
        try { signal.addEventListener('abort', abortHandler); } catch (e0) {}
      }
      if (signal && signal.aborted) { fail('录制已取消'); return; }

      recorder.ondataavailable = function (ev) {
        if (ev && ev.data && ev.data.size > 0) { chunks.push(ev.data); }
      };
      recorder.onerror = function (ev) {
        var er = (ev && (ev.error || (ev.target && ev.target.error))) || ev;
        var nm = (er && er.name) ? String(er.name) : '未知错误';
        var dm = (er && er.message) ? '：' + er.message : '';
        fail('录制失败：录制器出错（' + nm + dm + '）');
      };
      recorder.onstop = function () {
        if (done) { teardown(); return; }
        done = true;
        var type = '';
        try { type = (recorder && recorder.mimeType) || sup.mime; } catch (e1) { type = sup.mime; }
        var blob = null;
        try { blob = new Blob(chunks, { type: type || 'video/webm' }); } catch (e2) { blob = null; }
        var bytes = blob ? blob.size : 0;
        teardown();
        if (!blob || !bytes) { reject(new Error('录制失败：没有采集到视频数据，请确认页面保持在前台后重试')); return; }
        var mime = type || 'video/webm';
        resolve({ blob: blob, mime: mime, ext: /mp4/i.test(mime) ? 'mp4' : 'webm', bytes: bytes, seconds: duration, audio: audioUsed });
      };

      function finishStop() {
        try {
          if (!recorder || !recorder.state || recorder.state === 'inactive') { throw new Error('录制器状态异常'); }
          recorder.stop();
        } catch (e3) {
          fail('录制失败：结束录制时出错（' + ((e3 && e3.message) || '未知原因') + '）');
        }
      }

      /* 5) 启动录制 */
      try {
        recorder.start(TIMESLICE);
      } catch (e4) {
        fail('录制失败：无法开始录制（' + ((e4 && e4.message) || '未知原因') + '）');
        return;
      }

      /* 6) 对齐：配乐在 currentTime+LEAD 起播，即视频 t=0 */
      var wall0 = 0;
      try {
        if (audioUsed && music && isFn(music.start)) {
          var when = ac.currentTime + LEAD;
          wall0 = now() + LEAD * 1000;
          music.start(ac, when);
        } else {
          wall0 = now();
        }
      } catch (e5) {
        fail('录制失败：配乐启动失败（' + ((e5 && e5.message) || '未知原因') + '）');
        return;
      }

      /* 7) rAF 循环：每帧必调 drawAt(t) */
      var endAt = duration + TAIL;
      var lastReport = -1e9;

      function tick() {
        if (done) { return; }
        var n = now();
        var el = (n - wall0) / 1000;
        if (el < 0) { el = 0; }
        var t = el > duration ? duration : el;
        try {
          renderer.drawAt(t);
        } catch (e6) {
          fail('录制失败：画面绘制出错（' + ((e6 && e6.message) || '未知错误') + '）');
          return;
        }
        var ending = el >= endAt;
        if (onProgress && (ending || (n - lastReport) >= REPORT_GAP)) {
          lastReport = n;
          var p = duration > 0 ? (t / duration) : 1;
          p = p < 0 ? 0 : (p > 1 ? 1 : p);
          try { onProgress(ending ? 1 : p); } catch (e7) {}
        }
        if (ending) { finishStop(); return; }
        raf = root.requestAnimationFrame(tick);
      }

      watchdog = setTimeout(function () {
        fail('录制超时：录制进程超过预期时间仍未结束，请重试');
      }, Math.ceil((duration + TAIL) * 1000) + 8000);

      raf = root.requestAnimationFrame(tick);
    });
  }

  function stamp() {
    var d = new Date();
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return String(d.getFullYear()) + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
  }
  function extOf(blob, ext) {
    if (ext) { return String(ext).replace(/^\./, ''); }
    return /mp4/i.test((blob && blob.type) ? String(blob.type) : '') ? 'mp4' : 'webm';
  }
  function fixName(filename, blob) {
    var name = filename ? String(filename).replace(/[\\\/:*?"<>|\r\n]+/g, '_').trim() : '';
    var ext = extOf(blob);
    if (!name) { return '命势K线-' + stamp() + '.' + ext; }
    if (!/\.(webm|mp4|mov|mkv|m4v)$/i.test(name)) { name += '.' + ext; }
    return name;
  }

  function download(blob, filename) {
    var name = fixName(filename, blob);
    if (!blob || typeof document === 'undefined' || typeof URL === 'undefined' || !isFn(URL.createObjectURL)) { return name; }
    var url = null;
    try { url = URL.createObjectURL(blob); } catch (e0) { return name; }
    try {
      var a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.rel = 'noopener';
      a.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
      (document.body || document.documentElement).appendChild(a);
      a.click();
      setTimeout(function () {
        try { if (a.parentNode) { a.parentNode.removeChild(a); } } catch (e1) {}
        try { URL.revokeObjectURL(url); } catch (e2) {}
      }, 4000);
    } catch (e3) {
      try { URL.revokeObjectURL(url); } catch (e4) {}
    }
    return name;
  }

  async function shareFile(blob, filename, opts) {
    opts = opts || {};
    var name = fixName(filename, blob);
    var title = opts.title ? String(opts.title) : '命势 K-LINE · 人生 K 线视频';
    var text = opts.text ? String(opts.text) : '';
    var nav = (typeof navigator !== 'undefined') ? navigator : null;

    var file = null;
    if (blob) {
      try { if (isFn(root.File)) { file = new root.File([blob], name, { type: blob.type || 'video/webm' }); } }
      catch (e0) { file = null; }
    }

    var canShareFiles = false;
    if (file && nav && isFn(nav.share) && isFn(nav.canShare)) {
      try { canShareFiles = nav.canShare({ files: [file] }) === true; } catch (e1) { canShareFiles = false; }
    }

    if (canShareFiles) {
      try {
        var payload = { files: [file], title: title };
        if (text) { payload.text = text; }
        await nav.share(payload);
        return { shared: true, method: 'web-share', reason: '' };
      } catch (err) {
        var nm = (err && err.name) ? String(err.name) : '';
        if (nm === 'AbortError') { return { shared: false, method: 'web-share', reason: '已取消分享' }; }
        download(blob, name);
        return { shared: false, method: 'download', reason: '系统分享未完成（' + (nm || '未知原因') + '），已改为下载' };
      }
    }

    download(blob, name);
    return { shared: false, method: 'download', reason: '当前环境不支持系统分享，已改为下载' };
  }

  root.MingshiVideoExport = { supported: supported, record: record, download: download, shareFile: shareFile };
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));

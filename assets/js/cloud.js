/* ==========================================================================
   命势 K-LINE · 可选云同步适配层（assets/js/cloud.js）
   --------------------------------------------------------------------------
   定位：给「我的命盘」存档做一份可选的云端备份。默认完全休眠——
   页面没有定义 window.MINGSHI_CLOUD（或 enabled 不为 true、或配置还是示例占位值）时：
     · available() 返回 false
     · 零网络请求；不读写任何 localStorage；不监听任何事件；不改任何内置对象

   启用后只做一件事：把 localStorage['mingshi.kline.own.v2'] 这一份存档
   （{profile, records, journal, savedAt}）原样 UPSERT 到 Supabase 的
   mingshi_snapshots 表。只碰这一张表、只读写本设备 device_id 的那一行；
   不引入任何 SDK，只用 fetch 调 Supabase REST（/rest/v1/<table>）。

   接入方式、免费额度与隐私说明：docs/DB-FREE.md
   建表 SQL / RLS / 90 天清理：supabase/schema.sql

   对外接口（window.MingshiCloud）：
     available()        → boolean        配置是否可用（不发请求）
     init(opts)         → boolean        载入/替换配置；启用且 autoMirror 时开始自动镜像
     pull()             → Promise<{ok, found, restored, payload, updatedAt, error?, status?}>
     push(snapshot?)    → Promise<{ok, at?, status?, error?}>   snapshot 缺省取本机存档
     sync()             → Promise<{ok, action, ...}>            action: pushed|restored|noop|none|error
     getStatus()        → 状态快照（调试 / 验收用，纯本地读取）

   约定：所有失败都静默降级为 {ok:false, error}——不抛错、不弹窗、不阻塞页面。
   只写两个 key：'mingshi.kline.device'（随机设备 ID）与（云端更新时）'mingshi.kline.own.v2'。
   ========================================================================== */
(function () {
  'use strict';

  /* 已加载过就不再重复包装（防止脚本被重复引入时 setItem 被套两层、推送两次） */
  if (window.MingshiCloud && typeof window.MingshiCloud.getStatus === 'function') return;

  var VERSION = '1.0.0';

  /* 只认这两个 key：app.js 的存档 key（同名常量见 assets/js/app.js:15）与设备 ID */
  var STORE_OWN = 'mingshi.kline.own.v2';
  var STORE_DEVICE = 'mingshi.kline.device';

  var DEFAULT_TABLE = 'mingshi_snapshots';
  var TABLE_RE = /^[A-Za-z_][A-Za-z0-9_]{0,62}$/;   // 表名拼进 URL 路径，必须是安全标识符
  var DEVICE_RE = /^[A-Za-z0-9_-]{8,64}$/;
  var BIRTH_RE = /^\d{4}-\d{2}-\d{2}$/;

  var DEBOUNCE_MS = 1500;   // 本地存档写入后，合并多久内的连续改动再推送
  var RETRY_MS = 600;       // 上一次推送还在路上时，稍后再看
  var TIMEOUT_MS = 8000;    // 单次请求超时（AbortController）
  var MAX_PAYLOAD_CHARS = 60000; // 存档 JSON 超过这个长度就不镜像（免费库防刷 + keepalive 体积限制）

  /* 示例/占位值：照抄文档示例没替换 → 视同未配置，一个请求都不发 */
  var PLACEHOLDER_RE = /(xxx+|your[-_]?(?:project|supabase|url|key|anon|table)|placeholder|replace[-_]?me|example\.(?:com|org)|todo[-_]?fill)/i;

  /* ------------------------------------------------------------------
     状态
     ------------------------------------------------------------------ */
  var cfg = normalizeConfig(null);

  var state = {
    patched: false,      // 是否已挂上 localStorage 写钩子
    flushHooked: false,  // 是否已挂 pagehide / visibilitychange
    deviceId: '',        // 本页缓存的设备 ID（'' = 还没读/没生成）
    status: 'disabled',  // disabled | idle | syncing | ok | error
    lastError: '',
    lastAction: '',      // pushed | restored | pull | noop | none | ''
    lastPullAt: 0,
    lastPushAt: 0,
    pending: null,       // 待推送：{kind:'save', raw} | {kind:'cleared'} | null
    timer: 0,
    busy: false,         // 正在 push
    suppressDepth: 0,    // >0 时忽略写钩子（回填云端的写入不再回推）
    secretWarned: false
  };

  /* ------------------------------------------------------------------
     基础工具（全部不抛错）
     ------------------------------------------------------------------ */
  function safeLS() {
    try { return window.localStorage || null; } catch (e) { return null; }
  }

  function parseJson(text) {
    if (typeof text !== 'string' || !text) return null;
    try {
      var v = JSON.parse(text);
      return (v && typeof v === 'object') ? v : null;
    } catch (e) { return null; }
  }

  function isPlainObject(v) {
    return !!v && typeof v === 'object' && Object.prototype.toString.call(v) === '[object Object]';
  }

  function fail(code) { return { ok: false, error: code }; }

  function noteFail(code) {
    state.status = 'error';
    state.lastError = code;
    return { ok: false, error: code };
  }

  function httpFail(status) {
    state.status = 'error';
    state.lastError = 'http-' + status;
    return { ok: false, error: 'http', status: status };
  }

  function errName(err) {
    if (!err) return 'network';
    if (err.name === 'AbortError') return 'timeout';
    var m = err.message || err.name || '';
    return m ? String(m).slice(0, 80) : 'network';
  }

  /* 设备匿名 ID：随机生成、不采集任何个人信息；存在 mingshi.kline.device */
  function randomId() {
    try {
      if (window.crypto && typeof window.crypto.randomUUID === 'function') {
        return 'd-' + window.crypto.randomUUID();
      }
    } catch (e) { /* 继续走降级 */ }
    try {
      if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
        var buf = new Uint8Array(16);
        window.crypto.getRandomValues(buf);
        var hex = 'd-';
        for (var i = 0; i < buf.length; i++) hex += ('0' + buf[i].toString(16)).slice(-2);
        return hex;
      }
    } catch (e2) { /* 继续走降级 */ }
    var s = 'd-';
    for (var j = 0; j < 32; j++) s += Math.floor(Math.random() * 16).toString(16);
    return s;
  }

  function getDeviceId(create) {
    if (state.deviceId) return state.deviceId;
    var ls = safeLS();
    if (ls) {
      try {
        var v = ls.getItem(STORE_DEVICE);
        if (typeof v === 'string' && DEVICE_RE.test(v)) { state.deviceId = v; return v; }
      } catch (e) { /* ignore */ }
    }
    if (!create) return '';
    var id = randomId();
    if (ls) {
      try { ls.setItem(STORE_DEVICE, id); } catch (e2) { /* 存不下就只在本页有效 */ }
    }
    state.deviceId = id;
    return id;
  }

  /* ------------------------------------------------------------------
     配置归一化 / 校验
     ------------------------------------------------------------------ */
  function isUsableUrl(u) {
    if (!u || PLACEHOLDER_RE.test(u)) return false;
    try {
      var parsed = new URL(u);
      if (parsed.protocol === 'https:') return true;
      /* 仅本地联调放行 http://localhost，其余一律要求 https */
      if (parsed.protocol === 'http:' && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(parsed.hostname)) return true;
      return false;
    } catch (e) { return false; }
  }

  /* 防呆：service_role / sb_secret_ 绝不能出现在前端（拿到即等于整库读写） */
  function isSecretKey(k) {
    if (!k) return false;
    if (/^sb_secret_/i.test(k)) return true;
    var m = /^eyJ[A-Za-z0-9_-]+\.([A-Za-z0-9_-]+)\./.exec(k);
    if (m) {
      try {
        var json = window.atob(m[1].replace(/-/g, '+').replace(/_/g, '/'));
        if (/"role"\s*:\s*"service_role"/.test(json)) return true;
      } catch (e) { /* 解不开就按普通 key 处理 */ }
    }
    return false;
  }

  function isUsableKey(k) {
    if (typeof k !== 'string') return false;
    if (k.length < 12 || k.length > 4096) return false;
    if (/\s/.test(k)) return false;
    /* 短串里的占位词才当作占位（真 JWT 有 200+ 字符，避免误伤 */
    if (k.length < 40 && PLACEHOLDER_RE.test(k)) return false;
    return true;
  }

  function normalizeConfig(opts) {
    var o = (opts && typeof opts === 'object') ? opts : {};
    var timeout = (typeof o.timeoutMs === 'number' && o.timeoutMs >= 500 && o.timeoutMs <= 30000) ? Math.floor(o.timeoutMs) : TIMEOUT_MS;
    var out = {
      enabled: o.enabled === true,
      provider: String(o.provider || '').trim().toLowerCase(),
      url: String(o.url || '').trim().replace(/\/+$/, ''),
      anonKey: String(o.anonKey || '').trim(),
      table: String(o.table || DEFAULT_TABLE).trim() || DEFAULT_TABLE,
      autoMirror: o.autoMirror === true,
      appVersion: String(o.appVersion || o.version || VERSION).slice(0, 32),
      timeoutMs: timeout,
      valid: false,
      reason: ''
    };
    if (!out.enabled) { out.reason = 'disabled'; return out; }
    if (out.provider !== 'supabase') { out.reason = 'provider'; return out; }
    if (!isUsableUrl(out.url)) { out.reason = 'url'; return out; }
    if (isSecretKey(out.anonKey)) { out.reason = 'secret-key'; return out; }
    if (!isUsableKey(out.anonKey)) { out.reason = 'key'; return out; }
    if (!TABLE_RE.test(out.table)) { out.reason = 'table'; return out; }
    out.valid = true;
    return out;
  }

  function available() {
    return !!(cfg.valid && typeof window.fetch === 'function');
  }

  /* ------------------------------------------------------------------
     存档读取 / 校验 / 时间戳
     ------------------------------------------------------------------ */
  function readOwnRaw() {
    var ls = safeLS();
    if (!ls) return null;
    try {
      var raw = ls.getItem(STORE_OWN);
      return typeof raw === 'string' ? raw : null;
    } catch (e) { return null; }
  }

  /* 与 app.js 的 readOwn 对齐：至少有能用的 profile.birthDate 才算有效存档 */
  function isSnapshotPayload(p) {
    if (!isPlainObject(p) || !isPlainObject(p.profile)) return false;
    if (typeof p.profile.birthDate !== 'string' || !BIRTH_RE.test(p.profile.birthDate)) return false;
    if (p.records != null && typeof p.records !== 'object') return false;
    if (p.journal != null && !Array.isArray(p.journal)) return false;
    return true;
  }

  /* 内容时间：优先 payload.savedAt（app.js saveOwn 写入的 ISO 时间），兜底用服务端 updated_at */
  function stampOf(payload, fallback) {
    var t = 0;
    if (payload && typeof payload.savedAt === 'string') t = Date.parse(payload.savedAt);
    if (!t || !isFinite(t)) t = (fallback ? Date.parse(fallback) : 0);
    return (t && isFinite(t) && t > 0) ? t : 0;
  }

  /* ------------------------------------------------------------------
     网络：只用 fetch 调 Supabase REST，不引 SDK
     ------------------------------------------------------------------ */
  function restUrl(query) {
    return cfg.url + '/rest/v1/' + cfg.table + (query || '');
  }

  function request(method, query, body, opts) {
    opts = opts || {};
    var headers = {
      'apikey': cfg.anonKey,
      'Authorization': 'Bearer ' + cfg.anonKey,
      'Accept': 'application/json'
    };
    var device = getDeviceId(true);
    if (device) headers['X-Device-Id'] = device;   // RLS 按这个头匹配行，见 supabase/schema.sql
    if (body != null) headers['Content-Type'] = 'application/json';
    if (opts.prefer) headers['Prefer'] = opts.prefer;

    var init = {
      method: method,
      headers: headers,
      mode: 'cors',
      credentials: 'omit',   // 匿名调用，不带任何 cookie
      cache: 'no-store'
    };
    if (body != null) init.body = body;

    var ctrl = null;
    var timer = 0;
    if (opts.keepalive) {
      init.keepalive = true;   // 页面卸载后请求仍尽量发完
    } else if (typeof window.AbortController === 'function') {
      try {
        ctrl = new window.AbortController();
        init.signal = ctrl.signal;
        timer = setTimeout(function () { try { ctrl.abort(); } catch (e) { /* ignore */ } }, cfg.timeoutMs);
      } catch (e) { ctrl = null; timer = 0; }
    }

    var pending;
    try {
      pending = window.fetch(restUrl(query), init);
    } catch (e) {
      if (timer) clearTimeout(timer);
      return Promise.reject(e);
    }
    return pending.then(function (res) {
      if (timer) clearTimeout(timer);
      return res.text().then(function (text) {
        return { status: res.status, ok: res.status >= 200 && res.status < 300, text: text || '' };
      }, function () {
        return { status: res.status, ok: res.status >= 200 && res.status < 300, text: '' };
      });
    }, function (err) {
      if (timer) clearTimeout(timer);
      throw err;
    });
  }

  /* ------------------------------------------------------------------
     回填本地 / 通知页面
     ------------------------------------------------------------------ */
  function writeOwnFromCloud(payload) {
    var ls = safeLS();
    if (!ls) return false;
    var json;
    try { json = JSON.stringify(payload); } catch (e) { return false; }
    if (!json || json.length > MAX_PAYLOAD_CHARS) return false;
    state.suppressDepth++;
    try {
      ls.setItem(STORE_OWN, json);
      /* 回填说明云端这份更新：取消还没发出的旧推送（例如「重新起盘」排队中的 cleared 墓碑） */
      clearTimer();
      state.pending = null;
      return true;
    }
    catch (e2) { return false; }
    finally { state.suppressDepth--; }
  }

  /* 回填成功后派发 window 事件：app.js 可监听它刷新「我的命盘」按钮 / 提示用户 */
  function emitRestored(payload, updatedAt) {
    try {
      var detail = {
        source: 'cloud',
        savedAt: (payload && typeof payload.savedAt === 'string') ? payload.savedAt : null,
        updatedAt: updatedAt || null
      };
      var ev;
      if (typeof window.CustomEvent === 'function') {
        ev = new window.CustomEvent('mingshi:cloud-restored', { detail: detail });
      } else {
        ev = document.createEvent('CustomEvent');
        ev.initCustomEvent('mingshi:cloud-restored', false, false, detail);
      }
      window.dispatchEvent(ev);
    } catch (e) { /* ignore */ }
  }

  /* ------------------------------------------------------------------
     自动镜像：挂 localStorage 写钩子（仅覆盖本页对 own 的 setItem / removeItem）
     ------------------------------------------------------------------ */
  function onOwnWrite(value) {
    if (state.suppressDepth > 0) return;
    if (!cfg.autoMirror || !available()) return;
    if (typeof value !== 'string') return;
    state.pending = { kind: 'save', raw: value };
    scheduleFlush(DEBOUNCE_MS);
  }

  /* app.js「重新起盘」会 removeItem(own)：写一条 cleared 墓碑，免得下次打开又被云端旧档回填 */
  function onOwnRemove() {
    if (state.suppressDepth > 0) return;
    if (!cfg.autoMirror || !available()) return;
    state.pending = { kind: 'cleared' };
    scheduleFlush(DEBOUNCE_MS);
  }

  function scheduleFlush(delay) {
    if (state.timer) { try { clearTimeout(state.timer); } catch (e) { /* ignore */ } }
    state.timer = setTimeout(function () { state.timer = 0; flushPending(); }, delay);
  }

  function flushPending() {
    var job = state.pending;
    if (!job) return;
    if (!cfg.autoMirror || !available()) { state.pending = null; return; }
    if (state.busy) { scheduleFlush(RETRY_MS); return; }
    state.pending = null;
    var done;
    try {
      done = (job.kind === 'cleared') ? pushCleared() : push(job.raw);
    } catch (e) {
      done = Promise.resolve(fail('exception'));
    }
    done.then(function () {
      /* 推送期间又有新改动：立刻补推最新一份 */
      if (state.pending) scheduleFlush(0);
    }, function () { /* push 自身已兜底，这里防御性忽略 */ });
  }

  function installHook() {
    if (state.patched) return;
    var ls = safeLS();
    var proto = null;
    try { proto = (window.Storage && window.Storage.prototype) || null; } catch (e) { proto = null; }
    if (!ls || !proto || typeof proto.setItem !== 'function' || typeof proto.removeItem !== 'function') return;
    try {
      var origSet = proto.setItem;
      var origRemove = proto.removeItem;
      proto.setItem = function (key, value) {
        var ret = origSet.apply(this, arguments);   // 先让真正的写入发生（配额满等异常原样抛给调用方）
        try { if (this === ls && key === STORE_OWN) onOwnWrite(value); } catch (e) { /* 镜像失败不影响页面 */ }
        return ret;
      };
      proto.removeItem = function (key) {
        var ret = origRemove.apply(this, arguments);
        try { if (this === ls && key === STORE_OWN) onOwnRemove(); } catch (e) { /* ignore */ }
        return ret;
      };
      state.patched = true;
    } catch (e) { /* 个别环境冻结了 Storage.prototype：放弃自动镜像，API 仍可手动调用 */ }
  }

  /* 页面关闭/切到后台时，把去抖窗口里还没发出去的那一份用 keepalive 发掉 */
  function flushOnHide() {
    if (!cfg.autoMirror || !available() || state.suppressDepth > 0) return;
    var job = state.pending;
    if (!job || state.busy) return;
    if (state.timer) { try { clearTimeout(state.timer); } catch (e) { /* ignore */ } state.timer = 0; }
    state.pending = null;
    var device = getDeviceId(true);
    if (!device) return;
    var payload;
    try {
      if (job.kind === 'cleared') {
        payload = { cleared: true, clearedAt: new Date().toISOString() };
      } else {
        if (typeof job.raw !== 'string' || job.raw.length > MAX_PAYLOAD_CHARS) return;
        payload = parseJson(job.raw);
        if (!isSnapshotPayload(payload)) return;
      }
      var body = JSON.stringify({
        device_id: device,
        payload: payload,
        updated_at: new Date().toISOString(),
        app_version: cfg.appVersion
      });
      request('POST', '?on_conflict=device_id', body, { prefer: 'resolution=merge-duplicates,return=minimal', keepalive: true })
        .then(function (r) {
          if (r.ok) {
            state.lastPushAt = Date.now();
            if (state.status !== 'error') state.lastAction = 'pushed';
          }
        }, function () { /* 页面正在卸载，静默 */ });
    } catch (e) { /* ignore */ }
  }

  function installFlushHooks() {
    if (state.flushHooked) return;
    state.flushHooked = true;
    try {
      window.addEventListener('pagehide', flushOnHide);
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'hidden') flushOnHide();
      });
    } catch (e) { /* ignore */ }
  }

  /* ------------------------------------------------------------------
     核心操作
     ------------------------------------------------------------------ */
  function doPost(body) {
    state.busy = true;
    state.status = 'syncing';
    return request('POST', '?on_conflict=device_id', body, { prefer: 'resolution=merge-duplicates,return=minimal' })
      .then(function (r) {
        state.busy = false;
        if (!r.ok) return httpFail(r.status);
        state.lastPushAt = Date.now();
        state.status = 'ok';
        state.lastError = '';
        state.lastAction = 'pushed';
        return { ok: true, at: state.lastPushAt, status: r.status };
      }, function (err) {
        state.busy = false;
        return noteFail(errName(err));
      });
  }

  function doPush(payload) {
    var device = getDeviceId(true);
    if (!device) return Promise.resolve(fail('no-device'));
    var body;
    try {
      body = JSON.stringify({
        device_id: device,
        payload: payload,
        updated_at: new Date().toISOString(),
        app_version: cfg.appVersion
      });
    } catch (e) { return Promise.resolve(fail('bad-payload')); }
    return doPost(body);
  }

  /* 墓碑：用户清空命盘后写 {cleared:true}，pull/sync 见到它视同「云端没有快照」 */
  function pushCleared() {
    if (!available()) return Promise.resolve(fail('disabled'));
    var device = getDeviceId(true);
    if (!device) return Promise.resolve(fail('no-device'));
    var body;
    try {
      body = JSON.stringify({
        device_id: device,
        payload: { cleared: true, clearedAt: new Date().toISOString() },
        updated_at: new Date().toISOString(),
        app_version: cfg.appVersion
      });
    } catch (e) { return Promise.resolve(fail('bad-payload')); }
    return doPost(body);
  }

  /* 拉取本设备最新快照。本地为空 → 回填；云端 savedAt 更新 → 回填；否则保留本地（不覆盖较新数据） */
  function pull() {
    if (!available()) return Promise.resolve(fail('disabled'));
    var device = getDeviceId(true);
    if (!device) return Promise.resolve(fail('no-device'));
    var query = '?device_id=eq.' + encodeURIComponent(device) + '&select=device_id,payload,updated_at,app_version&limit=1';
    state.status = 'syncing';
    return request('GET', query, null, null).then(function (r) {
      state.lastPullAt = Date.now();
      if (!r.ok) return httpFail(r.status);
      var rows = (r.text === '') ? [] : parseJson(r.text);
      if (!Array.isArray(rows)) return noteFail('bad-response');
      var out = { ok: true, found: false, restored: false, payload: null, updatedAt: null };
      var row = rows[0];
      if (!row || typeof row !== 'object' || !isSnapshotPayload(row.payload)) {
        state.status = 'ok';
        state.lastError = '';
        state.lastAction = 'pull';
        return out;
      }
      out.found = true;
      out.payload = row.payload;
      out.updatedAt = (typeof row.updated_at === 'string') ? row.updated_at : null;

      var local = parseJson(readOwnRaw());
      var remoteStamp = stampOf(row.payload, out.updatedAt);
      var localStamp = local ? stampOf(local, null) : -1;
      if (!local || remoteStamp > localStamp) {
        if (writeOwnFromCloud(row.payload)) {
          out.restored = true;
          emitRestored(out.payload, out.updatedAt);
        }
      }
      state.status = 'ok';
      state.lastError = '';
      state.lastAction = out.restored ? 'restored' : 'pull';
      return out;
    }).catch(function (err) {
      return noteFail(errName(err));
    });
  }

  /* 推送（UPSERT）。snapshot 缺省 = 读本机 own 存档；也可传对象或 JSON 字符串 */
  function push(snapshot) {
    if (!available()) return Promise.resolve(fail('disabled'));
    var raw = null;
    var payload = snapshot;
    if (payload === undefined || payload === null) {
      raw = readOwnRaw();
      if (!raw) return Promise.resolve(fail('empty'));
      payload = parseJson(raw);
    } else if (typeof payload === 'string') {
      raw = payload;
      payload = parseJson(raw);
    }
    if (!isSnapshotPayload(payload)) return Promise.resolve(fail('bad-payload'));
    if (raw === null) {
      try { raw = JSON.stringify(payload); } catch (e) { return Promise.resolve(fail('bad-payload')); }
    }
    if (raw.length > MAX_PAYLOAD_CHARS) return Promise.resolve(fail('too-large'));
    return doPush(payload);
  }

  /* 对账：先 pull；云端没有或有旧档 → push 本地；云端更新 → 回填（pull 内完成）；一致 → noop */
  function sync() {
    if (!available()) return Promise.resolve(fail('disabled'));
    return pull().then(function (pr) {
      if (!pr || !pr.ok) return { ok: false, action: 'error', error: (pr && pr.error) || 'pull' };
      if (pr.restored) return { ok: true, action: 'restored', updatedAt: pr.updatedAt || null };
      var raw = readOwnRaw();
      var local = parseJson(raw);
      if (!pr.found) {
        if (!local || raw === null) return { ok: true, action: 'none' };
        return push(raw).then(function (r) {
          return r.ok ? { ok: true, action: 'pushed', at: r.at } : { ok: false, action: 'error', error: r.error || 'push' };
        });
      }
      if (local && raw !== null && stampOf(local, null) > stampOf(pr.payload, pr.updatedAt)) {
        return push(raw).then(function (r) {
          return r.ok ? { ok: true, action: 'pushed', at: r.at } : { ok: false, action: 'error', error: r.error || 'push' };
        });
      }
      return { ok: true, action: 'noop' };
    }).catch(function (err) {
      return { ok: false, action: 'error', error: errName(err) };
    });
  }

  /* ------------------------------------------------------------------
     配置载入
     ------------------------------------------------------------------ */
  function clearTimer() {
    if (state.timer) { try { clearTimeout(state.timer); } catch (e) { /* ignore */ } state.timer = 0; }
  }

  function init(opts) {
    var src = (opts === undefined) ? window.MINGSHI_CLOUD : opts;
    cfg = normalizeConfig(src);
    if (!cfg.valid) {
      clearTimer();
      state.pending = null;
      state.status = 'disabled';
      state.lastError = '';
      state.lastAction = '';
      if (cfg.reason === 'secret-key' && !state.secretWarned) {
        state.secretWarned = true;
        try {
          if (window.console && console.warn) {
            console.warn('[mingshi-cloud] 检测到 service_role / secret key：已拒绝启用。前端只能放 anon / publishable key，请到 Supabase 控制台重置该密钥。');
          }
        } catch (e) { /* ignore */ }
      }
      return false;
    }
    state.status = 'idle';
    state.lastError = '';
    if (cfg.autoMirror) {
      installHook();
      installFlushHooks();
      /* 首次对账（异步、不阻塞）：拉云端 → 回填 / 上传 / 无事发生。失败静默。 */
      try { sync(); } catch (e) { /* ignore */ }
    }
    return true;
  }

  function getStatus() {
    return {
      available: available(),
      enabled: !!cfg.enabled,
      configured: !!cfg.valid,
      reason: cfg.valid ? '' : (cfg.reason || ''),
      provider: cfg.provider || 'supabase',
      table: cfg.table,
      autoMirror: !!cfg.autoMirror,
      hooked: !!state.patched,
      deviceId: getDeviceId(false) || '',
      state: state.status,
      lastAction: state.lastAction || '',
      lastError: state.lastError || '',
      lastPullAt: state.lastPullAt || 0,
      lastPushAt: state.lastPushAt || 0,
      pending: !!(state.pending || state.busy),
      version: VERSION
    };
  }

  /* ------------------------------------------------------------------
     导出 & 自举：只有页面预先定义了 window.MINGSHI_CLOUD 才自动启用
     ------------------------------------------------------------------ */
  window.MingshiCloud = {
    available: available,
    init: init,
    pull: pull,
    push: push,
    sync: sync,
    getStatus: getStatus
  };

  try {
    if (window.MINGSHI_CLOUD && typeof window.MINGSHI_CLOUD === 'object') init(window.MINGSHI_CLOUD);
  } catch (e) { /* 自举失败不影响页面：接口仍在，可稍后手动 init() */ }
})();

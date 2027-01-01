# 数据库与云同步（免费方案）· DB-FREE

> 适用版本：`assets/js/cloud.js` v1.0.0 · `supabase/schema.sql` · 2027-01-01 查证的免费额度（**以各官网实时页面为准**）。
> 读者：主理人 / 运维 / 后续接手的工程师；隐私一节供 eng-legal 写隐私页时取用。

## 0. 先看结论

| 问题 | 答案 |
| --- | --- |
| 现在线上是什么形态？ | **纯本地 `localStorage`，零后端、零成本、零请求**。这就是默认形态，也是推荐形态。 |
| 想加「云端备份」要花多少钱？ | **0 元**。Supabase 免费层（不绑卡）足够；单个用户每次保存只多 1 次 UPSERT，打开页面只多 1 次 SELECT。 |
| 现在需要做什么才生效？ | 什么都不用做——`cloud.js` 已在 `index.html` 的脚本区、`app.js` 之前引入（约 720–727 行，随他人改动会漂移），但**默认休眠**。要启用，只在 `cloud.js` 标签**之前**加一行 `window.MINGSHI_CLOUD = {...}`（见 §4）。 |
| 云同步能跨设备吗？ | **不能**。设备 ID 存在浏览器里；定位是「同一浏览器清缓存 / 误删后能找回」，不是账号体系。跨设备方案见 §11。 |
| 风险最大的一条？ | 首页启用了境外 Supabase，等于把用户自填的称呼、生日、经历文本传到境外——**属个人信息出境**。面向中国大陆用户整站默认开启风险高；建议默认关闭、用户主动开启并配隐私政策（见 §7）。 |

---

## 1. 默认形态：纯本地（推荐，零成本）

- 存档 key：`localStorage['mingshi.kline.own.v2']`，内容 `{profile, records, journal, savedAt}`（`assets/js/app.js:15, 236-248`）。
- 示例盘不落盘（`STORE_DEMO` 实际不写）；「重新起盘」会 `removeItem` 存档（`app.js:359`）。
- 局限：换浏览器 / 换设备 / 清站点数据 / 隐私模式关闭 → 记录丢失。站内目前**没有**导出/导入功能（若要做，属 `app.js`，见 `.workbuddy/handoff/data.md`）。
- 优点：数据不出浏览器，没有第三方处理者，没有合规负担，`file://` 直接打开也能跑。

**没有云同步需求时，保持现状就是最优解。**

---

## 2. 免费方案对比

| 方案 | 免费额度（2027-01 查证，以官网为准） | 接入成本 | 与本站适配 | 结论 |
| --- | --- | --- | --- | --- |
| **纯本地 `localStorage`** | 浏览器配额约 5 MB，无费用 | 0（已上线） | 默认形态 | ✅ **默认推荐**。零风险、零请求；代价是不跨设备、清缓存即丢。 |
| **Supabase 免费层（PostgREST）** | 500 MB 数据库 / 项目；API 请求不限；5 GB 出站；2 个活跃项目；**7 天无活动自动暂停**（可 Dashboard 一键恢复，暂停后 1 年内可恢复）；含 `pg_cron` | 低：跑 1 份 SQL + 填 3 个值；前端 `cloud.js` 已就绪 | ✅ 即插即用（`provider:'supabase'`） | ✅ **可选备份的首选**。不绑卡；境外托管 → 注意 §7；anon key 公开 + RLS 按 `device_id` 隔离。 |
| **Cloudflare D1 + Workers** | D1：500 万行读/天、10 万行写/天、5 GB 总存储、10 个库（单库 500 MB）；Workers：10 万请求/天、10 ms CPU/次 | 中高：要自己写 Worker（REST→SQL、CORS、UPSERT、校验 `device_id`），前端还要换请求形状 | ❌ 适配层只对接 Supabase REST | ⚠️ 额度更大、国内访问通常更稳，但要写后端、要维护代码；**留作规模化后的迁移目标**（见 §11）。 |
| **LeanCloud 开发版** | 公开价格页：开发版 1 GB 存储、API 3 万次/天、并发 3 | 中：需接 SDK 或改请求层 | ❌ 需另写适配 | ⚠️ **不推荐**：据公开资料（LeanCloud 大事记，引其官方公告/博客）其已宣布逐步停止对外服务（2027-01-12 正式停服），并已停止新用户注册与新应用创建。新项目不要押在上面；以其官网公告为准。 |

> 换算一下 Supabase 免费层的容量：单行受约束 ≤ 64 KB，典型存档 3–8 KB；500 MB 可放约 6 万–15 万行，再加 90 天自动清理，早期完全够用。

---

## 3. Supabase 免费层速查

- 价格：**$0 / 月**，注册不需要信用卡（官方 Free 计划）。
- 额度：数据库 500 MB / 项目；5 GB 出站；**API 请求不限量**；文件存储 1 GB；2 个活跃项目；Edge Functions 50 万次/月（本站不用）。
- 休眠规则：**连续约 7 天无数据库活动会被自动暂停**（暂停前有邮件提醒；Dashboard 里点 Resume 恢复，暂停后 1 年内可恢复）。同步是静默失败的——暂停期间用户本地功能不受影响，只是不备份。
- 磁盘保护：免费层磁盘固定 2 GB，用到 95% 会自动进入只读模式；数据库大小配额 500 MB。我们的约束（单行 ≤ 64 KB）+ 90 天清理就是为了远离这条线。
- `pg_cron`：免费层可用。在 Dashboard → Integrations → Cron 启用，或跑 `create extension pg_cron with schema pg_catalog;`（`schema.sql` 已自动尝试，失败只提示不报错）。
- 日志：API / 数据库日志保留 1 天（含请求元数据，如 IP / UA）。

---

## 4. 开通步骤（约 10 分钟，全程免费）

**Step 1 · 建项目**
1. 打开 supabase.com → Start for free → 用 GitHub 或邮箱注册 → New project。
2. Name 随意（如 `mingshi-kline`）；Database Password 用强密码并自行保存（本方案用不到直连数据库，但别丢）；Region 选离访客近的（中国大陆访客常见选 Singapore / Tokyo，注意这属于境外存储，见 §7）；Plan 选 **Free**。
3. 等 1–2 分钟项目就绪。

**Step 2 · 建表（跑 `supabase/schema.sql`）**
1. 左侧 SQL Editor → New query → 把仓库里 `supabase/schema.sql` **整份**粘贴进去 → Run。
2. 期望：`Success. No rows returned`，Notices 里能看到「已排程 pg_cron 任务 mingshi-snapshots-cleanup-90d…」（若提示没有 pg_cron 或排程未成功，先去 Integrations → Cron 开启后重跑第 6 段，或改为每天手动执行清理 SQL）。
3. 脚本幂等，可重复执行。验证查询见 `schema.sql` 第 7 节：
   ```sql
   select relname, relrowsecurity from pg_class where relname = 'mingshi_snapshots';               -- relrowsecurity = true
   select policyname, cmd, roles from pg_policies where tablename = 'mingshi_snapshots';           -- 3 条策略，roles = {anon}
   select jobname, schedule, active from cron.job where jobname = 'mingshi-snapshots-cleanup-90d'; -- 1 行，active = true
   ```

**Step 3 · 拿两个值**
- 左侧 Project Settings（齿轮）→ **API**（新版在 Dashboard → Connect / API Keys）：
  - **Project URL**：形如 `https://abcdefghijklmn.supabase.co`（不要带 `/rest/v1`，不要带尾部斜杠）。
  - **anon public key**（项目设置 → API Keys 里的 legacy `anon` JWT，`eyJ...` 开头；或新版 `sb_publishable_...`）。
- ⚠️ **绝对不要**把 `service_role` key 或 `sb_secret_...` 填进去：`cloud.js` 会识别并拒绝启用（`getStatus().reason === 'secret-key'`），但更要在控制台里避免复制错。若已经贴进前端，立即去 Dashboard 轮换该密钥。
- `anon` key 出现在网页源码里是**设计如此**（它只代表 `anon` 角色，权限完全由 RLS 决定）；不要把它当密码。

**Step 4 · 在 `index.html` 里加配置行**（`index.html` 归 eng-index 管，别的手别动）

当前 `index.html` 脚本区里已有 `<script src="assets/js/cloud.js"></script>`（在 `assets/js/app.js` 之前，位置可能随他人改动漂移，插在 `cloud.js` 前面即可）。把配置块插到 `cloud.js` 那一行**之前**，示意：

```html
  <!-- ……其它脚本（sharecard.js / consent.js / analytics.js 等，保持原样）…… -->
  <!-- 云同步（可选）：不配置 = 不启用、零请求。开通步骤见 docs/DB-FREE.md -->
  <script>
    window.MINGSHI_CLOUD = {
      enabled: true,
      provider: 'supabase',
      url: 'https://abcdefghijklmn.supabase.co',   // 换成你的 Project URL
      anonKey: 'eyJhbGciOi...你的 anon public key...', // 只能填 anon / publishable key
      table: 'mingshi_snapshots',
      autoMirror: true                              // true = 自动镜像；不写或 false = 只暴露 API
    };
  </script>
  <script src="assets/js/cloud.js"></script>   <!-- 已有，保持原样 -->
  <script src="assets/js/app.js"></script>
```

要点：
- 配置块必须在 `cloud.js` **之前**、且是普通内联脚本（`cloud.js` 执行时会读 `window.MINGSHI_CLOUD` 自举）。
- 值照抄文档里的 `xxx` / `your-project` 占位符会被判为「未配置」→ `getStatus().reason === 'url'`，不会发请求。
- 只停用不改代码：把 `enabled: true` 改成 `false`（或删掉整段）。

**Step 5 · 验证（5 分钟）**
1. 打开站点 → DevTools Console：
   ```js
   MingshiCloud.getStatus()
   // 期望：available:true, configured:true, autoMirror:true, hooked:true, reason:'', state:'ok'(首轮拉取完成后)
   ```
2. Network 面板筛选 `rest/v1`：打开页面应看到 **1 条** `GET https://<ref>.supabase.co/rest/v1/mingshi_snapshots?device_id=eq.d-...&select=device_id,payload,updated_at,app_version&limit=1`，带请求头 `apikey`、`Authorization: Bearer ...`、`X-Device-Id: d-...`。
3. 走一遍起盘（真实排盘，不用示例）→ 等约 2 秒 → 应看到 **1 条** `POST .../rest/v1/mingshi_snapshots?on_conflict=device_id`，请求头 `Prefer: resolution=merge-duplicates,return=minimal`，Body 为 `{"device_id":"d-...","payload":{...},"updated_at":"...","app_version":"1.0.0"}`，响应 `201`。
4. SQL Editor：`select device_id, updated_at, app_version, left(payload::text, 80) from public.mingshi_snapshots;` 应看到 1 行。
5. 找回演练：DevTools → Application → Local Storage → 删除 `mingshi.kline.own.v2`（**保留** `mingshi.kline.device`）→ 刷新页面并等 1 秒 → 再刷新 → 应恢复「我的命盘 · 称呼」按钮；或在 Console 直接 `await MingshiCloud.pull()` 看返回 `restored: true`。
   （为什么在新浏览器/首次恢复时需要刷新一次：`app.js` 在 `DOMContentLoaded` 时同步读本地存档决定首屏，而云端回填是异步的。若 eng-app 监听 `mingshi:cloud-restored` 事件并刷新「我的命盘」按钮，即可免刷新，见 handoff。）

---

## 5. 配置项

| 字段 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `enabled` | boolean | `false` | 必须严格 `true` 才启用。非 `true` 一律按未配置处理。 |
| `provider` | string | `''` | 目前只认 `'supabase'`（其他值 → `reason:'provider'`）。 |
| `url` | string | `''` | 项目根地址，`https://<ref>.supabase.co`（仅 `http://localhost` / `127.0.0.1` 放行做本地联调）。自动去掉尾部斜杠。 |
| `anonKey` | string | `''` | anon public key / publishable key。检测到 `service_role` / `sb_secret_` 会拒绝并 `console.warn`。 |
| `table` | string | `'mingshi_snapshots'` | 只允许 `[A-Za-z_][A-Za-z0-9_]*`（会拼进 URL 路径）。 |
| `autoMirror` | boolean | `false` | `true`：挂钩子自动镜像 + 启动时对账；`false`：只暴露 `pull/push/sync` 给以后集成，不发任何请求。 |
| `appVersion` | string | `'1.0.0'` | 写进 `app_version` 列，便于日后迁移（也接受 `version` 别名）。 |
| `timeoutMs` | number | `8000` | 单次请求超时（`AbortController`），范围 500–30000。 |

---

## 6. 它怎么工作

**设备匿名 ID**：首次需要时生成 `d-<UUID>`（`crypto.randomUUID()`，降级 `getRandomValues` → 随机 hex），存 `localStorage['mingshi.kline.device']`。不采集任何设备指纹、不读 Cookie、不带凭据（`credentials: 'omit'`）。清站点数据后 ID 会变 → 云端旧行成为孤儿，靠 90 天清理回收。

**请求（只有两条）**

```
GET  {url}/rest/v1/{table}?device_id=eq.{deviceId}&select=device_id,payload,updated_at,app_version&limit=1
POST {url}/rest/v1/{table}?on_conflict=device_id
     Prefer: resolution=merge-duplicates,return=minimal
     body: {"device_id":"d-…","payload":{profile,records,journal,savedAt},"updated_at":"<ISO>","app_version":"1.0.0"}
headers（两条共有）：apikey / Authorization: Bearer <anonKey> / X-Device-Id: <deviceId> / Accept: application/json
```

`updated_at` 由客户端先写一份，但服务端触发器一律改写为 `now()`（`schema.sql` 第 2 节），清理只认服务端时间。

**`autoMirror: true` 时的行为**
1. `cloud.js` 执行（在 `app.js` 之前）→ 读 `window.MINGSHI_CLOUD` → `init()` → `sync()`：先 `pull`，再比对：
   - 本地为空（或没有有效存档）且云端有快照 → 回填本地并派发 `mingshi:cloud-restored` 事件（`detail:{source:'cloud', savedAt, updatedAt}`）；
   - 云端 `savedAt` 严格新于本地 → 回填（同上）；
   - 本地更新或云端没有 → `push` 上传；
   - 一致 → 什么都不做。
2. 之后每次 `localStorage.setItem('mingshi.kline.own.v2', …)`（即 `app.js` 的 `saveOwn`）都会在 **1.5 秒去抖**后合并成 1 次 `push`；回填写入不会再被回推。
3. 用户点「重新起盘」→ `app.js` 调 `removeItem` → 1.5 秒后推一条墓碑 `payload:{cleared:true, clearedAt}`；以后 `pull` 见到墓碑视同「云端没有快照」，不会把旧档回填回来。之后新建命盘会直接覆盖这一行。
4. 页面关闭或切到后台（`pagehide` / `visibilitychange`）时，去抖窗口里还没发出去的那一份立即用 `fetch(..., {keepalive:true})` 补发。
5. 任何请求失败（断网、超时、4xx/5xx、项目暂停、超额度）→ 静默降级为 `{ok:false, error}`，只记在 `getStatus().lastError`，不抛错、不弹窗、不重试刷屏；下一次本地保存会自然再试。**本地功能永远不受影响。**

**冲突规则**：按 `payload.savedAt` 做「后者胜」（缺失 `savedAt` 的本地存档视为最旧；都缺失则退回 `updated_at`）。不做合并，不做向量时钟。

**对外 API**（`window.MingshiCloud`）

| 方法 | 返回 | 说明 |
| --- | --- | --- |
| `available()` | `boolean` | 配置是否可用（纯本地判断，不发请求）。 |
| `init(opts)` | `boolean` | 载入/替换配置；`opts` 省略时重读 `window.MINGSHI_CLOUD`。启用且 `autoMirror` 时挂钩子并开始对账。 |
| `pull()` | `Promise<{ok, found, restored, payload, updatedAt, error?, status?}>` | 拉本设备最新快照并按规则回填。`found`=云端有有效快照；`restored`=本次写了本地。 |
| `push(snapshot?)` | `Promise<{ok, at?, status?, error?}>` | UPSERT。`snapshot` 省略=读本机存档；可传对象或 JSON 字符串。 |
| `sync()` | `Promise<{ok, action, error?, at?, updatedAt?}>` | `action`: `pushed` / `restored` / `noop` / `none` / `error`。 |
| `getStatus()` | 对象 | `available/enabled/configured/reason/provider/table/autoMirror/hooked/deviceId/state/lastAction/lastError/lastPullAt/lastPushAt/pending/version`。`state`: `disabled`/`idle`/`syncing`/`ok`/`error`。 |

`error` 取值：`disabled`（未配置）、`http`（看 `status`，如 401/403/500）、`timeout`、`network`（或浏览器给的 `Failed to fetch`）、`bad-response`、`bad-payload`、`too-large`（存档 JSON > 60000 字符，不镜像）、`empty`（push 时本地没有存档）、`no-device`。

**事件**：`window.addEventListener('mingshi:cloud-restored', e => e.detail)`。

**边界**：只读 `mingshi.kline.own.v2`、`mingshi.kline.device`；只写这两个 key（`device` 在首次启用时建；`own` 仅在云端回填时写）；不读 `demo`、不读其他站点数据；`hooked` 只在本页给 `Storage.prototype.setItem/removeItem` 套一层（`this === localStorage` 且 key 是 `own` 才处理，其余原样透传）。

---

## 7. 隐私与合规提示（给 eng-legal / 主理人；不构成法律意见）

**云端会存什么**
- 用户自填的称呼/昵称、性别、出生日期、出生时辰与「是否知晓时辰」、关注方向；
- 各关键节点的校准选项与自填经历文本（每条 ≤ 220 字）、随记文本、记录结构；
- 保存时间 `savedAt`、服务端写入时间 `updated_at`、前端版本号；
- 随机 `device_id`（不含任何硬件信息）。
- 不含：账号、手机号、邮箱、证件号；服务端不存 IP（Supabase 边缘/数据库日志保留 1 天，属处理者日志）。

**定性**：「生日 + 用户自填的人生经历文字」是可关联到个人的信息，属个人信息（低敏，但仍是）。因此：
1. **不要**在表单里新增证件号、手机号、住址、照片、健康诊断、财务账号等字段；`payload` 只放现有 `{profile, records, journal, savedAt}`。
2. **anon key 不是密码**：它公开在前端，拿到它的人可以伪造任意 `X-Device-Id` 头读写「对应 device_id」的行。`schema.sql` 默认策略（B）让每行只能被「知道该设备随机 UUID」的人访问——普通 `curl` 全表扫描只会拿到 0 行。这是**不可枚举**，不是认证。更严的做法是把写入口收到自建网关/Edge Function（schema.sql 文件头 C 方案），超出「纯静态 + 免费」范围，未采用。
3. **跨境**：Supabase 免费层的数据库在境外（可选 region 含新加坡、东京、美东等）。面向中国大陆访客把个人信息传到境外，按《个人信息保护法》属于向境外提供个人信息：需要告知境外接收方、取得**单独同意**，并满足法定条件（如标准合同备案/认证）。**所以：不建议整站默认开启。**
4. **推荐落地方式**（风险最低，且不影响「无后端也能完整使用」）：
   - 默认 `enabled:false` 或不配；在页面（同意条/设置）里提供「开启云备份」开关，用户勾选并阅读隐私说明后才把配置写入并 `MingshiCloud.init({...})`；关闭时 `MingshiCloud.init({enabled:false})` 并允许用户删除云端行。
   - 若坚持「全站统一开启」，至少必须同时上线隐私政策 + 首次访问的告知/同意机制，否则合规风险明显偏高 —— 是否接受由主理人与 eng-legal 决策。
5. **隐私页需披露（eng-legal 负责撰写与发布；当前 `index.html` 只有免责声明，没有隐私政策页）**：
   - 处理者/接收方：Supabase（境外托管，注明 region 所在国家/地区）；数据项见上；目的：仅「同一浏览器清缓存/误删后找回命盘存档」；方式：HTTPS 上传至 Supabase 数据库，不共享给广告/分析第三方；保留期：90 天未更新自动删除（或用户主动清除）；用户权利：清空本地命盘会写入 `cleared` 墓碑使云端旧档失效、可联系站点删除指定 `device_id` 行、可关闭开关停止上传；未成年人（尤其不满 14 周岁）需监护人同意。
   - 若隐私页需要「删除我的云端数据」入口：目前没有自助接口（anon 无 delete 权限，这是故意的）；可行做法是站点邮箱/表单收集 `device_id`（`MingshiCloud.getStatus().deviceId`）后由管理员在 SQL Editor 删行。是否要做由主理人定。

---

## 8. 保留期与清理（90 天）

- **自动**：`schema.sql` 第 6 节排程 `mingshi-snapshots-cleanup-90d`（`17 3 * * *`，即 UTC 03:17），`delete from public.mingshi_snapshots where updated_at < now() - interval '90 days'`。
- **手动清一次**（SQL Editor，任何时候可跑）：
  ```sql
  delete from public.mingshi_snapshots where updated_at < now() - interval '90 days';
  ```
- 看任务：`select jobname, schedule, active from cron.job where jobname = 'mingshi-snapshots-cleanup-90d';`；看最近执行：`select status, start_time from cron.job_run_details order by start_time desc limit 5;`
- 删某台设备：`delete from public.mingshi_snapshots where device_id = '把 device_id 填这里';`（`device_id` 来自用户浏览器的 `mingshi.kline.device` 或 `MingshiCloud.getStatus().deviceId`）。
- 清空全部：`delete from public.mingshi_snapshots;`
- 注意：项目被暂停（7 天无活动）期间 `pg_cron` 不跑；恢复后继续按计划执行，不会漏账（按 `updated_at` 条件删）。免费层 `delete` 后磁盘空间由 autovacuum 回收，属正常现象。

---

## 9. 回滚（30 秒，不动 JS）

1. **只停用**：删掉 `index.html` 里那段 `window.MINGSHI_CLOUD = {...}`（或把 `enabled` 改成 `false`）→ 立即回到默认纯本地：`available()===false`、零请求、零存储写入。已上传的数据留在 Supabase，90 天后自动删，或按 §8 手动删。
2. **彻底拆**（可选）：再删 `<script src="assets/js/cloud.js"></script>` 这一行（留着也无害，未配置时零副作用）；在 Supabase 跑：
   ```sql
   select cron.unschedule('mingshi-snapshots-cleanup-90d');   -- 没装 pg_cron 跳过
   drop table if exists public.mingshi_snapshots cascade;
   drop function if exists public.mingshi_snapshots_touch() cascade;
   drop function if exists public.mingshi_device_id() cascade;
   ```
3. `cloud.js` 与 `schema.sql` 本身就是「没配就休眠」的设计，回滚不需要改任何业务代码；`app.js` / `engine.js` 从未感知它的存在。

---

## 10. 排查

| 现象 | 可能原因 | 处理 |
| --- | --- | --- |
| `getStatus().available === false` | 没配 / 占位值没换 / `enabled` 不是布尔 `true` / key 太短或含空格 / 误填 `service_role` | 看 `getStatus().reason`：`disabled` `url` `key` `provider` `table` `secret-key` 对号入座。 |
| `push` 返回 `{ok:false, error:'http', status:401}` | key 填错（把 publishable key 与 legacy anon JWT 混了 / 复制不完整）、或项目被暂停 | Dashboard 重新复制 anon key；检查项目是否 paused。 |
| `push` 返回 `{ok:false, error:'http', status:403}` | `schema.sql` 没跑全；或 `X-Device-Id` 头没到 PostgREST（RLS 不匹配）；或 `device_id` 不符合正则 | 跑 §4 Step 2 的三条验证；确认 Network 里 POST 带了 `X-Device-Id`；仍 403 时参考 `schema.sql` 末尾「备选 A」，并审慎评估其风险。 |
| `push` 返回 `{ok:false, error:'http', status:400}` / `23514` | 载荷触发 CHECK（`device_id` 格式、`payload` 非对象、单行 > 64 KB、`app_version` 超长） | 正常不会触发；看响应 body。 |
| `pull()` 总是 `found:false`，但表里有行 | RLS 过滤（头不匹配）或 `device_id` 不一致（清过浏览器数据） | 对比 `getStatus().deviceId` 与表里的 `device_id`；若是旧数据想找回，只能改行或手动写回 `mingshi.kline.device`。 |
| 配置了但一个请求都没有 | 配置块写在 `cloud.js` 之后 / 不是普通内联脚本；`autoMirror` 未开且没人调 `sync()`；`hooked:false` | 确认顺序（§4 Step 4）；看 `getStatus().{hooked, autoMirror}`。 |
| 请求只在 Network 看到失败 `ERR_NAME_NOT_RESOLVED` | `url` 写错（带了 `/rest/v1`、少了 `https://`、项目 ref 错） | `url` 只填 `https://<ref>.supabase.co`。 |
| 控制台 CORS 报错 | 同上，或 `url` 用了 `http://` | 用 https 项目地址；本地联调才允许 `http://localhost`。 |
| 换了电脑/浏览器，云端记录「不见了」 | 设计如此：`device_id` 在各浏览器各自生成 | 见 §11；不是 bug。 |
| 开了同步后『重新起盘』的数据又回来了 | 旧版本不会有墓碑；当前版本已处理（`{cleared:true}` 墓碑） | 确认 `cloud.js` 版本 ≥ 1.0.0 且 `autoMirror:true`。 |

---

## 11. 已知局限与后续可选（都没做，按需再排）

- **跨设备找回**：需要「同步码」——把一段高熵口令存作 `device_id` 的别名（或在 URL `#code=` 恢复）。要解决「口令太弱被枚举」「口令泄露等于数据泄露」，需产品与隐私评估，暂未做。
- **端到端加密**：用口令派生密钥（WebCrypto）加密 `payload`，服务端只见密文；代价是口令丢失即不可恢复，暂未做。
- **导出/导入 JSON**（纯本地的最强补充）：属 `app.js` 改动，最便宜、零合规成本，建议优先于云同步考虑。
- **Cloudflare D1 迁移**：`cloud.js` 的 `provider` 字段已预留；届时新增一个 `provider:'d1'` 的请求分支（或写一个 Worker 网关把 REST 形状对齐），`schema.sql` 需改写成 SQLite 方言。
- **自建网关/Edge Function（C 方案）**：把写权限收到服务端并做速率限制，可消除「anon key 公开即可伪造头」的问题。

---

## 12. 相关文件

| 文件 | 作用 | 归谁 |
| --- | --- | --- |
| `assets/js/cloud.js` | 可选适配层，导出 `window.MingshiCloud`；未配置零副作用 | eng-data |
| `supabase/schema.sql` | 建表 / RLS / 触发器 / 权限 / pg_cron 清理 / 验证 / 回滚 | eng-data |
| `docs/DB-FREE.md` | 本文档 | eng-data |
| `index.html`（`cloud.js` 标签、`window.MINGSHI_CLOUD` 配置块） | 引入与启用 | eng-index |
| 隐私说明/同意条 | 披露与单独同意（§7 第 4、5 条） | eng-legal（+ eng-index 落位） |
| `.workbuddy/handoff/data.md` | 交付记录、验证命令与结果、交接事项 | eng-data |

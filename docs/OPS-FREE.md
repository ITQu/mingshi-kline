# 命势 K-LINE · 免费统计与上线运维手册（OPS-FREE）

> 适用文件：`assets/js/analytics.js`（统计加载器，本手册对应的代码）；协作方：`assets/js/consent.js`（同意条，eng-legal）、`_headers`（CSP/缓存，eng-deploy）、`index.html`（接入位置，eng-index）、`privacy.html` §4.3（法务披露，eng-legal）、`assets/js/ads.js`（广告，eng-ads）。
> 一句话：**默认零统计、零请求**；站长想开统计时，按本手册「选一家 → 加一行配置 → 给 CSP 加白 → 部署 → 验证」四步走，全程免费、不绑卡。上线运维（可用性监控、反馈邮箱、运营日历、获客合规、备份、回滚）也都在这里。
> 核对时间：2027-01-01（代码版本 `analytics.js` v1.0.0，4078 字节；本文所有行号以当日 `index.html` / `_headers` 为准，改动后请以 `grep -n` 实际结果为准）。

---

## 0. 结论速览（先看这张表）

| 事项 | 结论（免费方案） | 成本 | 备注 |
|---|---|---|---|
| 匿名访问统计（首选） | **GoatCounter**（托管版 `*.goatcounter.com`，或自托管） | 免费（托管版对非商业用途免费；政策以官网 Pricing 为准） | 无 Cookie、支持自定义事件、`analytics.js` 原生支持；只在用户点「全部同意」后加载 |
| 匿名访问统计（面向大陆受众的备选） | **百度统计**（`hm.baidu.com/hm.js`） | 免费 | **会写 Cookie**，属需要同意的追踪；启用前按 `docs/LEGAL.md` §4 回填 `privacy.html` §4.3 |
| 匿名访问统计（其它） | Umami（Cloud 免费档 / 自托管）、Plausible（官方托管**无免费档**，开源自托管需服务器） | 视方案 | 见 §2 对比 |
| Cloudflare Web Analytics | **默认不开**（与「未同意零第三方请求」的承诺冲突，详见 §2.6） | 免费 | 若坚持用，先改 `privacy.html` §2/§4.3 与 CSP |
| 可用性监控 | **UptimeRobot 免费**（5 分钟探测 + 关键词「命势」+ 邮件告警） | 免费 | 可选叠加 Cloudflare 免费套餐的流量/部署看板；其它监控不是必须 |
| 错误与反馈 | 页脚 `mailto:__CONTACT_EMAIL__` 反馈入口（零第三方）；错误监控 **Sentry 免费开发者档为可选项，默认不接** | 免费 | 接 Sentry 前必须改 `privacy.html` + CSP（§6.2） |
| 用户数据备份 | **不需要、也不应该备份**：命盘/校准记录只在用户浏览器 `localStorage`，站长看不到 | 0 | 站长要备份的是「站点文件 + 配置清单 + 账号」（§8） |
| 发布与回滚 | Cloudflare Pages 部署（`docs/DEPLOY-FREE.md`）；回滚用 **Deployments → Rollback**；统计出问题最快是删掉那一行配置 | 免费 | 缓存口径见 §9（`?v=` / 改文件名） |
| 现在开不开 | **默认不开**。`index.html` 里没有 `window.MINGSHI_ANALYTICS` → `analytics.js` 休眠、零请求（已实测，见 §10） | — | 想开时本文照做即可，10 分钟 |

**最短路径（想马上有数据）**：注册 GoatCounter → 在 `index.html` 第 727 行 `<script src="assets/js/analytics.js"></script>` **之前**插一行 `<script>window.MINGSHI_ANALYTICS = { provider: 'goatcounter', site: '你的站点代码' };</script>` → 按 §3.1 改 `_headers` 的 CSP 那一行 → 重新部署 → UptimeRobot 加一个 5 分钟监控 → 开个 `mailto:` 反馈邮箱。完事。

---

## 1. 现状（2027-01-01 12:07 核对，全部实测）

| 项 | 现状 | 依据 |
|---|---|---|
| `index.html` 是否接入统计脚本 | 已接入：`index.html:727` `<script src="assets/js/analytics.js"></script>`（在 `consent.js`（725）、`cloud.js`（726）之后、`app.js`（728）之前） | `grep -n "assets/js/analytics.js" index.html` |
| `window.MINGSHI_ANALYTICS` 是否配置 | **没有**。三个模块（ads / analytics / cloud）均未配置 → 统计休眠 | `grep -n "MINGSHI_" index.html` 无输出 |
| 默认访问会产生什么请求 | 仅同源资源；**0 个第三方请求**（实测 `ops-test.mjs` §13：真实 `index.html` 整页加载 0 外链） | `.workbuddy/handoff/ops-test.log` |
| 同意条契约 | `localStorage['mingshi.consent'] = {"version":1,"ads":bool,"analytics":bool,"ts":"ISO"}`；点「全部同意」→ `set({ads:true,analytics:true})` 先写 storage 再派发 `window` 事件 `mingshi:consent`（`detail:{decided,ads,analytics}`） | `assets/js/consent.js`；`docs/LEGAL.md` §2 |
| 本脚本怎么判「同意」 | `localStorage['mingshi.consent']` JSON 解析后 **`analytics === true`**（字符串 `"true"`、`1` 都不算），或收到 `mingshi:consent` 且 `detail.analytics === true` | `analytics.js` `raw()` / `oc()` |
| 撤回同意 | 点「仅必要」/ 调 `MingshiConsent.set({ads:false,analytics:false})` → 事件 `analytics:false` → `analytics.js` 停止发送（`state().reason === 'revoked'`），已注入的脚本不卸载，刷新后彻底不加载 | 实测 §6 + §13 |
| `_headers` 的 CSP | `script-src 'self' 'unsafe-inline'; … img-src 'self' data: blob:; … connect-src 'self'`（零第三方最小值，`_headers:51`）→ **启用任何统计前必须给 CSP 加白**，否则浏览器直接拦掉 | `_headers`；`docs/DEPLOY-FREE.md` §6.1 |
| `privacy.html` §4.3 | 已写好「匿名访问统计（仅在站长配置且你同意后）」框架，服务商用「GoatCounter、Umami、Plausible 或百度统计之一」占位；**启用时要按 `docs/LEGAL.md` §4 回填实际服务商** | `privacy.html:437-449`、`docs/LEGAL.md` §4 |
| `index.html:494` FAQ | 现写「…也不接入统计或广告脚本」——**默认状态成立**；一旦启用统计或广告，请 eng-index 改成「默认不接入统计或广告脚本；只有你在页脚同意条点『全部同意』后才会加载，详见隐私说明」 | `index.html:494` |
| 本脚本体积 | **4078 字节**（上限 4096），无依赖、无构建步骤 | `wc -c assets/js/analytics.js` |

> 给主理人的提醒：`.workbuddy/handoff/index-integration.md:57` 记的是早期「8.4KB」的旧体积；最终交付是 4078 字节（为了压进 4KB 做了压缩：短变量名、无行内注释、行为不变），交接文档按新值更新即可。脚本头注释已指向本手册，行为与 `docs/LEGAL.md` §4 的描述逐条一致（路径 + `utm_*`/`ref`/`from`/`share` + hash + 事件名；DNT；撤回即停；占位值零请求）。

---

## 2. 统计选型对比（都免费或有免费档；没有的会明说）

| 方案 | 免费吗 | Cookie | 数据在哪 / 出境 | 自定义事件 | `analytics.js` 支持 | 大陆访问现实 | 建议 |
|---|---|---|---|---|---|---|---|
| **GoatCounter** | 托管版对个人/非商业用途免费（商业用途需付费）；**自托管（Go 单二进制 + SQLite）完全免费** | 不用 Cookie | 托管：GoatCounter 服务器（境外）；自托管：你自己的机器 | 支持（以「事件页」计入 Paths） | ✅ `provider:'goatcounter'` | 统计脚本 `gc.zgo.at` 与计数域名在境外，**大陆访客可能加载慢/失败（失败就静默不计数，不影响页面）**；后台面板在大陆也可能慢 | **首选**。轻、无 Cookie、事件直观、失败不影响页面 |
| **Umami** | Umami Cloud 有免费档（额度以官网为准）；**自托管（Node + PostgreSQL）开源免费**，但通常要一台服务器 | 通常不用 Cookie（会话去重在浏览器本地存储，视版本而定） | Cloud：境外；自托管：你的服务器 | 支持 `track(name)` | ✅ `provider:'umami'` | 同上，境外域名 | 想要现代面板、愿意折腾自托管时选；托管版免费额度够小站用 |
| **Plausible** | 官方托管**没有永久免费档**（试用后付费）；**开源自托管（Community Edition）免费**，需服务器 | 不用 Cookie | 托管：境外；自托管：你的服务器 | 支持（需在面板先建 Custom Event Goal 才有报表） | ✅ `provider:'plausible'` | 境外 | 已经有 Plausible 付费账号或现成自托管时选；否则不推荐为「免费」而选 |
| **Cloudflare Web Analytics** | 免费 | 不用 Cookie（免 Cookie 概览统计） | Cloudflare 边缘 | 不支持自定义事件 | ❌ 不走 `analytics.js`（CF 在边缘自动注入 beacon，脚本/同意条管不到它） | beacon 域名 `static.cloudflareinsights.com` 大陆可达性一般 | **默认不开**，理由见 §2.6 |
| **百度统计** | 免费 | **会写 Cookie**（如 `HMACCOUNT` 等） | 境内（百度） | 本脚本**忽略**自定义事件（只计页面浏览） | ✅ `provider:'baidu'` | `hm.baidu.com` 大陆可达，**面向大陆受众最稳** | 受众主要在中国大陆、且接受 Cookie 与百度隐私政策时选；否则选 GoatCounter |

说明：各家免费额度/政策会变，**本文不承诺具体数字，一律「以官网 Pricing 为准」**；选型前花 2 分钟打开官网核对一眼。

### 2.1 GoatCounter 接入步骤

1. 注册：打开 `https://www.goatcounter.com/signup`，填邮箱和「站点代码」（site code，例如 `mingshi-kline`；只能用字母数字连字符；`yourcode`、`demo`、`test`、`none` 这类占位词会被本脚本当成「未配置」，别用）。
2. 拿配置：`site` 填站点代码即可，脚本会自动拼成 `https://<code>.goatcounter.com/count`。
3. 在 `index.html` 里加配置（**必须在 `analytics.js` 之前**；当前是第 727 行，插入后行号会变，请用 `grep -n "assets/js/analytics.js" index.html` 确认）：

```html
<!-- 统计：只在用户点「全部同意」后加载；删除本行即回到零请求。说明见 docs/OPS-FREE.md §2.1 -->
<script>window.MINGSHI_ANALYTICS = { provider: 'goatcounter', site: 'mingshi-kline' };</script>
<script src="assets/js/analytics.js"></script>
```

   - 自托管 GoatCounter：`site: 'https://stats.你的域名'`（端点自动为 `…/count`）；想连脚本也从自己的服务器取，再加 `src: 'https://stats.你的域名/count.js'`（`src` 以 `.js` 结尾才会被当作脚本地址）。
   - 该行是**内联脚本**，受当前 CSP `script-src 'self' 'unsafe-inline'` 允许（与 JSON-LD 同一条规则）。若将来 `_headers` 去掉了 `'unsafe-inline'`，请改为同源小文件：新建 `analytics.config.js` 内容 `window.MINGSHI_ANALYTICS = {…};`，在 `analytics.js` 前加 `<script src="analytics.config.js"></script>`。
4. CSP 加白（`_headers:51` 同一行内改，不要新增第二个 CSP 头；规则见 `docs/DEPLOY-FREE.md` §6.1）：
   - `script-src` 追加 `https://gc.zgo.at`（自托管且有自定义 `src` 再追加你的脚本域名）
   - `img-src`、`connect-src` 各追加 `https://mingshi-kline.goatcounter.com`（换成你的真实计数域名）
5. 部署（`docs/DEPLOY-FREE.md` §3 A-1/A-2/A-3 任一方式）→ 验证：开无痕窗口 → 打开站点 → 点同意条「全部同意」→ F12 → Network 应出现 `gc.zgo.at/count.js`（200）与 `mingshi-kline.goatcounter.com/count?…`（200/204）；Console 无 CSP 报错；控制台 `MingshiAnalytics.state()` 应显示 `{provider:'goatcounter', loaded:true, active:true, reason:'ok', consent:true, pageviews:1, …}`。
6. 看数据：登录 `https://mingshi-kline.goatcounter.com` → Dashboard（路径、来源、浏览器、国家）；自定义事件会以独立「页面」出现在 Paths 里（带 ⚡/事件标记）。

### 2.2 Umami 接入步骤

1. Umami Cloud：注册 `https://cloud.umami.is` → Add website（填你的正式域名）→ 复制 **Website ID**（UUID，形如 `3f2504e0-4f89-41d3-9a0c-0305e82c3301`）。（自托管：官方 Docker（umami + PostgreSQL）起服务后同样在后台拿 Website ID，脚本基址换成你的域名。）
2. 配置（放在 `analytics.js` 之前）：

```html
<!-- 统计：Umami。site（或 src）= 服务地址；domain = Website ID。说明见 docs/OPS-FREE.md §2.2 -->
<script>window.MINGSHI_ANALYTICS = { provider: 'umami', site: 'https://cloud.umami.is', domain: '3f2504e0-4f89-41d3-9a0c-0305e82c3301' };</script>
<script src="assets/js/analytics.js"></script>
```

   - 服务地址写 `site` 或 `src` 都行（必须是 `https://…` 且不是以 `.js` 结尾）；要指定自定义脚本文件则写 `src: 'https://你的域名/umami.js'`（以 `.js` 结尾即生效，不被当成基址）。
   - 本脚本注入的 `<script>` 带 `data-website-id` 与 **`data-auto-track="false"`**（关闭 Umami 自带的自动首屏计数，由本脚本在加载完成后统一调用 `umami.track(...)`，保证「首屏只计 1 次」；页面浏览用 `umami.track(props => ({...props, url: path}))`，自定义事件用 `umami.track(name)`——需要 Umami v2 及以上版本的 tracker）。
3. CSP 加白：`script-src` 与 `connect-src` 各追加你的 Umami 服务源（Cloud 为 `https://cloud.umami.is`）。
4. 验证同 §2.1 第 5 步（Network 里看到 `…/script.js` 与 `…/api/send`）。

### 2.3 Plausible 接入步骤

1. 前提：已有 Plausible 账号（官方托管为付费；自托管用开源的 Community Edition，需服务器）。
2. 配置：`domain` 必填（正式域名主机名，不带 `https://`）；`site` 可选，只有自托管或想换脚本基址时才写：

```html
<!-- 统计：Plausible。domain = 站点域名；自托管再加 site: 'https://stats.你的域名'。说明见 docs/OPS-FREE.md §2.3 -->
<script>window.MINGSHI_ANALYTICS = { provider: 'plausible', domain: 'mingshi-kline.pages.dev' };</script>
<script src="assets/js/analytics.js"></script>
```

   - 也支持省略 `domain`、把纯域名写在 `site`（`{ provider:'plausible', site:'mingshi-kline.pages.dev' }`）；`site` 是 URL 时视为脚本基址（脚本 = 基址 + `/js/script.js`）；`src` 以 `.js` 结尾时直接当脚本地址。
   - Plausible 脚本加载后**自己会发一次首屏 pageview**，本脚本不会再补发；后续 `MingshiAnalytics.pageview(path)` → `plausible('pageview', { u: location.origin + path })`。
3. CSP 加白：`script-src` 追加 `https://plausible.io`（自托管换成你的基址）；`connect-src` 追加同一个源。
4. 自定义事件：先在 Plausible 面板为该域名添加 **Custom Event Goal**（名字与 `MingshiAnalytics.event('…')` 的事件名一致），否则事件不会出现在报表里。

### 2.4 百度统计接入步骤

1. 注册 `https://tongji.baidu.com` → 管理 → 新增网站（填正式域名与协议 https）→ 复制代码里 `hm.js?` 后面那串 ID（32 位十六进制）。
2. 配置：

```html
<!-- 统计：百度统计（会写 Cookie，启用前务必回填 privacy.html §4.3）。说明见 docs/OPS-FREE.md §2.4 -->
<script>window.MINGSHI_ANALYTICS = { provider: 'baidu', site: 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6' };</script>
<script src="assets/js/analytics.js"></script>
```

   - `site` 填 ID 即可；直接粘贴整段 `https://hm.baidu.com/hm.js?<ID>` 也能识别（脚本会取 `?` 后面的部分）。`domain` 同义。
   - hm.js 自己会在加载时计一次首屏 pageview（本脚本不重复发）；后续 `pageview(path)` → `_hmt.push(['_trackPageview', path])`。
   - **`MingshiAnalytics.event(name)` 对百度直接忽略（返回 `false`，不发请求、不计数）**——百度统计的「事件/转化」需要 `_trackEvent` 等另一套接口，本脚本只做页面浏览。
3. CSP 加白：`script-src`、`img-src`、`connect-src` 各追加 `https://hm.baidu.com`。
4. 合规：百度统计会设置第三方 Cookie 并回传访问数据给百度，启用前按 `docs/LEGAL.md` §4 把 `privacy.html` §4.3 的「实际服务商」回填为百度统计（含隐私政策链接、数据处理地）。

### 2.5 自托管 / 自定义脚本一图流（`src` 字段规则）

`src` 的含义只有一条：**以 `.js`（可带 `?query`）结尾 → 它是「脚本地址」，原样作为 `<script src>`**；不以 `.js` 结尾的 URL → 当「基址」用（只有 umami 认这种写法；goatcounter 认 `site` 写 URL；plausible 认 `site` 写 URL）。任何字段命中「占位值」都视为未配置（§4.3）。

### 2.6 Cloudflare Web Analytics 与同意条的关系（以及我的建议）

- 它**免费、免 Cookie**，只要站点在 Cloudflare 上（Pages 项目或已接入 CF 的自定义域名）就能一键开启；开启方式有两种：CF 在边缘**自动注入** `static.cloudflareinsights.com/beacon.min.js`（页面代码完全不参与），或在页面里手动贴它的 `<script defer src=… data-cf-beacon=…>`。
- **它不受 `analytics.js` 管，也不受 `consent.js` 管**：自动注入时，无论用户点没点「全部同意」，浏览器都会去请求 `static.cloudflareinsights.com`。这与本站 `privacy.html` 的承诺「默认零第三方请求；只有你点了『全部同意』才加载统计」**直接冲突**，也会让 `ops-test.mjs` §13「真实站默认 0 外链」的验收失败。
- 合规上「免 Cookie 统计」在不少法域可归入「合法利益」而不强制先同意，但对本站这种主打「本地计算、不上传」的产品，**产品承诺比合规下限更重要**。
- **我的建议（按优先级）**：
  1. **默认不用它**。要免费统计就用 §2.1 的 GoatCounter（同意后才加载，承诺不破）。
  2. 只想要「不花任何注册成本、立刻有数」且愿意改承诺：才考虑 CF Web Analytics（注意：手工贴 snippet 也一样随页面加载就请求、同样不经同意条）。此时必须**同时**：把 `privacy.html` §2「不加载统计」与 §4.3 改成「Cloudflare Web Analytics（免 Cookie）在页面加载即匿名计数，属合法利益；未同意不影响其运行」，并在 `_headers` CSP 里加白：`script-src` 加 `https://static.cloudflareinsights.com`、`connect-src` 加 `https://cloudflareinsights.com`（都要）。
  3. 无论选哪种，**同一时间只开一家统计**，别把 GoatCounter 与 CF Web Analytics 叠着开——数据对不上、CSP 越加越宽、隐私页也难写清。

---

## 3. 启用统计的通用步骤（一次做对）

1. **选一家**（§2 表格），按对应小节拿配置值。
2. **改 `index.html`**（由 eng-index / 主理人操作；eng-ops 不擅自改）：在 `analytics.js` 那一行**之前**插入一行内联配置 `<script>window.MINGSHI_ANALYTICS = {…};</script>`。
3. **改 `_headers` 的 CSP**（由 eng-deploy / 主理人操作；eng-ops 不擅自改）：只改 `_headers:51` 那一行 `Content-Security-Policy:`，在 `script-src` / `img-src` / `connect-src` 里追加对应源；**不要另起第二个 `Content-Security-Policy:` 头**（同名头会拼接成两条策略取交集，越加越严）。具体逐家加白见 §3.1。
4. **改 `privacy.html` §4.3**（eng-legal）：回填实际服务商名称、Cookie 情况、隐私政策链接、数据存放地/是否出境、保留期、域名。若同时启用广告，还要按 `docs/LEGAL.md` §3 回填 §4.2。
5. **改 `index.html:494` FAQ**（eng-index）：把「也不接入统计或广告脚本」改成「默认不接入；只在你同意后才加载统计与广告」。
6. **重新部署**（`docs/DEPLOY-FREE.md` §3）。
7. **验证**（无痕窗口，三件事）：
   - 不点同意条：F12 → Network 过滤第三方 → **应一个都没有**；Console 无 CSP 报错；控制台 `MingshiAnalytics.state()` → `{loaded:false, reason:'no-consent', consent:null, …}`。
   - 点「全部同意」：Network 出现**该家脚本 1 次** + 计数请求 1 次；`MingshiAnalytics.state()` → `{loaded:true, active:true, reason:'ok', consent:true, pageviews:1}`；刷新页面（已记住同意）→ 自动加载、仍只 1 次首屏计数。
   - 重新打开偏好（`MingshiConsent.open()` 或 `privacy.html` 的「管理隐私偏好」）→ 点「仅必要」→ `state()` → `{active:false, reason:'revoked', consent:false}`；再切页面/调用 `MingshiAnalytics.pageview('/x')` 都不会有新请求。
   - `curl -sI https://你的域名/ | grep -i content-security-policy` 看到新 CSP。

### 3.1 CSP 加白速查（在 `_headers:51` 同一行追加；按 `docs/DEPLOY-FREE.md` §6.1 的格式）

| 启用 | `script-src` 追加 | 其它指令追加 |
|---|---|---|
| GoatCounter（托管，`gc.zgo.at/count.js`） | `https://gc.zgo.at` | `img-src` 与 `connect-src` 各追加 `https://<你的代码>.goatcounter.com` |
| GoatCounter（自托管，`site:'https://stats.你的域名'`，`src:'…/count.js'`） | `https://stats.你的域名` | `img-src` 与 `connect-src` 各追加 `https://stats.你的域名` |
| Umami（Cloud 或自托管） | `https://cloud.umami.is`（或你的 Umami 源） | `connect-src` 追加同一源（tracker 向 `/api/send` 发 POST） |
| Plausible（官方或自托管） | `https://plausible.io`（或你的 Plausible 源） | `connect-src` 追加同一源（向 `/api/event` 发 POST） |
| 百度统计 | `https://hm.baidu.com` | `img-src` 与 `connect-src` 各追加 `https://hm.baidu.com` |
| Cloudflare Web Analytics（不推荐，§2.6） | `https://static.cloudflareinsights.com` | `connect-src` 追加 `https://cloudflareinsights.com` |
| 广告 / 云同步 | 见 `docs/DEPLOY-FREE.md` §6.1 与 `docs/ADS.md`、`docs/DB-FREE.md` | 同上 |

> ⚠️ `docs/DEPLOY-FREE.md` §6.1 的表里目前**没有 Umami 一行**（eng-deploy 写表时没列），以本表为准并请主理人顺手补进去。另外注意：GoatCounter 的 `count.js`（`gc.zgo.at`）与计数端点（`<code>.goatcounter.com`）是**两个不同域名**，只加一个会被 CSP 拦掉一半。

---

## 4. `analytics.js` 行为契约（给主理人 / eng-index / eng-legal / 排障用）

### 4.1 配置字段

```js
window.MINGSHI_ANALYTICS = {
  provider: 'goatcounter' | 'umami' | 'plausible' | 'baidu' | 'none',  // 缺省 none
  site:  '',   // goatcounter: 站点代码或基址；umami: 服务地址；plausible: 可选的基址或纯域名；baidu: hm.js 的 ID
  domain:'',   // umami: Website ID；plausible: 站点域名；baidu: 同 site
  src:   ''    // 可选：以 .js 结尾 = 自定义脚本地址；否则（仅 umami）= 服务基址
};
```

### 4.2 加载判定顺序（`state().reason` 一览）

按顺序判断，命中即停；**任何一步不满足都不会产生第三方请求**：

| 顺序 | 条件 | `reason` | 请求数 |
|---|---|---|---|
| 1 | 已注入过脚本（`E` 存在） | 保持 `loading` / `ok` / `error` | 0（幂等，不重复注入） |
| 2 | `navigator.doNotTrack == 1` 或 `window.doNotTrack == 1`（宽松相等，`true` 也算） | `dnt` | 0 |
| 3 | 协议不是 `http:`/`https:` | `file`（`file:`）或 `proto`（其它） | 0 |
| 4 | `MINGSHI_ANALYTICS` 缺失 / `provider:'none'` / 未知 provider / 必填值缺失或命中占位值 | `unconfigured` | 0 |
| 5 | 同意不是 `analytics === true`（无记录、`false`、`"true"`、坏 JSON 都算未同意） | `no-consent` | 0 |
| 6 | 全部满足 → 注入 `<script async defer data-mingshi="<provider>" …>` | `loading` →（onload）`ok` /（onerror）`error` | 1（脚本） |
| — | 加载后撤回同意 | `revoked`（`loaded:true, active:false`；不再发送任何计数） | 0 |
| — | 加载后再次同意 | 回到 `ok`（不重复注入） | 0 |

> `error` 状态（脚本被拦、断网、被广告拦截器挡掉）是静默失败：不弹窗、不报错、不重试、不会注入第二个 `<script>`；页面功能完全不受影响。`load()` 在 `error` 后返回 `false`。

### 4.3 占位值规则（防止「照抄模板却上线了无效请求」）

去掉协议前缀（如 `https://`）后，值满足以下任一即视为占位 → 按未配置处理（零请求）：
- 为空；
- 以 `xx` / `demo` / `test` / `none` 开头（不区分大小写）；
- 任意位置包含 `your`、`xxx`、`example`、`placeholder`、`__`。

所以：站点代码/域名/ID 里**别带 `your`、`xxx`、`example`、`placeholder` 字样**（例如 `your-name.cn`、`mingshi.example.com` 都会被当成占位）；也正因为这条，`site:'yourcode'`、`domain:'xxx'` 这种模板示例即使被误贴进 `index.html` 也**不会**发出请求。另有最低长度保护：百度 ID 需 > 7 位，Umami Website ID 不得为空且非占位。

### 4.4 公开 API（`window.MingshiAnalytics`）

| 成员 | 签名 | 行为 |
|---|---|---|
| `pageview(path?)` | → `boolean` | 发送一次页面浏览。`path` 可省（= 当前地址）、`/path`、`#hash`、完整 URL。已激活 → 立即发送并 `pageviews+1`，返回 `true`；正在加载脚本 → 只记住**最后一次**，加载完成后补发 1 次，返回 `true`；未同意/未配置/DNT/`file:`/已撤回 → 返回 `false`（已撤回时直接丢弃，不排队） |
| `event(name)` | → `boolean` | 发送自定义事件（`goatcounter`→`goatcounter.count({path,title,event:true})`；`umami`→`umami.track(name)`；`plausible`→`plausible(name)`；**`baidu` 恒返回 `false`**）。`name` 会转小写、非 `[a-z0-9_-]` 字符折成 `-`、去首尾 `-`、截 40 字符；空串或纯中文 → 丢弃。未激活时**不排队**（直接丢弃），返回 `false` |
| `load()` | → `boolean` | 立刻按 §4.2 判定并尝试加载。已加载且激活 → `true`；加载中 → `true`；未同意/未配置/DNT/出错/已撤回 → `false`。幂等：调用一百次也只注入一次 |
| `state()` | → `object` | `{ provider, loaded, active, reason, consent, pageviews, events }`。`consent`：`null` 未选择 / `true` / `false`；`pageviews` 含脚本自带的自动首屏计数（plausible/baidu 各算 1 次）；`events` 只在真正下发成功时 +1 |

**事件命名规范（建议，写进 app.js 埋点时遵守）**：小写英文 + 下划线，动词_对象，不带任何用户数据。例：`demo_start`、`own_start`、`calib_first_done`、`calib_all_done`、`verdict_view`、`share_card_open`、`share_download`、`resume_click`、`faq_open`。

### 4.5 路径脱敏（只发路径与来源，不发内容）

`cl()` 的处理：取 `pathname` + 白名单查询参数 + `hash`，其余一律丢弃；整串再用 `[^\w/.~?#&=%+-]` 过滤、截 140 字符、空则 `/`。

- 白名单查询参数：`utm_*`（`utm_source`、`utm_medium`… 任意 `utm_` 前缀 + 单词字符）、`ref`、`from`、`share`。**其它参数全部丢弃**——所以即使将来有人把 `?name=张三&birth=1990-01-01` 拼进 URL，统计侧也收不到；也正因如此**归因要带 `utm_source`/`ref` 这类白名单参数**才有效。
- `hash` 保留（如 `#/dashboard`），截 48 字符；非 `[\w/.~-]` 的字符会被去掉（中文锚点会变空，不会发出去）。
- 绝不读取 DOM 表单、`localStorage['mingshi.kline.own.v2']`、canvas 或任何命盘/经历文本（脚本里没有任何 `querySelector` / `getElementById` / `.value` 调用，`ops-test.mjs` §0 有静态断言兜底）。

### 4.6 首屏计数与 SPA 视图切换（重要，别被指标误导）

- **首屏**：脚本加载完成后计 1 次当前地址。
  - GoatCounter：注入前设 `window.goatcounter.no_onload = true`，由本脚本调用 `goatcounter.count({path,title})` 发 1 次；
  - Umami：脚本标签带 `data-auto-track="false"`，由本脚本调用 `umami.track(...)` 发 1 次；
  - Plausible / 百度：**脚本自带首屏计数**，本脚本不再重发（只把 `pageviews` 记 +1）；若加载期间排队了别的路径，加载后再补发那一条。
- **单页内视图切换不会自动计数**：本站的「落地页 ↔ 仪表盘」切换不改变 URL（`app.js` 只切 class，唯一一次 `history.replaceState` 是清 hash 锚点），而本脚本为了守住 4KB 上限**没有内置 `hashchange`/`popstate` 监听**。因此现在统计里一个访客通常只有 1 条页面浏览（首屏 `/`）。
- 想细分漏斗，请 eng-app 在对应位置调用（**当前 `app.js` 未调用，属可选增强**）：
  - 进入仪表盘（示例或自建）时：`window.MingshiAnalytics && MingshiAnalytics.pageview('/dashboard')`（或 `event('demo_start')` / `event('own_start')`，二选一，别混用，免得同一次访问出现两条 pageview）；
  - 第一次完成某节点校准：`MingshiAnalytics.event('calib_first_done')`；
  - 分享卡保存成功：`MingshiAnalytics.event('share_download')`。
  - 任何调用都要先判 `window.MingshiAnalytics` 是否存在（它总是存在，但被 CSP 拦/脚本没加载时也仍然存在，调用是安全的、未同意时是空操作）。

### 4.7 与同意条（`consent.js`）的配合

- 同意条**先写 `localStorage` 再派发 `mingshi:consent`**（已核对 `consent.js` 的 `set()`），本脚本两条路都认：读存储、听事件（事件 `detail.analytics` 为布尔；`detail` 不带 `analytics` 字段时只认存储，`detail={analytics:true}` 也能单独生效）。
- 同意条未出现/被拦：本脚本只看 `localStorage`，用户此前点过「全部同意」就照常加载；没点过就不加载。**不依赖 `consent.js` 是否加载成功**。
- 其他标签页同步：`consent.js` 收到 `storage` 事件也会再派发 `mingshi:consent`，本脚本随之启停。
- 撤回：`analytics:false` → `active=false, reason='revoked'`。**已注入的第三方脚本不会被移除**（浏览器无法可靠卸载已执行脚本），但本脚本此后不再发任何 pageview/event；刷新页面后彻底不加载、不请求。这与 `privacy.html` §4.5「当前页面已加载过的脚本刷新后失效」的表述一致。
- 只有 `analytics:true` 才加载统计；`ads:true` 但 `analytics:false`（不可能由同意条产生，但站长手工改存储可能出现）时**不加载**。

---

## 5. 可用性监控（免费）

### 5.1 UptimeRobot 免费版（推荐，10 分钟配好）

1. 注册 `https://uptimerobot.com`（免费账号，不绑卡）→ Add New Monitor。
2. Monitor Type 选 **HTTP(s)**；Friendly Name 填 `命势 K-LINE 首页`；URL 填 `https://你的域名/`；Monitoring Interval 免费版最短 **5 分钟**；Alert Contacts 勾邮箱。
3. 关键词监控（推荐，防「200 但白屏/被劫持/被替换成停放页」）：同一 URL 再加一个 **Keyword** 类型监控，Keyword 填 `命势`（首页 `<title>` 为「命势 K-LINE · 把一生的起伏，画成一张 K 线」，`index.html` 的 `<h1>` 与正文也含「命势」），Keyword Type 选 **exists**（不存在即告警）。
4. 可选再加一个 HTTP(s) 监控盯 `https://你的域名/privacy.html`（法务页 404 时告警）。
5. 免费版额度参考：50 个监控、5 分钟间隔、邮件告警（以官网为准）；**别开 SMS/电话告警**（付费）。免费版 3 个月不登录可能清理监控，记得偶尔登录看一眼。
6. 说明：UptimeRobot 探测点在海外，能反映「站点本身活着」；**大陆访客的可达性它测不出来**（大陆网络对 `*.pages.dev` 的可达性见 `docs/DEPLOY-FREE.md` §5）。大陆方向用「站长自己手机 4G/5G 打开一次 + 百度统计（若启用）的访问量」来判断。

### 5.2 Cloudflare 免费套餐自带看板（不额外花钱）

- Cloudflare Pages 控制台 → 你的项目 → **Deployments**：每次部署的状态（成功/失败）、预览 URL、回滚入口（§9）。
- 若绑定了自定义域名并走 Cloudflare 代理（橙云），Cloudflare 控制台 → 你的域名 → **Analytics** 有免费流量概览（请求数、独立访客、带宽、缓存命中、状态码分布）。免费版只给聚合概览、保留期短（以控制台为准），**别把它当长期报表**。
- 这两个看板都不需要改站点代码、不产生额外第三方请求、不涉及同意条。

### 5.3 其它监控（Dog / Better Stack / StatusCake / 自建 cron 等）

**都不是必须**。这套是纯静态站点、无后端，最小的可用性方案就是「UptimeRobot 1 个 HTTPS 关键词监控 + 站长偶尔手机打开看一眼」。别为了监控再引入一个要绑卡或会发信用的服务。

---

## 6. 错误与反馈

### 6.1 建议：页脚加一个 `mailto:` 反馈入口（零第三方）

- 位置：`index.html` 页脚（`.footer-legal` 区，`footer-links` 链接行里）加一条 `<a class="text-link" href="mailto:__CONTACT_EMAIL__?subject=%E5%91%BD%E5%8A%BF%20K-LINE%20%E5%8F%8D%E9%A6%88">问题反馈</a>`（由 eng-index 落位；邮箱占位 `__CONTACT_EMAIL__` 与 `privacy.html`/`terms.html` 同源，按 `docs/LEGAL.md` §1 的替换清单统一替换为真实邮箱）。
- 好处：不引入任何第三方、不产生请求、不涉及同意条；用户手机会自己唤起邮件客户端。
- 注意：`mailto:` 里的 `subject` 已 URL 编码；不要在 `mailto` 的 body 里预填任何命盘/生日（避免用户误发敏感信息）。若要收用户截图/报告，让用户自己决定在邮件里附上。

### 6.2 可选：Sentry 浏览器端错误监控（免费开发者档，**默认不接**）

- 能干什么：捕获 JS 未处理异常（`window.onerror` / `unhandledrejection`），带堆栈、浏览器版本；免费开发者档每月有少量错误额度（以官网为准）。
- **为什么默认不接**：它会请求第三方（Sentry 的 CDN 与 `*.sentry.io`）、会采集 IP/UA/页面 URL，属于「需要同意 + 需要披露」的第三方；本站已有「默认零第三方请求」的承诺，且纯静态站点的前端错误靠「用户反馈 + 自己 F12 巡检」基本够用。
- 如果以后真要接，按顺序做齐 4 件事再上线：
  1. `privacy.html` §4.3 增补「错误监控（Sentry）」行：收集内容（错误信息、堆栈、浏览器/系统版本、页面路径、IP 由 Sentry 接收）、提供方与隐私政策链接、数据出境、保留期；
  2. `_headers:51` 的 CSP：`script-src` 追加 Sentry 的加载源（如 `https://js.sentry-cdn.com`，以你用的官方 Browser SDK 加载地址为准）、`connect-src` 追加 `https://*.sentry.io`；
  3. 加载时机必须在「同意后」（单独写个小脚本监听 `mingshi:consent`，或在 `analytics.js` 同一套同意判定下懒加载），未同意时不得请求；
  4. 初始化时 `sendDefaultPii: false`、`beforeSend` 里剥掉可能带参数的 URL（只留 pathname）——和本脚本的脱敏口径一致。
- 零第三方替代（**当前未实现，属可选**）：由 eng-app 在 `window.addEventListener('error', …)` 里只把「`location.pathname` + 错误消息前 80 字符 + 行号」通过 `MingshiAnalytics.event('js_error')` 上报（事件名不含任何堆栈/用户输入）。这只在已同意统计且用 GoatCounter/Umami/Plausible 时才发得出去，量很小但够判断「有没有整页崩」。

---

## 7. 运营日历（上线后 24h / 7d / 30d 看什么）

### 7.1 先定口径（别被数字骗）

| 指标 | 怎么来 | 读法 / 注意 |
|---|---|---|
| 访问量（PV / 近似 UV） | GoatCounter Dashboard：Total pageviews / Total visitors | GoatCounter 的 visitors 按天轮换的随机盐 + IP + UA 做不可逆散列去重（不保存 IP），属**近似 UV**；单日 < 30 时波动全是噪声，只看趋势 |
| 来源 / 渠道 | GoatCounter **Referrers**（或 Umami/Plausible 的 Sources） | 直接访问 vs 小红书/知乎/微信/搜索各占多少；带 `utm_source` 的链接会把参数并进 Paths，点开 Paths 看「`/?utm_source=xhs`」这类条目 |
| 内容热度 | GoatCounter Paths | 当前站点只有一个 URL，Paths 基本只有 `/`（见 §4.6）；上了 §4.6 的埋点后才会有 `/dashboard`、事件条目 |
| **示例 → 自建转化** | **现在测不到**（`app.js` 未埋点）。埋了 `pageview('/dashboard')` 后：看 Paths 里 `/dashboard` 访问数 ÷ `/` 访问数（或 `event('own_start')` 计数 ÷ `event('demo_start')` 计数，若按 §4.6 埋了两个事件） | 目前只能用**间接信号**：GoatCounter 的 `share_download` 事件（若埋点）、UptimeRobot 之外的反馈邮件数、站长自己抽样访谈（5 个朋友） |
| **首段校准完成率** | **现在测不到**。埋点后：`event('calib_first_done')` 计数 ÷ `/dashboard` 访问数 | 不要用「准确率」「命中率」措辞；看的是「用户愿意校准到第 1 个节点」的比例 |
| **分享卡下载次数** | 埋点后 `event('share_download')`（`sharecard.js` 的下载成功回调处调用） | 若未埋点，只能看服务器访问日志里 `og-cover.png` 的抓取量（那是爬虫/分享预览，不是用户下载） |
| **广告填充率 / eCPM** | 只有 AdSense 后台（或自售合同）才有；**GoatCounter 等统计里看不到** | 仅作参考：① GoatCounter 统计没有展示次数口径；② `docs/ADS.md` §2.1 已说明 `pagead2.googlesyndication.com` 在中国大陆通常不可达，大陆受众为主的流量 AdSense 收入预期接近 0，别用它的 eCPM 反推收入；③ 样本量小（日均展示 < 1000）时 eCPM 抖动极大，看「填充率是否 > 0、有没有整片空位」即可 |
| 跳出率 | **GoatCounter 没有跳出率**（它不跟踪会话时长）；Umami/Plausible 有近似 bounce（单页会话占比） | 纯单页站点「跳出率」天然接近 100%，看它没意义；要看的是「有没有到 `/dashboard`」「有没有校准事件」 |

### 7.2 24 小时（上线后第 1 天）

- 站点是否活着：UptimeRobot 无宕机告警；`curl -sI https://你的域名/` 返回 200 + 新 CSP。
- 自己走一遍 4 条路：无痕（未同意，0 外链）→ 点全部同意（统计加载、1 次计数）→ 示例盘 → 起自己的盘 → 校准第 1 个节点 → 存分享卡。
- 统计后台是否收到**你自己的**访问（1 条 `/`）、来源是否显示为「直接」；F12 Console 有没有 CSP 报错。
- 反馈邮箱能否收到一封自测邮件；`privacy.html` / `terms.html` 可打开、`mailto:` 占位已替换。
- 若有任何异常：先删 `index.html` 的 `window.MINGSHI_ANALYTICS` 一行（见 §9 回退）。

### 7.3 7 天（第 1 周）

- 访问量绝对值（PV/UV）、来源构成：至少能看出「有没有人从分享链进来」。
- 埋点已上的话：示例→自建转化、首段校准完成率、分享卡下载次数（一周样本很小，只看「有没有 > 0」和明显的断点，比如 `/dashboard` 有量但 `calib_first_done` 恒 0 → 校准台入口有问题）。
- 可用性：UptimeRobot 的停机记录（目标 100%，单次 5 分钟探测失败不算事故，连续 3 次再查）。
- 内容面：哪些渠道带来的访问有后续动作（哪怕 1 个），决定第 2 周重点投哪。
- 未埋点时：用「反馈邮件数 / 分享卡是否被转发（你会在群里看到）/ 百度统计（若启用）」代替，不要编数字。

### 7.4 30 天（第 1 个月）

- 趋势：周环比 PV/UV、来源结构变化、转化（示例→自建→首段校准）是否稳定不为 0。
- 广告（若已开）：填充率是否 > 0、eCPM 只在样本足够大时当参考值；对照 §7.1 的大陆可达性提醒决定是否改用自售/赞助位（`docs/ADS.md` §8）。
- 性能与稳定性：站长用 `tools/qa.mjs`（本机）与 UptimeRobot 的响应时间看有没有劣化；静态站点无后端，劣化通常来自新加的第三方脚本或字体。
- 隐私承诺复核：`privacy.html` §4.3 写的服务商与实际配置一致；CSP 白名单没有多余来源（停用某家后顺手把白名单也删掉）。
- 决策点：30 天 UV < 100 且无增长 → 先别加广告/别加更多第三方，把力气放获客与内容（§7.5）；数据够用就维持现状（免费、零运维）。

### 7.5 冷启动获客的合规建议（配合 `docs/ADS.md`、`docs/LEGAL.md`）

- **话术红线**：不用「精准算命」「最准」「改运」「化解」「转运」「避灾」「注定」；不改写 `privacy.html`/免责声明；不承诺准确率或结果。用「用 K 线做一次年度复盘」「把大运/流年看成周期」「传统文化 × 量化隐喻」「娱乐与自我观察工具」这类表述。
- **平台规则先看**：小红书、抖音、知乎对「算命/占卜/玄学」类内容有管控（轻则限流，重则删帖封号）。发之前把文案定位成「复盘方法/可视化工具/文化科普」，配文里带一句「传统文化娱乐参考，不构成任何决策建议」；不引导私下付费算命、不做「付费看盘」。
- **小红书 / 知乎**：用 `assets/sharecard` 生成的**命势卡原图**（900×1200）+ 一句自己的话（例：「把 90 年画成一张 K 线，结果我盯着 2020 那根柱子看了很久」）+ **不放外链或只放主页/评论区自取**（平台对站外导流敏感，按各平台当期规则来）；链接带 `?utm_source=xhs&utm_medium=note` 之类白名单参数，才能在统计里分清渠道。
- **微信**：直接发分享卡图片 + 一句话；链接在微信内可能被拦截或提示风险（`*.pages.dev` 尤其），以「图片 + 让朋友自己搜/扫码」为主。**不要**自建虚假评价、不要买量刷「算得好准」的评论、不要用小号自问自答——账号风险远大于收益，也违背 `privacy.html` 的诚信基调。
- **SEO（免费）**：站点已有 `robots.txt` + `sitemap.xml`；上线后到 Google Search Console、Bing Webmaster Tools 提交 sitemap（免费，DNS TXT 或 HTML 文件验证，均不引入第三方脚本）；百度搜索资源平台可选（大陆受众为主时）。搜索结果里的标题/描述来自 `index.html` 的 `<title>`/`description`，别堆关键词。
- **不做的事**：不买「保证收录/保证排名」的服务；不加弹窗逼分享；不做「分享后才能看结果」的强制裂变（既伤体验也会被平台判违规）。

---

## 8. 备份（用户数据不归站长管，也管不了）

- **命盘/校准记录/日志只存在用户浏览器 `localStorage['mingshi.kline.own.v2']`**，没有后端、没有云同步（除非用户自己开启 `cloud.js` 的可选云同步，见 `docs/DB-FREE.md`）。**站长看不到、拿不到、也不应该去收集**；因此没有「用户数据备份」这回事，也不要做任何把用户命盘上传/导出的功能。给用户的说法：换设备/清缓存会丢，重要记录自己截图或保存命势卡。
- 站长要备份的对象只有三类（每月 5 分钟）：
  1. **站点文件**：`dist/`（打包产物）或仓库 `main` 分支的只读副本；至少保留**上一个正常版本**的 zip（回滚兜底，见 §9）。
  2. **配置清单**（建议存一份到密码管理器/私有笔记）：正式域名、DNS 记录（CNAME 指向）、Cloudflare Pages 项目名、`window.MINGSHI_ADS` / `MINGSHI_ANALYTICS` / `MINGSHI_CLOUD` 三行最终配置值（**不含任何密钥**；统计站点的代码/ID 不算秘密）、统计后台账号邮箱、UptimeRobot 账号、反馈邮箱。
  3. **账号恢复方式**：Cloudflare、统计服务、UptimeRobot、邮箱的找回邮箱/两步验证恢复码。**不要**把统计后台密码写进仓库。
- 统计数据的备份：GoatCounter 后台可导出数据（按其面板提供的导出功能，以官网/面板为准）；Umami/Plausible 同理。对个人站点，**一个月导一次 CSV 存本地即可**，不导也不影响站点运行。
- 不要把 `.workbuddy/`、`docs/`、`tools/`、`supabase/` 等内部文件打进上线目录（`docs/DEPLOY-FREE.md` §1/§2 的打包命令已排除）。

---

## 9. 发布更新与回滚

### 9.1 日常发布

- 纯静态、无构建、无运行时依赖：改完文件 → 按 `docs/DEPLOY-FREE.md` §2 打包 `dist/` → §3 A-1（push 自动发布）或 A-2（`wrangler pages deploy dist`）或 A-3（控制台拖拽）。
- **改统计配置/改 CSP = 一次发布**：`index.html` 或 `_headers` 改完必须重新部署才对线上生效（`_headers` 只在部署时被读取）。
- 发布前自测（本机即可，约 18 秒）：

```bash
node --check assets/js/analytics.js
node .workbuddy/handoff/ops-test.mjs        # 95 条断言，含真实 index.html 集成；全过才发
```

### 9.2 回滚（三层，从轻到重）

| 层 | 操作 | 生效时间 | 适用 |
|---|---|---|---|
| L1 关统计 | 删掉 `index.html` 里 `window.MINGSHI_ANALYTICS = {…};` 那一行 → 重新部署 | 下次 HTML 回源即生效（HTML 不缓存） | 统计脚本报错、拖慢页面、CSP 报错、想换服务商；**CSP 白名单不用急着删**（多白名单不产生请求，无副作用） |
| L2 关广告/云同步 | 删 `window.MINGSHI_ADS` / `window.MINGSHI_CLOUD`（见 `docs/ADS.md`、`docs/DB-FREE.md`）；不要单独删 `consent.js`（只要还开着广告或统计，同意条就不能撤） | 同上 | 广告位异常、云同步异常 |
| L3 整站回滚 | Cloudflare Pages 控制台 → 项目 → **Deployments** → 找到上一个正常版本 → `…` → **Rollback to this deployment**（瞬时生效，不重新构建；免费版保留最近 100 次部署 + 30 天内全部部署） | 秒级 | 误删文件、改动引发大面积异常、`index.html` 被改坏；GitHub 镜像用 `git revert` 后重跑工作流 |
| L4 紧急恢复访问 | `_headers:51` 的 CSP 那一行整行删掉 → 重新部署（其余安全头仍生效），先恢复功能再慢慢调白名单（`docs/DEPLOY-FREE.md` §6.2） | 下一次请求 | 只有 CSP 写错且一时找不出哪条时 |

> 回滚到旧部署**不会**清掉访客浏览器里缓存的旧 JS（见 §9.3）；回滚后让访客硬刷新（Ctrl+F5）或等 10 分钟即可。

### 9.3 缓存与「改了文件但访客还是旧版」的刷新办法（口径以 `_headers` 为准）

`_headers` 当前策略（`_headers:51` 之后的各分组）：

| 路径 | `Cache-Control` | 含义 |
|---|---|---|
| `/`、`/index.html`、`/privacy(.html)`、`/terms(.html)`、`/404.html` | `public, max-age=0, must-revalidate` | 每次回源校验，**发布即生效** |
| `/assets/js/*`（含 `app.js`、`analytics.js`、`consent.js`、`ads.js`…）、`/assets/css/*`、`/assets/vendor/*` | `public, max-age=600, stale-while-revalidate=86400` | 文件名不带内容哈希：访客最多 **10 分钟**内可能仍用旧文件；之后先用旧文件、后台静默换新 |
| `/assets/*.woff2`、`/assets/fonts/*` | `public, max-age=31536000, immutable` | 一年强缓存（**唯一的长缓存坑**） |

**因此：**

1. **只改 HTML（含内联统计配置）** → 无需任何版本号，发布即生效。
2. **改了 `assets/js/*`、`assets/css/*` 里的同名文件**（比如更新 `app.js` 或 `analytics.js`）→ 老访客最多 10 分钟内是旧版；要**立刻**生效就换 URL：
   - 方案 A（改文件名）：`app.js` → `app.v2.js`，同步改 `index.html` 的 `<script src>`；CSS 同理。
   - 方案 B（加 `?v=`，改动最小、推荐）：在 `index.html` 的引用处写 `assets/js/app.js?v=2`、`assets/css/style.css?v=2`，每次发布把数字 +1。浏览器按完整 URL 缓存，URL 一变即视为新资源；`_headers` 按**路径**匹配（不带查询串），所以 `?v=` 不影响缓存头；`node tools/serve.mjs` 与 `file://` 也不受影响。
   - 两种方案都不需要改 `_headers`。
3. **重建字体后**：`assets/fonts/*.woff2` 文件名只带字重、不带哈希，且是 `immutable` 一年 → 老访客可能一直用旧子集、新文案缺字。按 `_headers` 第 3 节 a) 方案：在 `assets/css/fonts.css` 的 `url()` 后加 `?v=N`（每次重建把 N +1），或改用 `docs/DEPLOY-FREE.md` §6.3 的 7 天缓存方案。**改 `fonts.css` 属于 `assets/css/*`，同样建议在 `index.html` 里给它加 `?v=`**。
4. **GitHub Pages 备用镜像**：不读 `_headers`，没有自定义缓存头，静态资源缓存固定 `max-age=600`（同样 10 分钟）；没有 `?v=` 也最多旧 10 分钟，但**没有 CSP**，所以「改 CSP」这件事只在 Cloudflare Pages 上生效。
5. **`file://` 与 `node tools/serve.mjs`**：无 HTTP 缓存、无 CSP、`analytics.js` 因 `file:` 判定不加载；本机验收用它们不受上面任何一条影响。

### 9.4 发布检查清单（每次发布都过一遍，3 分钟）

- [ ] `node --check assets/js/analytics.js` 通过；`node .workbuddy/handoff/ops-test.mjs` 95/95 通过；`node tools/qa.mjs` 通过（其它改动时）。
- [ ] `grep -n "__SITE_URL__" index.html robots.txt sitemap.xml` 无输出（正式发布前）。
- [ ] `grep -n "assets/js/analytics.js" index.html` 行号与配置位置正确（配置行在其**之前**）。
- [ ] 部署后：`curl -sI https://你的域名/ | grep -iE '^(HTTP/|cache-control|content-security-policy|x-frame-options|x-content-type-options)'` 与预期一致。
- [ ] 无痕窗口：不点同意 → Network 第三方 0 个；点全部同意（若已配置）→ 只见该家 1 个脚本 + 1 次计数，Console 无 CSP 报错。
- [ ] 统计后台看到自己的 1 条访问；UptimeRobot 无新告警。

---

## 10. 验证记录（本手册配套的自测）

脚本：`.workbuddy/handoff/ops-test.mjs`（playwright-core + 本机 Chrome，无外网依赖：所有第三方请求由 `page.route`/`context.route` 拦截并 mock 200）。日志：`.workbuddy/handoff/ops-test.log`。

```bash
node --check assets/js/analytics.js          # 语法
node .workbuddy/handoff/ops-test.mjs         # 95 条断言；退出码 0 = 全过
```

覆盖的断言（每组都同时断言「无 pageerror」）：

| 组 | 内容 |
|---|---|
| 0 静态 | 体积 4078 ≤ 4096；无 `import/require`；源码内无 `querySelector/getElementById/.value/FormData/mingshi.kline`（不读表单与存档）；无 `document.cookie/write/innerHTML` |
| 1 默认 | 未配置 / `provider:'none'` / 占位值（`yourcode`、`https://xxx`、`xxx`、`mingshi.example.com`）/ 未知 provider：**已同意也 0 请求**，`reason:'unconfigured'` |
| 2 未同意 | 无记录 / `{analytics:false}` / `{analytics:"true"}` / 非 JSON / `{}`：0 请求、`reason:'no-consent'`；`load()/pageview()/event()` 均 false 且不注入 |
| 3 DNT | `navigator.doNotTrack='1'` 与 `window.doNotTrack='1'`：0 请求、`{loaded:false, reason:'dnt'}`，且派发同意事件/调用 API 也不加载 |
| 4 `file:` | 本机 `file://` 夹具：脚本可用但 `reason:'file'`、0 外部请求 |
| 5 GoatCounter | 同意前 0 请求 → `mingshi:consent` 后只请求 1 次 `gc.zgo.at/count.js`、1 个 `<script async defer data-goatcounter>`、`no_onload` 已设、首屏只计 1 次；重复 `load()`×3 + 重复引入脚本仍 1 个；`pageview` 脱敏（`name/birth/note` 被丢弃，`utm_*/ref/#hash` 保留）；`event` 规范化与空值忽略 |
| 6 预置同意 | localStorage 已有 `analytics:true` → 自动加载；撤回 → `active:false, reason:'revoked'` 且不再发送；再次同意（无 detail 事件）→ 恢复、不重复注入、仍 1 次网络请求 |
| 7 事件 | `detail:{ads:true}` 不触发；`detail:{analytics:true}`（未写存储）可加载；同意前 `pageview('/prequeue')` 排队，同意后补计该路径 1 次 |
| 8 Umami | 1 次 `…/script.js`；`data-website-id` + `data-auto-track="false"` + async/defer；首屏 `track(fn)` 1 次；`pageview/event` 正确；`site` 或 `src` 作服务地址都识别；`src:…js` 原样注入 |
| 9 Plausible | 1 次 `plausible.io/js/script.js`；`data-domain`；脚本自带首屏不重发；`pageview → {u:origin+path}`、`event → plausible(name)`；自托管 `site`；`site` 纯域名当 `data-domain`；加载期间排队只补发最后一次 |
| 10 百度 | 1 次 `hm.baidu.com/hm.js?<id>`；注入前建空 `_hmt`、首屏不手动 `_trackPageview`；`pageview → ['_trackPageview', path]`；`event()` 恒 false 且不写 `_hmt`、`events` 不变；`site` 填完整 hm.js 地址也能识别 |
| 11 加载失败 | 脚本被 abort → `reason:'error'`、`loaded/active:false`、无 pageerror；之后 `load()/pageview()/event()` 均 false、不注入第 2 个 `<script>` |
| 12 综合 | 未同意时派发 `hashchange/popstate`、调 `pageview/event`：0 请求、0 注入、0 pageerror |
| 13 真实 `index.html` 集成 | 默认（未配置）：整页 **0 外链**、`consent` 未选择、`analytics` 休眠；注入 `MINGSHI_ANALYTICS={provider:'goatcounter',site:'mycode'}` 未点同意 → 0 外链；**点同意条「全部同意」** → 仅 1 次 `gc.zgo.at/count.js`、1 个 script、首屏计 1 次 `/index.html`、无额外外部请求（广告/云同步未配置）；`MingshiConsent.open()` 后点「仅必要」→ `active:false, reason:'revoked'`，之后 API 不再发送、不重复注入 |

最近一次结果：**95/95 通过**（`analytics.js` 4078 字节）。

手工复核（部署后真机/无痕窗口）见 §3 第 7 步与 §9.4 清单——**mock 测试证明的是脚本行为与集成契约；真实统计后台能否收到数据取决于你是否按 §3 改对了 CSP 与配置**，所以上线后务必在无痕窗口看一次 Network 再离开。

---

## 11. 常见问题

**Q：为什么我在 `index.html` 加了配置，但统计后台没数据 / F12 报 CSP 错？**
A：九成是 CSP 没加白或只加了一半。看 Console 的 `Refused to load … because it violates the following Content Security Policy directive`：`script-src` 拦的是脚本（如 `gc.zgo.at`），`connect-src`/`img-src` 拦的是计数请求（如 `<code>.goatcounter.com`）。按 §3.1 两处都补。改完 `_headers` 必须重新部署。

**Q：为什么我点了「全部同意」还是没数据？**
A：依次查：① `MingshiAnalytics.state()` 的 `reason`（`dnt`→浏览器开了请勿追踪；`unconfigured`→配置没进页面或命中了占位规则（§4.3）；`no-consent`→同意没写进 `localStorage`；`error`→脚本被拦截器挡了/域名不可达）；② 浏览器插件（uBlock/AdGuard）会拦 `count.js`、`hm.js`；③ 大陆网络访问境外统计域名可能超时；④ 刚注册的 GoatCounter 站点要刷新面板、有几分钟延迟。

**Q：`state().reason` 各个值什么意思？**
A：见 §4.2 表。`init` 只在脚本刚执行的一瞬间出现；`loading` 表示脚本正在下载；`proto` 表示非 `http(s)`/`file:` 的协议。

**Q：我不想让用户被统计，能不能只保留脚本不开？**
A：现在就是——不写配置即永远零请求，脚本只是挂着暴露 API。

**Q：统计会不会拖慢首屏 / 影响 SEO？**
A：未同意/未配置时零请求零成本。同意后：脚本是 `async + defer` 的懒注入（在用户点同意或首屏之后），不阻塞渲染；且域名不可达时静默失败。注意 GoatCounter 的 `gc.zgo.at` 在部分大陆网络会超时（请求挂起直到超时，但不阻塞页面）。如果很在意，选百度统计（境内）或干脆只看 UptimeRobot + 反馈邮件。

**Q：能在 `privacy.html` 页面上开统计吗？**
A：`privacy.html` 没引 `analytics.js`，也不会引——隐私说明页不需要被统计，保持它零第三方最干净。

**Q：`analytics.js` 为什么没有 `hashchange` 监听？**
A：为把体积压到 4KB 以内（4078 字节）做了取舍：① 本站在视图切换时不改 URL，hash 监听对当前产品几乎无收益；② 需要细分时由 `app.js` 调 `MingshiAnalytics.pageview('/dashboard')` 更可控（§4.6）。如果将来真需要自动 hash 计数，请另起脚本或在解禁 4KB 限制后加上 `window.addEventListener('hashchange', …)` 与 `popstate`（注意跳过指向页内元素的锚点，避免 FAQ 锚点被当页面浏览）。

**Q：`__CONTACT_EMAIL__` 是什么？**
A：页脚与法务页共用的邮箱占位符，上线前按 `docs/LEGAL.md` §1 的清单统一替换为真实联系邮箱（本文档凡出现 `mailto:__CONTACT_EMAIL__` 处同样处理）。

---

## 12. 相关文件与交接

| 文件 | 关系 |
|---|---|
| `assets/js/analytics.js`（本手册） | 统计加载器 v1.0.0，4078 字节（eng-ops） |
| `assets/js/consent.js`、`docs/LEGAL.md`、`privacy.html` §4.3 | 同意条与隐私披露（eng-legal）；启用前按 §4 回填 |
| `docs/DEPLOY-FREE.md`、`_headers` | 部署、CSP 改法（§6.1；**缺 Umami 一行**，见 §3.1 注）、缓存与回滚口径（A-5）、字体版本号（§6.3） |
| `docs/ADS.md`、`assets/js/ads.js` | 广告位；填充率/eCPM 只看 AdSense 后台（§7.1） |
| `docs/DB-FREE.md`、`assets/js/cloud.js` | 可选云同步；与统计互不影响 |
| `docs/DOMAIN-FREE.md`、`CNAME.example` | 域名；站长配置清单里记一条最终域名 |
| `.workbuddy/handoff/ops-test.mjs` / `ops-test.log` | 本文 §10 的自测脚本与最近一次日志 |
| `.workbuddy/handoff/ops.md` | eng-ops 的交接报告（做了什么 / 验证 / 风险 / 站长配置清单） |

**需要别人配合的事（eng-ops 名下没有这些文件，未擅自改）：** ① `index.html` 加 `window.MINGSHI_ANALYTICS`（eng-index/主理人）；② `_headers:51` 加 CSP 白名单（eng-deploy/主理人）；③ `privacy.html` §4.3 回填（eng-legal）；④ `index.html:494` FAQ 与页脚 `mailto:`（eng-index）；⑤ `docs/DEPLOY-FREE.md` §6.1 表补 Umami 行、`.workbuddy/handoff/index-integration.md:57` 的旧体积 8.4KB 改 4078 字节（主理人顺手）。默认状态（什么都不做）一切照常：零请求、零报错、统计休眠。

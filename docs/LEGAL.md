# 法律与隐私交付说明 · LEGAL

> 适用文件：`privacy.html` · `terms.html` · `assets/js/consent.js` · `.workbuddy/handoff/legal.md` · `.workbuddy/handoff/legal-test.mjs`
> 读者：主理人 / 站长 / 后续接手的工程师。本文是**操作清单与口径说明**，`privacy.html` 与 `terms.html` 才是给用户看的正式文本。
> 版本：v1.0 · 2027-01-01 初版，与当日代码行为对齐（`app.js` / `ads.js` / `analytics.js` / `cloud.js` / `index.html` 均已按实际实现核对）。
> 声明：本文与两页文本均**不构成法律意见**。涉及商业化、规模运营、未成年人或境外流量时，请交由执业律师审阅。

---

## 0. 先看结论

| 问题 | 答案 |
| --- | --- |
| 默认（什么都不配置）上线，用户会看到什么？ | 首次访问底部出现非遮挡同意条（仅必要 / 全部同意 / 隐私说明链接）。点「仅必要」或什么都不点 → **零第三方请求、零 Cookie**；点「全部同意」→ 若站长未配置广告与统计，**仍然零第三方请求**（同意只对「已配置」的模块生效）。 |
| 默认会存哪些本地数据？ | 仅 `mingshi.kline.own.v2`（命盘与校准记录）、`mingshi.consent`（隐私选择）；示例不落盘。 |
| 上线前必须做什么？ | ① 替换 `__OPERATOR__`（运营主体）与 `__CONTACT_EMAIL__`（联系邮箱）两个占位（见 §1）；② 核对页脚是否已有「隐私偏好」入口（见 §9）。 |
| 想开广告 / 统计 / 云同步？ | 先读 §3 / §4 / §5 的「回填清单」，把 `privacy.html` 对应小节改成实际情况再启用；**云同步不得直接全站默认开启**（见 §5 硬约束）。 |
| 可否不替换占位就上线？ | **不可以。** 页面会直接显示 `__OPERATOR__` / `__CONTACT_EMAIL__`，属上线阻断项（`legal-test.mjs` 会打印「占位符待站长替换」提示）。 |
| 部署时 `_headers` 的 CSP 会不会挡住这两页或同意条？ | 不会。`_headers:51` 为 `script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: …`，两页的内联样式/脚本、内联 SVG favicon 与 `consent.js` 注入的样式均被允许（`legal-test.mjs` G 组实测零 CSP 报错）。**启用广告/统计/云同步时才需要给 CSP 加白第三方域名**（见 §3/§4/§5 与各模块文档）。 |

---

## 1. 上线前必须替换的占位

| 占位 | 含义 | 建议写法 | 出现位置 |
| --- | --- | --- | --- |
| `__OPERATOR__` | 站点运营主体（个人姓名，或工作室 / 公司全称） | 与域名注册、托管账号、收款主体保持一致；个人站点写「张三（个人站点）」也可以 | `privacy.html:279`（页首 meta）、`privacy.html:524`（§10）；`terms.html:279`、`terms.html:371`（§4 知识产权）、`terms.html:406`（§7 责任限制）、`terms.html:439`（§10） |
| `__CONTACT_EMAIL__` | 隐私与条款事务联系邮箱（能长期收信） | 建议专用别名，如 `privacy@你的域名`；不想暴露主邮箱可用邮箱别名转发 | `privacy.html:444`（§4.4 云端删除）、`privacy.html:454`（§4.5 撤回）、`privacy.html:492`（§7 权利）、`privacy.html:525`（§10）；`terms.html:388`（§5 广告反馈）、`terms.html:440`（§10） |
| 日期「2027 年 1 月 1 日」/「2027-01-01」 | 生效日期与最近更新日期 | 若实际生效日不是 2027-01-01，改为实际日期 | `privacy.html:277-278`、`privacy.html:528`、`privacy.html:539`；`terms.html:277-278`、`terms.html:446`、`terms.html:457` |

操作与自检：

```bash
# 1) 查出所有待替换位置（期望：privacy 6 处、terms 6 处）
grep -n "__OPERATOR__\|__CONTACT_EMAIL__" privacy.html terms.html
# 2) 替换后应无输出
grep -n "__OPERATOR__\|__CONTACT_EMAIL__" privacy.html terms.html
# 3) 复跑自测：占位那条断言会自动切换为「已替换：无残留 __X__ 且含邮箱」
node .workbuddy/handoff/legal-test.mjs
```

> 替换后请顺手检查 `docs/LEGAL.md` 里不再有「待替换」的误导描述（可保留本节作为记录）。
> 两个占位在页面上带**虚线高亮**（`code.ph`），就是为了在替换前一眼看出来。

---

## 2. 同意机制契约（`assets/js/consent.js`）

对外 API：`window.MingshiConsent = { version, key, get(), set({ads, analytics}), onChange(cb), open(), close() }`（另有内部标记 `__msc: true` 用于幂等）。

| 项 | 约定 |
| --- | --- |
| 存储键 | `localStorage['mingshi.consent']` = `{"version":1,"ads":boolean,"analytics":boolean,"ts":"<ISO 时间>"}` |
| 未选择 | 无记录 / JSON 损坏 / `version` 不是 1 / `ads`、`analytics` 不是布尔 → 一律视为未选择：`get()` 返回 `{decided:false, ads:false, analytics:false}` |
| `get()` | 始终返回 `{decided, ads, analytics}` 三个布尔（新对象副本） |
| `set({ads, analytics})` | 写入 storage（失败也继续，只在当前会话生效）→ 更新 `dataset.consent` → 收起同意条 → 派发事件并调用 `onChange` 回调；返回新状态 |
| `dataset.consent` | `decided && ads` 时为 `'ads'`，**其他一切情况**（未选择、仅必要、或 `ads:false, analytics:true`）都是 `'essential'`。它只表达「是否允许广告/非必要第三方」；**统计脚本要判 `get().analytics`（或 `mingshi.consent` 的 `analytics`），不要只看 dataset** |
| 事件 | `window.dispatchEvent(new CustomEvent('mingshi:consent', { detail: {decided, ads, analytics} }))`，在每次选择变化（点击、`set()`、其他标签页同步）后派发 |
| `onChange(cb)` | 注册回调（收到与事件相同的 detail），返回取消函数；回调抛错不影响其它回调与事件 |
| `open()` | 重新显示同意条并把焦点移到第一个按钮（「仅必要」）；已显示时只聚焦 |
| `close()` | 收起同意条，不改选择 |
| 入口约定 | 任何带 `data-consent-open` 属性的元素被点击都会自动 `open()`（委托监听，无需额外脚本）。页脚建议写：`<button class="text-link" type="button" data-consent-open>隐私偏好</button>` |
| `data-auto="off"` | 加在 `<script>` 上可关闭「首次访问自动显示」，仅由 `open()` 唤起。`privacy.html` 即如此（页内「管理隐私偏好」按钮） |
| 多标签页 | 监听 `storage` 事件同步 `dataset`、提示文案并派发事件；别的标签页已做选择时，本页的同意条会自动收起 |
| 幂等 | 脚本重复加载直接返回，不会注入第二个条 / 第二个 `<style>`（id：`#mingshiConsentBar`、`#mingshiConsentStyle`） |
| 降级 | localStorage 不可用（隐私模式、部分 `file://` 配置）时全程 try/catch，仅在当前会话生效；`file://` 下实测可正常写入与持久化 |
| 样式 | 全部由 JS 注入并限定在 `#mingshiConsentBar` / `html.msc-open` 前缀下；系统字体栈，不引外部字体；`prefers-reduced-motion` 关闭动画；安全区 `env(safe-area-inset-*)` 已处理 |
| 可访问性 | `role="dialog"` `aria-modal="false"` `aria-label="隐私与 Cookie 选择"`；自动弹出**不抢焦点**、无遮罩、不锁滚动、无焦点陷阱；两个按钮同样式同高度（桌面 40px / 移动 44px）；不提供默认勾选与倒计时 |

### 2.1 层级与不遮挡（实测值，与任务书的假设有一处不同）

| 元素 | `style.css` 实际 `z-index` | 与同意条（380）的关系 |
| --- | --- | --- |
| `.boot`（起盘遮罩） | 300（`style.css:2293`） | 同意条在它之上：起盘的 1–2 秒里同意条会盖在遮罩上（可接受；如想隐藏可加 `html:has(.boot:not(.hidden)) .msc-bar{visibility:hidden}`） |
| `.modal`（重新起盘 / 命势卡弹窗） | 400（`style.css:2478`） | 弹窗在同意条之上，弹窗打开时同意条被遮住，互不干扰 |
| `.toast-wrap`（提示条） | **500**（`style.css:2549`） | **并非**低于同意条——toast 会盖在同意条上。因此改为：同意条可见时（`html.msc-open`）把 `.toast-wrap` 的 `bottom` 抬高 `var(--msc-bar-h)`（由 `ResizeObserver` 实测条高），toast 出现在同意条上方，两者都完整可见 |

> 结论：同意条自己固定 `z-index: 380`（不盖弹窗）；toast 的遮挡问题用「抬高 toast」而不是「抬高同意条」解决，避免同意条压住弹窗。

### 2.2 当前 `index.html` 的接入现状（2027-01-01 12:10 核对，行号可能随 eng-index 改动漂移）

- `index.html:725` `<script src="assets/js/consent.js"></script>` ✔（在 `app.js` 之前）
- `index.html:726` `cloud.js`、`727` `analytics.js`、`729` `ads.js defer` ✔
- 页脚 `index.html:661-665` 目前是 `privacy.html`、`terms.html`、`licenses.html` 三个 `a.text-link`，**尚无「隐私偏好」按钮**（见 §9 交接项）
- `index.html` 中没有 `window.MINGSHI_ADS` / `MINGSHI_ANALYTICS` / `MINGSHI_CLOUD` 配置 → 三个模块均为休眠态、零请求 ✔

---

## 3. 如果开启第三方广告（对应 `docs/ADS.md`）

步骤：

1. 在 `index.html` 的 `ads.js` 之前写 `window.MINGSHI_ADS = { enabled: true, provider: 'adsense', client: 'ca-pub-…', slots: {…} }`（照抄示例占位值视为未配置，零请求）。
2. **回填 `privacy.html` §4.2**（表格）：

| 需回填 / 核对项 | `privacy.html` 位置 | 说明 |
| --- | --- | --- |
| 实际广告服务商名称 | 4.2「提供方」行 | 现写「以 Google AdSense 为例」；换网络（如 Media.net、Ezoic 等）必须改写为实际名称 |
| 隐私政策链接、广告个性化设置入口 | 4.2「服务商政策」行 | 现为 `policies.google.com/privacy` 与 `myadcenter.google.com`（Google）；换网络要换成对方的 |
| 使用的域名 / Cookie | 4.2「可能涉及的数据」行 | AdSense：`pagead2.googlesyndication.com`、`googleads.g.doubleclick.net` 等；域名清单以 AdSense 后台/官方说明为准 |
| 是否个性化、地区差异 | 4.2「目的」「你的选择」行 | 现有表述「取决于广告平台与你所在地区的设置」可覆盖 |
| 数据出境 | 4.2 | Google 服务器多在境外；如实说明「广告平台可能在境外处理上述技术数据」——若面向中国大陆用户且启用 AdSense，建议在该表补一句境外处理提示 |
| 自售 / 赞助位（`provider:'custom'`） | 4.2 表后 `p.soft` | 已写明：标注「广告」、不经广告平台、外链跳转后适用对方隐私政策。若使用 `https://` 外链图片（`data-ad-img`），会产生第三方请求，需在 4.2 说明「赞助商图片可能由其服务器提供」 |

3. **EEA / UK / 瑞士流量注意**：Google 的 EU user consent policy 要求在 EEA/UK/CH 使用经 Google 认证的 CMP 取得个性化广告同意；本站自建同意条不是 Google 认证 CMP。若站点面向这些地区有可观流量，需接入 Google 认证 CMP、或只投非个性化广告、或不向这些地区投放。面向中国大陆受众一般不受此条约束，但请以 AdSense 后台提示为准。
4. 合规红线（`docs/ADS.md` §10）：不诱导点击、广告与内容可区分、不遮挡主操作、自售位不出现禁用词（「必然/注定/命定/改运/化解/准确率」等）。
5. 撤回路径：同意条 / 页脚「隐私偏好」/ `privacy.html` §4.1 按钮 → 选「仅必要」→ `ads.js` 立即移除 `<ins>` 与自售内容、恢复占位（已加载的 `adsbygoogle.js` 无法卸载，刷新后消失；广告平台已设置的 Cookie 需用户在浏览器或平台设置中清除——`privacy.html` §4.2/§4.5 已如实说明）。

> `docs/ADS.md` §11「隐私披露要点」与 `privacy.html` §4.2 已逐条对齐（默认零请求 / 启用条件 / 数据项 / 目的 / 提供方与链接 / 撤回 / 自售位 / 标注与不背书）。若 ADS.md 后续新增披露项，请同步 4.2。

---

## 4. 如果开启匿名访问统计（对应 `docs/OPS-FREE.md`）

`assets/js/analytics.js` 实际支持的 `provider`：`goatcounter` / `umami` / `plausible` / `baidu`；配置写在 `index.html` 的 `assets/js/analytics.js` **之前**：`window.MINGSHI_ANALYTICS = { provider, site / domain, src }`（字段见 `docs/OPS-FREE.md` §4.1）。实测行为：

- 未配置 / 占位值（`your…`、`xxx`、`example…` 等）/ `file:` / 浏览器开启 DNT / 未同意（`mingshi.consent` 的 `analytics !== true`）→ **零请求**。
- 只发送页面路径（站内路径 + `utm_*`/`ref`/`from`/`share` 查询串 + hash，脱敏截断）与事件名；**不发送命盘、经历文字或设备标识**。
- 监听 `mingshi:consent`：同意后加载；撤回（`analytics:false`）后停止发送（`state().reason === 'revoked'`）；已注入的脚本不卸载，刷新后不再加载。

启用时要做的回填（`privacy.html` §4.3；与 `docs/OPS-FREE.md` §0 的「`privacy.html` §4.3 … 启用时要按 `docs/LEGAL.md` §4 回填实际服务商」对应）：

| 需回填 / 核对项 | 说明（按已落盘的 `docs/OPS-FREE.md`） |
| --- | --- |
| 实际服务商名称 | 现写「GoatCounter、Umami、Plausible 或百度统计之一」。**首选 GoatCounter**；面向大陆受众的备选是**百度统计**（会写 Cookie，数据在境内）；Umami（Cloud 免费档 / 自托管）；Plausible（官方托管无永久免费档，仅自托管免费） |
| 是否使用 Cookie | GoatCounter / Plausible：不用 Cookie；Umami：通常不用 Cookie（会话去重在浏览器本地存储，视版本而定）；**百度统计：会写 Cookie（如 `HMACCOUNT` 等）**。`privacy.html` §4.3 已分别写明，启用百度统计后建议把「如 `HMACCOUNT`」写实 |
| 隐私政策链接 | 在 4.3「提供方」行补上实际服务商的隐私政策 / 说明链接（GoatCounter / Umami / Plausible / 百度统计各家官网） |
| 数据存放地 / 是否出境 | GoatCounter 托管版、Umami Cloud：境外；自托管：站长自己的服务器；**百度统计：境内**。选境外服务时建议在 4.3 补一句「统计数据在境外处理」 |
| 保留期 | 各家不同（以服务商后台 / 政策为准）；在 4.3 补一句或指向服务商政策 |
| 请求域名 | GoatCounter `gc.zgo.at`（可自托管 `src`）、Umami 服务地址（Cloud 为 `cloud.umami.is`）、Plausible `plausible.io`、百度 `hm.baidu.com`；可在 4.3 简述「仅在同意后向该服务商域名发起请求」 |
| 不要当作「同意后统计」启用的 | **Cloudflare Web Analytics 不走 `analytics.js`**（Cloudflare 边缘自动注入 beacon，同意条管不到），`docs/OPS-FREE.md` §2.6 建议默认不开 —— 若启用它，`privacy.html` §4「未同意不加载统计」的承诺会被打破，必须改文案或不用 |

启用时的工程注意（不归法律页管，但决定「未同意不加载」是否成立）：`_headers:51` 的 CSP 为 `script-src 'self' 'unsafe-inline'; connect-src 'self'`，启用统计前必须按 `docs/OPS-FREE.md` §3.1 在 `_headers` 中给 `script-src` / `connect-src` 加白对应服务商域名；不加白则脚本被浏览器拦下（等于没启用，且会出现 CSP 报错）。

> 口径核对：`privacy.html` §4.3 的「仅同意后加载 / 尊重 DNT / 只发路径与事件名 / 不关联命盘 / 撤回后停止」与 `docs/OPS-FREE.md` §4.6、§4.7 及 `analytics.js` 实现逐条一致；`legal-test.mjs` G 组已验证在 `_headers` 的 CSP 下两法律页与 `consent.js` 的内联样式 / 脚本不被拦截。

## 5. 如果开启可选云同步（对应 `docs/DB-FREE.md`）

### 5.1 硬约束（先读这一条）

`privacy.html` §4.4 向用户承诺：云同步**默认关闭**，且**只有你在页面里主动打开同步开关、阅读单独提示后确认**才会上传；并可随时关闭。

而 `assets/js/cloud.js` 目前只有**站长级**配置 `window.MINGSHI_CLOUD = { enabled: true, provider: 'supabase', url, anonKey, table, autoMirror: true }`，**没有内置的用户级开关界面**——配置写进 `index.html` 即对全站访客生效（`autoMirror:true` 会自动镜像本机命盘到云端）。

因此：

- ❌ **不要**把 `MINGSHI_CLOUD` 直接写进 `index.html` 就上线——那会让所有访客的称呼、生日、经历文本上传到境外 Supabase，与 `privacy.html` 承诺不符；按《个人信息保护法》还属于向境外提供个人信息，需要单独同意并满足法定条件（`docs/DB-FREE.md` §7）。
- ✅ 若确实要上云同步：先在页面里做出「开启云备份」开关（用户主动点选 + 单独提示「数据将上传并存储于境外 Supabase（region：…）」+ 记录该同意），用户确认后才 `MingshiCloud.init({...})`；关闭时 `MingshiCloud.init({ enabled: false })`。开关上线前先把 `privacy.html` §4.4 的「在同步设置里关闭开关」改成实际入口名称。
- ✅ 只做站长自测 / 联调：保持 `index.html` 不配置即可，用户侧零感知。

### 5.2 启用后要回填 `privacy.html` §4.4 的项目

| 需回填 / 核对项 | 现状文本 | 说明 |
| --- | --- | --- |
| Supabase 数据中心所在国家/地区 | 「例如新加坡、东京、美东等，具体区域以站长开通时所选为准」 | 开通后把实际 region（如 `ap-southeast-1` 新加坡）写实 |
| 表名 | `mingshi_snapshots` | 若 `MINGSHI_CLOUD.table` 改名，同步修改 |
| 数据项 | 已按 `cloud.js` / `DB-FREE.md` §7 写：`device_id`、称呼/性别/出生日期/时辰/是否时辰不详/关注方向、校准记录（体感选项、经历原文、时间）、保存时间、写入时间、版本号 | 若 `payload` 字段变化，必须同步 |
| 保留期 | 「90 天内没有更新自动删除」 | 对应 `supabase/schema.sql` 的 `mingshi-snapshots-cleanup-90d`；若改周期请同步 |
| 删除通道 | 邮件 + 设备标识（`mingshi.kline.device`） | 对应 `DB-FREE.md` §8 的 `delete from public.mingshi_snapshots where device_id='…'`；目前无自助删除接口 |
| 清空即失效 | 「点『重新起盘』…让云端旧存档失效」 | 对应 `cloud.js` 的 `cleared` 墓碑 |
| 不能跨设备 | 已写 | `device_id` 存在浏览器里，换设备读不到 |

### 5.3 其它

- `cloud.js` 只写两个键：`mingshi.kline.device`（随机 UUID）与 `mingshi.kline.own.v2`（云端恢复时覆盖）；**不存在** `mingshi.kline.cloud.*` 键（`privacy.html` 已不含该键）。
- 未成年人：`privacy.html` §6 已写「建议未成年人在监护人同意后再考虑『全部同意』或开启云同步」；若开放云同步，需在开关提示里再次提示监护人同意（未满 14 周岁）。
- 云端不存 IP（Supabase 边缘/数据库日志短时保留，属处理者日志）；`privacy.html` §8 已如实写「服务端不保存你的 IP 地址（服务商基础设施日志短时保留，属处理者日志）」。

---

## 6. 同意撤回路径总表

| 场景 | 用户操作 | 系统行为（已实测） | 用户可见反馈 |
| --- | --- | --- | --- |
| 入口 1 | 首次访问同意条点「仅必要」 | 写 `mingshi.consent{ads:false,analytics:false}`；`dataset.consent='essential'`；派发 `mingshi:consent`；条收起 | 条消失；不加载广告/统计 |
| 入口 2 | 页脚「隐私偏好」/ `privacy.html` §4.1「管理隐私偏好」→ 选「仅必要」 | 同上；`ads.js` 立即移除 `<ins>`/自售内容恢复占位；`analytics.js` 停止发送 | 条内提示「当前选择：仅必要（未启用广告与统计）」；隐私页状态文案更新 |
| 入口 3 | 浏览器设置清除本站点数据 / Cookie | `mingshi.consent` 一并被删 → 下次访问重新询问 | 需重新选择 |
| 入口 4 | 开发者工具删除 `mingshi.consent` | 下次刷新视为未选择，重新弹条 | — |
| 云同步 | 同步设置关闭开关；或邮件提供设备标识申请删除 | 停止上传；管理员按 `device_id` 删行 | 邮件答复（15 个工作日内） |
| 已发生的加载 | — | 撤回只对未来生效；已加载的第三方脚本刷新后失效；已设置的第三方 Cookie 需用户在浏览器/平台设置清除 | `privacy.html` §4.5 已如实说明 |

---

## 7. 与其它文档的对应关系

| 文档 | 负责 | 与法律文本的对应 |
| --- | --- | --- |
| `docs/ADS.md`（已落盘） | eng-ads | §4 同意契约 ↔ `consent.js`（`ads` 字段 / `mingshi:consent` 事件 / `storage` 监听）；§10 合规 ↔ `terms.html` §5；§11 隐私披露要点 ↔ `privacy.html` §4.2（已逐条对齐） |
| `docs/OPS-FREE.md`（已落盘） | eng-ops | 统计选型（GoatCounter 首选 / 百度统计备选且写 Cookie / Umami / Plausible）、DNT、只发路径与事件名、撤回后停止、`_headers` CSP 加白 ↔ `privacy.html` §4.3（已按其口径核对；启用时按本文 §4 回填实际服务商与链接） |
| `docs/DB-FREE.md`（已落盘） | eng-data | §7 隐私与合规提示 ↔ `privacy.html` §4.4 / §7 / §8；§8 保留期与删除 ↔ §4.4 / §7 |
| `docs/DEPLOY-FREE.md` / `docs/DOMAIN-FREE.md`（已落盘） | eng-deploy | 托管商常规访问日志 ↔ `privacy.html` §2；ICP 备案 ↔ `terms.html` §10 运营主体（若用中国大陆节点 + 自有域名，备案主体应与 `__OPERATOR__` 一致） |
| `.workbuddy/handoff/legal.md` | eng-legal | 交付报告：做了什么 / 怎么验证 / 风险回退 / 交接项 |

口径优先级：`privacy.html` / `terms.html` 必须与**实际代码行为**一致；其它文档与代码冲突时，以代码为准并同步两页。

---

## 8. 验证与复跑

```bash
node --check assets/js/consent.js                      # 语法
node .workbuddy/handoff/legal-test.mjs                 # 全量自测（约 90s，随机端口本地服务 + 本机 Chrome）
```

`legal-test.mjs` 覆盖（结果写入 `.workbuddy/handoff/legal-test-result.json`，截图在 `.workbuddy/handoff/legal-shots/`）：

- **A 法律页**：HTTP 200、title、**零第三方请求**、无控制台错误、唯一 `h1`、占位状态、页内锚点全部有目标、内部链接（`index.html` / 另一法律页）全部 200、顶部「返回主站」指向 `index.html`、1440/390/360 无横向溢出、窄屏表格改为堆叠卡片（`table.t3` 每行一张卡片并用 `data-label` 显示「里面可能有什么 / 用来做什么」小标题、`table.t2` 上下堆叠，页面与容器都不产生横向滚动）、**axe-core 0 违规**（含 `label-content-name-mismatch` 已修）、`privacy.html` 首访不自动弹条 + 「管理隐私偏好」→ 选「仅必要」→ 写入/文案/收起
- **B 同意条夹具**：首访显示、`role=dialog`/`aria-modal=false`/`aria-label`、`z-index=380`、文案与链接、两按钮等高同款无勾选框、未选择时无 storage / `get()` 全 false / `dataset=essential`、只注入一次、桌面 ≤720 居中且不抢焦点、不遮挡主操作（`elementFromPoint` + 真实点击）、点「仅必要」→ storage/dataset/事件/onChange 全对、刷新不再显示、`open()` 重显 + 当前选择提示 + 焦点到「仅必要」+ toast 被抬高、点「全部同意」→ `ads:true,analytics:true`、刷新保持、`set()` 编程调用、`close()`、`[data-consent-open]` 委托按钮、Esc 不会悄悄关掉未决条、重复加载幂等、全程零外部请求无控制台错误
- **C 移动端**：390×844 与 360×740 全宽贴底（x=0、宽=视口、bottom=0）、无横向溢出、两按钮等宽 ≥44px 且在条内、条高 ≈148px、触摸点「全部同意」生效
- **D 跨标签页**：A/B 两页同开，B 写入 → A 自动收起条 + `dataset=ads` + 派发事件；B 清除 → A 回到未选择
- **E `file://`**：夹具可显示并写入持久化；`privacy.html` 在 `file://` 下按钮可唤起同意条、无报错
- **F 真实 `index.html`**（若已接入 `consent.js`）：首访显示、z=380、宽 720、`dataset=essential`、点「仅必要」收起、无新增控制台错误
- **G 部署 CSP 下可用性**：读取 `_headers` 的 `Content-Security-Policy` 并在响应头带上 → `privacy.html` / `terms.html` 内联样式与脚本、`consent.js` 注入的 `<style>` 与选择条均不被拦截（`style-src 'self' 'unsafe-inline'`、`script-src 'self' 'unsafe-inline'`），零 CSP 控制台报错；隐私页按钮唤起条 + 选「仅必要」写入正常，`terms.html` 样式生效，夹具首访显示并写入 `ads:true`

复跑时机：改动 `privacy.html` / `terms.html` / `consent.js` 后；eng-index 再次改 `index.html` 后；上线前（`handoff/golive-*`）。

---

## 9. 交接给主理人 / eng-index（不在 eng-legal 名下文件）

1. **页脚「隐私偏好」入口**：`index.html:661-665` 目前只有「隐私说明」「使用条款」「版权与许可」三个链接。请加一个按钮（`consent.js` 已委托监听 `[data-consent-open]`，**不需要任何额外 JS**）：

   ```html
   <button class="text-link" type="button" data-consent-open>隐私偏好</button>
   ```

   若用 `class="text-link"` 在按钮上样式不佳，可只用 `<button type="button" data-consent-open>` 并让 css-designer 给个链接样式（`background:none;border:0;padding:0;color:inherit;font:inherit;cursor:pointer;text-decoration:underline` 之类）。
2. **FAQ 第 494 行**：「…也不接入统计或广告脚本」——在默认（未配置）状态下成立；若站长启用广告或统计，请改为「默认不接入统计或广告脚本；只有你在页面底部同意后才会加载，详见隐私说明」。当前默认状态**不需要改**。
3. **占位替换**（§1）由主理人或站长在上线前完成；替换后复跑 `legal-test.mjs`。
4. 字体：`privacy.html` / `terms.html` 自包含内联样式、只用系统字体栈，`consent.js` 也不依赖 woff2；**无需**为法律页重建字体（主站新增文案仍按 BRIEF 第 8 条处理）。
5. 若启用 `MINGSHI_ADS` / `MINGSHI_ANALYTICS` / `MINGSHI_CLOUD` 配置，请按 §3–§5 同步 `privacy.html` 后再上线。

---

## 10. 风险与回退

| 风险 | 说明 | 缓解 / 回退 |
| --- | --- | --- |
| 文本与实现漂移 | 两页内容是按 2027-01-01 的代码行为写的（`consent.js` / `ads.js` / `analytics.js` / `cloud.js` / `app.js` 键名与流程） | 任何模块改动数据字段或第三方后，按 §3–§5 回填清单同步；`legal-test.mjs` 的零第三方/链接/可访问性断言可兜底一部分 |
| 云同步被误开 | 直接写 `MINGSHI_CLOUD{enabled:true}` 会全站上传命盘与经历到境外，违反本页承诺 | 见 §5.1；上线检查单把「index.html 不含 `MINGSHI_CLOUD` 配置」列为检查项（除非已完成用户级开关） |
| 占位未替换 | 页面出现 `__OPERATOR__` / `__CONTACT_EMAIL__` | §1 的 grep 自检；设为上线阻断项 |
| 第三方广告/统计未披露即启用 | 违反「未同意不加载」的承诺，也违反 `ads.js` / `analytics.js` 自身设计 | 两个模块默认零请求；启用前必须走 §3/§4 回填 |
| 境外广告/统计/云同步的跨境合规 | 面向中国大陆用户的个人信息出境（PIPL 第 38–39 条单独同意等） | 默认全部关闭；启用前评估并请律师审阅 |
| 不是法律意见 | 两页文本为工程师按实际做法撰写的通用模板，未针对特定法域出具意见 | 商业化、规模运营、未成年人为主要用户、或境外流量占比高时，请执业律师审阅 |
| 回退方式 | 删除 `privacy.html` / `terms.html` 需同步去掉 `index.html` 页脚链接（否则 404）；不引用 `consent.js` 即回到「无同意条」 | 若同时启用广告/统计，**不可**单独回退同意条；只回退第三方配置（删 `MINGSHI_*`）后再回退同意条 |

---

## 11. 版本记录

| 版本 | 日期 | 变更 |
| --- | --- | --- |
| v1.0 | 2027-01-01 | 初版：`privacy.html`、`terms.html`、`assets/js/consent.js`、`docs/LEGAL.md`；按 `ads.js` / `analytics.js` / `cloud.js` 实际实现核对数据项与键名；toast 抬高方案替代抬高同意条；新增 `[data-consent-open]` 委托入口 |
| v1.1 | 2027-01-01 | 两法律页移动端表格改堆叠卡片（`table.t3` 加 `data-label`）；`privacy.html` §4.3 对齐 `docs/OPS-FREE.md`（Umami 本地存储会话去重备注）；`docs/LEGAL.md` §4 按 OPS-FREE 落盘内容重写、§7/§8 更新；`legal-test.mjs` 新增 G 组（部署 CSP 下可用性），合计 90 条断言；两页脚新增的 `licenses.html` 链接保留（对方文件，已测 200） |

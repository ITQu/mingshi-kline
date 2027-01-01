# 命势 K-LINE · 广告位说明（ADS）

> 适用文件：`assets/js/ads.js`、`assets/css/ads.css`、`assets/ad-slots.snippet.html`；消费方：`index.html`。
> 一句话：**默认什么都不加载**——不填配置时两个广告位只是写着「广告位 · 预留」的虚线占位框，零第三方请求；只有同时满足「`enabled: true` + 配置合法 + 用户同意广告」才会真正加载广告。

---

## 1. 现状与接入（已完成）

`index.html` 已接入（eng-index 完成，行号以当前版本为准）：

| 位置 | 内容 |
|---|---|
| `index.html:50` | `<link rel="stylesheet" href="assets/css/ads.css">`（style.css 之后） |
| `index.html:306-307` | 落地页广告位：`#method` 结束之后、`#lexicon` 开始之前 |
| `index.html:606-607` | 仪表盘广告位：`#verdictCard` 之后、`#journalCard` 之前（`.dash-rest` 的直接子元素） |
| `index.html:728` | `<script src="assets/js/ads.js" defer></script>`（app.js 之后） |

容器固定写法（见 `assets/ad-slots.snippet.html`）：

```html
<div class="ad-slot" data-ad-slot="landing-mid" role="complementary" aria-label="广告位"></div>
<div class="ad-slot" data-ad-slot="dash-verdict" role="complementary" aria-label="广告位"></div>
```

不要往容器里手写内容（占位文字由 `ads.js` 注入，`ads.js` 视容器为自己的领地），也不要改 `data-ad-slot` 的值。

---

## 2. 启用 Google AdSense（主方案）

### 2.1 申请条件与门槛（免费，无申请费）

- 需要：一个可公开访问的站点（自定义域名或已备案/可访问的托管子域，HTTPS 更稳）、足够且原创的内容、清晰的导航、可访问的**隐私政策**（本项目已有 `privacy.html`）、以及能放广告的页面。
- 流程：注册 Google AdSense 账号 → 填写站点 URL 与收款信息 → 在站点 `<head>` 放验证代码（或按 Google 提示验证所有权）→ 等待审核（常见数天到数周，可能反复）→ 通过后创建广告单元拿 `data-ad-slot`。
- 本项目注意事项：
  - 验证代码**不要直接贴进 index.html**：等审核通过后按第 2.3 节一行配置即可（AdSense 脚本由 `ads.js` 在用户同意后懒加载，自带 `client` 参数，与官方验证代码等效）。
  - 内容定位：本站是「传统文化 × 量化隐喻」的娱乐/自我反思工具，页面上已有免责声明。AdSense 对占卜、命理、玄学类内容有政策限制（不同地区执行力度不同），**不保证一定通过**；申请前先读 AdSense 合作规范与「受限内容」条目，必要时在文案与落地页上更强调「文化娱乐」，不要出现「预测准确」「改运」等表述。
  - **中国大陆访问的现实问题**：`pagead2.googlesyndication.com` 在中国大陆网络通常不可达。脚本加载失败或超时后，`ads.js` 会自动把广告位收起为 0 高（见 §5），不会留下空框，但也就**没有收入**。如果主要受众在中国大陆，AdSense 的实际收益预期应视为接近 0，优先考虑 §8 的自售/赞助位。
  - `_headers`（若部署在支持响应头的平台）不要为 AdSense 设置会阻断它的 CSP；本项目当前未启用严格 CSP。
  - 后续若站点面向 EEA/英国用户：Google 要求使用经认证的 CMP（同意管理平台）来收集广告同意，自建同意条不满足 Google 的 CMP 要求，届时需引入 Google 认证 CMP 或改用不影响该类流量的小众方案——这是合规风险，先知道再决定。

### 2.2 需要填的两个值

| 值 | 从哪拿 | 格式 |
|---|---|---|
| 发布商 ID `client` | AdSense → 账号 → 设置 → 账号信息里的「发布商 ID」 | `ca-pub-` + 16 位数字，例如 `ca-pub-1234567890123456` |
| 广告单元 ID | AdSense → 广告 → 按广告单元 → 代码片段里的 `data-ad-slot` | 10 位数字左右（本模块接受 5–20 位纯数字） |

建议建**两个展示广告单元**（响应式），分别给 `landing-mid` 与 `dash-verdict`，便于看数据；也可以两个位共用一个单元 ID。

### 2.3 一行配置（放在 `ads.js` 之前）

在 `index.html` 第 728 行 `<script src="assets/js/ads.js" defer></script>` **之前**插入（放在 `app.js` 之前或之后都行，只要是普通内联脚本、不是 `defer`）：

```html
<script>
  window.MINGSHI_ADS = {
    enabled: true,
    provider: 'adsense',
    client: 'ca-pub-1234567890123456',
    slots: {
      'landing-mid': '1234567890',
      'dash-verdict': '0987654321'
    }
  };
</script>
```

`enabled` 必须**严格等于 `true`**；写 `'true'`、`1`、漏写都按未启用处理。

### 2.4 启用后自查

1. 打开站点 → 底部同意条点「仅必要」→ 滚动到广告位：应仍是「广告位 · 预留」，Network 里没有任何 `googlesyndication` 请求。
2. 点「全部同意」→ 滚到落地页广告位（距视口 200px 内）→ Network 出现唯一一次 `adsbygoogle.js?client=ca-pub-…`，容器出现 `<ins class="adsbygoogle">` 与左上角「广告」小标。
3. 控制台执行 `MingshiAds.state()`：`{ enabled, provider, consent, script, pushes, units, slots }`；未填充时看 `slots['landing-mid'].reason`（见 §5 诊断码）。
4. 在隐私设置里改回「仅必要」→ `ins` 立即移除、恢复占位。

---

## 3. 配置项（`window.MINGSHI_ADS`）

| 键 | 默认 | 说明 |
|---|---|---|
| `enabled` | `false` | 只有布尔 `true` 才启用；其它一律占位 |
| `provider` | `'placeholder'` | `'placeholder'`（仅占位）/ `'adsense'` / `'custom'`（自售赞助位）；其它值 → 占位 |
| `client` | `''` | AdSense 发布商 ID，必须匹配 `^ca-pub-\d{10,20}$` |
| `slots` | `{}` | `{ 'landing-mid': '<广告单元ID>', 'dash-verdict': '<广告单元ID>' }`，值可为字符串或数字；缺某一位 → 该位占位（`no-slot-id`） |
| `consentKey` | `'mingshi.consent'` | 同意记录键（与 `assets/js/consent.js` 一致，勿改） |
| `placeholderText` | `'广告位 · 预留'` | 占位文案 |
| `tagText` | `'广告'` | 真实广告左上角小标（占位态不显示） |
| `rootMargin` | `'200px'` | 懒加载提前量 |
| `maxLoads` | `2` | 每页最多在几个**容器**里渲染 AdSense；同一容器撤回后重新同意可复用，不占新名额 |
| `collapseOnFail` | `true` | 失败/未填充时收起为 0 高；`false` 则回到占位并停止重试 |
| `fillTimeout` | `12000` | 等待填充超时（毫秒），`0` 关闭超时判定 |
| `adsenseFormat` | `'auto'` | 写到 `ins` 的 `data-ad-format` |
| `fullWidthResponsive` | `true` | 是否写 `data-full-width-responsive="true"` |
| `scriptSrc` | 官方 adsbygoogle.js | 只接受以 `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js` 开头，其它值直接失败（防配置被改写加载任意脚本） |

公开 API：`MingshiAds.refresh()`（重新扫描 `.ad-slot[data-ad-slot]` 并按当前配置/同意状态同步，幂等）、`MingshiAds.state()`、`MingshiAds.version`。也可 `window.dispatchEvent(new Event('mingshi:ads-refresh'))` 触发异步刷新（例如你动态插入新的广告容器后）。

---

## 4. 同意（consent）契约

- 判定：`localStorage['mingshi.consent']` 解析为对象且 `ads === true` → 视为同意广告；读不到、解析失败、`ads` 为 `false` 或缺失 → 未同意。
- 事件：`assets/js/consent.js` 每次用户保存选择后会 `window.dispatchEvent(new CustomEvent('mingshi:consent', { detail: { decided, ads, analytics } }))`，`ads.js` 监听它并**以事件里的布尔 `ads` 为准**（即使 localStorage 不可用、只在当前会话生效也能工作）；事件不带 `ads` 布尔值时回落到读 localStorage。同时监听 `storage` 事件（别的标签页改了选择）。
- 升级：未同意时是占位 → 同意后占位自动升级为真实广告（AdSense 走懒加载；自售位立即渲染）。
- 撤回：同意 → 未同意时立即移除 `<ins>` / 自售内容并恢复占位；**已加载的 `adsbygoogle.js` 脚本无法"卸载"**，但不会再推任何新广告，已推的 `ins` 也会被移除。
- 未配置广告时，同意与否都不产生任何第三方请求（同意只影响「已配置」的模块）。

---

## 5. AdSense 行为与失败处理

- 懒加载：`IntersectionObserver`（`rootMargin: '200px'`）进入视口附近才开始；两者都在同一页时脚本只注入一次，第二次只做 `push`。
- 脚本标签：`<script id="mingshi-adsense-js" async crossorigin="anonymous" src="…adsbygoogle.js?client=<client>">`，每个页面只会有一个。
- `ins` 属性：`class="adsbygoogle" data-ad-client data-ad-slot data-ad-format="auto" data-full-width-responsive="true"`，随后 `(adsbygoogle = window.adsbygoogle || []).push({})`。
- 判定填充：`ins[data-ad-status="filled"]` 或 `ins` 内出现 `<iframe>` → `filled`；`data-ad-status="unfilled"`、脚本 `onerror`、脚本 15 秒超时、`fillTimeout` 内未填充、`push` 抛错 → 失败。
- 失败时（默认 `collapseOnFail: true`）：容器加 `.is-empty` 收起到 0 高并隐藏所有子节点（不留下空框，不引起 CLS —— 因为只有广告曾进入视口才会失败，收起发生在视口内，视觉上是轻微回弹；这是「不留空框」的取舍）。
- 诊断：容器上有 `data-ad-state`（`placeholder` / `loading` / `filled` / `empty`）与 `data-ad-reason`；`reason` 取值：
  `disabled`、`placeholder`、`unknown-provider`、`no-client`、`bad-client`、`no-slot-id`、`no-creative`、`no-consent`、`waiting-viewport`、`requesting`、`filled`、`script-failed`、`push-failed`、`unfilled`、`fill-timeout`、`max-loads`、`img-failed`、`bad-creative`。

---

## 6. 自售 / 赞助位（`provider: 'custom'`）

不接广告平台、直接把一个赞助商的一张图 + 一个链接放进广告位。**同样需要 `enabled: true`、`provider: 'custom'` 与用户同意广告**；未配置素材的位只显示占位。

```html
<div class="ad-slot" data-ad-slot="landing-mid" role="complementary" aria-label="广告位"
     data-ad-img="assets/sponsor/tea-room.png"           <!-- 必填二选一：站内相对路径 / https:// / data:image/(png|jpeg|webp|gif|avif);base64 -->
     data-ad-href="https://sponsor.example/"              <!-- 必填：只接受 https:// 绝对地址 -->
     data-ad-title="赞助 · 山野茶庄"                       <!-- 选填，≤80 字 -->
     data-ad-text="春茶上新，本站读者到店报暗号享九折。"       <!-- 选填，≤160 字 -->
     data-ad-cta="了解详情"                                <!-- 选填，≤24 字 -->
     data-ad-alt="山野茶庄春茶礼盒"></div>                 <!-- 选填，图片替代文字 -->
```

或者用一段简单 HTML（`data-ad-html`，优先级高于上面图文）：

```html
<div class="ad-slot" data-ad-slot="landing-mid" role="complementary" aria-label="广告位"
     data-ad-html="<p>本站由 <a href='https://sponsor.example/'>山野茶庄</a> 赞助支持。</p>"></div>
```

- 外链统一 `rel="sponsored noopener" target="_blank"`；`http://`、`javascript:`、`data:`、协议相对地址一律拒绝（该位回到占位 `no-creative`）。
- `data-ad-html` 经过白名单清洗：只保留 `a / img / p / br / strong / b / em / i / small / span / div / h3 / h4 / ul / ol / li / figure / figcaption`，只保留 `href / src / alt / title / width / height`；`script / iframe / style / form / svg …` 整棵丢弃，`on*`、`style`、`class`、`id` 全部剥掉，无合法 `href` 的 `<a>` 去壳留字。**不能**用它嵌入第三方广告网络的 `<script>`——想接别家网络需要改 `ads.js`（在 `injectIns` 旁边加一个 provider 分支）。
- 换素材：改容器属性后调用 `MingshiAds.refresh()`（或刷新页面）即重渲染；素材属性变化已计入签名，不会残留旧节点。
- 图片会被设为 `loading="lazy" decoding="async" referrerpolicy="no-referrer"`；图片加载失败 → 收起（`img-failed`）。赞助图放站内（如 `assets/sponsor/`）→ **不产生任何第三方请求**，对「离线可用 / 零第三方请求」最友好。
- 文案要求：标明「赞助 / 广告」，不许写成「推荐」「合作方精选」这类模糊表述；不写「点击广告」；不放伪造按钮；赞助内容要真实、可核对。

---

## 7. 广告位尺寸规范

| 位置 | 默认（流体横幅） | 可选 330×250 |
|---|---|---|
| `landing-mid` | 宽随内容区（与 `.section` 对齐），`min-height: 120px`，≤640 宽时 `100px`；上下各留约 55–60px 间距 | 容器加 `data-ad-size="rect"`：宽 ≤330px 居中，`min-height: 250px`，≤640 时 `200px` |
| `dash-verdict` | 宽 = `.dash-rest` 列宽，`min-height: 120px`，≤640 时 `100px`；与上下卡片间距 22px（父级 flex gap） | 同上 |

- 默认流体横幅即可覆盖桌面与移动；`ins` 用 `data-ad-format="auto"` + `data-full-width-responsive="true"` 自适应。
- 想要严格的 330×250：在 AdSense 新建固定尺寸（330×250）单元，容器加 `data-ad-size="rect"`，并把配置里的 `adsenseFormat` 改成 `'rectangle'`（或按 AdSense 文档取值）；这是可选项，不填就用默认。
- `min-height` 是为了防布局抖动（CLS）；广告实际高度（如移动端 280 高）可能大于它，此时容器会撑开——这是正常现象。
- 一页最多 2 个广告位（也就是现有的两个），不要再加；首屏（Hero 与起盘表单之间）不放广告位。

---

## 8. 备用网络与「自售/赞助」对比

`ads.js` 原生只实现 **Google AdSense** 与 **自售（custom）**。其它网络需要改代码或另加脚本，下表只做选型参考（门槛与政策以各家官方为准，随时会变）：

| 方案 | 门槛 / 现实情况 | 适合度 |
|---|---|---|
| **Google AdSense** | 免费申请、需审核；内容政策对命理/占卜类有限制；**大陆网络通常加载不到脚本 → 实际 0 收入**；EEA/英国流量需认证 CMP | 面向海外/港澳台流量时首选；大陆受众不推荐 |
| **自售 / 赞助位（`provider:'custom'`）** | 无审核、无平台抽成、零第三方请求；需要自己找赞助商（本地商家、同好社群、朋友的项目） | **现阶段最现实**，推荐先跑通这个 |
| **Ezoic** | 需一定流量（官方长期要求达到其最低访问量门槛，且需审核、要改 DNS/接入其平台），会显著改动站点加载方式 | 等日访问稳定后再评估；与「零第三方请求、离线可用」原则冲突，需谨慎 |
| **Media.net / Adsterra / PropellerAds 等** | 多需审核或按流量门槛；部分网络素材质量参差、可能带跳转/弹窗，损伤体验与信任；面向大陆的填充也有限 | 不建议在命理/情感类高信任场景使用低质网络 |
| **百度联盟** | 需要 ICP 备案、有流量与内容审核要求，个人新站基本达不到门槛 | 门槛高，暂不考虑 |
| **腾讯优量汇等** | 以 App/小游戏为主，Web 联盟入口有限 | 不适用 |

结论：**有海外流量 → AdSense；否则优先自售/赞助位**（改容器属性即可，无需改代码）。

---

## 9. 收入预估（保守，不保证）

广告收入 = 展示量 × 千次展示收入（RPM）÷ 1000，受行业、地区、季节、流量质量影响极大。对本站这种新站、小流量、中文为主的站点：

- 冷启动期（日 UV 几十到一两百）：即使按较乐观的 RPM 估算，**月收入也常在个位数到几十元人民币量级**，更常见的是 **0**（未通过审核、无填充、或脚本在大陆加载不到）。
- 自售赞助位更现实：一个本地商家单月 ¥100–¥500 的图文露出是常见谈法，但它取决于你的流量与谈判，**不是被动收入**。
- 不要把广告收入写进任何成本/还款/营收计划；不要因为「有广告位」就认为会有收入。任何具体数字都只是算例，不是承诺。

---

## 10. 合规：不误导用户

- 不写「点击广告」「点一下广告支持本站」「点广告解锁结果」等任何诱导；不放伪造按钮、不把广告伪装成站内按钮/表单/下载按钮/推荐结果。
- 广告与站内内容必须可区分：真实广告左上角有「广告」小标（9px、半透明，但**不能隐藏或改成别的词**）；占位态写明「广告位 · 预留」；`role="complementary"` + `aria-label="广告位"`。
- 广告不遮挡主操作（起盘按钮、结论卡、校准台），不用弹窗/浮层/自动滚动诱骗点击；不在广告位旁放 `cursor:pointer` 的整块假热区。
- 不用 `iframe` 套娃或把自己的内容塞进广告位骗点击；不买点击、不自点。
- 自售赞助位同样适用：内容真实、标明「赞助」、不夸大（不得出现「必然/注定/改运/化解/准确率」等本站已禁用的表述）。

---

## 11. 隐私披露要点（与 `privacy.html` 对齐）

`assets/js/consent.js` + `privacy.html` 由 eng-legal 维护，已覆盖以下要点；**如果你启用了广告或换了广告网络，请核对并同步 4.2 节**：

1. **默认零第三方请求**：未配置或未同意时，不加载任何广告脚本、不设广告 Cookie。
2. **启用条件**：站长配置了广告 **且** 用户点「全部同意」；两者缺一，脚本都不加载。
3. **可能涉及的数据**：IP（大致定位与防无效流量）、Cookie/本地存储中的设备或浏览器标识、浏览器类型与语言、屏幕尺寸、访问页面与来源页、广告展示与点击记录。目的：展示广告、控频、衡量效果、防作弊。
4. **提供方与政策链接**：以 Google AdSense 为例，给出 Google 隐私权政策与广告个性化设置入口（`myadcenter.google.com`）；若改用其它网络 → 在 4.2 写明实际服务商与其政策链接。
5. **撤回方式**：随时在「管理隐私偏好」改回「仅必要」；撤回后本站立即移除广告位内容（`ins`），但浏览器中已由广告平台设置的 Cookie 需用户在浏览器或平台设置里清除。
6. **自售赞助位**：若只用站内图片 + 外链，不新增第三方 Cookie/请求；但外链会离开本站，需在隐私页说明「赞助位链接跳转到第三方站点，适用对方隐私政策」。
7. 广告位标注「广告」、广告内容由广告主负责、本站不背书（`privacy.html` 4.2 末尾已有此句）。

---

## 12. 结算与税务（简要，非专业建议）

- AdSense 付款：余额达到起付门槛（常见为 **US$100**）后按月结算；收款方式、是否支持电汇到你的国家/银行、是否需要地址 PIN 验证，以 AdSense 官方帮助与你的账号实际显示为准。中国大陆个人收款路径较繁琐（电汇、地址验证、税务信息表），且**前提是广告真的产生收入**（见 §2.1、§9）。
- 税务信息：AdSense 要求填写税务信息（美国税表 W-8BEN 等），未填可能被预扣或暂停付款；请按你的实际情况如实填写。
- 自售赞助：与赞助商写清金额、周期、位置、素材交付与下架时间；保留聊天记录与收款凭证。广告/赞助收入通常属于经营或劳务性质的应税所得，按你所在地区税法申报纳税；本页不构成税务或法律意见，金额较大时请咨询当地税务专业人士。

---

## 13. 回退与关闭

| 目标 | 做法（不需要改 ads.js / ads.css） |
|---|---|
| 立刻停止一切广告（保留占位框） | 删掉 `window.MINGSHI_ADS` 配置，或把 `enabled` 改成 `false` / 删掉该行 → 刷新后只有占位，零请求 |
| 连占位框也不要 | 从 `index.html` 删除两个 `<div class="ad-slot" …></div>`（行 306-307、606-607）以及第 50 行 `ads.css`、第 728 行 `ads.js`；`ads.js` 找不到容器时什么都不做，留着也无害 |
| 退回上一步广告配置 | 配置是 `index.html` 里的一行内联脚本，改回/删除即可，无需回滚其它文件 |
| 只关某个广告位 | 从 `slots`（adsense）里去掉对应键，或去掉自售容器的 `data-ad-html` / `data-ad-img` 属性 → 该位回到占位 |

---

## 14. 自测方式（临时文件，不进上线包）

```bash
node --check assets/js/ads.js                     # 语法
node .workbuddy/handoff/ads-selftest.mjs          # 夹具页 .workbuddy/handoff/ads-test.html，66 项：占位/零请求/懒加载/同意/撤回/幂等/失败收起/自售/清洗/上限
node .workbuddy/handoff/ads-integration.mjs       # 真实 index.html，15 项：容器位置、对齐、120/100 高、无溢出、未配置零外部请求、模拟 AdSense 填充
```

两份测试都用 `playwright-core` + 本机 Chrome，自带临时静态服务器，跑完即关。截图输出在 `.workbuddy/handoff/ads-shots/`。

# 付费与解锁码手册 · PAY（视频生成收费）

更新：2027-01-01　｜　适用：命势 K-LINE「把一生做成 K 线」竖屏短视频（`assets/js/video-pay.js`、`tools/gen-license.mjs`）　｜　性质：操作手册 + 技术说明，非正式法律意见；定价数字以 `docs/PRICING.md` / `assets/js/video-pricing.js` 为准。

> 一句话：**免费可预览全片、导出 ≤ 12 秒带水印预览**；**付费解锁完整无水印 1080×1920 高清 + 全部配乐与主题**。付款在站外完成，站长用 `tools/gen-license.mjs` 发一串 `MSK1.` 开头的解锁码，用户在站内「兑换」后只在本机浏览器生效。本站**不接支付、不收集支付信息与手机号**。

---

## 0. 结论速览

| 问题 | 结论 |
|---|---|
| 免费能做什么？ | 预览全片（含全部镜头）、导出 **≤ 12 秒**带水印预览视频（`MingshiPay.previewLimit === 12`）；`canExport('preview')` 恒为 `true` |
| 付费多了什么？ | 完整约 24–34 秒、**1080×1920 无水印**导出、全部配乐（war/poem/silk）与主题（ember/jade/gold）可选；`canExport('hd') === status().unlocked` |
| 怎么收费？ | 站长在站外收款（微信 / 支付宝 / 爱发电 / 闲鱼店铺，由站长自选，填在 `MingshiPay.sales.channel`），核对后发解锁码；站内输入框只做「验签 + 本地记录」 |
| 怎么发码？ | `node tools/gen-license.mjs --plan month --days 30 --note "抖音-订单123"`，先 `--verify` 自检再发给用户 |
| 授权存在哪？ | 仅 `localStorage['mingshi.license.v1']`（`{code, plan, exp, ts}`），不离开用户设备、无账号、无手机号 |
| 安全性到什么程度？ | **软门槛**：ECDSA P-256 签名防伪造、防改码，防不了「直接改 JS / 改 localStorage」。详见 §6，不强撑「防破解」的说法 |
| 私钥在哪？ | `.workbuddy/media/keys/license-private.pem`（`.workbuddy/` 已被 `.gitignore` 忽略）。**绝不进仓库、不进 `dist/`、不进版权存证、不上传、不截图外发** |

---

## 1. 免费 / 付费边界

| 能力 | 免费（未解锁） | 已解锁 |
|---|---|---|
| 预览播放（9:16 画布 480×854 显示，内部分辨率 1080×1920） | ✅ 全片可预览 | ✅ |
| 导出预览版 `canExport('preview')` | ✅ 永远 `true`；**≤ 12 秒、带水印** | ✅ |
| 导出完整高清版 `canExport('hd')` | ❌ `false` | ✅ **完整时长、无水印、1080×1920** |
| 全部配乐 / 全部主题 | 仅默认项（由 UI 决定） | ✅ 全部可选 |
| 存储键 | 无 | `mingshi.license.v1` |

- 导出层/UI 取边界的方式：上限秒数用 `MingshiPay.previewLimit`（12），高清前必须查 `MingshiPay.canExport('hd')`；不要自己硬编码 12 或猜解锁状态。
- 状态以 `MingshiPay.status()` 为准：`{ unlocked, plan, exp, reason }`；过期时 `unlocked:false, plan:null, exp:null, reason:'已过期'`（另带 `expired:true, lastPlan, lastExp` 供 UI 提示）。
- 解锁状态变化时，面板成功兑换后会在 `document` 上派发 `mingshi:paychange`（`detail` 为最新 `status()`）；若 UI 自己调 `redeem()`，请直接读返回值/`status()`。

## 2. 套餐与有效期

`MingshiPay.plans()` 优先读 `window.MingshiPricing.plans`（由 `video-pricing.js` 提供，**价格与展示时长的唯一来源**），读不到才用内置兜底并在每档上标 `source:'builtin'` / `'MingshiPricing'`。当前两边一致：

| id | 名称 | 价格（CNY） | 展示时长（`days`） | 站内锚点 | 发码 `--days` 默认 |
|---|---|---|---|---|---|
| `single` | 单条解锁 | ¥3.9 | 7 天 | ≈ 一瓶水 | **7** |
| `month` | 月卡 | ¥19.9 | 30 天 | ≈ 两杯奶茶 | **35** |
| `year` | 年卡 | ¥128 | 365 天 | ≈ 月卡 × 6.4 | **370** |
| `lifetime` | 终身卡 | ¥299 | 36500 天（约 100 年，等同长期） | ≈ 年卡 × 2.3 | **36500** |

**`exp` 语义（重要）**：解锁码里的到期时间 `exp = 发码时刻 + days × 24 小时`，**不是从兑换时刻起算**（码是离线签名的，生成时就把到期日写死了）。所以：

- 发码默认天数比套餐展示时长多留了几天缓冲（7→7、30→35、365→370、终身 36500），避免「下单后隔几天才兑换，用户觉得还没用就少了几天」。
- 用户兑换成功时，面板显示「已解锁 · 到期 YYYY-MM-DD」——以码内 `exp` 为准；到期后再用同一码兑换会得到「授权码已过期」。
- 想精确控制到期日：发码时显式传 `--days`（例如「月卡 30 天」直接 `--days 30`）；`--days -1` 只用于测试过期码。
- 到期不会删除本地记录（保留 `mingshi.license.v1`），重新兑换任意有效码即恢复。
- 改价只影响之后新发的码：`exp` 与 `plan` 已写在码里，与 `MingshiPricing` 现价无关；`plan` 只用于展示名称。

## 3. 解锁码是什么

```
MSK1.<base64url(JSON payload)>.<base64url(签名)>
例：MSK1.eyJ2IjoxLCJwbGFuIjoibW9udGgiLCJleHAiOjE4MDEzNjg5NTU0NDgsInN1YiI6IuaKlumfs-iuouWNlTEyMyIsImlhdCI6MTc5ODc3Njk1NTQ0OH0.BUlmtjZskvdFhfAduMQ3mOBMTOQZtfwt_aFAxNj0u6FQ6H_jmoDpbj1hqYnJMIZMKcdPPmzW8twFUSNt-mocBA
```

| 部分 | 内容 |
|---|---|
| 前缀 | 固定 `MSK1`（版本 1）。其它 `MSK<数字>` 前缀 → 「此码不适用于当前版本」 |
| payload（base64url，UTF-8 JSON） | `{ v:1, plan:'single'\|'month'\|'year'\|'lifetime', exp:<到期毫秒时间戳，数字>, sub:'<订单备注，≤40 字>', iat:<签发毫秒时间戳> }` |
| 签名（base64url） | 对 **`base64url(payload)` 这段 ASCII 字符串**做 ECDSA P-256 + SHA-256；格式为 IEEE P1363 的 `r‖s`（64 字节）。Node 用 `crypto.sign('sha256', data, { key, dsaEncoding:'ieee-p1363' })`，浏览器用 `crypto.subtle.verify({name:'ECDSA', hash:{name:'SHA-256'}}, key, sig, data)`，两边一致（已实测） |

校验顺序（`video-pay.js` 的 `redeem`）：去空白 → 拆段/前缀 → base64url 严格解码（非法字符、非法长度、非规范尾部位一律拒绝）→ JSON → 验签 → payload 校验（`v===1`、`plan` 合法、`exp/iat` 为数字、`exp ≤ now` → 已过期、`exp>iat`、总时长 ≤ 36600 天、`iat` 不超过当前时刻 1 天）→ 写 `localStorage`。失败一律返回 `{ok:false, plan:null, exp:null, reason}`，不抛异常、不 reject。

| 场景 | `reason` |
|---|---|
| 空 / 全是空白 | `请输入解锁码` |
| 乱码、段数不对、base64/JSON 损坏、签名不通过、payload 字段不合法 | `授权码无效或已损坏` |
| 验签通过但 `exp ≤ 现在` | `授权码已过期` |
| 前缀是 `MSK` + 其它数字，或 `v !== 1` | `此码不适用于当前版本` |
| 非安全上下文 / 无 `crypto.subtle`（如 `file://` 直接打开） | `当前环境无法校验解锁码：请改用 https 或 localhost 访问后再兑换` |
| 公钥导入失败（极罕见） | `校验公钥不可用，请刷新或联系站长` |

> `sub`（订单备注）只进 payload 便于对账留痕，**不参与权益判断**；`status()` 只认 `plan` 与 `exp`，且要求本地记录的 `plan/exp` 与码内 payload 完全一致。

## 4. 发码 SOP（站长 / 掌柜）

### 4.1 首次：初始化密钥（整站只做一次）

```bash
node tools/gen-license.mjs --init
```

- 生成 ECDSA P-256 密钥对：私钥写 `.workbuddy/media/keys/license-private.pem`（PKCS8 PEM），公钥写 `.workbuddy/media/keys/license-public.jwk.json`，并打印一行 `var PUBLIC_KEY_JWK = {...};`。
- 把该行**整行替换** `assets/js/video-pay.js` 顶部 `PUBLIC_KEY_JWK`（当前仓库里已写入本机此次生成的公钥；换机器/重新初始化后要重新粘贴）。
- 再次执行 `--init` **不会覆盖**已存在的私钥，只提示并复用；随时可用 `--print-jwk` 重打印公钥字面量。
- **验收页必须通过 https（或本机 `http://localhost`）打开**：`file://` 下浏览器不提供 `crypto.subtle`，无法兑换（会给出中文提示）。
- 私钥保管：只留在本机 `.workbuddy/media/keys/`；备份到离线介质（U 盘 / 密码管理器）；**不要**提交 git、不要放进 `dist/`、不要贴进聊天/工单/截图、不要放进 `copyright/` 存证。
- 丢失私钥：已发出的码在到期前仍可验签通过（公钥还在 `video-pay.js` 里），但**无法再发新码**；只能重新 `--init` → 粘贴新公钥 → 发布新版本，旧码全部作废（需在公告里说明并给已购用户补发）。
- 怀疑私钥泄露：立刻按上一条轮换公钥，并在版本说明里写清生效日期。

### 4.2 日常：发一枚码

```bash
# 1) 先看要发的码（建议先不加 --out，确认套餐/天数/备注无误）
node tools/gen-license.mjs --plan month --days 30 --note "抖音店铺-订单20270101-0001"

# 2) 发码前自检（验签 + 打印 payload / 到期 / 是否过期；有效未过期退出码 0）
node tools/gen-license.mjs --verify "MSK1.……"

# 3) 存档：把码写入文件，便于和订单绑定留底
node tools/gen-license.mjs --plan month --days 30 --note "抖音店铺-订单20270101-0001" --out .workbuddy/media/issued/20270101-0001.txt
```

- `--plan` 必填：`single | month | year | lifetime`；`--days` 省略用 §2 的默认值（7 / 35 / 370 / 36500）。
- `--note` **规范：`渠道-订单号`**（可加日期或商品），如 `微信-20270101001`、`爱发电-订单A1024`、`闲鱼-订单7788`；超过 40 字会被截断（生成时会提示）。备注会显示在 `--verify` 输出里，方便对账。
- 输出：stdout 先打印套餐 / 天数 / 签发与到期时间 / 备注，**最后一行是纯码**（方便 `| tail -1`）；`--out` 同时写文件。错误信息走 stderr，中文，退出码 1。
- 发码 → 把整行码（含 `MSK1.` 前缀，三段两点）发给用户，附一句：「在视频工坊点『解锁完整版』，粘贴后按兑换；授权只存在你当前浏览器，换设备/清数据需凭订单号补发。」
- 台账：建议把「码 / 套餐 / 到期日 / 渠道 / 订单号 / 实收 / 时间」登记到站长自己的账本（与 `docs/TREASURY.md` 的记账口径对齐）。

### 4.3 `--verify` 自检（每次发码前都做）

```text
✓ 验签通过
  版本：1
  套餐：month（月卡）
  订单备注：抖音店铺-订单20270101-0001
  签发时间：2027-01-01 12:15:55
  到期时间：2027-01-31 12:15:55
  有效天数：30
  状态：有效（剩余约 30 天）
```

- 退出码 0 = 验签通过且未过期；1 = 参数错误 / 验签失败 / **已过期（会打印「✗ 验签通过但已过期」）**。
- 验签用的是同一个公钥文件（优先从私钥推导），所以 `--verify` 通过 ≈ 站内能兑换（前提：`video-pay.js` 里的公钥与 `--print-jwk` 一致——自测脚本 A4 项会自动核对）。

### 4.4 退款、补发与作废（建议规则，可按实际调整）

| 情形 | 建议处理 |
|---|---|
| 付款后未发码 / 发错码 | 原路全额退款，或核对后重发正确码；错发的码在台账标记「作废（不发给用户）」 |
| 已发码、用户还没兑换，提出退款 | 虚拟商品已交付可退可不退：若退，按 `docs/TREASURY.md` 记负数并注明订单号；**离线码无法远程吊销**，只能台账标记并备注「该码已退，若使用属未授权」 |
| 已兑换使用，提出退款 | 原则不退（已获得无水印成片）；确属我方故障（视频生成失败/文件损坏）→ 重发新码或退款，二选一 |
| 用户换手机 / 清浏览器数据 / 换浏览器 | 不退款，**凭原订单号补发一枚新码**（建议新码 `--note` 写「补发-原订单号」），在台账登记；新码到期日 = 补发时刻 + 对应天数（相当于把剩余价值补足或重新给满，二者选其一并在文案写清） |
| 码到期了才来兑换 | 向用户说明「有效期自购买/发码起算」；若离购买日很近、且码未在任何设备用过，酌情按 4.4 第 2 行的方式补发一枚 |
| 用户公开分享自己的码 | 码不绑定账号，谁先兑换谁生效（到期时间写死）；提醒其勿外传；无法追踪泄露者 |
| 同一订单多人共用 | 默认不支持；如要限制，发码时把 `--note` 写成「订单号 + 尾号」，并在文案写「仅限本人设备使用」，但不承诺技术拦截 |

> 以上不构成法律承诺；对外的退款口径请同步到 `terms.html`（由主理人维护），两边措辞保持一致。

### 4.5 批量发码（可选）

```bash
# 例：给 20 位用户各发一枚月卡（Bash）
while IFS=, read -r order note; do
  node tools/gen-license.mjs --plan month --days 30 --note "$note" --out ".workbuddy/media/issued/$order.txt" | tail -1
done < orders.csv
```
建议 `.workbuddy/media/issued/` 与 `keys/` 一样**只留本机、不入库**（`.workbuddy/` 已整体被 `.gitignore` 忽略）。

## 5. 购买与兑换流程（文字版）

```text
用户                       站内（video-ui.js / video-pay.js）                    站长（站外）
 │  打开视频工坊、选模板配乐                                                                    
 │─▶ 点「生成视频」/「解锁完整版」                                                             
 │        └─ MingshiPay.openPanel(onDone) 弹出解锁面板                                        
 │            ├─ 4 档套餐（来自 MingshiPay.plans()）                                           
 │            └─ 点选某档 → 显示「获取解锁码」说明：渠道占位（MingshiPay.sales.channel）+ 4 步说明  
 │◀─ 看到所选套餐、价格、时长与购买渠道                                                        
 │  站外联系站长，报「套餐 + 订单号」，按渠道说明付款 ─────────────────────────────────────────▶ 核对到账
 │                                                                                          node tools/gen-license.mjs --plan … --note "渠道-订单号"
 │                                                                                          node tools/gen-license.mjs --verify "<码>"
 │◀───────────────────────────────────────────── 收到 MSK1. 开头的解锁码 ────────────────────── 发码 + 台账登记
 │  在面板输入框粘贴 → 点「兑换」（或回车）                                                     
 │        └─ redeem(code)：拆段 → base64url → 验签(ECDSA P-256/SHA-256) → 校验 v/plan/exp → 写 localStorage
 │            ├─ 失败：红色中文原因，面板不关（原因见 §3 表）                                    
 │            └─ 成功：「已解锁 · 到期 YYYY-MM-DD」+ 状态行「当前已解锁：月卡 · 到期 …」+ onDone(status())
 │◀─ 解锁完成：可导出完整无水印 1080×1920、全部配乐/主题                                       
 │  到期后：status() → {unlocked:false, reason:'已过期'}；重新兑换新码即恢复                    
```

面板行为（`openPanel(onDone?)`）：自建 `#mvPayPanel`（`role="dialog" aria-modal="true"`、`aria-labelledby` 指向标题），`z-index: 900`（高于同意条 380 与 toast 500）；打开时动态注入 `<style id="mv-pay-style">`，**全部选择器限定在 `#mvPayPanel` 内**，不影响站点其他样式；关闭方式：× 按钮 / Esc / 点遮罩 / `MingshiPay.closePanel()`；焦点陷阱：Tab 在面板内循环（关闭 → 4 档套餐 → 输入框 → 兑换 → 回绕），关闭后焦点还原到打开前的元素。窄屏（≤ 560px）套餐排 2 列。

**收款渠道配置（站长改这里）**：`assets/js/video-pay.js` 末尾的

```js
sales: { channel: '（请站长填写：微信 / 支付宝 / 爱发电 / 闲鱼店铺）', qr: '' },
```
- `channel`：写清「渠道 + 账号/店铺名 + 备注要求」，例如 `微信：mingshi-kline（加好友请备注「视频月卡」）`。
- `qr`：留空 = 不显示图片；填**同源相对路径或 data: URI** 的收款码图（建议 ≤ 20KB 的同源 PNG/SVG）。**不要**填外链（会引入第三方请求、破坏零请求约定）。只有用户点选套餐后才渲染 `<img>`，加载页面与打开面板时都不发请求。
- 不要写「支付即得」「保证」「必」「最」等承诺性/绝对化用语；写「支付后由站长人工核对并发码」。

## 6. 诚实说明：这是「软门槛」，不是硬防盗版

**必须写清楚的话**：本站是纯静态站（HTML/CSS/JS + 本地 `localStorage`），没有服务端。解锁校验只能在用户浏览器里跑，所以它**只能防「误用」和「随手改码」，防不了有心破解**：

- ✅ 能防：改码里的 `plan/exp`（签名立刻失效）、自己拼一个 `MSK1.` 假码、把别人的码改到期日；手改 `localStorage` 里的 `plan/exp` 与码内 payload 不一致（`status()` 直接判无效）；手写一条假签名记录（`status()` 首次同步读会短暂按 `exp` 判 `unlocked:true`，但会立刻异步复验，验签失败后变回 `授权记录无效`——**这个「首帧窗口」是已知边界**）。
- ❌ 防不了：打开 DevTools 改 `video-pay.js`（把 `canExport('hd')` 改成 `true`、把 `status()` 改成恒 `unlocked:true`）、装一个改过的脚本副本、录屏后再去水印。任何纯前端付费都有这个问题，我们**不宣称「不可破解」**。
- 对运营的含义：把收费定位成「为站长持续产出内容与维护付费（良心付费）」，靠体验、更新、口碑与合理的价格（¥3.9 起）转化，而不是靠技术锁。免费版给足（全片预览 + 12 秒带水印成片）有助于转化与传播。
- 风险止损：单条 ≤ ¥3.9 的低门槛 + 无账号体系，破解者本来也不会是付费用户；真正会造成损失的是「付费码被批量转卖」，可用 §4.4 一单一码 + 备注台账 + 限制公开渠道低价代发来缓解。

### 6.1 如果日后要「强校验」：三种可选方案与迁移点

| 方案 | 做法 | 优点 | 代价 / 风险 | 迁移点（改哪里） |
|---|---|---|---|---|
| **A. 保持现状（推荐先跑）**：离线签名码 | 本站当前实现 | 零后端、零月费、零隐私面、离线可用、`file://` 之外任何静态托管都能跑 | 只能软门槛；换设备要补发；无法吊销 | — |
| **B. Serverless 函数 + 在线校验**（如各大云厂商的「函数计算 + KV/表存储」、Supabase/同类 BaaS 的匿名 Key + 行级权限） | 站长后台/机器人在服务端生成码并写库（`code_id, plan, exp, max_devices, revoked`）；`redeem` 改为先调 `POST /verify`，由服务端返回 `{ok, plan, exp, token}` 并签发短期 `device_token`；导出高清前调 `POST /entitle` 复核 | 可吊销、可限设备数（3 台内）、可统计真实激活数、可做自动发卡（支付回调→入库） | 首次引入第三方请求（需更新 `privacy.html`/`ads.js`/`consent.js` 与版权清单）；有免费额度但可能产生月费；国内访问与合规要选好区域；离线时不可兑换 | `video-pay.js`：`redeem()` 已返回 Promise，追加 `fetch` 分支（先在线、网络失败回退离线验签）；`status()` 增加 `device_token` 缓存与续期；`docs/PAY.md` §3/§4 改为双轨；`privacy.html` 增列服务商与字段 |
| **C. 接第三方发卡平台 / 自动发卡（卡密平台、爱发电「充电/商品」自动发货、小报童/面包多等）** | 不改本站代码：把 `gen-license.mjs` 批量生成的码导入平台作为「卡密」库存，用户付款后平台自动发码；站长导出订单对账 | 最快实现「付款即自动发码」，无需自己写支付；不新增站内请求 | 平台抽成 / 手续费、结算周期；库存码泄露风险（平台侧要设「每单唯一」）；平台倒闭/改规则风险；仍受软门槛限制 | 只需把每批码登记到平台；若平台接管发码，`--note` 统一写「平台名-批次」；站内代码零改动 |
| **D.（折中）静态码 + 可吊销清单** | 码格式升 `MSK2`，payload 加 `id`，站点每次发布带一个 `revoked.json`（站长手工维护的作废 id 列表） | 零后端、零请求（同源静态文件），能处理「退款/泄露码」 | 吊销有延迟（要等发版或用户刷新拉取）；仍需人工维护；不阻止改 JS | `splitCode` 兼容 `MSK2`；`status()/redeem()` 读取同源 `revoked.json`（一次同源请求，可接受） |

建议路径：**先 A 上线试水 → 需要自动发卡时走 B 或 C → 有退款/限设备诉求再补 D/B**。无论哪条路，`plans()/status()/quote()/redeem()/canExport()/openPanel()/closePanel()` 这组接口保持不变，UI 层（`video-ui.js`、`video-export.js`）不需要改；`redeem()` 与 `MingshiPay.ready()` 类异步调用请统一 `await` / `.then`。本文档不写具体商业报价（费率、月费以各服务商官网当日报价为准）。

## 7. 隐私与合规

- **不收集支付信息**：本站没有支付表单、不接支付 SDK、不落支付回调；收款发生在微信/支付宝/爱发电/闲鱼等站外渠道，交易信息只在站长与用户之间。
- **不存手机号、不要求账号/实名**：兑换不需要登录、不需要填任何个人信息；面板输入框只接收 `MSK1.` 码。
- **授权仅存本地**：只写 `localStorage['mingshi.license.v1'] = {code, plan, exp, ts}`，不随任何请求发送；清除浏览器数据即失效（凭订单号补发）。
- **零第三方请求**：`video-pay.js` 加载与使用过程不发任何网络请求（自测：外部请求 0）；只有站长在 `sales.qr` 填了外链才会产生第三方请求，请勿这样填。
- **口径红线**（与整站一致）：视频与付费文案只写「校准完成度」「偏喜 / 偏忌」与「把已生成的推演结果讲成故事」；**不写**「最准 / 百分百 / 必涨 / 稳赚 / 改运 / 保证 / 改命」，不承诺预测、不宣称疗效或投资建议；本页与面板都不得把这些词当卖点。
- **对未成年人 / 冲动消费**：低单价、无自动续费（没有订阅扣款，到期即止）、免费版可完整体验；对明显误购优先按 §4.4 退款。
- **票据与税务**：按 `docs/TREASURY.md` 与 `docs/PRICING.md` 的税费/退款准备口径记账；本手册不提供税务意见。
- **待主理人同步的页面**：`terms.html`（虚拟商品、退款、有效期、人工发码与延迟）、`privacy.html`（本地存储键清单新增 `mingshi.license.v1` 及其用途）、`licenses.html`（无新增第三方组件；收款渠道由站长配置）。

## 8. 常见问题（给站长 / 客服）

| 现象 | 原因 | 处理 |
|---|---|---|
| 用户粘贴后提示「当前环境无法校验解锁码…」 | 用 `file://` 直接打开了网页，浏览器不提供 `crypto.subtle` | 让用户改用站点的 https 地址（本机调试用 `http://localhost:4173`），刷新后再兑换；已存的授权记录在 file:// 下仍可读（按 `exp` 判断） |
| 提示「授权码无效或已损坏」 | 码被截断 / 换了行 / 漏了 `MSK1.` / 复制到多余字符（如引号、聊天气泡时间） | 让用户长按→复制整条消息里的码；或重新发一遍（整行、不要拆行）；用 `--verify "<用户的码>"` 复核 |
| 提示「授权码已过期」 | `exp ≤ 现在`（有效期自发码时刻起算） | 看 `--verify` 输出；按 §4.4 判断是否补发 |
| 提示「此码不适用于当前版本」 | 码前缀不是 `MSK1`（旧/别家版本），或页面的 `video-pay.js` 是旧缓存 | 让用户强刷；确认发出的码是本工具当前生成的 |
| 用户说「上次能用，今天要重新解锁」 | 换了设备/浏览器、清了站点数据、用了无痕模式 | 正常；凭订单号补发（§4.4） |
| 用户说「帮我朋友也解一下」 | 码不绑设备，谁先兑换谁生效 | 说明一单一码；需要就给对方单独下单 |
| `--verify` 报无效，但 `--plan` 生成看起来正常 | `video-pay.js` 内嵌公钥与当前私钥不是一对（换过机器/重跑过 `--init`） | `node tools/gen-license.mjs --print-jwk`，把输出整行替换 `PUBLIC_KEY_JWK`，重新发布站点；再 `--verify` 复核 |
| 发码时电脑时间不对 | `exp = 本机时间 + days`，`iat` 也会偏 | 先校准系统时间（NTP）再发码；`iat` 比真实时间快超过 1 天会被判无效 |
| 到期日显示与预期差一天 | 面板按本地时区显示 `YYYY-MM-DD` | 以 `--verify` 打印的本地时间为准；跨时区用户按各自本地日期显示 |
| `--out` 提示写入失败 | 目录不存在或无权限 | 工具会自动建父目录；检查路径与权限 |

## 9. 测试与验收

```bash
node --check assets/js/video-pay.js
node --check tools/gen-license.mjs
node .workbuddy/media/tests/pay-test.mjs     # 夹具：.workbuddy/media/tests/pay-fixture.html（本机 Chrome + playwright-core）
```

最近一次结果（2027-01-01）：**81 / 81 项通过**（`gen-license` A 段 14 项 + 静态检查 B 段 5 项 + 浏览器契约/验签/篡改/过期/存储 C 段 35 项［含 8 个非法码输入用例、C26a/C26 伪造记录首帧与复验两项］+ 定价联动 D 段 3 项 + 无 WebCrypto E 段 3 项 + 面板/可访问性/窄屏 F 段 19 项 + 汇总 G 段 2 项），全程 **0 外部请求**（全部请求同源 127.0.0.1）、**0 pageerror / console.error**。关键实测：

- `redeem('乱码'/'')` → `ok:false` + 中文 reason；`MSK2.*` → 「此码不适用于当前版本」。
- 合法 `month` 码 → `ok:true, plan:'month', exp` 为未来；`status().unlocked===true`、`canExport('hd')===true`、`localStorage['mingshi.license.v1']` 写入 `{code, plan, exp, ts}`；刷新后仍解锁。
- 篡改 payload 1 字符 / 篡改签名 1 字符 / 改 payload 不重签 → 全部 `ok:false`（无效或已损坏），不写入存储。
- `--days -1` 过期码 → `ok:false`，reason「授权码已过期」；过期记录 → `status()` 返回 `unlocked:false, reason:'已过期'` 且保留记录；重新兑换恢复。
- 伪造 `localStorage` 假签名记录：首帧同步读 `unlocked:true`，异步复验后 `unlocked:false, reason:'授权记录无效'`（如实记录为软门槛边界）。
- 面板：`role=dialog/aria-modal`、z-index 900；打开后焦点在面板内；Tab 循环（关闭→4 档→输入框→兑换→回绕）、Shift+Tab 反向困住；Esc / × / 点遮罩 / `closePanel()` 均可关闭且焦点还原到 `#outside`；Esc 不冒泡给外层的 document 监听；`onDone(status)` 成功时回调 1 次；390px 窄屏套餐 2 列不溢出。
- 无 `crypto.subtle`（`Crypto.prototype.subtle` 置空模拟 `file://`）：`redeem` 合法格式码 → `ok:false` + 含 `https`/`localhost` 的中文提示；乱码仍报无效；`status()`/`canExport()` 不抛异常。
- 加载零副作用：无面板、无 `<style id="mv-pay-style">`、`localStorage` 读写 0 次（spy 计数 `[]`）。
- 与真实 `assets/js/video-pricing.js` 联动：加载后 `plans()` 4 档全部 `source:'MingshiPricing'`，价格/天数为 `3.9/7、19.9/30、128/365、299/36500`。

## 10. 与 `docs/VIDEO-SPEC.md` §2.7 的差异（请主理人裁决定稿）

| 项 | VIDEO-SPEC §2.7 | 本实现（按媒体部任务单） | 影响 |
|---|---|---|---|
| payload `exp` | 毫秒时间戳**字符串** | 毫秒时间戳**数字** | 只影响 `gen-license.mjs` 与 `video-pay.js` 之间；两者已对齐，UI 不直接读码内字段 |
| `--note` 截断 | ≤ 32 字 | ≤ 40 字 | 无 |
| 失败原因文案 | 多条细分文案 | 统一为 4 条：`请输入解锁码` / `授权码无效或已损坏` / `授权码已过期` / `此码不适用于当前版本`（+ 环境与公钥 2 条） | UI 直接展示 `reason` 即可，勿按文案做逻辑分支 |
| `status()` 过期 | 清键 | **保留**记录（返回 `expired:true,lastPlan,lastExp`） | 可提示「上次授权已于…到期」；如需清键让 UI 调 `localStorage.removeItem('mingshi.license.v1')` 或主理人改一行 |
| `plans()` 来源标记 | `fallback:true` / `pricing:'fallback'` | 每档 `source:'builtin' \| 'MingshiPricing'`，并透传 `anchor` | UI 如需 `fallback` 字段可加一行映射 |
| `onDone` 时机 | 关闭时调用 `onDone(status())` | **兑换成功时**调用 `onDone(status())`（关闭不调用） | UI 以「成功解锁才刷新按钮态」为准；关闭时自行 `status()` 读取即可 |
| `--init` 覆盖 | 需 `--force` 才覆盖 | 无 `--force`，永不覆盖已存在私钥 | 更安全；确需重建请手动移走私钥文件后 `--init` |
| `--exp <ISO>`、`lifetime` 固定到 9999 年 | 有 | 未实现（终身 = `--days 36500`，到期约 2126 年） | 够用；确有需要可加 |
| 体积 | 建议 ≤ 18KB | **25,998 字节（25.4 KiB）**，满足 ≤ 26KB 上限 | 已尽量压缩（CSS 限定 `#mvPayPanel`、短类名、ES5） |

---

*本手册随代码同版本维护：改 `tools/gen-license.mjs`、`assets/js/video-pay.js`、`MingshiPay.sales` 或定价时，请同步更新本文件 §2 / §4 / §9 与 `docs/PRICING.md`。*

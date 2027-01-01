# ops-worker · 命势灯塔后台（Cloudflare Worker：`mingshi-beacon`）

> 这是「用户电脑关了也还在」的那一小块后台：**托管在 Cloudflare 免费计划的 Worker**，零 npm 依赖，
> 只用 WebCrypto 发解锁码（与 `tools/gen-license.mjs` 同格式、可被前端 `assets/js/video-pay.js` 离线验签）、
> 读只读状态、记可选账本。它**不需要模型、不需要本机开机**；但**需要**：一个 Cloudflare 账号（免费计划即可）、
> 你在第 3 步手动写入的 3 个 Secret、以及（可选）一个 KV namespace。**在免费额度内**运行，额度以 Cloudflare 官网为准。

```
ops-worker/
├─ src/index.js     纯 ES Module，export default { fetch }；无任何第三方 import
├─ wrangler.toml    name=mingshi-beacon / main / compatibility_date / KV 绑定 / secrets 清单（注释）
├─ package.json     仅声明 "type":"module" 与 3 个脚本（dev/deploy/test）；无 dependencies / devDependencies
└─ README.md        本文件
```

---

## 1. 接口

| 方法 | 路径 | 鉴权 | 说明 |
|---|---|---|---|
| GET | `/` | 无 | 自述 JSON（service/version/endpoints） |
| GET | `/health` | 无 | 200 + `version` + `adminSecret/licenseKey/kv` 布尔 + `publicKey`（x/y，公开信息）+ `keyError`。带 `access-control-allow-origin: *`，可被静态站直接读 |
| GET | `/status` | 无 | 只读 KV 里的 `STATE:last-run`、`STATE:latest-report`，合并为 `{ lastRun?, report? }`。**读不到 / 无 KV / JSON 损坏 → 200 `{}`**（不 500）。带短缓存 `max-age=30` |
| POST | `/issue` | `x-admin-secret` | body `{ orderId, plan, days?, note? }` → 签发 `MSK1.` 码。**幂等**：KV `ORDER:<orderId>` 存已发码 30 天，同 orderId 再请求原样返回同一枚码（`idempotent:true`） |
| POST | `/ledger` | `x-admin-secret` | body `{ type, amount, currency?, note?, orderId?, plan?, channel?, ref? }` → 写 KV `LEDGER:<ts>:<rand>`；201 |
| GET | `/ledger?limit=20` | `x-admin-secret` | 只读最近 N 条（1..100，最新在前） |

**`/issue` 校验规则**（失败一律 400，`{ ok:false, error, message }`，且不占用 orderId）：

- `orderId`：必填字符串，1–80 位，`^[A-Za-z0-9][A-Za-z0-9._:@#+-]*$`（建议 `渠道-日期-序号`，如 `douyin-20270101-0001`）。
- `plan`：仅 `single` / `month` / `year` / `lifetime`。
- `days`：可选整数 1–36500；省略按套餐默认 **single 7 / month 35 / year 370 / lifetime 36500**（与 `gen-license.mjs` 的 `PLANS` 一致，比面板展示的「有效期」多留几天缓冲）。**本接口不签发 0 或负数的过期测试码**（测试请用 `tools/gen-license.mjs --days -1`）。
- `note`：可选字符串 ≤500 字；写入 `payload.sub` 时**按码点截断前 40 字**（与 `gen-license` 的 `Array.from(note).slice(0, 40)` 一致）。

**错误码**：`401 unauthorized`（缺/错 `x-admin-secret`）、`400 orderId_* / plan_invalid / days_invalid / note_invalid / bad_json / empty_body / bad_body`、`413 payload_too_large`（>8 KB）、`405 method_not_allowed`、`404 not_found`、`503 admin_secret_not_configured / license_key_missing / license_key_invalid / license_key_mismatch`、`503 kv_not_configured`（仅 `/ledger`）、`500 sign_failed / internal`。所有异常收敛为 JSON，不回显 secret、不返回堆栈。

---

## 2. 格式契约（与 `tools/gen-license.mjs`、`assets/js/video-pay.js` 逐项核对）

```
码        = "MSK1." + base64url(payloadJSON) + "." + base64url(sig)
payload   = { "v":1, "plan":"single|month|year|lifetime", "exp":<毫秒>, "sub":<备注≤40码点>, "iat":<毫秒> }
签名对象  = base64url(payloadJSON) 的 ASCII 字节（即第一个 "." 与第二个 "." 之间那一段；不是 payload 原文）
算法      = ECDSA P-256 + SHA-256；签名格式 IEEE P1363（r||s，64 字节）——WebCrypto `subtle.sign` 的原生输出
exp       = iat + days × 86400000（从签发时刻起算，不是从兑换起算）
```

- **键名/键序完全一致**：`gen-license` 为 `{ v, plan, exp, sub, iat }`（`sub` 恒为字符串，可能为空串）；Worker 相同。前端 `checkPayload` 只校验 `v===1`、`plan` 在四个套餐内、`exp/iat` 为有限数、`exp<=now` 过期、`exp-iat <= 36600 天`、`iat <= now+1 天` —— 两边时长上限（36500 vs 36600 天）都满足。
- **自检**：Worker 签完立即用公钥验一遍，不过就 500 中止（对应 `gen-license` 的 `okSelf`）；`LICENSE_PUBLIC_JWK` 与私钥 x/y 不一致时直接 503 `license_key_mismatch`，避免「签得出、前端验不过」。
- 签名/验签在 Node 侧还多一层保险：`node tools/gen-license.mjs --verify "<Worker 发的码>"` 用的是同一对密钥，应输出「✓ 验签通过」。

---

## 3. 部署（6 步，全部在 `ops-worker/` 目录执行）

前置：① Cloudflare 账号（免费计划即可，`workers.dev` 子域免费）；② 本机 Node ≥ 18；③ 本机已有 `.workbuddy/media/keys/license-private.pem`（没有就先 `node tools/gen-license.mjs --init`，**整站只做一次**；私钥不进仓库）。

```bash
cd ops-worker
```

**第 1 步 · 登录 Cloudflare**

```bash
npx wrangler login          # 弹出浏览器授权；只用 npx，不必全局安装，也不写入 package.json
npx wrangler whoami         # 确认已登录
```

**第 2 步 · 创建 KV 并填 id（不想用 KV 可跳过：把 wrangler.toml 的 `[[kv_namespaces]]` 整块注释掉即可降级部署）**

```bash
npx wrangler kv namespace create BEACON_KV
# 输出里有 id = "xxxxxxxx..." → 把 wrangler.toml 中 <REPLACE_WITH_KV_NAMESPACE_ID> 换成它
```

> 无 KV 时的降级行为：`/health` 的 `kv=false`；`/status` 恒为 200 `{}`；`/issue` 仍能发码，但**没有幂等**（响应带 `warning`，同 orderId 重复调用会得到不同码）；`/ledger` 返回 503 `kv_not_configured`。

**第 3 步 · 写 3 个 Secret（只有这一步碰私钥；私钥只进 Cloudflare 加密存储，不写进任何文件/仓库/README）**

```bash
# 3.1 ADMIN_SECRET：自己生成一个 ≥24 位随机串，然后粘贴到 wrangler 的提示里（不回显）
node -e "console.log(require('node:crypto').randomBytes(24).toString('base64url'))"
npx wrangler secret put ADMIN_SECRET

# 3.2 LICENSE_PRIVATE_JWK：从本机 PEM 导出私有 JWK（JSON 字符串）并直接经管道写入，屏幕上不落全文
#     注意：在仓库根目录执行（路径相对根），输出只进管道，不要重定向到仓库内文件
node -e "const c=require('node:crypto'),fs=require('node:fs');const k=c.createPrivateKey(fs.readFileSync('.workbuddy/media/keys/license-private.pem','utf8'));process.stdout.write(JSON.stringify(k.export({format:'jwk'})))" \
  | npx wrangler secret put LICENSE_PRIVATE_JWK --name mingshi-beacon

# 3.3 LICENSE_PUBLIC_JWK（可选但推荐）：`node tools/gen-license.mjs --print-jwk` 输出 `var PUBLIC_KEY_JWK = {...};`
#     取花括号那一段（含花括号）粘贴；或直接管道：
node -e "const c=require('node:crypto'),fs=require('node:fs');const k=c.createPrivateKey(fs.readFileSync('.workbuddy/media/keys/license-private.pem','utf8'));process.stdout.write(JSON.stringify(c.createPublicKey(k).export({format:'jwk'})))" \
  | npx wrangler secret put LICENSE_PUBLIC_JWK --name mingshi-beacon
```

> - 管道式 `wrangler secret put` 在不同 wrangler 版本上对 `--name` / stdin 的支持略有差异：若报错，直接 `npx wrangler secret put LICENSE_PRIVATE_JWK` 后**粘贴**上面 `node -e` 打印的那一行 JSON 再回车即可（粘贴内容不进 shell 历史，也不会回显）。
> - Windows PowerShell 里若 `node -e "..."` 的引号被吃掉，改用 `node -e '...'` 或先用 cmd/Git Bash 执行这一步；`node tools/gen-license.mjs --print-jwk` 的输出可以直接复制，最省事。
> - 三个 Secret 都是 **Worker 级**（不是环境级）；以后改值重复同一条命令即可覆盖。
> - 私有 JWK 必须是 `kty=EC / crv=P-256 / x / y / d`；`gen-license --init` 生成的 PEM 导出后天然满足。**不要把导出的 JSON 存进仓库、聊天记录、截图或工单**。

**第 4 步 · 部署**

```bash
npx wrangler deploy
# 输出 https://mingshi-beacon.<你的子域>.workers.dev → 记下来
```

**第 5 步 · 校验健康与公钥一致**

```bash
export BEACON="https://mingshi-beacon.<你的子域>.workers.dev"
curl -s "$BEACON/health"
```

期望：`ok:true`、`version:"1.0.0"`、`adminSecret:true`、`licenseKey:true`、`keyError:null`、`kv:true`（或 false 若你跳过了 KV），`publicKey.x/y` **与 `assets/js/video-pay.js` 第 7 行 `PUBLIC_KEY_JWK` 的 `x`、`y` 逐字符相同**。不同 → 见 §5。

**第 6 步 · 端到端发一枚码并验证**

```bash
export ADMIN_SECRET='你第 3.1 步写入的那个串'      # 只在当前 shell；不要写进任何文件

# 6.1 发码（month 省略 days → 35 天）
curl -s -X POST "$BEACON/issue" \
  -H "x-admin-secret: $ADMIN_SECRET" -H "content-type: application/json" \
  -d '{"orderId": "TEST-20270101-001", "plan": "month", "note": "上线自测，勿发给用户"}'

# 6.2 幂等：同一条命令再发一次 → idempotent:true 且 code 与上次完全相同
# 6.3 用本机工具独立验一遍（同一对密钥）：
node tools/gen-license.mjs --verify "<把返回的 code 贴这里>"     # 应输出「✓ 验签通过 / 状态：有效」
# 6.4 浏览器端：打开站点 → 解锁面板 → 粘贴 code → 应提示「已解锁 · 到期 YYYY-MM-DD」
# 6.5 反向用例：不带 header → 401；header 少一个字符 → 401
curl -s -o /dev/null -w "%{http_code}\n" -X POST "$BEACON/issue" -H "content-type: application/json" -d '{"orderId": "X1", "plan": "month"}'
```

（PowerShell 用户把 `curl -s -X POST ...` 换成 `curl.exe -s -X POST ...`，JSON 里的单引号改双引号并转义即可，或用 Postman/Insomnia 发同样的 header 与 body。）

**可选 · 让 `/status` 有内容**（把定时任务的摘要发布到 KV；语法随 wrangler 版本略有差异，以 `npx wrangler kv key put --help` 为准）：

```bash
npx wrangler kv key put --binding=BEACON_KV "STATE:last-run" --path ../.workbuddy/eternity/state/last-run.json
npx wrangler kv key put --binding=BEACON_KV "STATE:latest-report" --path ../.workbuddy/eternity/state/report-panshi.json
```

> 只往 `STATE:*` 放**可公开**的摘要（时间、状态、计数、结论）。**不要**把账本原文、订单号、secret、私钥、个人联系方式写进 `STATE:*` —— `/status` 是匿名可读的。账本放 `/ledger`（需 secret）。

---

## 4. 与前端公钥一致（最容易踩的坑）

- `video-pay.js` 里的 `PUBLIC_KEY_JWK` 是**硬编码常量**；Worker 用 `LICENSE_PRIVATE_JWK` 签名。**两者必须来自同一对密钥**（即本机 `.workbuddy/media/keys/license-private.pem` 那一对，`node tools/gen-license.mjs --print-jwk` 打印的就是）。
- 一致性有两种核对方式，任选：
  1. `curl -s "$BEACON/health" | jq .publicKey` 的 `x`/`y` 与 `video-pay.js` 第 7 行的 `x`/`y` 完全相同（它们只是 base64url 字符串，比对即可）；
  2. 行为核对：用 `/issue` 发一枚码，在站点解锁面板粘贴能解锁；或 `node tools/gen-license.mjs --verify "<码>"` 通过（该工具的 `--verify` 走的就是 `assets/js/video-pay.js` 同款逻辑，用同一公钥）。
- 已知失败形态：Worker 用了**另一对**密钥（例：换机器后重新 `--init` 过、或 `LICENSE_PRIVATE_JWK` 是从别的备份粘贴的）→ `/health` 的 `publicKey` 与 `video-pay.js` 不一致，用户手里的码会全部报「授权码无效或已损坏」。修复二选一：把 Worker secret 换成与 `video-pay.js` 同对的私钥；或把 `video-pay.js` 第 7 行替换为 `node tools/gen-license.mjs --print-jwk` 的输出（**整行替换**，并接受旧码作废）。后者属于改 `assets/js/` 已有文件，需主理人执行并重新发布。
- 若 `LICENSE_PUBLIC_JWK` 配了但与私钥不匹配：`/health` 会显示 `licenseKey:false, keyError:"license_key_mismatch"`，`/issue` 返回 503 —— 这是故意的，宁可不发码也不发废码。

---

## 5. 免费额度与容量（以 Cloudflare 官网为准，2026 年口径）

| 项 | 免费计划 | 对本 Worker 的含义 |
|---|---|---|
| Workers 请求 | 100,000 次/天 | 一次发码 = 1 次请求 + 1 次 ECDSA 签名/验签，CPU 远小于 10 ms 上限 |
| Workers KV 读 / 写 / 删 | 100,000 / 1,000 / 1,000 次/天，存储 1 GB | **每日发码 ≤ 约 1000 单不超写额度**（每单 `/issue` 1 写；幂等命中只读不写）；`/ledger` 每条 1 写 |
| Workers 定时触发器（Cron Triggers） | 免费计划可用（次数有限，见官网） | 本目录未配置 Cron；如要加，在 `wrangler.toml` 加 `[triggers] crons = ["30 1 * * *"]` 并在 `src/index.js` 里导出 `scheduled()` —— 当前**未实现** `scheduled`，加了也不会跑，先不要加 |
| 自定义域名 | `workers.dev` 子域免费；自定义域名需域名托管在 Cloudflare DNS（域名本身要花钱买） | 想要 `license.你的域名` 就把 `wrangler.toml` 里 `routes` 注释解开并填域名 |

- 发码量上来（>1000 单/天）时：KV 写额度是第一个瓶颈。预案：把 `ORDER:*` 幂等记录迁到 D1（免费额度独立），或同一 orderId 只在当天做 KV 幂等、历史订单人工核对。
- **KV 是最终一致的**：同一 `orderId` 在极短时间内（跨地域复制窗口，最长约 60 秒）被并发提交两次，理论上可能各签一枚不同的码（两枚都有效、到期时间差几秒）。正常人工发码不会触发；若未来接自动收款回调，用「先写 KV 再签」的占位键（`PUT` 加 `if-not-exists` 语义需自行实现）或改 D1 唯一索引。**这一点如实写明，不宣称强一致。**
- 免费额度用尽或账号异常时：Worker 返回平台错误，静态站与已发码**不受影响**（验签纯离线，不请求 Worker）。

---

## 6. 自测

```bash
node .workbuddy/eternity/tests/edge-test.mjs
```

测试在内存里生成临时 ECDSA P-256 密钥对（不落盘、不碰真私钥），用内存 KV 直接调用 `src/index.js` 的 `fetch`，覆盖：`/health`、`/status`（空/无 KV/有数据/JSON 损坏全部 200 且正确降级）、`/issue` 鉴权（无 header/错 secret/缺 ADMIN_SECRET/缺私钥/公私钥不匹配）、发码后用**与 `video-pay.js` 同构**的 base64url + ASCII 字节 + WebCrypto 验签 + `checkPayload` 逻辑验证通过、篡改响应失败、换公钥失败、同 orderId 幂等（同码、TTL=30 天）、13 种参数错误、无 KV 降级、`/ledger` 增查与校验，以及「`ops-worker/` 内不得出现 PEM 私钥块 / 带 `d` 字段的私有 JWK / 疑似密钥长串」的静态扫描。

---

## 7. 安全与运维须知

- **仓库里没有任何真实密钥**：`wrangler.toml` 只有注释与占位符 `<REPLACE_WITH_KV_NAMESPACE_ID>`；私钥只在 Cloudflare Secret 里（加密存储，`wrangler secret list` 只能看到名字，看不到值）。
- **`ADMIN_SECRET` 等于发码权**：谁拿到它谁就能签出终身卡。≥24 位随机串、只放密码管理器、不要提交、不要发到群里/工单里。怀疑泄露：立刻 `npx wrangler secret put ADMIN_SECRET` 换新值（旧值立即失效）。
- **私钥泄露的处置**：更换密钥对（`--init` 不会覆盖已有私钥，需先离线备份旧私钥再手动替换文件重新生成）→ 重设 `LICENSE_PRIVATE_JWK`/`LICENSE_PUBLIC_JWK` → 替换 `video-pay.js` 的 `PUBLIC_KEY_JWK` 并重新发布 → 旧码全部作废，给未到期的用户重发。**私钥丢失 = 再也签不出与线上公钥匹配的新码**（旧码仍可用至到期），请离线备份 `.workbuddy/media/keys/`。
- **日志**：Worker 默认不打日志；出错时仅 `console.error` 异常栈（不含 secret / 私钥 / 码）。如果你在 Cloudflare 面板开了日志，注意别把请求体整段落盘（请求体含 orderId、备注，属于经营信息）。
- **`/health` 与 `/status` 匿名可读**：只放可公开内容；`/issue` 与 `/ledger` 不开 CORS、不带 `access-control-allow-origin`，只给 curl / 服务端脚本 / 你自己的后台用。
- 不要在浏览器前端页面里调用 `/issue`（会把 `ADMIN_SECRET` 暴露给访客）；发码永远在服务端或本机完成。

---

## 8. 故障排查

| 现象 | 原因与处理 |
|---|---|
| `wrangler deploy` 报 KV namespace id 无效 | 第 2 步的 id 没替换，或 `BEACON_KV` 建在别的账号下；重新 `kv namespace create` 并填 id，或先注释掉 `[[kv_namespaces]]` 降级部署 |
| `/health` 里 `licenseKey:false` | `LICENSE_PRIVATE_JWK` 没写或不是合法 JWK；看 `keyError`：`license_key_missing`（没写）/ `license_key_invalid`（JSON 或字段不对，重新导出）/ `license_key_mismatch`（与 `LICENSE_PUBLIC_JWK` 不是同一对） |
| `/issue` 返回 503 `admin_secret_not_configured` | `ADMIN_SECRET` 没写或短于 16 位；重新 `wrangler secret put` |
| `/issue` 返回 401 | header 名必须是 `x-admin-secret`（小写亦可，HTTP 头不区分大小写），值必须完全相等，前后别带空格/引号 |
| 码发出来了，站点提示「授权码无效或已损坏」 | 99% 是 `video-pay.js` 的 `PUBLIC_KEY_JWK` 与 Worker 私钥不是同一对，见 §4；也可能是复制时截断（码是整行几百字符，必须整段粘贴） |
| 站点提示「此码不适用于当前版本」 | 码前缀不是 `MSK1`（比如未来 `MSK2`），或 payload `v` 不是 1；检查是不是别处的旧码 |
| `/status` 一直是 `{}` | 正常：KV 里还没有 `STATE:*` 键，或 KV 未绑定；`/health` 看 `kv` 是否为 true，按「可选」一节写入 |
| 同 orderId 第二次调用得到的是新码不是同一枚 | KV 未绑定或那次 `kv.put` 失败（响应里 `stored:false`/`kv:false`/带 `warning`）；检查 KV 绑定与写额度 |
| Windows 上 `npx wrangler` 报找不到命令 | 用 `npx --yes wrangler@latest ...`，或 `npm i -g wrangler` 后直接 `wrangler ...` |

---

## 9. 给其他角色的衔接点

- **`e-ci`（beacon.yml）**：报告生成后，可用 `wrangler kv key put` 或直接 `POST` 把摘要写进 `STATE:last-run` / `STATE:latest-report`（需要 `CLOUDFLARE_API_TOKEN` 或 `ADMIN_SECRET` 作为 GitHub Secret，可选项，不配则 `/status` 保持 `{}`）。**不要把 token 写进工作流 YAML 明文**。
- **`e-credits` / 账本**：`/ledger` 只是「可选、轻量」的一本流水（KV 存储，非强一致、无事务；同一毫秒内连续记账用单调时间戳 +1ms 保证键序，跨 isolate 的同毫秒并列只影响 `GET /ledger` 的先后展示、不影响条目本身）；**财务真相源仍是仓库里的账本文件**（`.workbuddy/ops/treasury/ledger.json` 或 `tools/treasury.mjs` 的账本），`/ledger` 适合记「发码/收款事件流水」用于 `/status` 展示与快速核对。字段与 `tools/treasury.mjs` 的分账字段不一致，不要把它当分账账本。
- **`e-check`**：验收项可直接用 `node .workbuddy/eternity/tests/edge-test.mjs`（160 项断言，退出码 0 即通过；零外部依赖、零网络、不读真实私钥）+ 静态扫描「`ops-worker/` 不含私钥」（同一测试已内置）；线上验收按 §3 第 5、6 步。

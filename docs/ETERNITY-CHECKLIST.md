# 永生验收单 · ETERNITY-CHECKLIST

> 更新：2027-01-01 ｜ 作者：e-check（永生规划部）｜ 上游：`.workbuddy/eternity/BRIEF.md` §0/§3、`docs/ETERNITY.md` §5
> 用法：按每项「做什么」执行 → 结果写进 git 提交说明或你自己的记录 → 满足「通过」才把 `- [ ]` 改成 `- [x]`；有任何一项必过项没过，不得对外说「灯亮着」。
> 机检：`node .workbuddy/eternity/tests/eternity-check.mjs`（退出码 0 才算过）。它输出 `SKIP` 表示对应角色产物还没交付，**SKIP 不是通过**。
> 角色代号：`e-ci` 工作流、`e-edge` Worker、`e-host` 托管、`e-runner` 值班 runner、`e-beacon` 灾备包、`e-legal` 分账条款、`e-credits` 积分跑道、`e-memory` 档案/恢复、`e-arch` 总设计；「主理人」= 仓库与账号的所有者（人）。

## 0. 诚实边界（先读这一段，再勾任何一项）

本单只能证明「站点与脚本能在免费云上无人值守地跑、账本可审计」，**不能证明**下面三条；任何超出这三条的对外说法都是夸大：

1. **模型不能上传**：能搬走的是「数字员工档案」——`tools/prompts/*.md` 角色提示词、工作流脚本、记忆与账本、权限边界（`docs/TEAM-ARCHIVE.md`）。档案要靠「外部触发器 + 外部算力 + 模型 API」才醒来；没配 `LLM_API_KEY` 时 runner 只写一行 `skipped:no-key`（§6）。
2. **积分不是钱，不能出平台**：用户给的 3500 积分是平台内额度，不能转成 GitHub / Cloudflare / 模型 API 的余额，也不会在本机断电后继续消耗。静态站与规则脚本（L0/L1）不花积分；模型报告（L2）只认用户自己充值的外部 `LLM_API_KEY`（`docs/RUNWAY.md`）。
3. **钱与实名只能人办**：开收款账户、实名认证、付域名费、签协议、交税、给模型账户充值——AI 不代办。本单能验的只是「把人的动作压到最少」（发码、对账、月结报表）。

口径（写文档/回复同样适用）：说「数字员工档案与自动化」，不得写「意识上传」；不得写「永久免费」；不得写「不需要任何人类」；不得写「绝对」式承诺（正常用语「绝对化」「绝对路径」不在其内）；不得承诺「保证收益」。凡「自动 / 永续」都要带前置条件（账号、secrets、免费额度、需人付款的环节）。

---

## 1. 仓库与权限（R）

- [ ] **R1 仓库可见性二选一** ｜ 做什么：Settings → General → Danger Zone 看 Public/Private，把结论写进 README 一段 ｜ 通过：README 明示 public 或 private，且与 §3 的 cron 频率一致 ｜ 失败找：主理人（参考 `docs/HOSTING-FREE.md` §1、`docs/ETERNITY.md` §3 S3）
- [ ] **R2 Actions 最小权限** ｜ 做什么：Settings → Actions → General → Workflow permissions 选「Read repository contents…」；核对 `beacon.yml` 顶层只有 `permissions: contents: write`，`deploy-pages.yml` 只有 `contents: read / pages: write / id-token: write`，全文无 `write-all` ｜ 通过：机检 `Y:beacon:*`、`Y:dp:*` 全 PASS，且无任何 workflow 拿到多余写权限 ｜ 失败找：e-ci（beacon）/ e-host（deploy-pages）
- [ ] **R3 分支保护不挡日报提交** ｜ 做什么：Settings → Branches 看 main 规则；若开了「Require PR / 禁止直推」，给 `github-actions[bot]` 加 bypass，或对自用仓库不加保护 ｜ 通过：手动 dispatch 后 Actions 日志里 `git push` 成功、`git log -1` 出现 `chore(beacon): 灯塔日报 …` ｜ 失败找：e-ci + 主理人
- [ ] **R4 Pages 发布者只留一个** ｜ 做什么：`.github/workflows/deploy-pages.yml` 与既有 `pages.yml` 二选一（`HOSTING-FREE.md` §1 建议默认保留 `pages.yml`、新文件为备选），落选的在文件头标「未启用」 ｜ 通过：Actions 页只有一个 Pages 工作流在跑；同一次 push 不出现两次部署 ｜ 失败找：e-host
- [ ] **R5 不该入库的没入库** ｜ 做什么：`git ls-files | grep -Ei 'workbuddy|\.env|ledger|\.pem$'` ｜ 通过：输出只允许 `.workbuddy/eternity/state/…` 与 `.workbuddy/ops/reports/…`（beacon 用 `git add -f` 白名单提交）；不得出现 `media/keys`、`ledger.json`、`*.pem`、`.env` ｜ 失败找：主理人 + e-ci
- [ ] **R6 免费额度与私有仓库降频** ｜ 做什么：Settings → Billing 看 Actions 用量；public 仓库 Actions 分钟不计费，private 为每月 2000 分钟（以官网为准）｜ 通过：仓库为 private 时 `beacon.yml` 的 cron 改为 `30 1 * * 1`（每周一次）且 `timeout-minutes` ≤ 20（现为 20）；单次运行 1–3 分钟 ｜ 失败找：e-ci

## 2. Secrets 清单（S）

| Secret | 放在哪 | 用途 | 必填？ | 红线 |
|---|---|---|---|---|
| `LLM_API_KEY` | GitHub → Actions secrets | `agent-runner` 调模型（L2） | 否（不填 = L2 跳过，L0/L1 照常） | 绝不入库、不进日志、不进报告正文 |
| `LLM_BASE_URL` | GitHub → Actions secrets | OpenAI 兼容接口根地址（不填用默认） | 否 | 同上 |
| `LLM_MODEL` | GitHub → Actions secrets | 模型名（不填用默认） | 否 | 同上 |
| `ADMIN_SECRET` | Cloudflare Worker secret | `/issue`、`/ledger` 的请求头 `x-admin-secret` | 要云端发码则必填 | 不写进 `wrangler.toml` 的 `[vars]`、不入库 |
| `LICENSE_PRIVATE_JWK` | Cloudflare Worker secret | `/issue` 签 `MSK1.` 解锁码 | 要云端发码则必填 | **绝不**入库 / 入灾备包 / 进 localStorage / 贴聊天 |
| `LICENSE_PUBLIC_JWK` | Cloudflare Worker secret（可选） | 与私钥 x/y 做一致性自检 | 否 | 公钥本可公开，仍用 secret 注入 |
| `CLOUDFLARE_API_TOKEN` | 本机 `wrangler login` 或 GitHub secrets（将来自动部署 Worker 用） | 部署 Worker / 建 KV | 否 | 绝不入库；最小权限（Workers Scripts/KV 编辑） |
| `CLOUDFLARE_ACCOUNT_ID` | 同上（非敏感） | 指定账号 | 否 | 不入库为佳 |

- [ ] **S1 清单逐项核对** ｜ 做什么：按上表在 GitHub（Settings → Secrets and variables → Actions）与 Cloudflare（`cd ops-worker && npx wrangler secret list`）各点一遍 ｜ 通过：要用的都在、名字完全一致；`LLM_*` 全空也算通过（L2 处于「未配置」状态）｜ 失败找：主理人（设置）/ e-ci（名字对不上）/ e-edge（Worker 侧）
- [ ] **S2 GitHub 侧怎么设** ｜ 做什么（二选一，值只在提示符里粘贴，不进 shell 历史）：
  ```bash
  gh secret set LLM_API_KEY        # 交互粘贴，回车
  gh secret set LLM_BASE_URL       # 例：https://api.openai.com/v1（按你选的服务商）
  gh secret set LLM_MODEL          # 例：gpt-4o-mini
  gh secret list                   # 只显示名字与更新时间
  ```
  或网页：Settings → Secrets and variables → Actions → New repository secret ｜ 通过：`gh secret list` 有名无值 ｜ 失败找：主理人
- [ ] **S3 设完自查没泄漏** ｜ 做什么：`git grep -n "sk-" ` 应无输出；跑一次 beacon，日志里 key 显示为 `***`，`report-panshi*.md` 与 `last-run.json` 不含 key 片段 ｜ 通过：仓库与日志均零命中 ｜ 失败找：e-runner（脱敏）/ e-ci（日志）
- [ ] **S4 Cloudflare Worker secrets** ｜ 做什么：在 `ops-worker/` 下 `npx wrangler secret put ADMIN_SECRET`、`npx wrangler secret put LICENSE_PRIVATE_JWK`（从本机 PEM 导出 JWK 后经管道写入，不落盘到仓库）、可选 `LICENSE_PUBLIC_JWK`；`npx wrangler secret list` 核对 ｜ 通过：只列名字；`wrangler.toml` 的 `[vars]` 无密钥（机检 `W:toml-vars`）；`curl /health` 得 `adminSecret:true, licenseKey:true` ｜ 失败找：e-edge
- [ ] **S5 轮换预案（演练一次）** ｜ 做什么：把 `.workbuddy/media/keys/license-private.pem` 复制到仓库外备份 → `node tools/gen-license.mjs --init` 生成新密钥对 → 重新 `wrangler secret put` → 用 `--print-jwk` 的新公钥整行替换 `assets/js/video-pay.js` 的 `PUBLIC_KEY_JWK` → 重新打包部署 ｜ 通过：新码可验、旧码全部失效（须在页面/公告说明）｜ 失败找：主理人 + e-edge + 磐石（发布）

## 3. cron 生效验证（C）

- [ ] **C1 Actions 页有定时记录** ｜ 做什么：仓库 → Actions → 左侧「灯塔值守 · Beacon」看最近运行 ｜ 通过：出现 `schedule` 触发的记录且结论 success（首次需等下一个 `30 1 * * *`，即北京时间 09:30；不想等就先做 C2）｜ 失败找：e-ci
- [ ] **C2 手动触发一次** ｜ 做什么：Actions → 灯塔值守 · Beacon → Run workflow（分支 main，`workflow_dispatch`）｜ 通过：运行成功、各 step 结果与日报一致；无 key 时 runner 那一步显示 skipped ｜ 失败找：e-ci（工作流）/ e-runner（runner）
- [ ] **C3 state 有新增 commit** ｜ 做什么：`git pull && git log --oneline -3 -- .workbuddy/eternity/state .workbuddy/ops/reports` 与 `ls .workbuddy/ops/reports` ｜ 通过：出现 `chore(beacon): 灯塔日报 <日期>` 提交；仓库里新增 `.workbuddy/ops/reports/beacon-<日期>.md`（有 key 时还有 `.workbuddy/eternity/state/report-panshi*.md` 与 `last-run.json`）｜ 失败找：e-ci（提交步）/ 主理人（R3 分支保护）
- [ ] **C4 时区与延迟心里有数** ｜ 做什么：看运行记录的时间戳 ｜ 通过：`30 1 * * *` = 01:30 UTC = 北京 09:30；高峰期延迟几分钟到十几分钟不算故障 ｜ 失败找：e-ci
- [ ] **C5 60 天无活动会被停用** ｜ 做什么：GitHub 对「仓库 60 天无提交活动」会自动停用 schedule；Actions 页该工作流会出现停用提示，需手动 Enable ｜ 通过：保证每周至少一次提交（人改文档/合并补丁都算），或每月手动 Run workflow 一次；出现停用提示立刻点 Enable ｜ 失败找：主理人（这是平台规则，没有脚本能绕过）
- [ ] **C6 私有仓库降频生效** ｜ 做什么：若 R1 选了 private，确认 cron 已改每周一次、`timeout-minutes` ≤ 20 ｜ 通过：机检 `Y:beacon:cron` 通过且 cron 与 R1 一致 ｜ 失败找：e-ci

## 4. 托管验证（H）

```bash
BASE=https://<你的域名>                                    # 或 https://<用户名>.github.io/<仓库>（不要带结尾斜杠）
node tools/pack-dist.mjs                                   # 本地先出 dist/（含 assets/js/video-*.js）
curl -s -o /dev/null -w '%{http_code}\n' "$BASE/"                  # 期望 200
curl -s -o /dev/null -w '%{http_code}\n' "$BASE/licenses.html"     # 期望 200
for f in video-bridge.js video-export.js video-music.js; do curl -s -o /dev/null -w "%{http_code} $f\n" "$BASE/assets/js/$f"; done   # 三个都期望 200
curl -sI "$BASE/" | grep -i 'content-security-policy'               # 有 → Cloudflare Pages 的 _headers 生效；无 → GitHub Pages（_headers 被忽略）
```

- [ ] **H1 首页 200** ｜ 通过：`curl` 输出 200，且页面标题/样式正常（不是 404 占位页）｜ 失败找：e-host
- [ ] **H2 licenses.html 200** ｜ 通过：200，页内含许可清单 ｜ 失败找：e-host（打包白名单）/ 磐石
- [ ] **H3 前三个视频资源 200** ｜ 做什么：跑上面循环（`assets/js` 下按字母序前三个 `video-*.js`）｜ 通过：三个都 200 且 `content-type` 为 JS；本地 `dist/assets/js` 里没有 `video-*.js` 说明包里缺文件 ｜ 失败找：e-host（部署）/ 磐石（pack-dist）
- [ ] **H4 `_headers` 只在 Cloudflare 生效** ｜ 做什么：`curl -sI` 看有无 CSP 等自定义头 ｜ 通过：知道当前托管方——GitHub Pages 不解析 `_headers`（只是普通文件被下载），要安全头必须走 Cloudflare Pages；两种托管都可用但不要指望 GH Pages 上有 CSP ｜ 失败找：e-host
- [ ] **H5 第二平台/镜像（可选但建议）** ｜ 做什么：按 `docs/HOSTING-FREE.md` 的 `git push --mirror` 备份到第二平台或另存灾备包 ｜ 通过：至少一份仓库外副本（镜像仓库或 `beacon/*.zip`）｜ 失败找：e-host + e-beacon
- [ ] **H6 自定义域名与 HTTPS** ｜ 做什么：若启用自定义域名，看证书与跳转 ｜ 通过：`https://` 可直接访问、证书有效、无混合内容告警；未启用则写「未启用，用平台默认子域」｜ 失败找：e-host + 主理人（DNS/付费）

## 5. Worker 验证（W）

```bash
W=https://mingshi-beacon.<你的子域>.workers.dev
curl -s "$W/health"                 # 期望 ok:true, service:"mingshi-beacon", version, adminSecret:true, licenseKey:true, kv:true, publicKey:{x,y}
curl -s "$W/status"                 # 期望 200；KV 为空时为 {}；有日报时为 {lastRun, report}
curl -s -X POST "$W/issue" -H 'content-type: application/json' -d '{"orderId":"test-0001","plan":"month"}'   # 期望 401 {"ok":false,"error":"unauthorized"}
curl -s -X POST "$W/issue" -H 'content-type: application/json' -H "x-admin-secret: $ADMIN_SECRET" -d '{"orderId":"test-0001","plan":"month","note":"自测"}'
# 期望 200/201：ok:true 且 code 以 MSK1. 开头；同一条命令再发一次 → idempotent:true 且 code 完全相同
node tools/gen-license.mjs --verify "<上一步的 code>"     # 期望「有效」，到期 = 签发 + 35 天
```

- [ ] **W1 `/health` 200 且字段齐全** ｜ 通过：见上方注释；`kv:false` 说明没有绑定 KV（`wrangler.toml` 的 `[[kv_namespaces]]` id 未替换）｜ 失败找：e-edge
- [ ] **W2 `/status` 只读可用** ｜ 通过：200；返回体里没有私钥、口令、订单个人信息 ｜ 失败找：e-edge
- [ ] **W3 `/issue` 需 `x-admin-secret`** ｜ 通过：不带或错一个字符 → 401 `unauthorized`；带对 → 出码；同 `orderId` 重复 → 幂等同一枚码；缺 `orderId`/`plan` 不合法 → 400 ｜ 失败找：e-edge
- [ ] **W4 云端出的码本机可验** ｜ 通过：`gen-license --verify` 有效，且贴进站点解锁面板提示「已解锁 · 到期日期」（与 `video-pay.js` 同一公钥、同一 `MSK1` 格式）｜ 失败找：e-edge（密钥对/格式）/ 磐石
- [ ] **W5 私钥只在 Worker Secret** ｜ 做什么：`npx wrangler secret list`、`git grep -n "PRIVATE"`、机检 `W:pem / W:jwk-d / W:b64 / W:hardcoded` ｜ 通过：仓库与 `ops-worker/**` 零私钥；私钥只在本机 `.workbuddy/media/keys/`（不在版本控制）与 Cloudflare 加密存储 ｜ 失败找：e-edge
- [ ] **W6 前后端公钥一致** ｜ 做什么：比对 `/health` 的 `publicKey.x/y` 与 `assets/js/video-pay.js` 的 `PUBLIC_KEY_JWK` ｜ 通过：x、y 完全相同；不一致时 `/issue` 出的码前端会验不过 ｜ 失败找：e-edge + 磐石

## 6. 无 key 降级（D）

```bash
LLM_API_KEY= node tools/agent-runner.mjs --role panshi; echo "exit=$?"    # 期望 exit=0，stdout 含 skipped:no-key
# PowerShell：$env:LLM_API_KEY=''; node tools/agent-runner.mjs --role panshi; $LASTEXITCODE
node tools/agent-runner.mjs --role panshi --dry-run                      # 期望退出码 0、不写盘、只打印摘要
```

- [ ] **D1 无 key 退出码 0 且标 skipped:no-key** ｜ 做什么：跑上面第一条（先确认当前 shell 没设 `LLM_API_KEY`）｜ 通过：`exit=0`、stdout 一行 `skipped:no-key`、无栈追踪 ｜ 失败找：e-runner（此脚本由 e-runner 交付；未交付前记为待验，机检 `D:no-key` 为 SKIP）
- [ ] **D2 跳过时不写报告只写状态** ｜ 通过：`.workbuddy/eternity/state/last-run.json` 的 `status` 为 `skipped:no-key`，没有新增 `report-panshi*.md` ｜ 失败找：e-runner
- [ ] **D3 有 key 才启用 L2** ｜ 做什么：不配 `LLM_API_KEY` 时看一次 beacon 运行 ｜ 通过：`agent-runner` 那步显示 skipped，其余步骤照常、日报生成；配了 key 才真正调用模型 ｜ 失败找：e-ci（if 条件）/ e-runner

## 7. 备份可恢复（B）

```bash
node tools/beacon-export.mjs && ls -la beacon/            # 期望 beacon/beacon-<日期>.zip 与非空 MANIFEST
D=$(mktemp -d) && tar -xf beacon/beacon-*.zip -C "$D"     # Windows 也可用 Expand-Archive
find "$D" -type f | wc -l                                 # 与 MANIFEST 的文件数对照（差 1 可能是 MANIFEST 自身在包里）
find "$D" \( -name '*.js' -o -name '*.mjs' \) -print0 | xargs -0 -n1 node --check   # 全部语法通过
sha256sum "$D/tools/treasury.mjs"                         # 与 MANIFEST 中该文件 sha256 抽检比对
```

- [ ] **B1 灾备包已生成** ｜ 做什么：`node tools/beacon-export.mjs` ｜ 通过：`beacon/beacon-<日期>.zip` 存在且大小 > 0；机检 `E:zip` PASS（若产物尚未生成则 SKIP，待 e-beacon）｜ 失败找：e-beacon
- [ ] **B2 文件数与 MANIFEST 吻合** ｜ 做什么：`tar -xOf beacon/beacon-*.zip MANIFEST.json | head -30` 或在解压目录看 `MANIFEST.json` 的 `fileCount / entryCount / files[]` ｜ 通过：`entryCount = fileCount + 1`（多出的 1 个是 `MANIFEST.json` 自身），解压出的文件数与 `fileCount` 一致；机检 `E:manifest` PASS ｜ 失败找：e-beacon
- [ ] **B3 解压后全部 JS 语法通过** ｜ 做什么：上面 `node --check` 循环 ｜ 通过：0 个失败 ｜ 失败找：e-beacon（打包）/ 磐石
- [ ] **B4 解压后能跑回归** ｜ 做什么：在解压目录 `node tools/qa.mjs`（Windows 本机有 Chrome 可跑；无浏览器环境会失败，此时以 B3 + `node tools/copyright-check.mjs` 为准，并在记录里写明原因）｜ 通过：qa 通过，或 B3 与 copyright-check 通过且注明限制 ｜ 失败找：磐石
- [ ] **B5 MANIFEST sha256 抽检** ｜ 做什么：不必全解压——机检 `E:sha256` 会从 zip 里取出首 / 中 / 尾 3 个文件重算 sha256 并与 `files[].sha256 / bytes` 比对；人工可再抽 1 个：解压后 `sha256sum tools/treasury.mjs` 对照 MANIFEST ｜ 通过：全部一致 ｜ 失败找：e-beacon
- [ ] **B6 包里没有私钥和垃圾** ｜ 做什么：机检 `E:no-secrets`；人工 `unzip -l beacon/*.zip | grep -Ei 'keys/|\.pem|\.git/|node_modules|copyright/'` ｜ 通过：零命中 ｜ 失败找：e-beacon

## 8. 用户 1% 分账可核对（P）

公式以 `docs/REVENUE-SHARE.md` §1.2 / §2.2 为准（口径 A 净收益）：`净额 = 实收 − 通道费`；`founder(用户 1%) = round(净额 × 1%, 2)`；`rest = 净额 − founder`；五项各 `round(rest × 比例, 2)`，四舍五入尾差记入 `growth`，保证 `founder + 五桶 === 净额`。**一笔 ¥19.9 月卡（微信/支付宝 0.6%）**：通道费 `19.9 × 0.006 = 0.1194 → 0.12`；净额 `19.78`；用户 `0.20`；rest `19.58` → TOKEN 池 `12.14`、维护 `2.55`、风险 `1.96`、税费 `1.96`、成长 `0.97`（尾差 −0.01）→ 合计 `0.20+12.14+2.55+1.96+1.96+0.97 = 19.78` ✓

- [ ] **P1 1% 条款成文** ｜ 做什么：读 `docs/REVENUE-SHARE.md` §0–§2 ｜ 通过：写明 1% 口径、先后顺序、亏损月为 0、需签署才生效、不构成投资/募资；机检 `F:one-percent` PASS ｜ 失败找：e-legal
- [ ] **P2 `ALLOC` 已加 `founder: 0.01`（待主理人合入）** ｜ 做什么：`grep -n "founder\|ALLOC" tools/treasury.mjs`；补丁在 `docs/REVENUE-SHARE.md` §3 ｜ 通过：合入后 `--add` 输出与 `--report` 出现 founder 行；未合入前 P3 用 19.78 × 1% = 0.1978 ≈ 0.20 手算核对 ｜ 失败找：主理人（合并）/ e-legal（补丁）
- [ ] **P3 用一笔 19.9 元实账核对** ｜ 做什么：`node tools/treasury.mjs --add --plan month --price 19.9 --channel wechat --note "对账演练 订单#TEST"` 然后 `node tools/treasury.mjs --report --month 2027-01`（演练后可按 `docs/TREASURY.md` 的作废/冲正办法处理，或先备份 `ledger.json` 再做）｜ 通过：通道费 0.12、净额 19.78、用户 0.20、五桶 12.14 / 2.55 / 1.96 / 1.96 / 0.97，合计 19.78 ｜ 失败找：e-legal（公式）/ 主理人（代码合并）
- [ ] **P4 账本 `founder` 字段落账** ｜ 做什么：看 `.workbuddy/ops/treasury/ledger.json` 该笔的 `alloc.founder` 与 `--report` 的 `founderAccrued / founderPaid / founderBalance` ｜ 通过：字段存在、金额 0.20；`founder` 不得被并进 TOKEN 池 ｜ 失败找：主理人（未合入则记账本为「未落字段」）
- [ ] **P5 对账表自洽** ｜ 做什么：把当日所有笔的 `fee / net / alloc.*` 列表求和 ｜ 通过：每笔 `founder + Σ五桶 === net`；当日 `Σnet === Σ实收 − Σ通道费 − Σ退款`；差异为 0（尾差规则已吸收舍入）｜ 失败找：e-legal / 掌柜

## 9. 零积分仍可用的功能（Z）

- [ ] **Z1 静态站** ｜ 做什么：断网或清空所有 key 后，`node tools/serve.mjs` 打开首页并走一遍主要页面 ｜ 通过：页面、样式、脚本正常；不依赖任何模型 ｜ 失败找：磐石
- [ ] **Z2 离线发码 / 核销** ｜ 做什么：`node tools/gen-license.mjs --plan month --days 35 --note "离线演练"` → 贴进解锁面板 ｜ 通过：纯前端 ECDSA 验签通过并显示到期日（不联网、不调 Worker）｜ 失败找：磐石 / e-edge
- [ ] **Z3 账本月报** ｜ 做什么：`node tools/treasury.mjs --report`（断网执行）｜ 通过：输出收入/分账/可支撑天数等；只读本地 `ledger.json` ｜ 失败找：掌柜 / 主理人
- [ ] **Z4 cron 规则脚本** ｜ 做什么：`node tools/copyright-check.mjs`、`node tools/pack-dist.mjs`、`node tools/copyright-pack.mjs` 离线各跑一次；beacon 的规则步骤在 GitHub 免费 runner 上跑 ｜ 通过：不耗任何积分、不调模型；结果写入日报 ｜ 失败找：e-ci / 磐石
- [ ] **Z5 Worker 只读与发码** ｜ 做什么：`/health`、`/status` 随时可查；`/issue` 发码 ｜ 通过：只读与发码都不依赖模型与积分；但**发码前必须有人确认收款**（`/issue` 是给已付款订单发码的工具，不是自动收款）｜ 失败找：e-edge / 主理人
- [ ] **Z6 断网演练留记录** ｜ 做什么：在无网络、无 key 的环境里把 Z1–Z4 做一遍 ｜ 通过：全部通过；把日期与结果写进 `.workbuddy/eternity/state/` 或你的报告（对应 `docs/ETERNITY.md` §5.3 A8）｜ 失败找：磐石 + 主理人

## 10. 数据与密钥边界（X）

- [ ] **X1 私钥只在两处** ｜ 做什么：`git ls-files | grep -Ei 'keys|\.pem'`、`ls -la .workbuddy/media/keys`、`npx wrangler secret list` ｜ 通过：私钥只在①本机 `.workbuddy/media/keys/`（`.gitignore` 含 `.workbuddy/`，不入版本控制）②Cloudflare Worker Secret；仓库、beacon 包、日志、localStorage 都没有 ｜ 失败找：主理人 + e-edge
- [ ] **X2 解锁码不含个人信息** ｜ 做什么：把一段 `MSK1.` 中间那段 base64url 解码 ｜ 通过：只有 `{v, plan, exp, sub, iat}`；`sub` 是订单备注（≤40 字，如「微信 订单#A1024」），不得写姓名 / 手机 / 身份证 / 地址 ｜ 失败找：e-edge（签发校验）/ 掌柜（备注规范）
- [ ] **X3 账本不含用户敏感信息** ｜ 做什么：`cat .workbuddy/ops/treasury/ledger.json`、看公开样例 `ledger-sample.json` ｜ 通过：账本只在本地与灾备包（脱敏样例才可公开）；备注只写订单号与渠道，不写昵称/手机/地址；`ledger.json` 不进仓库（R5）｜ 失败找：掌柜 + e-beacon
- [ ] **X4 灾备包无私钥** ｜ 通过：机检 `E:no-secrets` PASS；人工抽检见 B6 ｜ 失败找：e-beacon
- [ ] **X5 前端拿不到私钥** ｜ 做什么：`git grep -n "PRIVATE" -- assets index.html` ｜ 通过：零命中；`video-pay.js` 只有 `PUBLIC_KEY_JWK`（公钥可公开）｜ 失败找：磐石
- [ ] **X6 机检无私钥硬编码** ｜ 通过：`eternity-check` 的 `W:pem / W:jwk-d / W:b64 / W:hardcoded / W:toml-vars` 全 PASS ｜ 失败找：e-edge

## 11. 收尾（M）

- [ ] **M1 机检 0 FAIL** ｜ 做什么：`node .workbuddy/eternity/tests/eternity-check.mjs; echo "exit=$?"` ｜ 通过：`exit=0`、汇总 `0 FAIL`；剩下的 `SKIP` 要能逐条说出「等哪个角色」；全部角色交付后应为 `skip 0` ｜ 失败找：对应被点名的角色（看 SKIP/FAIL 行的归属）
- [ ] **M2 四道闸通过（磐石）** ｜ 做什么：`python tools/build-fonts.py --check`、`node tools/copyright-check.mjs`、`node tools/qa.mjs`、`node tools/pack-dist.mjs` ｜ 通过：四项全过（qa 需本机 Chrome，见 B4 的限制说明）｜ 失败找：磐石
- [ ] **M3 写「诚实结论」** ｜ 做什么：照 `docs/ETERNITY.md` §5.3 模板填：连续在线天数、定时值班是否持续、模型环节处于「未配置 / 已配置外部 key」、收入由人收款与充值 ｜ 通过：句中不含绝对化承诺，明确写「半自动运营闭环，不是 AI 自己赚钱养活自己」｜ 失败找：主理人
- [ ] **M4 记录本单未覆盖项** ｜ 做什么：把无法自动验证、靠人执行的项目（收款合规、税务、公证签署、真实在线天数）列在报告里 ｜ 通过：清单写明「未验 / 待验」而不是默认通过 ｜ 失败找：e-check

---

**失败时找谁（对照）**：工作流 / cron / secrets 名字 → `e-ci`；Worker、发码、密钥注入 → `e-edge`；Pages / Cloudflare Pages / 域名 / `_headers` → `e-host`；runner 降级与提示词 → `e-runner`；灾备包与恢复 → `e-beacon`；1% 条款与公式 → `e-legal`；积分跑道与零积分清单 → `e-credits`；档案与 10 分钟恢复 → `e-memory`；分层与验收口径 → `e-arch`；分支保护、仓库可见性、账号、付费、合并补丁 → **主理人（人）**。

# 灯塔总设计 · ETERNITY（永生路线图 v1）

更新：2027-01-01　｜　作者：e-arch（永生规划部）　｜　状态：设计定稿，待其余 9 位角色产物落盘后由 `docs/ETERNITY-CHECKLIST.md` 逐项验收
上游依据：`.workbuddy/eternity/BRIEF.md` §0（三条底线）、§2（灯塔架构）；`docs/TREASURY.md`；`docs/OPS-TEAM.md` §0/§6/§7；`docs/DEPLOY-FREE.md`；`docs/PAY.md` §3/§6；`docs/PRICING.md` §2。

> 一句话：**灯塔 = 一个不依赖任何个人电脑的静态站（L0）+ 一套在免费云上定时的规则脚本（L1）+ 一个「有模型 key 才醒来」的值班 runner（L2）**。收入这一侧始终由人完成收款与充值，其余环节尽量脚本化、可审计。

---

## 0. 先把三句话写死（所有章节都受它约束）

| # | 事实 | 在本设计里的落点 |
|---|---|---|
| 1 | **积分不是钱，不能出平台**。用户给的 3500 积分是 WorkBuddy 平台内额度：不能转成 GitHub / Cloudflare / 模型 API 的余额，也不会在用户电脑断电后继续燃烧。 | 计分只出现在「启动燃料」用途（`docs/RUNWAY.md`）；L0/L1 完全不消耗积分；L2 的模型调用只认**外部** `LLM_API_KEY`，与积分无关。 |
| 2 | **模型不能上传**。能搬走的是「数字员工档案」——角色提示词、工作流脚本、记忆/账本、权限边界。档案运行需要「外部触发器 + 外部算力 + 模型 API」，缺一样就只是文档。 | 档案 = `tools/prompts/*.md` + `docs/TEAM-ARCHIVE.md` + `.workbuddy/eternity/state/*.json` + `docs/`（e-memory、e-runner 产物）。没有 key 时 L2 自动跳过，见 §4。 |
| 3 | **钱与实名只能人办**：开收款账户、实名认证、付域名费、签协议、交税、给模型账户充值——AI 不代办，也不能代办。 | 依赖矩阵里凡标「人」的格子都是阻断项；设计的任务是**把人要做的事压到最少**：月结看一次报表 + 点几下充值 + 每单发一次码（有 Worker 后连发码也可省）。 |

> 对外与对内口径：说「数字员工档案与自动化」，不说「意识上传」；说「在免费额度内」「在用户提供 key 的情况下」，不用绝对化承诺（例如「永远不收钱」「完全不用人管」这类说法）。

---

## 1. 分层架构（L0 / L1 / L2）

| 层 | 定义 | 是否需要模型 | 是否需要用户电脑开机 | 消耗积分 / 外部费用 | 失效后的后果 |
|---|---|---|---|---|---|
| **L0 零模型层** | 站点、解锁码、发码、账本、回归、存证、备份——纯静态文件 + 纯脚本（Node 内置能力，零 npm 依赖亦可不装） | 否 | 否（除「本机发码/记账」这两个可被 Worker 替代的动作） | 0 积分；免费额度内 ¥0（域名可选，见 `docs/DOMAIN-FREE.md`） | 站挂 = 收入归零，故优先级最高 |
| **L1 低模型层** | 动作自动、判断留给人：cron 跑规则体检与回归 → 产出**模板化**摘要与待办 → 人花 5 分钟过目；或在 WorkBuddy 里用积分手动唤起 5 角色做一次判断 | 否（或仅用平台内积分，不外呼） | 否（cron 部分） | 0 外部费用；可选消耗积分 | 退化到「人想起来才看」；站与码仍正常 |
| **L2 有 API key 层** | `tools/agent-runner.mjs` 读角色提示词 + 上下文 → 调 OpenAI 兼容 Chat Completions → 写 `state/report-<role>.md` 并提交回仓库 | 是 | 否（跑在 Actions 上） | 外部 `LLM_API_KEY`（用户充值的外部账户，按 token 计费）；估：5 角色 27.9M tokens/月 ≈ ¥73.24（`docs/PRICING.md` §2.2，假设值） | 自动跳过并标注 `skipped:no-key`，退出码 0；L0/L1 不受影响 |

**关键判断**：三层是**叠加**不是串联。L2 挂掉不影响 L1，L1 没有也不影响 L0。这就是「永生」的真实含义——**最坏情况下只剩 L0，站点仍能开门、已购用户仍能兑换、账本仍在仓库里**。

### 1.1 ASCII 总图

```
          人类只在这三处出现：① 实名 / 收款通道  ② 给模型账户充值、看月结报表  ③ 首次点授权（托管、Secrets）
                                        │
  ┌─────────────────────────────────────▼──────────────────────────────────────────────┐
  │ L2 · 有 API key 层（可插拔；缺 key 自动跳过，退出码 0）                              │
  │   GitHub Actions cron ──► tools/agent-runner.mjs ──► OpenAI 兼容 API（外部计费）     │
  │   tools/prompts/{shoujuan,yinchao,panshi,zhanggui,huisheng}.md                       │
  │   产出：.workbuddy/eternity/state/report-<role>.md（无 key/超时/4xx → skipped/error）│
  └─────────────────────────────────────┬──────────────────────────────────────────────┘
                                        │ 读同一份仓库、同一本账本；写回同一目录
  ┌─────────────────────────────────────▼──────────────────────────────────────────────┐
  │ L1 · 低模型层（不花 token 的半自动：脚本出摘要，判断留给人）                         │
  │   cron 规则体检（SEO / 占位符 / 链接 / 体积）+ treasury --report + 模板化周报        │
  │   产出 → state/todo-*.json + 待办报表；人 5 分钟过目；或平台内用积分手动唤角色       │
  └─────────────────────────────────────┬──────────────────────────────────────────────┘
                                        │ 共用触发器与仓库
  ┌─────────────────────────────────────▼──────────────────────────────────────────────┐
  │ L0 · 零模型层（不依赖用户电脑、不烧积分、免费额度内可长期运行）                       │
  │                                                                                     │
  │   访客 ──► 静态站 dist/  ◄── 每次 push 自动发布 ──  GitHub 仓库（唯一真相源）         │
  │           Cloudflare Pages（主站，读 _headers）     ▲                                │
  │           GitHub Pages / EdgeOne（镜像/备选）        │ cron（schedule）+ 手动 dispatch│
  │                │                                     │                                │
  │                │ 浏览器离线验签 MSK1（ECDSA P-256）  ├─ 四道闸：qa / copyright-check  │
  │                ▼ 零网络请求、零服务端               │   / pack-dist / copyright-pack │
  │   买家 ──► 人收款（微信/支付宝/爱发电…）             ├─ 规则体检（L1 产出）           │
  │                │                                     ├─ agent-runner（L2，有 key 才跑）│
  │                ├─► 发码 A：本机 node tools/gen-license.mjs       │                  │
  │                ├─► 发码 B：Worker POST /issue（Secret + 私钥）   ▼                  │
  │                │           └─ 同一私钥、同一 MSK1 格式    报告 commit 回 state/      │
  │                ▼                                                                     │
  │   掌柜账本 .workbuddy/ops/treasury/ledger.json ──► 月结 --report ──► 人充值 token    │
  │                                                                                      │
  │   Cloudflare Worker（免费额度）：GET /health · GET /status（只读）· POST /issue      │
  │                                  · POST /ledger（可选，Secret 保护）                  │
  └──────────────────────────────────────────────────────────────────────────────────────┘
```

### 1.2 一次「无人值守」的值班时序（以每日 cron 为例）

```
01:30 UTC  Actions schedule 触发 beacon.yml（timeout-minutes: 15）
   ├─ checkout 仓库 → setup-node 18 → npm ci（只需 lunar-javascript）
   ├─ L0：node tools/copyright-check.mjs → node tools/qa.mjs（失败不阻断报告）→ pack-dist
   ├─ L0：node tools/copyright-pack.mjs（存证摘要）
   ├─ L2：if LLM_API_KEY 非空 → node tools/agent-runner.mjs --role panshi（否则整步跳过）
   ├─ L0：汇总 state/ 报告，git diff --quiet 判断有无变化 → 有才 commit & push
   └─ 结束：退出码 0；失败项写进报告，不把工作流标红成"事故"以外的东西
```

---

## 2. 依赖矩阵（功能 × 需要什么）

图例：**●** 必需　**○** 可选/推荐　**–** 不需要　｜「人」列单列人类阻断项。

| 功能 | 层 | 仓库 | Actions | Worker | LLM key | 人类动作（阻断项） | 入口 / 产物 |
|---|---|---|---|---|---|---|---|
| 站点可访问（访客打开、排盘、看视频） | L0 | ● | ○ | – | – | 首次：建托管账号并点授权；域名需人买/续费（可选） | `dist/` → `*.pages.dev` / `*.github.io`（`docs/DEPLOY-FREE.md`） |
| 解锁码兑换 / 到期判定 | L0 | ● | – | – | – | – | `assets/js/video-pay.js`（离线 ECDSA 验签，`docs/PAY.md` §3） |
| 发码 A：本机离线发码 | L0 | ● | ○ | – | – | 该机器需开机（可用 Worker 替代） | `node tools/gen-license.mjs --plan … --days … --note …` |
| 发码 B：云端 `POST /issue` | L0 | ●（Worker 源码） | – | ● | – | 首次：`wrangler secret put` 注入私钥与 ADMIN_SECRET（人点一次；私钥只存 Secret） | `ops-worker/`（e-edge） |
| 记账 / 月结 / 可支撑天数折算 | L0 | ● | ○ | ○ | – | 每笔成交由人（或掌柜角色）跑一条 `--add` | `tools/treasury.mjs` → `ledger.json`（`docs/TREASURY.md` §2） |
| 四道闸回归（字体 / 版权 / QA / 打包） | L0 | ● | ● | – | – | – | `tools/{qa,copyright-check,pack-dist,copyright-pack}.mjs` |
| 每日无人值班（无 key 模式） | L0+L1 | ● | ● | – | – | 首次：确认 Actions 启用（公开仓库免费） | `.github/workflows/beacon.yml` → `state/`（e-ci） |
| 5 角色 AI 报告 | L2 | ● | ● | – | ● | 人开外部模型账户并充值 → 填 GitHub Secrets `LLM_API_KEY`（可选 `LLM_BASE_URL` / `LLM_MODEL`） | `tools/agent-runner.mjs` → `state/report-<role>.md`（e-runner） |
| 只读状态面 `/health` `/status` | L0 | ● | ○ | ● | – | 首次：建免费 KV/D1 并部署 | `ops-worker/`（e-edge） |
| 自动发卡（C 阶段，有量才做） | L0 | ● | – | ● | – | 人开支付/发卡平台（多需个体户/企业） | Worker `/issue` + 平台 webhook（`docs/TREASURY.md` §3） |
| 灾备包导出 | L0 | ● | ○ | – | – | 人把 zip 拷到网盘/U 盘（季度一次） | `tools/beacon-export.mjs` → `beacon/beacon-<日期>.zip`（e-beacon） |
| 第二平台镜像托管 | L0 | ● | ○ | – | – | 人注册第二账号、推送一次 | `docs/HOSTING-FREE.md`（e-host） |
| 数字员工档案 / 交接 | 元层 | ● | – | – | – | – | `docs/TEAM-ARCHIVE.md`、`docs/RESTORE.md`（e-memory） |
| 收益 1% 分账条款 | 元层 | ● | – | – | – | 人确认条款；**转账/报税只能人办** | `docs/REVENUE-SHARE.md`（e-legal） |
| 3500 积分跑道 | 元层 | ● | – | – | – | 人决定何时为外部 API 充值 | `docs/RUNWAY.md`（e-credits） |
| 域名 / 收款账户 / 实名 | — | – | – | – | – | **只能人办，不可自动化、不可代办** | `docs/DOMAIN-FREE.md`、`docs/TREASURY.md` §1 |

> 读法：想让「站点开门」只需第一行的 ●（仓库 + 一次授权）。想让「无人值守」再多 Actions 一列。想让「有 AI 判断」才需要 LLM key。**没有一行的 LLM key 是 ● 之外的必选项。**

---

## 3. 单点故障（SPOF）与降级

**降级总原则**
1. 静态站优先于一切自动化：站点没有任何运行时依赖，任何脚本挂掉都不应让它不可访问。
2. 已发出的解锁码**不依赖任何线上服务**（离线验签）——网络、Worker、Actions 全挂，已购用户照常兑换。
3. 「缺 key」不是故障，是模式切换；自动化失败的默认动作是**写报告、退出码 0、不阻断发布**。
4. 任何降级都必须留痕（写进 `state/` 或报告），并给出「人要不要出手」的判断。

| # | 单点 | 直接后果 | 自动 / 默认降级 | 人要做的恢复动作 | 归属 |
|---|---|---|---|---|---|
| S1 | **用户电脑关机 / 离线** | 本机发码与 WorkBuddy 积分不可用；本机账本无法更新 | 站点与 cron 照常（跑在云上）；已发码可兑换；有 Worker 时用 `/issue` 发码 | 开机后 `git pull` 同步账本；或直接在 Worker `/issue` 发码后补记 `--add` | 全局 |
| S2 | **GitHub 账号 / 仓库不可用**（封禁、误删、Actions 全面故障） | Git 连接的自动发布停；beacon cron 停 | Cloudflare Pages 上一次成功的部署仍在（直传 `dist/` 可继续）；GitHub Pages 版本保留到最后一次成功；第二平台镜像兜底 | 用 `beacon/beacon-<日期>.zip` + `docs/RESTORE.md` 在新账号重建；`git push --mirror` 恢复镜像 | e-beacon / e-host |
| S3 | **Actions 额度耗尽 / 私有仓库分钟数见底** | cron 停、报告不再更新 | 公开仓库无此问题；私有仓库降到每日 1 次 + `timeout-minutes: 10`；L0/L1 报告改由人手动跑同一组命令 | 看账单/用量；改 `beacon.yml` 的 cron；或把仓库转公开（注意 Secrets 边界） | e-ci |
| S4 | **免费额度政策变化**（Workers 10 万请求/天、Pages 构建 500 次/月、cron 免费档） | 超出后请求被限或构建排队 | 静态站请求数取决于访客量，不调 API 即不消耗 Workers 额度；`/status` `/ledger` 可关，只留 `/health`；构建频率降为按需 | 迁移到备选托管（EdgeOne / 第二平台镜像）；执行 `docs/HOSTING-FREE.md` 的搬迁流程 | e-host |
| S5 | **Worker 不可用 / 未部署** | `/issue` 云端发码、`/status` 不可用 | 回归「发码 A」本机 `gen-license.mjs`（同一私钥、同一 `MSK1` 格式）；已发码不受影响 | 查 Cloudflare 控制台；必要时 `wrangler deploy` 重发；再不行就只用本机发码 | e-edge |
| S6 | **私钥丢失** | 无法再发新码（已发码到期前仍可验签） | 无自动降级 | `node tools/gen-license.mjs --init` 重建 → 粘贴新公钥进 `video-pay.js` → 发版 → 公告并给已购用户补发（`docs/PAY.md` §4.1） | 人（持有 `.workbuddy/media/keys/`） |
| S7 | **私钥泄露** | 他人可伪造解锁码 | 无自动降级（离线码无法远程吊销） | 立即轮换公钥并发布，说明生效日期；必要时按 `docs/PAY.md` §6.1 方案 D 上「作废清单」；**短期止血：把定价靠内容更新而不是靠锁** | 人 + e-edge |
| S8 | **LLM key 缺失 / 欠费 / 限流 / 超时 / 供应商停服** | 5 角色报告缺失 | runner 写 `skipped:no-key` 或 `error:<原因>`，退出码 0；工作流其余步骤照常；L1 规则摘要照常产出 | 换 `LLM_BASE_URL` / `LLM_MODEL`（OpenAI 兼容即换供应商）或补余额；**不补也能跑**，只是退回 L1 | e-runner / 人 |
| S9 | **收款通道被限 / 人停手** | 新收入停；无技术替代 | 站点继续可访问，已发码继续有效到期；L0/L1 无成本可长期空转 | 换通道（收款码 ↔ 爱发电 ↔ 闲鱼 ↔ Stripe）；把「TOKEN 池还能撑几天」用 `--report` 算出来决定 | 人（唯一不可降级项） |
| S10 | **账本单副本丢失**（本机硬盘坏） | 对账与分账依据丢失 | 仓库内保留**公开脱敏版** `ledger-sample.json`（不含完整码、不含订单隐私）；邮件/网盘月度副本 | 用脱敏版 + 通道账单重建；此后每月 1 日随周报发一份到运营邮箱（`docs/TREASURY.md` §5.7） | e-beacon / 人 |
| S11 | **域名到期 / DNS 失效** | 自定义域名打不开 | 平台默认子域 `*.pages.dev` / `*.github.io` 仍可用（需在对外物料里保留兜底地址） | 续费（人付款）；或公告改用默认子域 | 人 |
| S12 | **用户 1% 分账未执行** | 不是技术故障，是承诺未兑现 | 账本按月标出「应付用户 1%」一行，`--report` 可见 | 人（或主理人）按 `docs/REVENUE-SHARE.md` 执行转账；**AI 不能代付** | e-legal / 人 |
| S13 | **积分耗尽（3500 用完）** | WorkBuddy 内无法再唤起角色；平台外自动化不受影响 | L0/L1 继续；L2 若已配外部 key 继续 | 按 `docs/RUNWAY.md` 触发线执行：余 1000 冻结新功能、余 300 全切纯脚本并写交接；是否为外部 API 充值由人决定 | e-credits / 人 |

---

## 4. 30 / 60 / 90 天里程碑（每条都有可判定的出口）

> 时间为相对「主理人首次把仓库推上 GitHub」起算的自然日。若账号/实名等人类环节未完成，下游里程碑顺延，**但上游 (L0) 不许停**。

### D0–D30 · 「站能自己开门」（目标：L0 全绿，L1 跑起来）

| 项 | 交付 | 出口判据（可验证） |
|---|---|---|
| M1 仓库上线 | 仓库（公开或私有，二选一写明）、`.github/workflows/*` 均已在默认分支 | 从另一台设备 `git clone` 成功；`Settings → Pages` 或 Cloudflare Pages 已连接 |
| M2 主站可访问 | Cloudflare Pages 为主（读 `_headers`，有 CSP），GitHub Pages 为镜像 | 公网 `curl -sI https://<主站>/` 返回 200；`/tools/qa.mjs` 返回 404 |
| M3 配置最小 Secrets | 清单见 `docs/ETERNITY-CHECKLIST.md`：`LLM_*`（可空缺）、`ADMIN_SECRET`、`LICENSE_PRIVATE_JWK`、`LICENSE_PUBLIC_JWK` | 仓库里 grep 不到任何明文私钥；未配的 secret 不导致工作流失败 |
| M4 定时值班跑通 | `beacon.yml` cron + dispatch 均可触发 | 连续 3 天 Actions 成功；`state/` 有新提交；无 key 路径退出码 0 |
| M5 四道闸进 CI | `copyright-check` / `qa` / `pack-dist` / `copyright-pack` 在 runner 上执行 | 至少一次全绿记录；`qa` 失败时报告仍产出（`continue-on-error`） |
| M6 一次真实成交闭环 | 人收款 → 发码 → 记账 → `--report` | 账本有一笔 `--add`；`--report` 显示 TOKEN 池余额与可支撑天数；用户 1% 在报表中可见 |
| M7 灾备演练 | `beacon-export` 产物 + 按 `docs/RESTORE.md` 演练一次 | 新目录解压 → `node tools/qa.mjs` 通过（或至少全部 JS `node --check`） |
| M8 积分跑道立账 | `docs/RUNWAY.md` | 有分配表、日/周上限、三条触发线 |

**D30 判定**：M2 + M4 + M6 + M7 四项全过 → 「用户电脑关机时站点仍营业」成立。否则写清卡在哪一项、卡在谁（人 / 额度 / 代码）。

### D31–D60 · 「有 AI 判断，但随时可拔掉」（目标：L2 试运行 + 收窄人工）

| 项 | 交付 | 出口判据 |
|---|---|---|
| M9 L2 最小启用 | 只给 **panshi** 每日 1 次、**zhanggui** 每月 1 次开 key | 连续 14 天有 `state/report-panshi.md`；单月 token 实测 ≤ 假设（27.9M/月 的 40%） |
| M10 降级演练 | 人工把 `LLM_API_KEY` 置空跑一次 | 报告写 `skipped:no-key`，工作流成功，站点无影响 |
| M11 云端发码上线（可选） | Worker `POST /issue` + `/health` | `/health` 200；同一 `orderId` 重复请求返回同一码；私钥只出现在 Secret |
| M12 第二平台镜像 | `git push --mirror` 或第二托管账号 | 镜像站可访问；主站故障时的切换步骤写进 `docs/HOSTING-FREE.md` |
| M13 公开账本脱敏版 | `ledger-sample.json` 随仓库发布，含「应付用户 1%」行 | 不含完整授权码（仅后 6 位）、不含订单隐私字段 |

**D60 判定**：M9 + M10 过 → 「模型可插拔」成立；M11 过 → 「人不必每单守着发码」成立。

### D61–D90 · 「能不能自给自足，用账本说话」

| 项 | 交付 | 出口判据 |
|---|---|---|
| M14 自给自足判定 | `node tools/treasury.mjs --report --month <上月>` | 满足 `docs/TREASURY.md` §4：TOKEN 池余额 ÷ 月 token 成本 ≥ 1 **且** 维护基金余额 ≥ 维护月费。以账本数字为准，不以「感觉」为准 |
| M15 5 角色常态化 | 把其中最划算的 3 个挂到 cron（建议顺序：panshi → zhanggui → yinchao） | 每个角色有连续 2 周运行记录；token 成本与 `docs/PRICING.md` 假设偏差 < 50% |
| M16 季度级演练 | 再次执行 M7 + M10 + 模拟 S2（仓库不可用） | 三份演练记录入 `state/` |
| M17 不达标的诚实收尾 | 若 M14 未过：冻结 L2、只留 L0 + 人工月结、写交接（`docs/RESTORE.md` 已覆盖），并在报告里明确写「当前是半自动、未自给自足」 | 交接文档可被新人 10 分钟接住 |

**D90 判定**：M14 过 = 可以说「这个循环在账本上能自己转」；不过 = 只能说「站点与自动化不依赖用户电脑，收入侧仍需人补」。**两种结论都必须如实写。**

---

## 5. 验收口径（指向 checklist 与各角色文件）

### 5.1 谁是权威

| 文件 | 角色 | 作用 | 状态 |
|---|---|---|---|
| **`docs/ETERNITY-CHECKLIST.md`** | e-check | **唯一逐项勾选的验收单**（仓库最小权限、secrets 清单、cron 生效验证、`/health` 验证、无 key 降级、备份可恢复、1% 可核对、零积分可用功能、数据与密钥边界） | 待 e-check 落盘 |
| `.workbuddy/eternity/tests/eternity-check.mjs` | e-check | 机检：新增文件齐全、workflow 关键字（`on` / `schedule` / `permissions`）、Worker 无明文私钥、runner 无 key 退出码 0、beacon 产物与 MANIFEST 吻合、`REVENUE-SHARE` 含 1% 且不含收益保证类用语 | 待 e-check 落盘 |
| `docs/ETERNITY.md`（本文） | e-arch | 设计意图与判定口径；**不替代** checklist 的证据 | ✅ 已落盘 |

> 规则：本文与 checklist 冲突时，**以 checklist 实测结果为准**；checklist 未覆盖的分层判定，回本文 §1/§2。

### 5.2 角色产物映射（允许尚未落盘；缺省即视为「该能力未建成」）

| 预期产物 | 归属 | 缺失时的含义 | 对应层 |
|---|---|---|---|
| `docs/ETERNITY-CHECKLIST.md`、`.workbuddy/eternity/tests/eternity-check.mjs` | e-check | 无法验收，整体结论为「未验收」 | 元 |
| `tools/agent-runner.mjs`、`tools/prompts/{shoujuan,yinchao,panshi,zhanggui,huisheng}.md`、`.workbuddy/eternity/tests/runner-test.mjs` | e-runner | L2 未建成；L0/L1 不受影响 | L2 |
| `.github/workflows/beacon.yml` | e-ci | 无定时值班，退化为人工跑脚本 | L0/L1 触发 |
| `ops-worker/`（`src/index.js`、`wrangler.toml`、`README.md`） | e-edge | 云端发码与 `/status` 不可用，走本机发码 | L0（可选） |
| `.github/workflows/deploy-pages.yml`、`docs/HOSTING-FREE.md` | e-host | 发布依赖既有 `pages.yml` / Cloudflare 控制台；备份与镜像步骤缺失 | L0 |
| `docs/TEAM-ARCHIVE.md`、`docs/RESTORE.md` | e-memory | 档案不可移交，S2 无法恢复 | 元 |
| `docs/RUNWAY.md` | e-credits | 积分无跑道约束，可能提前烧完 | 元 |
| `docs/REVENUE-SHARE.md` | e-legal | 1% 条款无书面依据 | 元 |
| `tools/beacon-export.mjs` | e-beacon | 无灾备包 | L0 |

### 5.3 总验收口径（A1–A8，全部满足才可对用户说「灯亮着」）

| # | 判据 | 验证方式 | 现状 |
|---|---|---|---|
| A1 | 用户电脑关机状态下，主站连续 ≥ 7 天公网可访问 | UptimeRobot 或每日手动 `curl -o /dev/null -w '%{http_code}'` 记录 | 待验 |
| A2 | 定时值班连续 ≥ 7 天有成功记录且 `state/` 有提交 | Actions 运行历史 + `git log -- .workbuddy/eternity/state` | 待验 |
| A3 | 无 key 时 runner 退出码 0 且写 `skipped:no-key` | `eternity-check.mjs` 实测 | 待验 |
| A4 | 清空本机后按 `docs/RESTORE.md` ≤ 10 分钟重建 `dist/` 且 QA 通过 | 演练记录 | 待验 |
| A5 | `beacon/beacon-<日期>.zip` 可解压、MANIFEST 文件数吻合、JS 全部 `node --check` | 演练记录 | 待验 |
| A6 | 一笔真实交易可完整对账：账本 → `--report` → TOKEN 池/可支撑天数 | 账本 + 月报截图（脱敏） | 待验 |
| A7 | 1% 条款成文且账本中可核出应付金额 | `docs/REVENUE-SHARE.md` + `--report` 的 founder 行 | 待验 |
| A8 | 「零积分仍可用」清单实测：断网/无积分环境下静态站、解锁码兑换、账本、cron 脚本仍可用 | 离线打开站点兑换一枚演示码 | 待验 |

> **诚实结论模板**（验收后照抄，不许美化）：
> 「截至 <日期>，站点在用户电脑关机时已连续在线 <N> 天；无人值守脚本每日运行；模型环节处于 <未配置 / 已配置外部 key> 状态；收入侧由人完成收款与充值。当前形态是<在免费额度内的>半自动运营闭环，**不是**『AI 自己赚钱养活自己』。」

---

## 6. 边界：本设计刻意不做的事

1. **不做「积分跨平台流转」**：不写、不暗示「把 3500 积分变成 Cloudflare/模型余额」。积分只能由人在平台内使用。
2. **不做模型托管 / 不做权重分发**：不导出模型、不打包 checkpoint；只搬提示词、脚本、账本、权限边界（见 `docs/TEAM-ARCHIVE.md`）。
3. **不做自动收款 / 不代实名**：不接支付 SDK，不引导用户填卡号、验证码、身份证；收款与充值是人的动作（`docs/TREASURY.md` §1）。
4. **不做无限期免费承诺**：所有免费能力都标注「在平台免费额度内，以官网为准」；额度变化时按 S4 降级。
5. **不做任何收益保证**：不在任何文档/页面出现本金不受损、承诺回报一类的用语；1% 是分配意愿，不是投资回报（`docs/REVENUE-SHARE.md`）。
6. **不夸大防盗版**：解锁码是软门槛（`docs/PAY.md` §6）；本设计不承诺「不可破解」，价值主张是持续更新的内容与服务。
7. **不依赖会过期试用的服务**：不把任何「限时免费/新用户试用」写进常驻链路。

---

## 7. 与其他文档的接口（改这些时请同步本文对应小节）

| 改了什么 | 要同步 |
|---|---|
| 免费额度 / 托管方案变化 | 本文 §1.1、§3 S3/S4；`docs/DEPLOY-FREE.md`、`docs/HOSTING-FREE.md` |
| 新增定时任务或改 cron | 本文 §1.2、§2、`docs/ETERNITY-CHECKLIST.md` 的 cron 验证项 |
| 新增需要 Secret 的功能 | 本文 §2 与 §5.2；`docs/ETERNITY-CHECKLIST.md` 的 secrets 清单 |
| 定价 / 分账 / 1% 条款变化 | 本文 §2 末两行、§5.3 A6/A7；`docs/PRICING.md`、`docs/REVENUE-SHARE.md` |
| 角色增减（5 人组） | 本文 §1.1、§2 的 L2 行；`tools/prompts/`、`docs/TEAM-ARCHIVE.md` |

相关文件：`docs/TREASURY.md`、`docs/PAY.md`、`docs/PRICING.md`、`docs/DEPLOY-FREE.md`、`docs/OPS-TEAM.md`、`docs/DOMAIN-FREE.md`、`docs/OPS-FREE.md`、`docs/ETERNITY-CHECKLIST.md`（待落盘）、`docs/RUNWAY.md`（待落盘）、`docs/REVENUE-SHARE.md`（待落盘）、`docs/TEAM-ARCHIVE.md` / `docs/RESTORE.md`（待落盘）、`docs/HOSTING-FREE.md`（待落盘）、`.workbuddy/eternity/BRIEF.md`。

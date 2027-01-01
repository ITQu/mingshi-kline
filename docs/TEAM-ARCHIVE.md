# 命势 K-LINE · 数字员工档案（TEAM ARCHIVE）

> 更新：2027-01-01　｜　性质：团队交接档案 + 角色名册（不是法律文件，不构成任何收益承诺）
> 适用：任何一位接手这个项目的人（或另一个 AI 会话）。读完本文件，你就知道「我们是谁、记在哪里、怎么再叫醒」。

---

## 0. 先把最重要的一句话说清楚

- **不能上传的是模型权重**：这个团队的「脑子」来自 WorkBuddy 平台与外部 LLM 服务，权重不在我们手里，**从未也不可能被导出、上传或塞进仓库**。
- **能上传、能带走的是这三样**：**提示词（角色设定）+ 流程（脚本、工作流、检查单）+ 记忆（文档、报告、账本、存证）**。它们已经以纯文本形式放在本仓库的 `docs/`、`tools/`、`.github/workflows/`、`ops-worker/` 与 `.workbuddy/` 里；`tools/beacon-export.mjs` 会把它们打成一个 `beacon/beacon-<日期>.zip` 包（见 `docs/RESTORE.md` §3）。
- **任何「永生」的准确含义**：把上面这份**可移植档案**放到**外部免费云**（GitHub Actions cron / Cloudflare Pages & Workers 免费额度内）上，**持续跑不需要模型的脚本**（静态站发布、回归测试、发码验签、记账、监控、存证），并**在用户自备 `LLM_API_KEY` 时可选地**调用一次 LLM 让角色写报告；**没有 key 就不调用，脚本照跑**。
- 这份档案**不是活的**：没有触发器、没有算力、没有 API 余额，它就只是文档。工作目录里的 `.workbuddy/` 默认被 `.gitignore` 忽略，**不会**随仓库自动上云，必须靠 beacon 导出包或私有备份带走（见 §4）。
- 三条底线（全员遵守，见 `.workbuddy/eternity/BRIEF.md` §0）：① 模型权重不能上传，能上传的是提示词+流程+记忆；② 平台积分不是钱、不能转到 GitHub / Cloudflare / 模型 API，也不能在本机断电后继续燃烧；③ 开收款账户、实名认证、付费、签协议、交税只能由**人**做。

---

## 1. 运营组（5 人 · 常驻）

> 手册：`docs/OPS-TEAM.md`（§1–§3 三人组，§7 掌柜/回声/司天）。内部名册：`.workbuddy/ops/roster.md`。提示词：`tools/prompts/<拼音>.md`（e-runner 交付；若该目录尚未出现，以 `docs/OPS-TEAM.md` 对应章节为准）。

| 代号 | 使命 | 输入 | 输出 | 红线 | 产物路径 |
|---|---|---|---|---|---|
| **守卷** `shoujuan` | 内容与命理日历：让每句判词、每条口径都站得住、不踩线 | `engine.js` 判词/阈值改动；用户文案纠错；法规与平台规则变化；文案抽查 | 文案与判词修订、节气/大运日历素材、口径与禁语报告、月报 | 不新增古籍原文引用（除确认公有领域并注明出处）；不写「大师/开光/化解/改运」；不把「校准完成度」写成「准确率」；健康情绪类保留求助提示 | `tools/prompts/shoujuan.md`；`.workbuddy/ops/content/YYYY-MM.md`；`.workbuddy/ops/reports/YYYY-MM-DD-守卷.md`；手册 `docs/OPS-TEAM.md` §1 |
| **引潮** `yinchao` | 流量 · SEO · 广告：让该来的人找到站，让广告位干净地赚钱 | `robots.txt`/`sitemap.xml`/canonical/OG 自检结果；统计周报（访问/来源/分享）；广告位配置 `window.MINGSHI_ADS` | SEO 体检结论、流量周报/月报、内容排期、赞助位媒体包与外联素材 | 不买量刷量；不弹窗/自动跳转/遮罩广告；不接荐股、配资、虚拟币、医疗夸大、贷款类广告；广告位保留「广告」标识；未同意不加载第三方脚本；不把出生信息/经历文本发给统计或广告 | `tools/prompts/yinchao.md`；`.workbuddy/ops/reports/YYYY-MM-DD-引潮.md`；`docs/ADS.md`、`docs/OPS-FREE.md`（阅读） |
| **磐石** `panshi` | 监控 · 回归 · 发布：不让站挂、不让改动弄坏好东西、出事能回滚 | 四道闸输出（字体检查 / `copyright-check` / `qa` / `pack-dist`）；发布事件；可用性探测；许可与依赖清单 | 周回归结果、发布/回滚记录、周报月报、备份与存证摘要、叫停与回滚决定 | 不跳过四道闸发布；不把 `.workbuddy/`、`tools/`、`docs/`、`copyright/`、`node_modules/` 打进 `dist/`；前端不硬编码任何密钥；不删除 `LICENSE` / `THIRD-PARTY-NOTICES.md` / 字体与 lunar 许可 | `tools/prompts/panshi.md`；`.workbuddy/ops/releases.md`；`.workbuddy/ops/reports/`；`.workbuddy/eternity/state/report-panshi.md`（runner 产出）；`docs/DEPLOY-FREE.md` |
| **掌柜** `zhanggui` | 商业化 · 支付 · 对账 · TOKEN 预算：每笔收入都进账本，按比例变成下月的 TOKEN 与维护费 | 每笔到账（渠道+订单号+金额）；退款；实际充值记录；`tools/treasury.mjs` 分账比例 | 账本记录、发码、月结报告（收入/通道费/TOKEN 池/维护基金/风险准备）、可支撑周数 | 不碰用户支付信息（不存卡号、手机号）；账本只记时间/套餐/金额/渠道/订单备注/授权码后 6 位；退款记负数并同步作废授权码；不承诺保本保收益 | `tools/prompts/zhanggui.md`；`.workbuddy/ops/treasury/ledger.json`；月结报告 `.workbuddy/ops/reports/`；`docs/TREASURY.md`、`docs/PAY.md` |
| **回声** `huisheng` | 用户反馈 · 社区 · 客服：把评论与来信变成可执行的改进项 | 联系邮箱来信；抖音/小红书评论与私信（后台导出或手工汇总） | 反馈周报/月报、Top 5 问题与原话（脱敏）、分流单（Bug→磐石 / 口径→守卷 / 付费→掌柜）、FAQ 或选题建议 | 不复述不公开用户私人经历；出生信息与经历文本不入账本、不进视频素材；情绪求助优先回复支持性信息与专业求助渠道，不引导消费、不承诺疗效 | `tools/prompts/huisheng.md`；`.workbuddy/ops/reports/YYYY-MM-DD-回声.md`；`docs/OPS-TEAM.md` §7.2 |
| **司天** `sitian` | 观测员 · 古天文与天象观测：每日观测天体运转、星辰变化、节气交接，为排盘引擎做天文对表与微调建议 | `node tools/obs-daily.mjs --write --json` 输出（节气时刻、均时差、月相、日躔、五星顺逆、干支）；`lunar-javascript` 节气表 | `.workbuddy/obs/YYYY-MM-DD.json`、`.workbuddy/obs/log.jsonl`、对表建议（仅建议，交主理人评审） | 不自动改引擎权重/阈值/口径/产品代码；二十八宿、五星、值日神煞、七十二候只作文化注记，不进入推演、不作吉凶/涨跌断言；观测属天文计算与公开节气表，不宣称实时望远镜观测 | `tools/prompts/sitian.md`；`tools/obs-daily.mjs`；`docs/OBSERVER.md`；`.workbuddy/obs/` |

**运营组共同红线**：口径只写「校准完成度」「偏喜 / 偏忌」；不写「最准 / 百分百 / 必涨 / 稳赚 / 改运 / 保证 / 改命」；不承诺预测；不采集不外传用户经历文本。任何人改了线上文件都要过四道闸（见 `docs/RESTORE.md` §1）。

---

## 2. 媒体部（10 人 · 竖屏短视频）

> 共同约定与模块契约：`.workbuddy/media/BRIEF.md`。铁律：不引第三方库/字体/图片/音乐/远端 API；配乐程序化合成、画面 Canvas 自绘；历史人物只写史实并附「史实为骨、演绎为形」来源说明；古人视频只讲已发生的史实，不替用户算命。部门已解散，产物留在仓库成为可复用资产。

| 代号 | 使命 | 输入 | 输出 | 红线 | 产物路径 |
|---|---|---|---|---|---|
| `m-lead` | 总编：分镜与验收标准 | BRIEF 模块契约、Story 模型 | `docs/VIDEO-SPEC.md`；3 条示范分镜（李白 / 用户示例 / 自定义） | 不降低契约（时长 24–34 秒、hook 开头 brand 结尾、`build` 纯函数）；不承诺「爆款」 | `docs/VIDEO-SPEC.md`、`.workbuddy/media/storyboards.md`、报告 `.workbuddy/media/m-lead.md` |
| `m-figures` | 古人素材库 | 通行史实（生卒、事件、年份） | `window.MingshiFigures`：10 位古人 Story（李白、苏轼、杜甫、李清照、辛弃疾、岳飞、王阳明、武则天、朱元璋、张居正） | 不编造生卒；score 是「人生势能」艺术化评分、不称命理；文案原创不抄百科/网文段落 | `assets/data/figures.js`、`.workbuddy/media/m-figures.md` |
| `m-script` | 脚本/字幕生成 | Story、分镜规范 | `window.MingshiVideoScript.build(story, opts)`：hook/dawn/chart/node×3–5/turn/outro/brand，`dur` 之和 = `total` | 纯函数；文案 ≤22 字金句；不写预测/收益话术 | `assets/js/video-script.js`、`.workbuddy/media/m-script.md` |
| `m-render` | 核心画面渲染 | script、Story、主题/水印/reduced 选项 | `window.MingshiVideoRenderer.create(canvas,…)`：`drawAt(t)` 纯函数式逐帧绘制，单帧 < 8ms | 全部 Canvas 自绘、零图片素材；只用本地字体族；水印由入参控制；不污染全局（除 `window.Mingshi*`） | `assets/js/video-renderer.js`、`.workbuddy/media/m-render.md` |
| `m-audio` | 程序化配乐 | 风格 `war`/`poem`/`silk`，时长 24–34 秒 | `window.MingshiVideoMusic.create(style)`：WebAudio 合成，接 `MediaStreamDestination` | 纯合成（振荡器/噪声/包络）；不得使用或模仿可识别的现有歌曲/影视 BGM；峰值 ≤ -3dBFS；无外部音频文件 | `assets/js/video-music.js`、`.workbuddy/media/m-audio.md` |
| `m-export` | 录制导出与系统分享 | renderer、music、duration、fps | `window.MingshiVideoExport`：`supported()`、`record()`、`download()`、`shareFile()` | 只用浏览器原生 `captureStream`/`MediaRecorder`/`navigator.share`；不假称能代发抖音（降级为下载并返回 `method`）；失败给中文原因 | `assets/js/video-export.js`、`.workbuddy/media/m-export.md` |
| `m-pay` | 解锁码与收费面板 | 套餐表、ECDSA P-256 密钥对 | `window.MingshiPay`（`plans/status/quote/redeem/canExport/openPanel`）+ `tools/gen-license.mjs` 发码/验签 + 手册 | 私钥只留本机 `.workbuddy/media/keys/`，绝不进仓库/dist/存证/截图；不接支付、不收集支付信息；验签失败给中文提示不抛异常；免费预览 12 秒带水印 | `assets/js/video-pay.js`、`tools/gen-license.mjs`、`docs/PAY.md`、`.workbuddy/media/m-pay.md` |
| `m-pricing` | 定价与单位经济 | 5 个运营角色的月度 TOKEN 消耗假设、token 单价、维护费、通道费率 | `window.MingshiPricing` + 定价手册：月度成本、单条/月/年/终身价、回本销量、敏感性 | 所有假设标明「假设值，可改」；不做收益承诺、不写保本保收益 | `assets/js/video-pricing.js`、`docs/PRICING.md`、`.workbuddy/media/m-pricing.md` |
| `m-ui` | 弹层 UI 与页面片段 | 上述模块的 `window.Mingshi*` 接口 | `window.MingshiVideoStudio.open/close`、全屏弹层（焦点陷阱/Esc/焦点还原）、懒加载脚本 | 不随首屏加载（除 `video-ui.js`）；CSS 全部 `.mv-` 前缀；单文件 ≤60KB、合计 ≤260KB；缺依赖判空并中文提示 | `assets/js/video-ui.js`、`assets/css/video.css`、`.workbuddy/media/index-snippet.html`、`.workbuddy/media/m-ui.md` |
| `m-dist` | 抖音/社交分发与增长 | 视频文案模板、话题、发布时段、平台能力 | `window.MingshiVideoShare`（文案/话题/二维码/平台能力表/三步引导）+ 20 条系列化选题 | 不假称能直接代发；不刷量；不夸大效果；不碰用户私信里的私人信息 | `assets/js/video-share.js`、`docs/SHARE-GROWTH.md`、`.workbuddy/media/m-dist.md` |

---

## 3. 永生规划部（10 人 · 2027-01-01 12:27 成立）

> 任务书：`.workbuddy/eternity/BRIEF.md`。目标：把运营组 + 媒体部留下的东西搬到**免费云**上持续运行，并做成可导出、可恢复的档案。各人报告见 `.workbuddy/eternity/<代号>.md`；runner 运行结果见 `.workbuddy/eternity/state/report-<role>.md`。

| 代号 | 使命 | 输入 | 输出 | 红线 | 产物路径 |
|---|---|---|---|---|---|
| `e-arch` | 总设计：三层（零模型 / 低模型 / 有 API key）、依赖矩阵、单点故障与降级、30/60/90 天里程碑、验收口径 | 灯塔架构（BRIEF §2）、各角色方案 | `docs/ETERNITY.md`（永生路线图）、报告 | 不写「不需要任何人类」「永久免费」；所有自动/永续写明前置条件；免费额度标注「以官网为准」 | `docs/ETERNITY.md`、`.workbuddy/eternity/e-arch.md` |
| `e-runner` | 无头值班 runner：读角色提示词 → 调 OpenAI 兼容 Chat Completions → 写报告；并写 5 个角色提示词 | `tools/prompts/<role>.md`、env `LLM_BASE_URL`/`LLM_API_KEY`/`LLM_MODEL`、`--role` `--dry-run` `--max-tokens` | `tools/agent-runner.mjs`、`tools/prompts/{shoujuan,yinchao,panshi,zhanggui,huisheng}.md`、runner 自测（mock HTTP，覆盖成功/缺 key/超时/4xx） | 零依赖（Node 内置 fetch）；无 key/网络失败/超时写 `skipped`/`error` 且**退出码 0**、不抛栈；提示词只给只读上下文与输出格式；不发任何外部请求（除配置的 LLM 端点） | `tools/agent-runner.mjs`、`tools/prompts/*.md`、`.workbuddy/eternity/tests/runner-test.mjs`、报告 |
| `e-ci` | GitHub Actions 值班：每日 cron + 手动，跑回归与存证、可选调 panshi、把报告提交回仓库 | 仓库代码、`secrets.LLM_API_KEY`（可选）、`GITHUB_TOKEN` | `.github/workflows/beacon.yml`（cron 01:30 UTC + `workflow_dispatch`，`timeout-minutes: 15`，`permissions: contents: write`） | 不改 `pages.yml`；secrets 只放仓库 Secrets、不写进 YAML；私有仓库分钟数有限要降频并注明；`qa` 用 `continue-on-error` 不阻断报告 | `.github/workflows/beacon.yml`、`.workbuddy/eternity/e-ci.md` |
| `e-edge` | Cloudflare Worker「灯塔后台」：`/health`、`/status`、`/issue`（发 `MSK1.` 码）、可选 `/ledger` | Worker Secrets：`ADMIN_SECRET`、`LICENSE_PRIVATE_JWK`、`LICENSE_PUBLIC_JWK`；KV/D1 绑定 | `ops-worker/`（`src/index.js`、`wrangler.toml`、`README.md`）、部署步骤 | **私钥只存 Worker Secret**，不写进代码/仓库/日志；不引 npm 包（Wrangler 原生 + 余量留给 Worker 内置 API）；`/issue` 必须校验 secret 且按 `orderId` 幂等；公钥必须与 `assets/js/video-pay.js` 内公钥一致 | `ops-worker/src/index.js`、`ops-worker/wrangler.toml`、`ops-worker/README.md`、`.workbuddy/eternity/e-edge.md` |
| `e-host` | 托管与发布：Pages 自动部署工作流 + 免费托管手册 + 第二平台备份 | `tools/pack-dist.mjs`、仓库 push | `.github/workflows/deploy-pages.yml`（push main / 手动：build dist → 上传 Pages artifact → deploy）、`docs/HOSTING-FREE.md` | 不改 `pages.yml`，与 `deploy-pages.yml` 只保留一个生效并在报告写明取舍；`_headers` 只在 Cloudflare 生效；不把仓库根目录当站点上传 | `.github/workflows/deploy-pages.yml`、`docs/HOSTING-FREE.md`、`.workbuddy/eternity/e-host.md` |
| `e-memory` | 数字员工档案：角色名册 + 记忆位置 + 唤醒/交接方式 + 新维护者 10 分钟接管清单 | `docs/OPS-TEAM.md`、`.workbuddy/media/BRIEF.md`、`.workbuddy/eternity/BRIEF.md`、`.workbuddy/ops/roster.md`、`docs/DEPLOY-FREE.md`、`docs/COPYRIGHT.md` §1 | `docs/TEAM-ARCHIVE.md`（本文件）、`docs/RESTORE.md`、报告 | 如实写「模型权重不能上传，只能带走提示词+流程+记忆」；不写「意识上传」；不夸大「永生」，写明前置条件；只写自己名下文件 | `docs/TEAM-ARCHIVE.md`、`docs/RESTORE.md`、`.workbuddy/eternity/e-memory.md` |
| `e-credits` | 3500 积分跑道与燃烧计划：分配、日/周上限、触发线、零积分仍可跑清单 | 剩余积分、各阶段任务优先级、外部 API 最低月成本估算 | `docs/RUNWAY.md`（分配比例、余 2000/1000/300 三级触发线、何时由人决定充值外部 API、零积分清单） | 不写「积分可转到外部/自动充值」；积分≠外部 API 余额；充值与否由用户决定；成本估算标明为估算 | `docs/RUNWAY.md`、`.workbuddy/eternity/e-credits.md` |
| `e-legal` | 收益分配与用户 1% 条款：分账顺序、备忘录模板、风险提示 | 用户意愿（用户只取收益 1%）、`tools/treasury.mjs` 的 `ALLOC` 分账比例 | `docs/REVENUE-SHARE.md`（先扣通道费与退款 → 用户 1% → 余下按 ALLOC；建议增加 `founder: 0.01`；《收益分配备忘录》模板） | 非法律意见；不写保本保收益、不做收益承诺、不募集资金；提示税、未成年人、口头承诺难执行；开账户/签署/交税只能由人 | `docs/REVENUE-SHARE.md`、`.workbuddy/eternity/e-legal.md` |
| `e-beacon` | 灯塔包导出与灾备：把上线+永生所需文件打成可恢复的包 | 仓库源码、docs、tools、workflows、角色档案与提示词、`ledger-sample.json` | `tools/beacon-export.mjs`、`beacon/beacon-<日期>.zip`（含 `MANIFEST.json`：每文件 sha256 + 总量；`RESTORE.txt`：恢复步骤） | **明确排除** `copyright/`、`.workbuddy/media/keys/` 私钥、`node_modules`、`.git`、`license-private.pem`；导出后必须自测恢复（解压到临时目录 → `node --check` 全部 JS 或跑 `qa.mjs`），把产物大小与演练结果写进报告 | `tools/beacon-export.mjs`、`beacon/`（产物，建议不进公开仓库）、`.workbuddy/eternity/e-beacon.md` |
| `e-check` | 永生验收：逐项可勾选的验收清单 + 静态/实测校验脚本 | 所有新增文件、workflows、worker、runner、beacon 产物、`REVENUE-SHARE` | `docs/ETERNITY-CHECKLIST.md`、`.workbuddy/eternity/tests/eternity-check.mjs`（文件存在性、YAML 关键字、worker 无明文私钥、runner 无 key 退出码 0、MANIFEST 文件数吻合、REVENUE-SHARE 含 1% 且无「保本/保收益」） | 不替其他角色改文件，缺项只报 FAIL；不把「未验证」写成「已通过」 | `docs/ETERNITY-CHECKLIST.md`、`.workbuddy/eternity/tests/eternity-check.mjs`、`.workbuddy/eternity/e-check.md` |

**永生规划部共同红线**（`.workbuddy/eternity/BRIEF.md` §0、§1）：不碰他人名下文件，需要改时把补丁写进报告；不运行 `build-fonts.py` / `pack-dist.mjs` / `copyright-pack.mjs`（主理人统一跑）；不改 `.workbuddy/media/` 与产品代码；不夸大——任何「自动/永续」都写明前置条件（账号、secrets、免费额度、需人付款的环节），禁用「不需要任何人类」「永久免费」这类绝对表述。

---

## 4. 怎么唤醒一个角色

**方式 A · 在 WorkBuddy 对话里（人在场，最完整）**

> 说：「**以 <代号> 身份**，先读 `<对应手册>`，按你的红线做 <具体任务>，报告写到 `<产物路径>`。」

- 运营组：把 `<代号>` 换成 守卷 / 引潮 / 磐石 / 掌柜 / 回声 / 司天（或拼音 `shoujuan` 等），手册 `docs/OPS-TEAM.md` 对应章节。
- 媒体部：代号即 `m-lead` … `m-dist`，先读 `.workbuddy/media/BRIEF.md`，只认自己名下的文件。
- 永生规划部：代号即 `e-arch` … `e-check`，先读 `.workbuddy/eternity/BRIEF.md`。
- 这个方式**消耗平台积分**（对话额度），本机断电/积分耗尽就停；它是「人在场时的叫醒」，不是永生本身。

**方式 B · 命令行无头值班（不需要人盯着）**

```bash
node tools/agent-runner.mjs --role panshi            # 角色取 shoujuan|yinchao|panshi|zhanggui|huisheng
node tools/agent-runner.mjs --role panshi --dry-run  # 只组装提示词与上下文，不调模型、不写报告
```

- 文件：`tools/agent-runner.mjs`（e-runner 交付；若在仓库里尚未出现，即该角色未落地，请以 `docs/OPS-TEAM.md` 手工执行同等检查单）。
- 需要环境变量 `LLM_BASE_URL`（OpenAI 兼容端点）、`LLM_API_KEY`、`LLM_MODEL`；**没有 key 时只跑规则脚本，写出 `skipped:no-key` 状态并退出码 0**，不报错、不阻塞 CI。
- 输出落在 `.workbuddy/eternity/state/report-<role>.md`。

**方式 C · 云端定时（人不在场也跑，但只有脚本那一半）**

- GitHub Actions：`.github/workflows/beacon.yml`（cron 每日 01:30 UTC + 手动 `workflow_dispatch`；在仓库 Secrets 里配 `LLM_API_KEY` 才会调 runner，不配则跳过）。手工触发：仓库 Actions 页 → 该 workflow → Run workflow。
- Cloudflare Worker：`ops-worker/`（`/health`、`/status`、`/issue` 发码、可选 `/ledger`），由 Cloudflare 免费额度承载。
- 这两者都**不需要你的电脑开着**，但依赖：有人建了 GitHub 仓库并配好 secrets / Cloudflare 账号与 Worker Secrets / 在免费额度内（以各平台官网为准）。**它们都不会自己挣钱、不会自己付款。**

**方式 D · 纯手工（任何工具都能接手）**

打开对应手册章节 → 跑该章节的命令 → 把结果写到该角色的产物路径。档案带得走，换谁都能照做。

---

## 5. 记忆在哪里

| 位置 | 记的是什么 | 进 git？ | 备注 |
|---|---|---|---|
| `README.md`（项目总览） | 项目是什么、怎么跑、去哪读 | 是（若存在） | 截至 2027-01-01 根目录尚无 README；若没有，从 `docs/OPS-TEAM.md` 起读 |
| `docs/*.md` | 手册与决策：运营、部署、域名、广告、云同步、隐私合规、版权、支付、定价、收益、永生路线图、本档案与恢复手册 | 是 | **公开仓库可见**：只写手册与决策，不写私钥、密钥、未脱敏的经营数据或他人个人信息 |
| `docs/OPS-TEAM.md`、`.workbuddy/ops/roster.md` | 运营 5 人的职责/节奏/红线/入口 | 前者是，后者否 | `.workbuddy/` 整体被 `.gitignore` 忽略 |
| `.workbuddy/ops/reports/` | 周报月报、事件记录（`YYYY-MM-DD-<角色>.md`） | 否 | 需靠 beacon 包或私有备份带走 |
| `.workbuddy/ops/releases.md` / `.workbuddy/ops/content/` | 发布记录与回滚点 / 文案素材 | 否 | 发布记录在首次发布时创建 |
| `.workbuddy/ops/treasury/ledger.json` | 掌柜账本（时间/套餐/金额/渠道/备注/码后 6 位） | 否 | **含经营数据，不公开**；公开版须脱敏后再给 |
| `.workbuddy/eternity/` | 永生规划部报告、`.workbuddy/eternity/state/`（runner 状态与报告） | 否 | CI 只把 `state/` 提交回仓库（若仓库私有，注意其中无敏感内容） |
| `.workbuddy/media/*.md`、`storyboards.md` | 媒体部各人报告与分镜 | 否 | 已解散，留作资产说明 |
| `copyright/04-存证清单.json`、`copyright/00-README.md` | 版权存证摘要（SHA-256 rollup）与登记材料进度 | 否（`copyright/` 被忽略） | **存证清单摘要可外发留证，登记材料里的身份材料不外发** |
| `assets/data/*`、`assets/js/*`、`tools/*` | 产品与流程本身 | 是 | 流程即记忆：脚本与工作流比报告更持久 |
| `.workbuddy/media/keys/license-private.pem` | 发码私钥 | **绝不** | 只在本人机器/密码管理器/离线介质；不进仓库、不进 `dist/`、不进存证、不进 beacon 包、不截图外发 |
| 外部（GitHub Actions 日志/artifact、Cloudflare KV/D1、Worker Secrets） | 云端运行痕迹与线上密钥 | — | 由 e-ci / e-edge 的安装者持有账号；不属于本仓库 |

**带走整份记忆的方式**：`node tools/beacon-export.mjs` → `beacon/beacon-<日期>.zip`（含 docs 全量、tools、workflows、ops-worker、角色档案与提示词、`MANIFEST.json`、`RESTORE.txt`；排除 `copyright/`、私钥、`node_modules`、`.git`）。**私钥单独离线保管**，不进包。

---

## 6. 交接时记住的三句话

1. **档案能带走，算力要另找**：GitHub 仓库 + beacon 包给的是「谁、做什么、怎么做、记在哪」；让它跑起来还需要 GitHub / Cloudflare 账号（免费额度内）与可选的 `LLM_API_KEY`。
2. **钱和责任在人**：收款渠道、实名、付费、税务、签署只能由账号持有人完成；1% 收益分配的意愿见 `docs/REVENUE-SHARE.md`（须签署才生效）。
3. **先读 `docs/RESTORE.md` 再动手**：10 分钟接管清单、必读顺序、灾备恢复与交接检查表都在那里。

# 命势 K-LINE · 接管与恢复手册（RESTORE）

> 更新：2027-01-01　｜　读者：接手的**新维护者**（人）或**新会话**（另一个 AI）
> 先说清楚：**模型权重不能上传，能带走的是提示词 + 流程 + 记忆**（见 `docs/TEAM-ARCHIVE.md` §0）。这份手册教你 10 分钟内让站点重新能跑、能发、能收钱。
> 命令在仓库根目录执行；Windows 用 Git Bash / PowerShell 均可（路径含空格请加引号）。所有免费额度、平台规则**以官网/控制台为准**。

---

## 1. 10 分钟接管清单（新机器 / 新维护者）

前置：装好 **Node ≥ 18**（`node -v` 确认；仓库 `engines` 写的是 ≥18，本机实测 Node 22）、Git、一个现代浏览器。本机若要跑 `qa.mjs` 的全量端到端，还需要本机已装 Chrome/Edge（`playwright-core` 走本机浏览器，不下载内核）。`python` 只有重建字体子集时才需要。

| # | 动作 | 命令 | 期望 | 耗时 |
|---|---|---|---|---|
| 1 | 取代码 | `git clone <仓库地址> mingshi-kline && cd mingshi-kline` | 有 `index.html`、`assets/`、`tools/`、`docs/` | 1 分钟 |
| 2 | 装依赖（仅测试/工具用；站点运行时零 npm 依赖） | `npm ci` | `node_modules/` 出现；`lunar-javascript`、`playwright-core`、`axe-core` 三个包 | 1–2 分钟 |
| 3 | 功能回归（四道闸里的核心一道） | `node tools/qa.mjs` | 全部通过（全绿才可发）；有 FAIL 先看输出定位 | 1–3 分钟 |
| 4 | 版权/侵权自查（27 项） | `node tools/copyright-check.mjs` | 通过、无新增违规 | 10 秒 |
| 5 | 打包上线目录 | `node tools/pack-dist.mjs` | 生成 `dist/`，打印文件清单与体积；缺 `index.html`/`assets/*` 会直接报错 | 10 秒 |
| 6 | 本地预览 | `npm start`（= `node tools/serve.mjs`）→ 打开打印出的本地地址 | 首页能排盘、控制台无报错 | 30 秒 |
| 7 | 部署 | **Cloudflare Pages（推荐）**：push 到 `main` 自动发布，或 `npx wrangler pages deploy dist --project-name=mingshi-kline --branch=main`；**GitHub Pages（备选）**：push 后由 `.github/workflows/pages.yml`（或 e-host 新增的 `deploy-pages.yml`，**只保留一个生效**）发布 | 得到 `https://mingshi-kline.pages.dev` 或 `https://<user>.github.io/<repo>/` | 1–3 分钟 |

**部署后 3 条冒烟**（把 `$S` 换成你的地址）：

```bash
curl -s -o /dev/null -w '%{http_code}\n' $S/                         # 200
curl -s -o /dev/null -w '%{http_code}\n' $S/tools/qa.mjs             # 404（内部文件没上线）
curl -sI $S/ | grep -iE '^(HTTP/|cache-control|content-security-policy)'   # Cloudflare Pages 应有 CSP 与 no-cache；GitHub Pages 无 CSP（已知差异）
```

细节与域名、DNS、HTTPS、备案口径见 `docs/DEPLOY-FREE.md`、`docs/DOMAIN-FREE.md`、`docs/HOSTING-FREE.md`（若该文件已产出）。

> ⚠️ **不要直接部署仓库根目录**：`tools/`、`.workbuddy/`、`docs/`、`node_modules/`、`copyright/` 会变成公开可下载。永远部署 `dist/`。
> ⚠️ 首次上线还要替换 `__SITE_URL__` 占位并提交搜索引擎，清单见 `docs/DEPLOY-FREE.md` §7。
> 改了任何可见文案再重建字体：`python tools/build-fonts.py`（或 `--check` 只检查）。

**接管第一天还应做的两件「云端」事**（不做也不影响站点能打开，但影响「人不在时还能跑」）：

1. GitHub 仓库 → Settings → Secrets and variables → Actions：加 `LLM_API_KEY`（可选；不就跳过 runner，其余脚本照跑）。见 `.github/workflows/beacon.yml` 注释。
2. Cloudflare Worker（`ops-worker/`）：`wrangler secret put ADMIN_SECRET` / `LICENSE_PRIVATE_JWK` / `LICENSE_PUBLIC_JWK`，部署后 `GET /health` 应返回 200。**私钥只存 Secret**，见 §3。

---

## 2. 新维护者必读顺序

按这个顺序读，每份 5–15 分钟，读完就能独立值班：

| 顺序 | 文件 | 为什么要读 | 读完你会知道 |
|---|---|---|---|
| 1 | `README.md` | 项目总览与入口 | 项目是什么、怎么本地跑、去哪找文档。**注**：截至 2027-01-01 根目录尚无 README；若仍没有，直接跳到 2 |
| 2 | `docs/OPS-TEAM.md` | 运营 5 人（守卷 / 引潮 / 磐石 / 掌柜 / 回声）的职责、节奏、红线、四道闸、叫停规则 | 每条线归谁管、改动后必跑的四条命令、什么情况必须回滚 |
| 3 | `docs/ETERNITY.md` | 永生路线图：零模型 / 低模型 / 有 API key 三层、依赖矩阵、降级、30/60/90 天里程碑 | 哪些部分不需要模型就能永远跑、哪些需要 key、单点故障在哪（该文件由 e-arch 交付，若尚未出现先读 `.workbuddy/eternity/BRIEF.md` §2） |
| 4 | `docs/TREASURY.md` | 账本、分账（`ALLOC`）、月结、TOKEN 预算 | 钱怎么记、怎么分账、怎么折算成 token；`tools/treasury.mjs` 怎么用 |
| 5 | `docs/PAY.md` | 解锁码 `MSK1.` 体系、`tools/gen-license.mjs`、私钥位置与保管 | 怎么发码、怎么验签、私钥为什么绝不能离开本机 |
| 6 | `docs/COPYRIGHT.md` | 权利来源、三条登记路径、许可结构、侵权自查与 `copyright/` 材料 | 哪些声明不能删、登记要你本人做什么、存证清单在哪 |
| 7 | `docs/LEGAL.md` | 隐私与合规、占位符替换、免责与敏感内容红线 | 什么能收集什么不能、上线前必须替换哪些占位符 |

**随后按需**：`docs/DEPLOY-FREE.md`（部署/回滚/`_headers`）、`docs/DOMAIN-FREE.md`（域名/SEO 提交）、`docs/ADS.md`、`docs/OPS-FREE.md`（统计/监控/日历）、`docs/PRICING.md`、`docs/SHARE-GROWTH.md`、`docs/VIDEO-SPEC.md`、`docs/TEAM-ARCHIVE.md`（角色名册与记忆位置）、`docs/RUNWAY.md`（积分跑道，若已产出）、`docs/REVENUE-SHARE.md`（1% 分配，若已产出）、`docs/ETERNITY-CHECKLIST.md`（永生验收，若已产出）、`docs/HOSTING-FREE.md`（双托管与备份，若已产出）。

---

## 3. 灾备恢复

### 3.1 三种备份载体，缺一不可

| 载体 | 内容 | 谁保管 | 频率 |
|---|---|---|---|
| **Git 仓库（第一真相源）** | 源码、`assets/`、`tools/`、`docs/`、`.github/workflows/`、`ops-worker/`、`LICENSE` 等；**不含** `.workbuddy/`、`copyright/`、`dist/`、`node_modules/`（见 `.gitignore`） | 维护者的 GitHub（建议同时 mirror 到第二平台或本地 clone） | 每次提交 |
| **灯塔包 `beacon/beacon-<日期>.zip`** | 由 `node tools/beacon-export.mjs` 打出：`dist` 或可重建所需全部源码、`docs` 全量、`tools`、workflows、`ops-worker`、`assets` 源码、`LICENSE`/`THIRD-PARTY-NOTICES.md`、**角色档案与提示词**、`ledger-sample.json`、`MANIFEST.json`（每文件 SHA-256 + 总量）、`RESTORE.txt`。**不含** `copyright/`、私钥、`node_modules`、`.git` | 维护者本人（离线盘 / 网盘 / 私有仓库 Release） | 每次重大变更 + 每月 |
| **私钥与账本（单独保管）** | `license-private.pem`（发码私钥）、`license-public.jwk.json`、真实 `ledger.json` 备份、Cloudflare/GitHub 账号恢复码、`LLM_API_KEY` | **只在人手里**：密码管理器 / 离线 U 盘 / 打印密封。**不进任何包、不进仓库、不进聊天与截图** | 生成时 + 每次更换 |

> 仓库 `.gitignore` 忽略了 `.workbuddy/`、`copyright/`、`dist/`、`node_modules/`。**如果只克隆了仓库，你拿到的是代码和手册，不是全部记忆**——报告、账本、存证要靠灯塔包和私有备份。

### 3.2 从灯塔包恢复（新机器，10 分钟）

```bash
# 1) 解压（Windows PowerShell：Expand-Archive -Path beacon\beacon-YYYY-MM-DD.zip -DestinationPath restore/）
mkdir restore && cd restore && unzip ../beacon/beacon-YYYY-MM-DD.zip

# 2) 校验完整性：MANIFEST.json 里每个文件 sha256 应与磁盘一致、文件数吻合
node -e "const fs=require('fs'),c=require('crypto');const m=JSON.parse(fs.readFileSync('MANIFEST.json','utf8'));const files=m.files||m;let bad=0,n=0;for(const f of files){n++;const p=f.path||f.name;if(!fs.existsSync(p)){console.log('MISSING',p);bad++;continue}const h=c.createHash('sha256').update(fs.readFileSync(p)).digest('hex');if(h!==(f.sha256||f.hash)){console.log('MISMATCH',p);bad++}}console.log('checked',n,'bad',bad);process.exit(bad?1:0)"
# 若 MANIFEST 字段名与上面不同，打开 MANIFEST.json 看一眼再改字段名即可。

# 3) 语法自检（全部 JS 过一遍）
node -e "const fs=require('fs'),cp=require('child_process');let n=0,bad=0;(function w(d){for(const e of fs.readdirSync(d,{withFileTypes:true})){if(['node_modules','.git'].includes(e.name))continue;const p=d+'/'+e.name;if(e.isDirectory())w(p);else if(p.endsWith('.mjs')||p.endsWith('.js')){n++;const r=cp.spawnSync(process.execPath,['--check',p]);if(r.status!==0){bad++;console.log('SYNTAX',p)}}}})('.');console.log('js',n,'bad',bad)"

# 4) 有序恢复：装了依赖就跑回归与打包，否则至少能部署 dist/
npm ci
node tools/qa.mjs
node tools/pack-dist.mjs
```

**恢复后还要单独放回的（不在包里）**：

- 发码私钥与公钥：放到 `.workbuddy/media/keys/license-private.pem`、`license-public.jwk.json`（从你的离线介质恢复）。**没有私钥还能发码**（`node tools/gen-license.mjs --init` 会生成新密钥对），但**新私钥与线上 `video-pay.js` 内公钥、Worker 里的 `LICENSE_PUBLIC_JWK` 必须三者同步更换**，否则老用户手里的码全部失效——先公告再换。
- 账本：把最近一次 `ledger.json` 备份放回 `.workbuddy/ops/treasury/ledger.json`；无备份可从灯塔包里的 `ledger-sample.json` 起步（**它是示例，不是真实账目**）。
- 云端 Secrets：GitHub 仓库 Secrets（`LLM_API_KEY`）与 Cloudflare Worker Secrets（`ADMIN_SECRET`、`LICENSE_PRIVATE_JWK`、`LICENSE_PUBLIC_JWK`）需要在新账号/新环境里**重新录入**；这些从来不在包里。
- 重新指向：若换了 GitHub 仓库或 Cloudflare 项目，更新部署工作流与 `docs/DEPLOY-FREE.md` 里的地址；域名 DNS 改指新托管。

### 3.3 灾难分级与最低动作

| 情况 | 最低动作 |
|---|---|
| 本机坏了，仓库还在 | 按 §1 克隆 → `npm ci` → `qa` → `pack-dist` → 部署；报告与账本从灯塔包/最后一次私有备份补齐 |
| 仓库没了 | 用最近一次 `git clone --mirror` 的镜像或灯塔包重建仓库（`git init` → 放回文件 → push）；灯塔包含 `docs`/`tools`/`workflows`/`ops-worker`，足够重新上线 |
| 托管挂了 | 换另一个免费托管（Cloudflare Pages ↔ GitHub Pages ↔ EdgeOne，见 `docs/DEPLOY-FREE.md`）；纯静态站换平台只改 DNS，不改代码 |
| 私钥泄露 | 视为已泄露：立即 `--init` 换密钥对 → 替换 `video-pay.js` 公钥与 Worker Secret → 重新发布；已发出的码只能作废并公告（离线码无法远程吊销，见 `docs/PAY.md`） |
| GitHub 账号/Cloudflare 账号丢失 | 这是**人的事故**：用账号恢复流程；期间静态站若仍可访问，访客不受影响，但自动发布与 Worker 会停。**这也是为什么灯塔包和私钥要由人单独保管** |
| 「AI 团队不在了」 | 站点与 cron 脚本照跑（若已部署）；需要模型的部分停摆。唤醒新角色见 `docs/TEAM-ARCHIVE.md` §4（人 + 平台对话，或 `tools/agent-runner.mjs` + `LLM_API_KEY`）。**模型权重不在档案里，无法恢复** |

---

## 4. 前任离开后如何继续（交接检查表）

逐项打勾；**没勾完不算交接完毕**。每项都写明「在哪看、怎么算过」。

### A. 账号与权限（只能由人或账号持有人移交）

- [ ] GitHub 仓库：新维护者已加入并推送过一次（或已转让所有者）；确认仓库是 public 还是 private（private 的 Actions 每月分钟数有限，cron 需降频并设 `timeout-minutes`）
- [ ] GitHub 仓库 Secrets：`LLM_API_KEY` 已在新环境配置或明确「不配置」（不配则 runner 跳过，其余照跑）
- [ ] Cloudflare 账号：Pages 项目、Worker `ops-worker`、KV/D1 绑定、Worker Secrets 三项已就位或明确「暂不启用 Worker」
- [ ] 收款渠道（微信/支付宝/爱发电等）：账户在**人**名下，交接方式已书面记录；**AI 不能代持、不能代办实名**
- [ ] 域名注册商账号 / DNS 管理权限；域名的到期日已记入日历（到期不续费 = 站没了）
- [ ] 联系邮箱 `__CONTACT_EMAIL__` 的收件权限已移交；确认站点里占位符已全部替换（`grep -rn "__SITE_URL__\|__OPERATOR__\|__CONTACT_EMAIL__" index.html robots.txt sitemap.xml privacy.html terms.html` 应只剩合法值）

### B. 秘密与不可再生资产

- [ ] 发码私钥 `license-private.pem` 已由**原持有人**以离线方式交给新维护者（不经聊天/邮件明文），旧持有者确认删除多余副本
- [ ] Cloudflare Worker Secrets（`ADMIN_SECRET`、`LICENSE_PRIVATE_JWK`、`LICENSE_PUBLIC_JWK`）新持有人可自行轮换；轮换后与 `video-pay.js` 公钥一致性已验证（用 `node tools/gen-license.mjs --plan month --days 30 --note "交接自测"` 发一码 → 站内兑换成功）
- [ ] `ledger.json` 最新版已交给新维护者（对账：最后一条记录与收款渠道后台最近一笔能对上）
- [ ] 灯塔包：新维护者已自己跑过一次 `node tools/beacon-export.mjs` 并验证解压恢复（§3.2）
- [ ] 旧维护者机器上的 `.workbuddy/`、`copyright/` 已备份后清理或明确保留（不影响站点）

### C. 状态与运行确认（在**没有前任**的情况下自己验证一遍）

- [ ] `node tools/qa.mjs` 全绿、`node tools/pack-dist.mjs` 成功（§1 步骤 3–5）
- [ ] 线上站点首页、`privacy.html`、`terms.html`、`licenses.html` 均 200；`/tools/qa.mjs` 为 404
- [ ] GitHub Actions：`.github/workflows/beacon.yml` 能手动跑通一次（Actions → Run workflow）；`pages.yml` 与 `deploy-pages.yml` **只启用一个**（另一个若存在应停用或删除，写入变更记录）
- [ ] Worker（若启用）：`GET /health` 200、`GET /status` 可读、带正确 `x-admin-secret` 的 `POST /issue` 能出码、同一 `orderId` 重复调用幂等、不带/带错 secret 返回 401/403
- [ ] 无 key 降级：不设 `LLM_API_KEY` 跑 `node tools/agent-runner.mjs --role panshi`，应写出 `skipped:no-key` 且退出码 0（若该文件已交付）
- [ ] 定时任务真在跑：隔一天看 Actions 是否有新的 scheduled run；若仓库 60 天无提交，GitHub 会暂停定时工作流（发一次手动提交即可恢复）
- [ ] `docs/ETERNITY-CHECKLIST.md`（若已交付）由新维护者逐项勾选过一次

### D. 文档与记忆

- [ ] 已读 `docs/TEAM-ARCHIVE.md`（角色名册、怎么唤醒、记忆在哪）
- [ ] 已读 §2 的必读 7 份文档
- [ ] `.workbuddy/ops/releases.md` 最近一次发布与回滚点能找到（没有就从现在开始记）
- [ ] 在 `.workbuddy/ops/reports/` 写一份 `YYYY-MM-DD-交接.md`：谁交给谁、勾了哪些、有哪些未决
- [ ] 明确告知新维护者：**积分是平台额度、不是资产**，不能转出、不能付域名、不能充外部 API；「永续」只指免费额度内跑脚本，且需要账号与（可选）key 持续有效

### E. 伦理与承诺

- [ ] 用户关于收益分配的意愿（只取收益 1%）以 `docs/REVENUE-SHARE.md` 为准，**签署才生效**；未签署前不得对外宣称已生效
- [ ] 新维护者知悉：不得做收益承诺、不得宣称保本保收益、不得把「校准完成度」改成「准确率」、不得把「永生」说成「意识上传」
- [ ] 情绪求助类来信仍按 `docs/OPS-TEAM.md` §7.2 优先分流到专业求助渠道

---

## 5. 常见卡住的地方

| 现象 | 原因 | 处理 |
|---|---|---|
| `qa.mjs` 找不到浏览器 | 本机没有 Chrome/Edge，或路径不同 | 装 Chrome/Edge；或只跑 `node tools/copyright-check.mjs` + `node tools/pack-dist.mjs` 先让站点能发（qa 不绿不算「可发」，只算「能开」） |
| `npm ci` 失败 | 网络/npm 源 | `npm ci --registry=https://registry.npmmirror.com` |
| `pack-dist.mjs` 报缺文件 | 中文文案改动后字体子集未重建，或缺关键资源 | 先 `python tools/build-fonts.py`，再重跑；看报错指名的文件 |
| 字体子集缺字 | 新增中文没进子集 | `python tools/build-fonts.py`（需要 Python + 字体工具，见 `tools/build-fonts.py` 头部说明） |
| 部署后页面是旧版 | 缓存 | Cloudflare：重新部署/Rollback；GitHub Pages：固定 10 分钟缓存；浏览器强制刷新 |
| Actions 不跑了 | 仓库 60 天无提交被暂停定时；或私有仓库分钟数用尽；或 YAML 语法错 | 手动触发一次；降频；在 Actions 页看红色报错 |
| Worker `/issue` 500 | 私钥 JWK 未设或格式错、或与公钥不配对 | `wrangler secret put` 重设；确认 `LICENSE_PUBLIC_JWK` 与 `assets/js/video-pay.js` 内公钥一致 |
| 用户说码无效 | 公钥不匹配 / 过期 / 抄错 | `node tools/gen-license.mjs --verify "<码>"` 本地核对；再查 `video-pay.js` 公钥与 `exp` |

---

## 6. 相关文件

`docs/TEAM-ARCHIVE.md`（角色与记忆）、`docs/DEPLOY-FREE.md`（部署/回滚/`_headers`）、`docs/DOMAIN-FREE.md`、`docs/OPS-TEAM.md`（值班）、`docs/TREASURY.md`、`docs/PAY.md`、`docs/PRICING.md`、`docs/COPYRIGHT.md`、`docs/LEGAL.md`、`docs/ADS.md`、`docs/OPS-FREE.md`、`docs/DB-FREE.md`、`docs/VIDEO-SPEC.md`、`docs/SHARE-GROWTH.md`，以及永生规划部新增的 `docs/ETERNITY.md`、`docs/RUNWAY.md`、`docs/REVENUE-SHARE.md`、`docs/HOSTING-FREE.md`、`docs/ETERNITY-CHECKLIST.md`（后五份以仓库实际产出为准）。工具：`tools/beacon-export.mjs`、`tools/agent-runner.mjs`（由 e-beacon / e-runner 交付，以仓库实际产出为准）。

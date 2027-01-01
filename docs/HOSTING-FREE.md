# 命势 K-LINE · 免费托管、双活灾备与仓库备份手册（e-host）

> 适用版本：2027-01-01。**所有免费额度、功能开关、菜单名都以各平台官网/控制台当时显示为准**——平台随时会改，本文只写「2027-01-01 核对到的口径」和「操作步骤」，不替任何平台做承诺。
> 本文与 [`docs/DEPLOY-FREE.md`](DEPLOY-FREE.md) 的关系：那份是「第一次把站发出去」的首选手册（Cloudflare Pages 为主，GitHub Pages 用 `pages.yml`）。本文补的是**运维视角**：两个 GitHub Pages 工作流怎么取舍、GitHub Pages 的域名/HTTPS 细节、云上「不需要你电脑开机」的验证方法、双托管灾备、`git push --mirror` 异地备份与恢复。
> 读完本文你不会得到「永久免费」「不需要人」这种结论——**站点能 7×24 在线的前提是：代码已经 push 到 GitHub（或已上传到 Cloudflare），构建与托管都在平台云端完成**。详见 §6。

---

## 0. 一句话结论

| 问题 | 结论 |
|---|---|
| 用什么托管 | 主站 **Cloudflare Pages**（免费、读 `_headers`、可自动签证书）；备用 **GitHub Pages**（免费但只对公开仓库开放、不读 `_headers`） |
| GitHub Pages 用哪个工作流 | 仓库里已有 `.github/workflows/pages.yml`（rsync 版）。本次新增 `.github/workflows/deploy-pages.yml`（`pack-dist.mjs` 版）是**备选**。**二者只能启用一个**，默认保留 `pages.yml`（§1） |
| 代码丢了怎么办 | 再推一份到 GitLab / Codeberg（`git push --mirror`，§5）。镜像只是**代码备份**，不是托管承诺 |
| 怎么证明「我电脑关了站还在」 | 手机关 Wi-Fi 用 4G/5G 访问 + 看云端 Actions/Deployments 记录（§6） |

---

## 1. 两个部署工作流：只能启用一个

仓库里会出现两个都能发 GitHub Pages 的工作流：

| | `.github/workflows/pages.yml`（仓库原有，**默认保留**） | `.github/workflows/deploy-pages.yml`（本次新增，**备选**） |
|---|---|---|
| Actions 里显示的名字 | `Deploy to GitHub Pages` | `Deploy dist to GitHub Pages` |
| 触发 | push `main` + 手动 `workflow_dispatch` | 与左**完全相同** |
| 权限 | `contents: read` / `pages: write` / `id-token: write` | 与左相同 |
| 并发组 | `pages`（不取消进行中） | 与左相同 |
| 打包方式 | `rsync --exclude …` 白名单复制到 `_site/`（规则写在 YAML 里） | 跑 `node tools/pack-dist.mjs` 生成 `dist/`（与本地 `npm run dist`、Cloudflare 构建命令同一个脚本） |
| 额外依赖 | 无（不用装 npm 包） | 多一步 `npm ci`（`pack-dist.mjs` 只用 Node 内置模块，这一步**可删**，保留只为与本地环境一致） |
| `_headers` 是否进制品 | 否（rsync 已排除） | 打包脚本会带上，工作流里显式 `rm -f dist/_headers` 剔除 |
| 适合谁 | 想要最轻、不改仓库习惯 | 想让「本地 `dist/` 看到什么 = 线上发什么」，不再维护第二份白名单 |

### 1.1 为什么不能两个都开

两者触发条件相同、上传的都是 GitHub Pages 制品、并发组都叫 `pages`（并发组在整个仓库范围共享）。同时启用时每次 push 会起两个 run：**一个在跑、另一个排队或被取消**，线上最终是哪个版本取决于谁后跑完；日志里还可能出现 `cancelled` / `concurrent deployment in progress` 之类的红叉。结论：**只留一个生效**。

### 1.2 默认建议

- **默认保留 `pages.yml`，停用 `deploy-pages.yml`**：因为 `docs/DEPLOY-FREE.md` §4、`docs/DOMAIN-FREE.md` 都是按 `pages.yml` 写的，`pages.yml` 也不用 `npm ci`、更快、更省分钟数。
- 什么情况下换用 `deploy-pages.yml`：希望 GitHub Pages 与 Cloudflare Pages 用**同一套打包脚本**（这样本地 `dist/`、GitHub Pages、Cloudflare 三处产物一致，少一处会漏文件的地方）。要换就在下面三种停用方式里挑一种，把 `pages.yml` 停掉。

### 1.3 怎么停用其中一个（任选其一，不用改代码也行）

| 方式 | 怎么做 | 说明 |
|---|---|---|
| A. 网页禁用（推荐给非技术操作） | 仓库 **Actions** → 左侧点要停的工作流 → 右上 `…` → **Disable workflow** | 文件还在、Git 历史不动；随时可 **Enable workflow** 恢复。禁用后 push 不会再触发它 |
| B. 删文件 | 删除对应的 `.yml` 并 push | 最干净；想恢复从 Git 历史取回 |
| C. 改后缀或改触发 | 把文件重命名为 `xxx.yml.disabled`；或把 `on:` 改成只有 `workflow_dispatch:` | GitHub Actions 只识别 `.github/workflows/` 下的 `*.yml` 与 `*.yaml`；改名后彻底不加载。只留 `workflow_dispatch` 时变成「只能手动点」 |

> 只想停「push 自动发」而保留手动：用方式 C 的第二种（`on:` 下只留 `workflow_dispatch:`），注意要与另一份工作流的触发方式区分开。

### 1.4 验证「确实只有一个在生效」

```bash
# 1) 本地看：.github/workflows 里有几个部署工作流
ls .github/workflows

# 2) 有 gh CLI 的话：看每个工作流的启用状态（active / disabled）
gh workflow list

# 3) push 一次（或随便触发一次）后，仓库 Actions 页应该只有 1 个新的部署 run
```

Actions 页出现两个同时运行的部署 run，就是两个都还开着（回 §1.3）。

---

## 2. GitHub Pages（免费、公开仓库、可选自定义域名 + HTTPS）

> 额度与规则以 GitHub 官方文档（Docs → Pages → Usage limits / Creating a GitHub Pages site）为准；下面数字为 2027-01-01 核对口径。

### 2.1 步骤 1-2-3

1. **仓库要是 public、默认分支 main**（GitHub Free 账号只有公开仓库能用 Pages）。然后在仓库 **Settings → Pages → Build and deployment → Source** 里选 **GitHub Actions**。
   ⚠️ 不先选它，`actions/configure-pages@v5` 会因为「Pages 站点未启用」直接报错——两个工作流都故意没传 `enablement: true`（用默认 `GITHUB_TOKEN` 自动开启 Pages 需要额外权限，手动点一次更稳）。
2. **把代码推到 `main`**：只启用一个部署工作流（§1），push 后自动触发；以后每次 push 到 `main` 都会重新发布。也可以在 **Actions** 页选对应工作流 → **Run workflow** 手动触发。
3. **看 Actions 页的运行结果**：build（打包 + 上传制品）成功 → deploy 成功 → 页面顶部会显示 `Page URL`。默认地址：
   - 仓库名 `mingshi-kline` → `https://<你的用户名>.github.io/mingshi-kline/`（**带子路径**）
   - 仓库改名成 `<你的用户名>.github.io` → `https://<你的用户名>.github.io/`（根路径）
   - 本站资源全是相对路径（已核对无 `/` 开头的绝对路径），两种地址都能直接用。

启用前请确认（两个工作流都会卡在这里，属于设计如此）：`index.html`、`assets/css/style.css`、`assets/js/app.js` 必须存在；`deploy-pages.yml` 走 `pack-dist.mjs`，该脚本还会强制要求 `licenses.html`、`LICENSE`、`THIRD-PARTY-NOTICES.md` 和三个 OFL 许可文本都在（缺了脚本退出码 1，部署失败＝不发半成品）。

### 2.2 验证

```bash
# 把地址换成你的（项目站带子路径，结尾不要加 /）
G=https://<你的用户名>.github.io/mingshi-kline

curl -sI $G/ | head -5                                   # 期望 HTTP 200，server: GitHub.com，x-github-request-id…
curl -s -o /dev/null -w '%{http_code}\n' $G/assets/css/style.css   # 200：子路径下相对路径正常
curl -s -o /dev/null -w '%{http_code}\n' $G/tools/qa.mjs           # 404：内部文件没上线
curl -s -o /dev/null -w '%{http_code}\n' $G/docs/DEPLOY-FREE.md    # 404
curl -s -o /dev/null -w '%{http_code}\n' $G/_headers               # 404：day 1 两个工作流都剔除了它
curl -sI $G/ | grep -i 'cache-control\|content-security-policy\|x-frame-options'   # 只有 cache-control: max-age=600；无 CSP（正常）
```

浏览器里再确认一次：落地页能打开、F12 Console 无报错、点「开始起盘」能排盘。**没有 CSP / 自定义缓存头是 GitHub Pages 的固有行为**，不是配置错了——`_headers` 只在 Cloudflare Pages（及 Netlify）生效，对照表见 `docs/DEPLOY-FREE.md` §6。

### 2.3 免费额度与限制（2027-01-01 核对，以官网为准）

| 项目 | 口径 |
|---|---|
| 站点体积 | 建议 ≤ 1 GB（Published site size limit） |
| 带宽 | 软限制约 100 GB/月 |
| 构建次数 | 软限制约 10 次/小时（Actions 方式执行的部署同样计入） |
| 仓库可见性 | GitHub Free 账号：**只有 public 仓库**能用 Pages |
| HTTPS | 平台默认域名自动 HTTPS（`*.github.io` 证书）；自定义域名需验证并勾选 **Enforce HTTPS** |
| 商业用途 | GitHub Pages 条款不用于在线商店/SaaS 等商业托管。当前站点无付费功能可以用；**以后加了会员/付费，请把主站留在 Cloudflare Pages，GitHub Pages 只当镜像**（`docs/DEPLOY-FREE.md` §0 已写） |
| Actions 分钟数 | 公开仓库免费（标准 GitHub 托管 runner）；私有仓库按套餐限额（Free 口径 2000 分钟/月）。`deploy-pages.yml` 给两个 job 都设了 `timeout-minutes: 10` |

### 2.4 自定义域名与 HTTPS：`CNAME` 文件 vs Actions 部署（重要差别）

GitHub Pages 有两种发布来源，**自定义域名的配置方式不一样**：

| | Deploy from a branch（从分支发布） | GitHub Actions（本仓库这两个工作流） |
|---|---|---|
| 自定义域名怎么设 | 仓库根目录放 `CNAME` 文件（一行纯域名）+ Settings 里填同一个域 | **在 Settings → Pages → Custom domain 里填**；不依赖仓库里的 `CNAME` 文件 |
| 域名信息存在哪 | 仓库里的 `CNAME` 文件（Git 可追踪） | GitHub 的 Pages 站点设置（不在仓库文件里） |
| 本仓库实际情况 | 不适合：从根目录发布会把 `tools/`、`.workbuddy/`、`node_modules/` 一起公开（`docs/DEPLOY-FREE.md` §1 已说明） | 默认路径：只发打包后的 `dist/`（或 `_site/`） |

需要知道的坑：

- `pack-dist.mjs` 的白名单里**没有 `CNAME`**，`deploy-pages.yml` 不会把 `CNAME` 发上线；`pages.yml` 的 rsync 会把根目录的 `CNAME` 带上。所以**两份工作流对 `CNAME` 文件的处理不一致**——这正是「只用 Actions 部署时，域名请在 Settings 里设」的原因（`docs/DOMAIN-FREE.md` §4 里「`CNAME` 已在制品里」这句话是按分支/rsync 思路写的，用 `deploy-pages.yml` 时不要照抄）。→ 已作为补丁写进 `.workbuddy/eternity/e-host.md` 给主理人。
- 用 Actions 部署时，**别在根目录放 `CNAME` 文件**：GitHub 官方文档把仓库里的 `CNAME` 视为分支发布的机制；Actions 部署的自定义域名以 Settings 为准（具体行为以 GitHub 当期文档为准）。
- 改完 Settings 里的 Custom domain，GitHub 会自动做 DNS 检查并尝试签发 Let's Encrypt 证书；通过后勾选 **Enforce HTTPS**。

DNS 记录（在 Cloudflare DNS 或你的域名商处加；**GitHub Pages 对「自定义域名 + HTTPS」要求 DNS 真的指向它**）：

| 用哪种域名 | 记录 |
|---|---|
| 子域名（推荐，例如 `mingshi.example.com`） | `CNAME` → `<你的用户名>.github.io`（**只写主机名**，不带 `https://`、不带仓库名、不带路径） |
| 裸域 `example.com` | `A` → `185.199.108.153` / `.109.153` / `.110.153` / `.111.153`；如需 IPv6 再加 `AAAA` → `2606:50c0:8000::153`、`8001::153`、`8002::153`、`8003::153`（GitHub 官方文档里的值，如文档更新以文档为准） |
| 域名托管在 Cloudflare | **把代理（橙云）关掉，改成 DNS only**——橙云代理会和 GitHub 的域名验证/证书签发打架（`docs/DOMAIN-FREE.md` 同款提醒） |

验证与排错：

```bash
dig +short mingshi.example.com CNAME         # 期望：<user>.github.io.
curl -sI https://mingshi.example.com/ | head -3   # 期望 200 且是 https
# GitHub 侧：Settings → Pages 显示 "DNS check successful"；勾上 Enforce HTTPS 后再访问一次确认小锁
```
常见等待：DNS 传播几分钟到几小时；证书签发几分钟到几小时；期间可能看到证书警告，属正常。排错项（一直 Pending / 证书签不下 / 502）见 `docs/DOMAIN-FREE.md` 的故障表。

### 2.5 更新、回滚、停用

- 更新：push 到 `main`，或 Actions → Run workflow。GitHub Pages 对所有文件固定 `cache-control: max-age=600`（10 分钟），发布后访客最多等 10 分钟才全部看到新版；**没有** `_headers` 里的长缓存/即时 HTML。
- 回滚：Actions 里对旧的成功 run 点 **Re-run all jobs**（会重新部署那一次的提交）；或本地 `git revert` 后 push。
- 停用：Settings → Pages → Source 改回 `None`（或取消发布），同时按 §1.3 停掉对应工作流。

---

## 3. Cloudflare Pages（免费，主站推荐）

详细步骤（构建命令、逐项验证、CSP 改法、回滚）已在 `docs/DEPLOY-FREE.md` §3，这里只给运维视角的归纳。

### 3.1 三种发布方式（任选其一，别混用）

| 方式 | 怎么做 | 什么时候用 |
|---|---|---|
| Git 集成（推荐） | Cloudflare 控制台 → Workers & Pages → Create → Pages → Connect to Git → 选仓库 → Framework preset `None`、Build command `node tools/pack-dist.mjs`、Build output directory `dist` | 日常：push 到 `main` 自动发布。仓库里已有 `tools/pack-dist.mjs`，构建机有 Node，直接用脚本比贴一长串 `node -e` 好维护（`DEPLOY-FREE.md` 里的 `node -e` 版本效果相同） |
| `wrangler` 本机直传 | `node tools/pack-dist.mjs` → `npx wrangler pages deploy dist --project-name=mingshi-kline --branch=main` | 还没接 Git、或想绕过 Git 构建快速发一版 |
| 控制台拖拽 | 把本机 `dist` 文件夹拖进控制台的 Create deployment | 应急、零命令行 |

> Git 集成与直传**不要混用在同一项目**上（Cloudflare 以最后一次部署为准，两边会互相覆盖）。`pack-dist.mjs` 的输出目录就是 `dist`，本次没有改动该脚本。

### 3.2 免费额度（2027-01-01 核对，以官网为准）

静态请求与带宽不限；构建 500 次/月（同时 1 个）；单站 ≤ 20,000 个文件；单文件 ≤ 25 MiB；每项目自定义域名 100 个；**不需要绑卡**。它是纯静态站，不产生 Workers 请求数；将来若加 Functions/Worker，免费额度另计（Workers 免费口径 10 万请求/天，以官网为准）。

### 3.3 `_headers`：只有 Cloudflare Pages 认

`_headers`（CSP、X-Frame-Options、缓存策略）**只在 Cloudflare Pages / Netlify 生效**；GitHub Pages、EdgeOne、Gitee、本地 `file://` 都不读它（不报错，只是没效果）。完整对照与验证命令见 `docs/DEPLOY-FREE.md` §6。运维含义：

- 想要 CSP/长缓存 → 访客要打到 **Cloudflare Pages** 那个地址上（主站/自定义域名指向它）。
- GitHub Pages 那个地址当镜像用，没有安全头是已知取舍，不是故障。
- 改 `_headers` 后要重新部署（Git push / 重跑直传），再用 `curl -sI` 看真实响应头；CSP 同名头会被逗号拼接（越加越严），只改 `/*` 那一行。

### 3.4 回滚与验证

Deployments → 找到上一个正常版本 → `…` → Rollback（瞬时生效）。验证照 `docs/DEPLOY-FREE.md` §3 A-4 的 curl 清单跑一遍即可。

---

## 4. 同一内容双托管＝灾备（主 + 备，DNS 切流 + 监控）

### 4.1 推荐拓扑

```
                  ┌── 主：Cloudflare Pages  https://mingshi-kline.pages.dev   （读 _headers，有 CSP）
 git push main ──┤
                  └── 备：GitHub Pages      https://<user>.github.io/mingshi-kline/  （无 CSP，纯静态可用）
                          │
   自定义域名（可选）── DNS CNAME ──► 平时指主站；主站不可用时改指备用
```

- 两处都用**同一份代码、同一次 push**自动发布，内容天然一致（`deploy-pages.yml` 还存在时注意 §1）。
- 两个**平台默认地址**（`*.pages.dev` 与 `*.github.io`）永远都可用、都不需要自己管 DNS——这是最简单、零操作的灾备：把两个地址都告诉用户即可。

### 4.2 先让两个地址都真的活着（不回 DNS 的那部分灾备）

1. 主站建好（§3）→ 记下 `*.pages.dev` 地址；备用建好（§2）→ 记下 `*.github.io/...` 地址。
2. 各跑一遍 curl 验证（§2.2、`DEPLOY-FREE.md` §3 A-4）。
3. 内容一致性抽查（两边同一版本时）：

```bash
for u in https://mingshi-kline.pages.dev https://<user>.github.io/mingshi-kline; do
  printf '%s  index=%s  app.js=%s\n' "$u" \
    "$(curl -s $u/ | sha256sum | cut -c1-12)" \
    "$(curl -s $u/assets/js/app.js | sha256sum | cut -c1-12)"
done
# 两个平台的边缘可能对 HTML 做细微改写/压缩差异（gzip 内容一致但空白/顺序通常一致）；若 index 哈希不同先比对大小与关键内容，
# app.js / style.css 这类静态资源哈希应当一致——不一致说明有一边没发成功（去看对应平台的部署记录）
```

### 4.3 DNS 切流手册（自定义域名）

前提：自定义域名挂在 Cloudflare DNS 下（托管步骤见 `docs/DOMAIN-FREE.md` §2）。切流就是把一条 CNAME（或裸域的 A/AAAA）的目标从主站改成备用站，**域名本身不变**，所以访客、搜索引擎、canonical 都不受影响。

| 步骤 | 操作 | 期望 |
|---|---|---|
| 0. 平时 | 域名 CNAME → 主站（Cloudflare Pages 的 `<project>.pages.dev`，橙云可按需） | 访问自定义域名 = 主站，有 CSP |
| 1. 发现主站异常 | 看 §4.4 监控 / 手机实测；确认 `*.pages.dev` 打不开而 `*.github.io` 正常 | 备用源已预热可用 |
| 2. 改记录 | Cloudflare DNS → 那条 CNAME → 目标改成 `<user>.github.io`（值不带 `https://`、不带路径） | 生效时间看 TTL（Cloudflare 免费 TTL 为 Auto，实际约 5 分钟级，以控制台为准） |
| 3. 备用侧启用该域名 | GitHub 仓库 Settings → Pages → Custom domain 填这个域名 → 等 DNS check → Enforce HTTPS | ⚠️ 见下方限制 |
| 4. 验证 | `curl -sI https://<自定义域名>/` 看响应头首行，手机无痕访问 | 200 + 证书正常 + 页面可用 |
| 5. 切回 | DNS 目标改回 `<project>.pages.dev`（Cloudflare Pages 会自动签/续证书，切回通常几分钟） | 恢复正常 |

**必须如实说的两个限制**：

1. **GitHub Pages 侧的自定义域名 + HTTPS 校验证书，要求 DNS 在那一刻指向 GitHub。** 平时 DNS 指着 Cloudflare Pages 时，第 3 步的 DNS check 大概率过不了、证书也签不出来 → 真正切流时，GitHub 侧可能要经历「DNS 生效（几分钟）→ 验证 → 签发证书（几分钟到几小时）」的等待期，这期间域名访问会报证书错误。**想缩短这个窗口**：备用源平时就用 `*.github.io` 地址对外可用（§4.2），切流方案二选一——(a) 接受等待期；(b) 不改域名、直接公告「请用备用地址 `*.github.io`」。
2. **Cloudflare 免费版的 DNS 没有「健康检查自动切流」**：多源负载均衡/健康检查（Cloudflare Load Balancing）是付费附加服务（免费额度以官网为准）。免费 DNS 只能人工改记录，或自己写脚本调 Cloudflare API 改记录（半自动，见 §4.4 可选）。

### 4.4 监控（发现挂了比自动切换更重要）

- **最低成本：每次发布后人工跑一遍 §6 的验证；每周用手机蜂窝网络各访问两个地址一次。**
- **有 GitHub Actions 的话**（另一条定时工作流，例如 e-ci 的 `beacon.yml`，或单独加一条每日 `schedule` 的探活）：用下面的片段，把结果写进报告即可，**不要指望脚本替你做决定**：

```bash
# 探活片段（可粘进任意 workflow 的 bash 步骤；只读、不需要密钥）
check() { # $1=url  $2=名称
  code=$(curl -sS -m 15 -o /dev/null -w '%{http_code}' -H 'Cache-Control: no-cache' "$1" 2>/dev/null || echo 000)
  echo "$2  $code  $1"
  [ "$code" = "200" ] || echo "::warning::$2 返回 $code"
}
check https://mingshi-kline.pages.dev/                      "主站-pages.dev"
check https://<user>.github.io/mingshi-kline/               "备站-github.io"
check https://<自定义域名>/                                  "入口-域名"
```
  - 探活只打首页即可（不要打 `tools/`、`_headers`：那些本就该 404）。
  - `-m 15` 是超时秒数；`000` 表示连不上/超时/证书错误。大陆网络与 GitHub 线路偶发抖动（`DEPLOY-FREE.md` §5.1），**单次失败不要立刻切流**，连续两次不同时间点失败再处理。
- **外部免费监控服务**（控制台点点就能加 URL 定时拨测，还能发邮件/推送告警；各家免费额度与是否要绑卡以官网为准）：适合「人不在线也能收到告警」。本仓库不依赖任何一家的免费额度。
- **可选半自动切流**（进阶，需要人设置）：在 Cloudflare 建一个只允许 `DNS:Edit` 的 API Token 存进 GitHub Secrets → 定时任务探测到主站连续失败 → 调 Cloudflare API 把 CNAME 改成 `<user>.github.io` → 同时提交一条 `state/incident-*.md` 报告。**风险**：脚本误判会把流量切到没有 CSP 的备用站，且切回仍需人工。没有把握就先只做「告警 + 人工切」。

### 4.5 这套灾备「不能」做什么（诚实清单）

- 不能防**平台账号被封/欠费/要求实名**——那属于账号层面，两个平台同时出事就得靠 §5 的代码镜像重新起站（数据在仓库里，站是纯静态，任何静态托管都能 15 分钟内重建，流程见 `docs/DEPLOY-FREE.md` §2 + §3）。
- 不能给 GitHub Pages 那个地址加上 CSP（平台不读 `_headers`）。
- 不能保证大陆访问速度（两者都是海外节点，`DEPLOY-FREE.md` §5）。
- 不能替人做「要不要买域名/备案」的决定（见 `docs/DOMAIN-FREE.md` §5）。

---

## 5. 备份：把仓库镜像到 GitLab / Codeberg（`git push --mirror`）

**为什么**：唯一真相源在 GitHub 一个账号下。账号出问题（被封、二次验证丢失、误删仓库）时，异地镜像就是「企业档案」的另一份。**为什么不是「托管备份」**：镜像只保证代码在；GitLab Pages / Codeberg Pages 能否直接用来托管、免费额度与条款如何，**以各平台官网为准**（GitLab Pages 免费计划通常面向公开项目、需走 CI 发布；Codeberg 的 Pages 面向开源/非商业用途），不要把它当作第三条生产链路，直到你真在那跑通一次。

### 5.1 首次：初始化并把仓库推到 GitHub（当前工作目录还不是 git 仓库）

> 2027-01-01 核对：工作目录里没有 `.git`。以下由**人**或主理人在仓库根目录执行一次（不在本次自动化范围内）。

```bash
cd <仓库根目录>
git init -b main
git add -A
git commit -m "chore: import mingshi-kline"
git remote add origin https://github.com/<你的用户名>/mingshi-kline.git   # 先在 GitHub 建空仓库（public，不勾 README）
git push -u origin main
```

`.gitignore` 的影响（**必须知道**）：`node_modules/`、`dist/`、`_site/`、`.workbuddy/`、`copyright/` 都被忽略 → 它们**不会**进 GitHub，也不会进任何镜像。

- `dist/`、`_site/` 是产物，不需要备份（任何机器 `node tools/pack-dist.mjs` 可重现）。
- `node_modules/` 由 `npm ci` 重现。
- `copyright/` 含权利证明材料，按 BRIEF 是「公开仓库不该有」的东西，忽略是对的。
- ⚠️ **`.workbuddy/` 被忽略**与「记忆随仓库走」（`docs/TEAM-ARCHIVE.md`、`.workbuddy/eternity/state/*.json` 的设计）存在落差：要让数字员工档案/账本随仓库与镜像走，需要主理人在 `.gitignore` 里为 `.workbuddy/eternity/` 开白名单（例如保留 `.workbuddy/` 忽略、用 `!.workbuddy/` + 再逐层忽略的方式），并**先确认里面没有密钥、隐私、本机路径**。这不是 e-host 名下的文件，已写成补丁建议放进报告。

### 5.2 建镜像并推送

在 GitLab（<https://gitlab.com>）与 Codeberg（<https://codeberg.org>）各注册账号、各建一个**空仓库**（不要勾「加 README / 初始化仓库」，否则远端非空会让 `--mirror` 被拒），然后：

```bash
# 一次性全量（分支 + 标签 + 远端引用，原样复制；会删除镜像上「GitHub 已没有」的引用，适合灾备/迁移）
git remote add gitlab   https://gitlab.com/<你的用户名>/mingshi-kline.git
git remote add codeberg https://codeberg.org/<你的用户名>/mingshi-kline.git
git push --mirror gitlab
git push --mirror codeberg

# 核对：两边分支/tag 的 commit 应与 GitHub 一致
git ls-remote --heads --tags origin   | sort -k2 | sha256sum
git ls-remote --heads --tags gitlab   | sort -k2 | sha256sum
git ls-remote --heads --tags codeberg | sort -k2 | sha256sum
```

> `--mirror` 的语义是「让远端与本地仓库的引用完全一致」，包括**删除**远端多出来的分支。首次推到空仓库最省事；日常若你不想让它删远端东西，用下面的非镜像方式。
> 私有仓库镜像：GitLab/Codeberg 都能建私有仓库，但免费额度和限制以各自官网为准；镜像对「公开仓库」最省事。

### 5.3 日常同步（每次发版或每周一次）

```bash
# 方式 1（逐条）：只推 main 和标签，不删远端任何东西
git push gitlab main && git push gitlab --tags
git push codeberg main && git push codeberg --tags

# 方式 2（推荐发版时）：打一个带日期的 tag，再推镜像，保证灾备点可辨认
git tag -a backup-2027-01-01 -m "release snapshot"
git push origin main --tags
git push --mirror gitlab && git push --mirror codeberg

# 方式 3（省事但要知道后果）：一次 push 同时推两个远端
git remote set-url --add --push origin https://github.com/<用户名>/mingshi-kline.git
git remote set-url --add --push origin https://gitlab.com/<用户名>/mingshi-kline.git
# 之后 git push origin main 会依次推两个地址（任一失败该次 push 返回失败）；fetch 仍只从 GitHub
```

建议节奏：**每次改版/发版 ≥ 1 次镜像**；至少每周一次。镜像本身就是「用户电脑关机后代码仍在至少 3 个地方」的保障。

### 5.4 从镜像恢复（GitHub 没了怎么办）

```bash
# A. 找一台机器，从镜像克隆（裸镜像克隆）
git clone --mirror https://gitlab.com/<用户名>/mingshi-kline.git recovered.git
cd recovered.git
# 身份信息在 .git/config 的 [remote "origin"]，改成新家（例如新建的 GitHub 仓库或直接用平台默认地址发布）
git remote set-url origin https://github.com/<新账号>/mingshi-kline.git
git push --mirror origin
# 然后回到该仓库重新走 docs/DEPLOY-FREE.md（Cloudflare Pages 连 Git，或 GitHub Pages 工作流）

# B. 只想要一份能看能改的工作副本
git clone https://codeberg.org/<用户名>/mingshi-kline.git mingshi-kline-restore
cd mingshi-kline-restore && npm ci && node tools/pack-dist.mjs && ls -A dist
```
恢复后 10 分钟接管清单见 `docs/RESTORE.md`；离线打包（含文档与角色档案的 zip）见 `tools/beacon-export.mjs` 的产物。

### 5.5 备份的校验（别只相信「推过了」）

- `git ls-remote --heads <mirror-url>` 能看到 `refs/heads/main` 且 commit 与 GitHub 一致。
- 在镜像站点页面看一眼最新 commit 时间。
- 真演练一次恢复（§5.4 的 B）：克隆到临时目录 → `npm ci` → `node tools/pack-dist.mjs` 能出 `dist/`。**没演练过的备份不算备份。**

---

## 6.「用户电脑关机也能在线」怎么验证（用手机 4G/5G）

原理先说清：**站点能在线不是因为你的电脑开着**，而是因为 (1) 代码已经 push 到 GitHub（或已用 `wrangler`/控制台传到 Cloudflare）；(2) 打包与发布在平台的云端 runner 上完成（GitHub Actions runner / Cloudflare 构建机）；(3) 访客访问的是平台边缘节点上的静态文件。你电脑关机、退出 WorkBuddy、停掉 `node tools/serve.mjs`，都不影响这三条。反之，**只要还没 push/上传，关掉电脑 = 站点消失**。

### 6.1 验证步骤（照着做，5 分钟）

1. **先确认云端已成功发布**：GitHub 仓库 Actions 里最近一次部署 run 是绿色 ✅（且页面顶部有 Page URL）；Cloudflare 控制台 Deployments 里最新一次是 Success 且有访问地址。
2. **关掉本机一切服务**：停掉 `node tools/serve.mjs`、关闭相关终端；不需要卸载任何东西。
3. **手机切蜂窝网络**：关闭 Wi-Fi（或开飞行模式再关掉飞行模式）→ 确认状态栏是 4G/5G → 用**无痕/隐私浏览**打开主站地址（`https://mingshi-kline.pages.dev`）和备用地址（`https://<user>.github.io/mingshi-kline/`）。
4. **功能抽查**（不需要登录、不依赖本机）：落地页能渲染 → 点「开始起盘」能排盘 → 解锁码输入框能做离线验签（公钥在前端，验签不联网）→ 刷新一次仍然正常。
5. **电脑彻底休眠/关机**（或直接断开它的网络），等 3–5 分钟，手机再刷新一次两个地址 → 仍然 200、能排盘。
6. **换个网络再验一次**（更严格）：请另一台不在你家 Wi-Fi 下的设备/朋友帮点一下；或用**外加拨测**证明不是手机缓存：
   ```bash
   curl -sS -m 15 -o /dev/null -w '%{http_code} %{time_total}s\n' -H 'Cache-Control: no-cache' https://mingshi-kline.pages.dev/
   # 在任意一台联网的机器（或在线 curl 工具 / 监控平台）上跑；期望 200，时间 1s 上下
   ```
   手机浏览器也可以加一个查询串来绕过缓存，如 `https://mingshi-kline.pages.dev/?t=1704100000`。

### 6.2 通过/不通过的判据

| 观察 | 结论 |
|---|---|
| 电脑关机 + 手机 4G 能打开、能排盘 | ✅ 站点在线不依赖你的电脑 |
| 电脑关机后打不开，但 GitHub Actions/Cloudflare 显示部署成功 | 多半是手机网络/地区线路/DNS 问题（换网络重试；大陆访问海外托管有波动属已知，见 `DEPLOY-FREE.md` §5.1） |
| 手机打不开、Actions 最近一次是红的 | 部署失败，线上还是旧版本（或从未发布成功）→ 看 run 日志；`pack-dist.mjs` 缺许可文件会退出码 1 |
| 手机能开，但换设备/无痕后**数据不同** | 正常：排盘记录只存在各浏览器的 `localStorage`，站点是纯静态、无后端账号体系。「网站在线」≠「个人数据跨设备同步」 |

### 6.3 这条验证证明了什么、没证明什么

- 证明了：**静态站 + 已发布的代码，在用户电脑离线时仍可访问**。这是「灯塔」里最基础、也最不依赖模型的一层。
- 没证明：积分/账本/自动值班在关机时仍在跑——那些要看 GitHub Actions `schedule`/Cloudflare Cron 是否已配置并成功（见 `docs/ETERNITY.md`、`docs/ETERNITY-CHECKLIST.md`）；需要模型的部分还需要外部 API key（BRIEF §0 第 2 条）。
- 没证明：永续。账号、免费额度、域名续期、平台条款都仍需要人照看。

---

## 7. FAQ

**Q：两个部署工作流我都想留，会不会只是多跑一次没关系？**
A：不是。它们共享并发组 `pages`、都写同一个 Pages 站点，结果不稳定且会多出 `cancelled` 红灯。按 §1.3 停掉一个（推荐网页 Disable workflow，最不容易误操作）。

**Q：`deploy-pages.yml` 里 `npm ci` 能删吗？**
A：能。`tools/pack-dist.mjs` 只用 `node:fs` / `node:path` / `node:url`。保留它只是为了「和本地 `npm run dist` 环境完全一致」（例如以后脚本里加了第三方依赖不会漏装）。删掉后构建更快、私有仓库分钟数更省。

**Q：为什么 `deploy-pages.yml` 要把 `dist/_headers` 删掉？Cloudflare 那边不是需要它吗？**
A：Cloudflare 需要，所以 `_headers` 留在仓库根目录，`pack-dist.mjs` 也会把它打进 `dist/` 给 Cloudflare 用。但 GitHub Pages 不解析它，留在制品里只会让 `/_headers` 变成可下载的普通文件（内容不是密钥，但没必要公开，`pages.yml` 也剔除了它）。所以只在 GitHub Pages 这条上传路径上删。

**Q：`pack-dist.mjs` 会不会把不该上线的文件带上？**
A：它是**白名单**复制（只收 `index.html`、`privacy.html`、`terms.html`、`licenses.html`、`robots.txt`、`sitemap.xml`、`manifest.webmanifest`、`LICENSE`、`THIRD-PARTY-NOTICES.md`、`_headers`、`.nojekyll`、`assets/`），另跳过 `assets/ad-slots.snippet.html`。所以 `tools/`、`.workbuddy/`、`docs/`、`node_modules/`、`package.json` 天然不在里面；`deploy-pages.yml` 在打包后再用一份列表自检一次，混入就直接失败。

**Q：`CNAME` 文件到底放不放？**
A：用 Actions 部署（本仓库两个工作流）时**不放**，自定义域名在 Settings → Pages → Custom domain 设置（§2.4）。只有「Deploy from a branch」才用 `CNAME` 文件，而本仓库不适合从分支直接发布。

**Q：GitHub Pages 免费额度会不够吗？**
A：本站是几十个文件、几 MB 的纯静态站（2027-01-01 按 `pack-dist.mjs` 白名单在临时目录模拟统计：52 个文件、约 3.8 MB；`pack-dist.mjs` 运行时也会打印真实的 files/bytes）。1 GB 站点 / 100 GB 月带宽的软限对个人访问量很宽裕，但在**视频/大图/大量分享卡下载**或**投放广告带来流量**后要重新评估——以 GitHub 官网额度页为准；这也是主站建议放 Cloudflare Pages 的原因之一。

**Q：镜像到 GitLab / Codeberg 之后，能不能直接在那托管当第三站？**
A：技术上可研究（GitLab Pages 需 CI 发布、Codeberg Pages 有使用条款），但**本文不承诺**：两者的免费范围、条款与可用性以各自官网为准；要做也必须先按 `DEPLOY-FREE.md` §2 的白名单思路只发布 `dist/`，别把仓库根目录整个公开。

---

## 8. 相关文件

| 文件 | 作用 | 备注 |
|---|---|---|
| `.github/workflows/deploy-pages.yml` | 备选 GitHub Pages 部署（`pack-dist.mjs` → Pages artifact） | e-host 新建；与 `pages.yml` 二选一（§1） |
| `.github/workflows/pages.yml` | 原有 GitHub Pages 部署（rsync → `_site`） | 未改动；默认保留 |
| `tools/pack-dist.mjs` | 生成 `dist/` 的白名单打包脚本 | 未改动 |
| `_headers` | Cloudflare Pages / Netlify 的响应头规则 | 未改动；GitHub Pages 不生效 |
| `docs/DEPLOY-FREE.md` | 首次部署手册：Cloudflare Pages 首选 + GitHub Pages 备选 + 国内可及性 | 未改动 |
| `docs/DOMAIN-FREE.md` | 免费域名、绑自定义域名、DNS、搜索引擎提交 | 未改动；§4 的 `CNAME` 说明对 Actions 部署不适用（见 §2.4） |
| `.gitignore` | 忽略 `node_modules/ dist/ _site/ .workbuddy/ copyright/` | 影响备份范围（§5.1），补丁建议见报告 |
| `docs/HOSTING-FREE.md` | 本文 | e-host 新建 |

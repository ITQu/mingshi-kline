# 命势 K-LINE · 免费部署手册（Cloudflare Pages 首选 / GitHub Pages 备选 / 国内可及性方案）

> 适用版本：2027-01-01。额度与规则随时会变，**动手前以各平台官网/控制台为准**；本文把关键数字与出处写清楚，方便复核。
> 本文只讲「怎么把仓库发布成一个 HTTPS 网址」。域名怎么选、怎么绑、怎么提交搜索引擎看 [`docs/DOMAIN-FREE.md`](DOMAIN-FREE.md)。
> 一句话结论：**首选 Cloudflare Pages 免费版**（不要钱、不绑卡、流量不限、原生读取 `_headers`，安全头/缓存策略开箱生效）；**GitHub Pages 当备用镜像**（同样免费，但不读 `_headers`，没有 CSP/缓存头）。

---

## 0. 结论速览

| | 方案 A · Cloudflare Pages（推荐） | 方案 B · GitHub Pages（备选） | 方案 C · 腾讯云 EdgeOne Pages（国内备选） |
|---|---|---|---|
| 免费额度（官方口径） | 静态请求与带宽**不限**；构建 500 次/月（同时 1 个）；单站 ≤ 20,000 文件；单文件 ≤ 25 MiB；每项目自定义域 100 个 | 站点 ≤ 1 GB；带宽 100 GB/月（软限制）；构建 10 次/小时（软限制）；免费账号要求仓库 **public** | 免费版长期有效：流量与请求不限量、构建约 500 次/月、约 40 个项目、单文件 25 MB（以控制台为准） |
| 默认网址 | `https://<project>.pages.dev` | `https://<user>.github.io/<repo>/` 或 `https://<user>.github.io/` | 控制台分配的默认子域名（形如 `*.edgeone.app`，后缀以控制台为准） |
| 是否需要绑卡 | 否 | 否 | 否（需腾讯云账号 + 实名认证） |
| 中国大陆访问 | 可访问，速度中等且波动（经海外/香港节点） | 可访问，**较慢、偶发超时**（GitHub 线路本身不稳） | 较快（腾讯云边缘节点），大陆可直连 |
| 是否要 ICP 备案 | **不需要** | **不需要** | 用平台默认域名：不需要；**绑自有域名到中国大陆节点：需要**（详见 §4） |
| 读不读仓库里的 `_headers` | ✅ 读（安全头 + 缓存头都生效） | ❌ 不读（无 CSP、无自定义缓存头） | ❌ 不读（响应头要在控制台另配） |
| 自动部署 | Git 连接 或 `wrangler` / 控制台直传 | 本仓库已备 `.github/workflows/pages.yml`，push 即发 | Git 连接 / 控制台上传 / CLI |
| 适合当 | **主站** | 备用镜像 / 不想碰 Cloudflare 时 | 面向大陆用户、且愿意备案时的升级路径 |

> 三方都没有「必须付费」的隐藏门槛；唯一可能花钱的是**自己买域名**（可选，见 DOMAIN-FREE.md）和国内备案域名本身。
> ⚠️ GitHub Pages 免费账号的服务条款写明「不用于在线商店/SaaS 等商业托管」——本项目当前完全免费、无付费功能，用它是可以的；但**如果以后加会员/付费/大规模投放**，主站请留在 Cloudflare Pages，GitHub Pages 只当镜像。

---

## 1. 哪些文件要上线、哪些不要

**要上线（全部是仓库根目录的静态文件，无构建步骤、无 npm 运行时依赖）：**

```
index.html                  # 唯一入口（单页）
privacy.html / terms.html   # eng-legal 产出后自动被收录（没有也不影响部署）
404.html                    # 可选
assets/                     # 全部：css/ js/ vendor/ fonts/ icons/ favicon.svg og-cover.png
manifest.webmanifest        # PWA 清单
robots.txt  sitemap.xml     # 搜索引擎
_headers                    # Cloudflare Pages / Netlify 的响应头规则（GitHub Pages 用不到，打包时会剔除）
.nojekyll                   # 给 GitHub Pages 用（空文件，告诉它别跑 Jekyll）
```

**不要上线：**

```
.workbuddy/   测试脚本、截图、报告、handoff 文档（体积大且是内部资料）
tools/        本地校验/起服脚本（qa.mjs、serve.mjs、build-fonts.py…）
node_modules/ 本地依赖（约 18 MB，仅 qa/字体构建用；线上零 npm 依赖）
docs/         给人看的文档
.github/      CI 配置
supabase/     若将来出现（服务端配置/迁移脚本，绝不公开）
package.json / package-lock.json / *.md
CNAME.example 只是示例（真正要用的 CNAME 按 DOMAIN-FREE.md 处理）
assets/ad-slots.snippet.html  广告位插入片段（给 eng-index 看的施工说明，不是页面）
```

> ⚠️ **一定要打包后再部署，不要直接部署仓库根目录**：直接把根目录当站点上传，`tools/qa.mjs`、`.workbuddy/…`、`node_modules/` 都会变成可公开下载的文件（既泄内部信息，又可能撞上 20,000 文件/25 MiB 的限制）。
> 下面的「§2 打包」和「§3 方案 A」都会帮你只发该发的文件。

---

## 2. 打包上线目录（`dist/`）——一行命令，Windows / macOS / Linux 通用

仓库根目录执行（需要 Node ≥ 16.7，本机 Node 22 已验证）：

```bash
node -e "const fs=require('fs'),p=require('path');const out=process.argv[1]||'dist';const X=new Set(['.git','.github','.workbuddy','tools','node_modules','supabase','docs','dist','_site','CNAME.example']);fs.rmSync(out,{recursive:true,force:true});fs.mkdirSync(out,{recursive:true});for(const f of fs.readdirSync('.',{withFileTypes:true})){const n=f.name;if(n===out||X.has(n))continue;if(/^package(-lock)?\.json$/.test(n)||/\.md$/i.test(n))continue;fs.cpSync(n,p.join(out,n),{recursive:true});}for(const junk of ['assets/ad-slots.snippet.html']){fs.rmSync(p.join(out,junk),{force:true});}const list=fs.readdirSync(out).sort();console.log('dist ready ->',out,'|',list.length,'items:',list.join(' '));for(const need of ['index.html','assets/js/app.js','assets/css/style.css','_headers']){if(!fs.existsSync(p.join(out,need)))throw new Error('missing '+need);}"
```

它做的事：清空并重建 `dist/` → 复制根目录里除黑名单外的一切 → 删掉 `assets/ad-slots.snippet.html` → 打印清单并**自检**（缺 `index.html` / `assets/js/app.js` / `assets/css/style.css` / `_headers` 任一就报错退出，不发半成品）。
本机实测输出（2027-01-01，含当时已产出的 `privacy.html` / `terms.html`：38 个文件、约 3.4 MB）：

```
dist ready -> dist | 9 items: .nojekyll _headers assets index.html manifest.webmanifest privacy.html robots.txt sitemap.xml terms.html
```

（顶层项随仓库变化：合法页面/`404.html` 出现就会多一项；`assets/` 内部文件数随字体/图标/脚本增减。）

> 想输出到别的目录：在命令末尾加一个目录名，如 `… "…" dist-staging`。
> macOS / Linux / WSL 并且装了 `rsync` 的话，等价写法见 §3.1 的 `rsync` 一行（与 GitHub 工作流同一套排除规则）。
> ⚠️ 本机 Git Bash **没有** `rsync`，Windows 请用上面的 Node 版。

打包后自检两句：

```bash
ls -A dist                                  # 应只有：.nojekyll _headers assets index.html manifest.webmanifest robots.txt sitemap.xml（+ 以后的 privacy.html terms.html 404.html）
node -e "const fs=require('fs');const bad=['tools','.workbuddy','node_modules','docs','.github','package.json','CNAME.example','assets/ad-slots.snippet.html'];const hit=bad.filter(x=>fs.existsSync('dist/'+x));console.log(hit.length?'❌ 混入了: '+hit.join(', '):'✅ dist 干净')"
```

> 以后如果新增了不该上线的目录（例如 `scripts/`、`design/`），把名字加进上面 `X` 那个数组、并在 GitHub 工作流的 `rsync --exclude` 里也加一行（两处同步改，见 `.github/workflows/pages.yml` 注释）。

---

## 3. 方案 A · Cloudflare Pages（推荐，免费、不绑卡）

三种发布方式，**任选其一**（推荐 A-1，长期省事；A-2 最快，不需要先有仓库）：

### A-1 Git 连接（推荐：push 即自动发布）

1. 把本仓库推到 GitHub（还没有 git 仓库的话，见 §5.1 的初始化命令；仓库可 public 也可 private，Pages 免费版两者都支持）。
2. 打开 <https://dash.cloudflare.com/> 注册/登录（邮箱即可，**不需要信用卡**）→ 左侧 **Workers & Pages** → **Create** → 选 **Pages** 标签 → **Connect to Git**。
3. 授权 GitHub（只授这一个仓库即可）→ 选中仓库 → **Begin setup**。
4. 构建配置（**这一步很关键**，照抄）：

   | 字段 | 填什么 | 为什么 |
   |---|---|---|
   | Project name | `mingshi-kline` | 决定默认网址 `https://mingshi-kline.pages.dev`；重名就换一个，比如 `mingshi-kline-cn` |
   | Production branch | `main` | 与工作流、文档一致 |
   | Framework preset | `None` | 纯静态，无框架 |
   | Build command | §2 那整条 `node -e "…"` 命令（**不带**末尾目录参数，默认就输出 `dist`） | 在 Cloudflare 的构建机（有 Node）里先把 `dist/` 组装出来 |
   | Build output directory | `dist` | 只发布 `dist/`，`.workbuddy/`、`tools/`、`node_modules/` 天然不会上线 |

   > 为什么不能把 Build command 留空、Output directory 填 `.`：那样会把仓库根目录整个当产物发布，`tools/`、`.workbuddy/`、`docs/`、`node_modules/`（若已提交）都在里面。
   > 构建机不需要 `npm install`（本项目零运行时依赖），所以不用在 Build command 前加 `npm ci`。

   **Build command 直接复制这一行**（与 §2 完全一致，只是不带到 `dist` 的参数；单行、纯 ASCII 安全字符，Cloudflare 构建环境是 Linux + Node 22）：

   ```bash
   node -e "const fs=require('fs'),p=require('path');const out=process.argv[1]||'dist';const X=new Set(['.git','.github','.workbuddy','tools','node_modules','supabase','docs','dist','_site','CNAME.example']);fs.rmSync(out,{recursive:true,force:true});fs.mkdirSync(out,{recursive:true});for(const f of fs.readdirSync('.',{withFileTypes:true})){const n=f.name;if(n===out||X.has(n))continue;if(/^package(-lock)?\.json$/.test(n)||/\.md$/i.test(n))continue;fs.cpSync(n,p.join(out,n),{recursive:true});}for(const junk of ['assets/ad-slots.snippet.html']){fs.rmSync(p.join(out,junk),{force:true});}const list=fs.readdirSync(out).sort();console.log('dist ready ->',out,'|',list.length,'items:',list.join(' '));for(const need of ['index.html','assets/js/app.js','assets/css/style.css','_headers']){if(!fs.existsSync(p.join(out,need)))throw new Error('missing '+need);}"
   ```
5. 点 **Save and Deploy** → 等 1–2 分钟 → 得到 `https://mingshi-kline.pages.dev`。以后每次 `git push` 到 `main` 自动重新发布；PR/其它分支会得到独立的预览地址（免费版预览部署数量不限，且 30 天后自动清理旧预览）。

### A-2 本机直传（最快，不用先建仓库）—— `wrangler`

```bash
# 1) 打包（仓库根目录；见 §2 的完整命令，输出到 dist/）
node -e "…（此处粘贴 §2 整条命令）…"
# 2) 登录（会打开浏览器点一次 Authorize；不需要绑卡；token 存本机）
npx wrangler login
# 3) 部署 dist/（首次会自动创建名为 mingshi-kline 的 Pages 项目）
npx wrangler pages deploy dist --project-name=mingshi-kline --branch=main --commit-dirty=true
```

- 成功后会打印 `https://<hash>.mingshi-kline.pages.dev`（本次部署）与 `https://mingshi-kline.pages.dev`（生产地址）。
- 要求 Node ≥ 20；`npx` 首次要联网下载 wrangler。国内 npm 慢时可以加镜像：`npx --registry=https://registry.npmmirror.com wrangler pages deploy dist --project-name=mingshi-kline --branch=main --commit-dirty=true`。
- `--branch=main` 让它落到生产环境；不带则是一次预览部署。
- 直传和 Git 连接**不要混用在同一个项目上**（Cloudflare 会以最后一次部署为准，容易互相覆盖）；选定一种就一直用它。
- `_headers` 会随 `dist/` 一起上传并被解析；`.nojekyll`、`CNAME.example` 在 `dist/` 里没有影响（前者会被当普通文件，后者已被排除）。

### A-3 控制台拖拽上传（零命令行）

Cloudflare 控制台 → Workers & Pages → 你的项目（或新建 Direct Upload 项目）→ **Create deployment** → 把本机 `dist` 文件夹整个拖进去。适合应急/给非技术同事操作；每次都要手动拖。

### A-4 验证（部署完必做）

```bash
S=https://mingshi-kline.pages.dev          # 换成你的实际地址

# ① HTML：不被缓存 + 五个安全头齐全
curl -sI $S/ | grep -iE '^(HTTP/|cache-control|content-security-policy|x-frame-options|x-content-type-options|referrer-policy|permissions-policy)'
# 期望：HTTP/2 200；cache-control: public, max-age=0, must-revalidate；
#       content-security-policy: default-src 'self'; script-src 'self' 'unsafe-inline'; …（整行）
#       x-frame-options: SAMEORIGIN；x-content-type-options: nosniff；
#       referrer-policy: strict-origin-when-cross-origin；permissions-policy: camera=(), …

# ② 字体：一年 immutable
curl -sI $S/assets/fonts/noto-serif-sc-500.woff2 | grep -iE '^(HTTP/|cache-control|content-type)'
# 期望：cache-control: public, max-age=31536000, immutable；content-type: font/woff2

# ③ 脚本 / 样式 / 图标：短缓存 + 后台刷新
curl -sI $S/assets/js/app.js | grep -iE '^(HTTP/|cache-control)'
# 期望：cache-control: public, max-age=600, stale-while-revalidate=86400
curl -sI $S/assets/icons/icon-192.png | grep -iE '^(HTTP/|cache-control)'      # 同上（验证 /assets/*.png 命中）
curl -sI $S/assets/css/style.css | grep -iE '^(HTTP/|cache-control)'           # 同上

# ④ 页面与静态文件都在
for p in / /privacy.html /terms.html /robots.txt /sitemap.xml /manifest.webmanifest /assets/og-cover.png; do
  printf '%-26s %s\n' "$p" "$(curl -s -o /dev/null -w '%{http_code}' $S$p)"; done
# 期望：/ 与 /assets/og-cover.png 为 200；privacy.html / terms.html 若尚未产出会是 404（正常，不阻塞）

# ⑤ 内部文件确实没上去（必须全是 404）
for p in /tools/qa.mjs /.workbuddy/handoff/BRIEF.md /docs/DEPLOY-FREE.md /package.json /CNAME.example /_headers /assets/ad-slots.snippet.html; do
  printf '%-36s %s\n' "$p" "$(curl -s -o /dev/null -w '%{http_code}' $S$p)"; done

# ⑥ 缓存命中情况（Cloudflare 自己的头）
curl -sI $S/assets/js/app.js | grep -iE '^(cf-cache-status|etag|server)'
```

浏览器侧：打开 `$S` → 点地址栏小锁 → 「连接是安全的」，证书由 `*.pages.dev` 签发；F12 → Console 应**没有 CSP 报错**（若有，先看 §6「CSP 拦了东西怎么办」）；Network 里所有请求都是同源（除非你已配置广告/统计）。

### A-5 更新与回滚

- 更新：`git push`（A-1）或重跑 A-2/A-3。HTML 每次即时生效；`assets/**` 里同名的 JS/CSS/图标在访客浏览器里最多旧 10 分钟（`max-age=600`）；字体是长缓存，重建字体后老访客可能继续用旧子集——**重建字体时请按 `_headers` 第 3 节的 a) 方案给 `fonts.css` 里的 url 加 `?v=N` 版本号**（这是唯一需要特别注意的缓存坑，风险说明写在 `_headers` 注释里）。
- 回滚：控制台 → 项目 → **Deployments** → 找到上一个正常版本 → 右侧 `…` → **Rollback to this deployment**（瞬时生效，不重新构建）。免费版保留最近 100 次部署 + 30 天内所有部署。

---

## 4. 方案 B · GitHub Pages（备选，免费，不绑卡）

工作流已写好：`.github/workflows/pages.yml`（`checkout@v4` → `configure-pages@v5` → `rsync` 组装 `_site` → `upload-pages-artifact@v3` → `deploy-pages@v4`；权限 `pages: write` + `id-token: write`；触发：push `main` + 手动 `workflow_dispatch`）。
它**不会**把仓库根目录整个上传，而是先用 `rsync` 白名单式复制到 `_site/`（排除 `.git .github .workbuddy tools node_modules supabase docs dist _site _headers CNAME.example package.json package-lock.json *.md assets/ad-slots.snippet.html`），并校验 `index.html`、`assets/css/style.css`、`assets/js/app.js`、`assets/js/engine.js`、`assets/vendor/lunar.js` 都在，缺一个就失败不发半成品。

### B-1 步骤

1. 在 GitHub 新建 **public** 仓库（免费账号只有公开仓库能用 Pages），例如 `mingshi-kline`，不要勾选自动加 README（免得首次 push 冲突）。
2. 推送仓库（见 §5.1）。
3. 仓库 **Settings → Pages → Build and deployment → Source** 选 **GitHub Actions**（⚠️ 不先选，`configure-pages@v5` 会因 Pages 站点未启用而报错；工作流故意没传 `enablement: true`，因为用默认 `GITHUB_TOKEN` 自动开启需要额外权限，手动点一次最稳）。
4. 仓库 **Actions** 页看 `Deploy to GitHub Pages`：build 成功 → deploy 成功 → 页面顶部会显示网址。
5. 默认网址：仓库名是 `mingshi-kline` 时是 `https://<你的用户名>.github.io/mingshi-kline/`（**带子路径**）。已核对本站所有资源都是相对路径（`assets/css/style.css`、`assets/js/app.js`…，无 `/` 开头的绝对路径），子路径可直接用。若把仓库改名为 `<你的用户名>.github.io`，地址变成根路径 `https://<你的用户名>.github.io/`，同样可用。
6. 自定义域名：见 `docs/DOMAIN-FREE.md`（把 `CNAME.example` 改名为 `CNAME`、内容换成你的域名，并在 DNS 加 CNAME）。

### B-2 验证

```bash
G=https://<你的用户名>.github.io/mingshi-kline      # 注意结尾不要加 /
curl -s -o /dev/null -w '%{http_code}\n' $G/                       # 期望 200
curl -s -o /dev/null -w '%{http_code}\n' $G/assets/css/style.css  # 期望 200（证明子路径下相对路径正常）
curl -s -o /dev/null -w '%{http_code}\n' $G/tools/qa.mjs           # 期望 404（内部文件没上去）
curl -sI $G/ | grep -iE '^(HTTP/|cache-control|server|content-security-policy)'
# 期望看到 cache-control: max-age=600（GitHub Pages 的固定值；没有 CSP —— 因为 Pages 不读 _headers）
```

在浏览器打开 `$G/`：能正常看到落地页、控制台无报错、点「开始起盘」能排盘，就说明相对路径与脚本在子路径下没问题。

### B-3 已知差异与回滚

- **没有安全头**：GitHub Pages 不解析 `_headers`，所以没有 CSP / X-Frame-Options / 自定义缓存头（工作流里已把 `_headers` 从制品剔除，免得被当普通文件公开）。
- **HTML 缓存 10 分钟**：GitHub Pages 对所有文件固定回 `cache-control: max-age=600`，发布后最多等 10 分钟才全部可见；字体也没有长缓存（对首屏回访略慢，不影响功能）。
- 想要安全头又只有 GitHub Pages：可以在 Cloudflare 里把域名/站点挂到 Cloudflare（免费 DNS + 代理），但静态源仍是 GitHub Pages 时 `_headers` 依然不生效，只能在 Cloudflare 侧用「Transform Rules / Response Header Modification」另配（不在免费部署范围内，属于可选优化）。**最省事的做法还是主站用 Cloudflare Pages。**
- 回滚：Actions 里对旧的成功 run 点 **Re-run all jobs**（会重新部署那一次的提交）；或直接 `git revert` 后 push。
- 停用：Settings → Pages → 取消发布，或把 Source 改回 `None`。

---

## 5. 方案 C · 国内可及性（诚实说明 + 备选）

### 5.1 先把话说清楚：免费海外托管 + 中国大陆访问 = 能开，但别期待秒开

- **不需要备案**：Cloudflare Pages、GitHub Pages、Vercel、Netlify 等海外托管**不要求 ICP 备案**（备案是针对中国大陆境内服务器/节点的要求）。
- **代价是速度与稳定性**：大陆用户访问 `*.pages.dev` 通常能打开（1–3 秒首屏，视运营商与时段波动），`*.github.io` 更慢、偶发超时/被 DNS 污染（社区长期反馈，非官方数据）；移动网络与晚高峰更明显。
- **能用 Cloudflare 免费版做什么**：绑一个自己的域名（免费域名也行，见 DOMAIN-FREE.md）→ 走 Cloudflare 的 Anycast 网络，通常比裸 `pages.dev` 稍稳；但**仍然不是大陆节点**，Cloudflare 免费版不会把中国大陆列入加速区域（要大陆节点是 Enterprise + 备案）。
- **要「大陆节点 + 免费」**，目前现实的选择是腾讯云 EdgeOne Pages（§5.2）；**要「自有域名指向大陆节点」就必须 ICP 备案**（§5.4），没有绕过的合规办法。
- **不想备案又想更快**：把静态资源控制小（本站首屏 ≈ 字体 2 MB 级别，已本地子集化）、开启 Cloudflare 缓存（`_headers` 已配好）、必要时再考虑把字体/图片放国内对象存储（要花钱，不在免费范围）。**不要**为了速度把站点搬到需要备案的国内服务器再「先上线后备案」——会被阻断。

### 5.2 腾讯云 EdgeOne Pages（现已更名 EdgeOne Makers）—— 国内节点、免费版长期有效

- 入口：<https://edgeone.cloud.tencent.com/>（控制台内 EdgeOne Pages / EdgeOne Makers）；需要腾讯云账号并完成**实名认证**（个人可办）。
- 免费版口径（2026 年官方动态与公开测评）：流量与请求数不限量、构建约 500 次/月、约 40 个项目、单文件 25 MB，**控制台一键开通、长期有效**；支持 Git 连接自动部署、控制台上传与 CLI。
- 默认分配一个平台子域名（形如 `*.edgeone.app`，**后缀以控制台为准**，本文不替它做承诺）。
- 用法：把 `dist/` 上传/连 Git（构建产物目录填 `dist`，构建命令同 §3 A-1）；默认域名直接可用。
- ⚠️ 与 Cloudflare Pages 的差别：**不读 `_headers`**（本仓库的 `_headers` 在 EdgeOne 上不生效，安全头/缓存头需在控制台「规则引擎/响应头」另配，或接受没有）；不保证与 Cloudflare 的部署行为一致；平台改过名（Pages → Makers），控制台路径与菜单可能与你看到的教程不同。
- 适用：确实在意大陆首屏速度、且愿意接受「平台默认域名（不可自定义为大陆域名的自有域名，除非备案）」。

### 5.3 腾讯云 COS 静态网站托管 —— 能放，但不是「长期免费」

- 腾讯云 COS 开「静态网站」即可托管纯静态站，配 CDN 更快。
- 但：新用户只有**限时**免费资源包（通常 6 个月量级，规格以活动页为准），到期后按存储 + 流量计费 → **不满足「长期免费」**；绑自有域名 + 大陆节点同样要 ICP 备案。
- 结论：只建议做**应急/临时镜像**，不建议作为长期方案。

### 5.4 Gitee Pages —— 已下线（别再照老教程做）

- Gitee Pages **已于 2024 年 5 月下线**（官方在反馈区的回复：「Pages 服务已经下线，暂无具体计划再次上线」；更早的 2022 年 1 月已停止对非企业/非认证用户免费提供）。截至 2026 年底检索到的官方回复仍是「暂无计划」。
- 网上大量「2026 最新 Gitee Pages 教程」是旧文换标题，照着做只会卡在按钮变灰。**不要用**。
- 同类的 AtomGit Pages、CODING Pages 等：有的可用但免费政策/生命周期不明（CODING Pages 也已下线），不建议作为主站。也无需考虑热铁盒等小众免费托管：额度不透明、可迁移性差。

### 5.5 ICP 备案 —— 什么情况下需要、要多久、免费域名能不能备

- **什么时候必须备**：网站解析到**中国大陆境内节点**（腾讯云/阿里云大陆服务器、大陆 CDN、EdgeOne 大陆加速区域等）且使用**自有域名**时。平台自己给你的默认二级域名（`*.pages.dev`、`*.herokuapp.com`、`*.edgeone.app` 这类）不需要你备案。
- **个人能不能备**：可以，个人主体备案。一般流程：在接入商（如腾讯云备案系统）提交 → 初审（1–2 个工作日）→ 短信核验 → 管局审核（**约 1–20 个工作日**，多数省份 1–3 周，以管局实际为准；不是「今天交明天好」）。全程免费，不收代办费。
- **前提条件**（任一条不满足就备不了）：
  1. 域名必须**实名认证**，且域名后缀在工信部允许备案的列表内；
  2. 域名需在**境内注册商**（或在境内有资质的注册服务机构）注册/转入——**DigitalPlat 的 `.us.kg`、`.dpdns.org`、`.qzz.io` 等境外免费域名通常无法通过备案**（注册局在境外、无法实名核验），别指望拿免费域名去备案；
  3. 备案主体与域名持有者一致；网站名称/内容合规（算命/占卜类内容在部分省份的备案审核中属于敏感类目，**可能被要求整改或不予通过**——这是本项目的现实风险，提交前先问接入商客服）。
- **结论**：**免费路线（Cloudflare Pages / GitHub Pages + `*.pages.dev` / `*.github.io` 或免费二级域名）不需要备案，是当前唯一「零成本 + 零合规手续」的走法**；只有在明确要做大陆节点、且愿意花几周走备案时，才进入 EdgeOne 大陆 + 自有域名这条路。

---

## 6. `_headers` 在哪些宿主上生效 & 怎么验证

| 环境 | 读 `_headers` 吗 | 结果 |
|---|---|---|
| Cloudflare Pages | ✅ | 安全头 + 缓存头全部按 `_headers` 生效（含 HTML / 静态资源 / 404 响应；Pages Functions 的响应除外，本项目没有 Functions） |
| Netlify | ✅（语法兼容） | 若以后想搬 Netlify，`_headers` 可复用（注意 Netlify 免费版已改积分制，额度更紧） |
| GitHub Pages | ❌ | 无 CSP、无自定义缓存头；`_headers` 会被当普通文件（工作流已剔除） |
| EdgeOne Pages / COS / Gitee | ❌ | 同上，响应头需在各自控制台配 |
| 本地 `python -m http.server` / `file://` | ❌ | 没有 HTTP 头可言，CSP 不存在 —— 站点功能不受影响（CSP 只是浏览器侧的另一道防护） |

验证方式只有一种可靠：**部署后用 `curl -sI` 看真实响应头**（见 §3 A-4 的 ① ② ③）。本机只能做静态校验（已做：16 条规则、单行最长 304 字符、CSP 只出现 1 次、每个路径解析出的 `Cache-Control` 唯一且不冲突、全部路径都带 5 个安全头）。

### 6.1 启用第三方时怎么改 CSP（AdSense / 统计 / 云同步）

当前 CSP 是「零第三方」的最小值：`default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; media-src 'self' blob:; connect-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'`。
仓库里 `assets/js/ads.js`（`window.MINGSHI_ADS`）、`assets/js/analytics.js`（`window.MINGSHI_ANALYTICS`）、`assets/js/cloud.js`（`window.MINGSHI_CLOUD`）默认**未配置 = 不加载**，所以现在不用改；**一旦配置了任何一家，就必须在同一行 CSP 里加白**，否则浏览器会直接拦掉脚本/请求（现象：广告位一直空、统计无数据、控制台报 `Refused to load … because it violates the following Content Security Policy directive`）。

**改法（重要）**：只改 `_headers` 里 `/*` 底下那一行 `Content-Security-Policy:`，**不要另起第二个 `Content-Security-Policy:` 头**——同名头会被逗号拼接成两条策略同时生效（取交集），结果是「越加越严」。单行上限 2,000 字符，下面全部加完仍远小于该值。

| 启用什么 | 在 `script-src` 追加 | 在其他指令追加 |
|---|---|---|
| Google AdSense（`ads.js` 注入 `pagead2.googlesyndication.com/pagead/js/adsbygoogle.js`） | `https://pagead2.googlesyndication.com https://*.googlesyndication.com https://*.google.com https://*.doubleclick.net https://*.googleadservices.com https://adservice.google.com https://fundingchoicesmessages.google.com` | `frame-src https://*.googlesyndication.com https://*.doubleclick.net https://*.google.com https://*.googleadservices.com https://adservice.google.com https://tpc.googlesyndication.com`；`img-src` 追加 `https://*.googlesyndication.com https://*.doubleclick.net https://*.google.com https://*.gstatic.com`；`connect-src` 追加 `https://*.googlesyndication.com https://*.doubleclick.net https://*.google.com https://pagead2.googlesyndication.com`（AdSense 若报 `eval` 被拦，再单独加 `'unsafe-eval'`，非必要不加） |
| 百度统计（`hm.baidu.com/hm.js`） | `https://hm.baidu.com` | `img-src`、`connect-src` 各追加 `https://hm.baidu.com` |
| GoatCounter（`gc.zgo.at/count.js`） | `https://gc.zgo.at` | `img-src`、`connect-src` 各追加 `https://<你的站点>.goatcounter.com`（实际计数域名以你注册的为准） |
| Plausible（`plausible.io/js/script.js`） | `https://plausible.io` | `connect-src` 追加 `https://plausible.io` |
| 云同步（`cloud.js` 调自建 API / Supabase 等） | 不需要 | `connect-src` 追加你的 API 源，如 `https://api.example.com` 或 `https://<ref>.supabase.co`（本机调试若 API 在不同端口的 `http://localhost:*`，再加 `http://localhost:*`；同源接口已被 `'self'` 覆盖） |

**示例：只启用 AdSense 时 `/*` 里两行写成**（其余头不变）：

```
/*
  Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline' https://pagead2.googlesyndication.com https://*.googlesyndication.com https://*.google.com https://*.doubleclick.net https://*.googleadservices.com https://adservice.google.com https://fundingchoicesmessages.google.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://*.googlesyndication.com https://*.doubleclick.net https://*.google.com https://*.gstatic.com; font-src 'self'; media-src 'self' blob:; connect-src 'self' https://*.googlesyndication.com https://*.doubleclick.net https://*.google.com https://pagead2.googlesyndication.com; frame-src https://*.googlesyndication.com https://*.doubleclick.net https://*.google.com https://*.googleadservices.com https://adservice.google.com https://tpc.googlesyndication.com; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'
```

> 广告/统计尽量**只启用真正需要的**；每加一个源就多一分外部依赖，也多一分被墙/被追踪的风险。合规上：接 AdSense/统计前请确认 `privacy.html` 的 Cookie/第三方说明已覆盖（eng-legal 负责），EU 访客还涉及同意条（CMP）。
> 改了 `_headers` 后：重新部署 → `curl -sI $S/ | grep -i content-security-policy` 确认新值 → 打开页面 F12 看 Console 没有 CSP 报错、Network 里广告/统计请求是 200/204 而不是 blocked。

### 6.2 CSP 拦了东西怎么办（排错顺序）

1. F12 → Console 找到 `Refused to … because it violates …` 那行，`directive` 会直接告诉你是 `script-src` 还是 `img-src`/`connect-src`/`frame-src`。
2. 对照 §6.1 表格，在**同一行** CSP 的对应指令里补上那个域名（只要 `https://xxx` 源，不要带路径）。
3. 重新部署 → 强制刷新（Ctrl+Shift+R，因为 HTML 是 `max-age=0` 但 Service Worker/内存缓存仍可能留旧页）→ 复查。
4. 如果发现是 `style-src` 被拦：本站内联样式已由 `'unsafe-inline'` 放行；若是某第三方脚本动态写入 `<style>`，同样把它的域加入 `style-src`。
5. 紧急回退：把 `/*` 里 CSP 那一行整行删掉 → 重新部署（其余安全头仍生效），先恢复功能再慢慢调白名单。

### 6.3 字体长缓存的回退（如果重建字体后老访客看到缺字）

- 首选：给 `assets/css/fonts.css` 中每个 `url("../fonts/xxx.woff2")` 加版本参数（如 `?v=2`），每次 `python tools/build-fonts.py` 重建后把版本号 +1（**这需要 build-fonts.py 支持或手改 fonts.css**，由字体/前端负责，已写进交接给主理人）。
- 次选：把 `_headers` 里两处 `max-age=31536000, immutable` 改成 `max-age=604800, stale-while-revalidate=86400`，重新部署。
- 这两个动作与站点功能无关，只是缓存新鲜度，**不阻塞上线**。

---

## 7. 上线后必须做的三件事（发布清单）

- [ ] **替换 `__SITE_URL__` 占位**（🟡 eng-index / 主理人负责，不是部署平台的事）：当前 `index.html` 有 6 处、`robots.txt` 1 处、`sitemap.xml` 3 处（canonical / og:url / og:image / JSON-LD / sitemap `<loc>` / robots 的 Sitemap 行），必须全局替换成正式域名（**不带 `https://`、不带结尾 `/`**，例如 `mingshi-kline.pages.dev`）。不替换的话：分享卡片 OG 图/链接是坏的、canonical 指向无效域名、sitemap 里全是无效 URL、搜索结果可能收录不到。
  - 替换时机：域名确定后、提交搜索引擎**之前**。替换完重新打包部署。
  - 参考命令（跨平台，把 `mingshi-kline.pages.dev` 换成实际域名；**会改源文件**，由 eng-index 执行并复核 diff）：
    ```bash
    node -e "const fs=require('fs');const u=process.argv[1];for(const f of ['index.html','robots.txt','sitemap.xml']){if(!fs.existsSync(f))continue;const s=fs.readFileSync(f,'utf8');const n=s.split('__SITE_URL__').join(u);if(n!==s)fs.writeFileSync(f,n);console.log(f,'replaced')}" mingshi-kline.pages.dev
    ```
  - 自查：`grep -rn "__SITE_URL__" index.html robots.txt sitemap.xml` 应无输出。
- [ ] **提交搜索引擎**（免费，见 `docs/DOMAIN-FREE.md` §5）：Google Search Console、Bing Webmaster（可直接从 GSC 导入）、百度搜索资源平台；提交前确认上面的占位已替换、`sitemap.xml` 可访问。
- [ ] **上线后按 §3 A-4 跑一遍 curl 验证**，把输出贴进交接记录（尤其 `cache-control` 与 CSP 两行）。

---

## 8. 常见问题（FAQ）

**Q：`*.pages.dev` 在国内打不开/很慢？**
A：属预期内的波动（§5.1）。先自己用手机 4G/5G 与宽带各测一次；确实不能接受再考虑 §5.2 EdgeOne 或绑自有域名到 Cloudflare。不要在没备案的情况下把域名解析到大陆节点。

**Q：部署后访问 `/_headers`、`/package.json` 会怎样？**
A：`_headers` 在 Cloudflare Pages 上不会被当静态文件服务（404）；`package.json`、`tools/`、`.workbuddy/` 因为打包时已排除，也是 404（§3 A-4 ⑤）。若你在 Cloudflare 上把 Output directory 填成 `.` 且 Build command 留空，它们就会变成 200 —— 这就是必须按 §3 A-1 配置的原因。

**Q：`privacy.html` / `terms.html` 还没生成，部署会失败吗？**
A：不会。打包命令只强制校验 `index.html` + 三个 `assets` 文件；`_headers` 里给 `/privacy.html`、`/terms.html` 的缓存规则在文件不存在时只是不命中。等 eng-legal 产出后再部署一次就自动上线；`sitemap.xml` 里若已列这两个 URL，提交前确认它们存在（否则 GSC 会报 404）。

**Q：改完 `_headers` 怎么确认生效了？**
A：重新部署后 `curl -sI $S/ | grep -i content-security-policy` 看值是否变了；浏览器 F12 → Network → 点 `index.html` 请求 → Response Headers。注意 Cloudflare 控制台里旧部署的回滚不会回滚 `_headers` 以外的东西——`_headers` 是随每次部署一起上传的，跟着部署版本走。

**Q：GitHub Pages 上为什么没有 CSP？**
A：GitHub Pages 不解析 `_headers`（§6 表格）。要安全头请用 Cloudflare Pages 作主站。

**Q：本地 `file://` 双击 `index.html` 还能用吗？**
A：能。没有 HTTP 头就没有 CSP，功能完全一致（数据仍只存 `localStorage`）。

**Q：以后想换平台，会不会被锁死？**
A：不会。整站是纯静态文件（`index.html` + `assets/**` + 几个根文件），任何能托管静态文件的平台都能接手；域名在你自己手里（免费二级域名除外，见 DOMAIN-FREE.md 风险一节），换托管只改 DNS 记录。

---

## 9. 相关文件

| 文件 | 作用 | 谁维护 |
|---|---|---|
| `_headers` | Cloudflare Pages/Netlify 响应头规则（安全头 + 缓存策略），内含改动注意与风险 | eng-deploy |
| `.github/workflows/pages.yml` | GitHub Pages 部署工作流（组装 `_site` 白名单 → 官方 Pages 部署） | eng-deploy |
| `.nojekyll` | 告诉 GitHub Pages 不要跑 Jekyll | eng-deploy |
| `CNAME.example` | GitHub Pages 自定义域名模板（改名 `CNAME` 才生效；Cloudflare Pages 不需要） | eng-deploy |
| `docs/DOMAIN-FREE.md` | 免费域名选项与风险、绑自定义域名步骤、SEO 提交 | eng-deploy |
| `docs/ADS.md`、`assets/js/ads.js`、`assets/css/ads.css` | 广告位实现与配置（本文件 §6.1 只讲 CSP 怎么配合） | eng-ads |

# 上线陪跑清单 · GO-LIVE-COACH

> 面向主理人本人：把「只能人来做」的三件事（占位符、账号与密钥、收款实名）拆成可以照着点的步骤。
> 你每做完一步，把结果（截图/报错/卡住的地方）发我；需要我动手的（改文件、跑脚本、生成配置）直接说，我来做。
> 相关深文：`docs/LEGAL.md`（占位与隐私）、`docs/HOSTING-FREE.md`（两种托管）、`docs/DEPLOY-FREE.md`（部署回滚）、`docs/TREASURY.md`（收款与发码）、`docs/ETERNITY-CHECKLIST.md`（云端验收）。

---

## 0. 先记住一句话

**「上线」= 把一个已经打好包的 `dist/` 文件夹放到一个别人能访问的网址上。** 本站是纯静态站，没有后端、没有数据库；账号与实名只卡在「托管账号」和「收款账户」两处。域名可以不买（用免费子域）。

| 阶段 | 要做什么 | 大概耗时 | 谁动手 |
|---|---|---|---|
| A | 定 3 个信息 → 替换占位符 → 重新打包 | 约 2 分钟 | **我**（你只回三行信息） |
| B | Cloudflare Pages 网页上传 `dist/` → 拿到公网网址 | 约 5–10 分钟 | **你**（注册/点上传），我在线改 |
| C | GitHub 建仓库 → 以后改完自动发布 | 约 10–15 分钟 | **你**（装 GitHub Desktop 点几下） |
| D | Actions 定时值班 + Worker 发码（可后置） | 约 10 分钟 | 你填 Secrets / 我写命令 |
| E | 收款账户实名（微信/支付宝/爱发电 三选一） | 约 15–30 分钟 | **只能你本人**（身份证/人脸），我配话术与发码 |

**最短可用路线**：A → B（做完这两步，站点就已经在公网上可以打开了）。C/D/E 可以之后再补。

---

## A. 占位符（约 2 分钟，我执行）

站点里有 3 类占位符，上线前必须清零：`__SITE_URL__`（27 处中的 11 处：index/robots/sitemap）、`__OPERATOR__`（隐私/条款/许可页里的「运营者：」）、`__CONTACT_EMAIL__`（联系邮箱）。

**你只需回我三行**：

```text
站点地址：<没买域名就写 Cloudflare 的项目/Worker 名，例如 mingshi-kline>（Pages 项目会得到 https://mingshi-kline.pages.dev；Worker 会得到 https://mingshi-kline.<账户子域>.workers.dev）
运营者：<显示在隐私/条款/许可页的署名，可用你的名字或团队名，例如「命势 K-LINE 运营组」>
联系邮箱：<能长期收信的邮箱，QQ/163/Gmail 都行；用来收侵权通知与隐私请求>
```

我收到后会做：

```bash
node tools/fill-placeholders.mjs --domain <站点地址> --operator "<运营者>" --email <邮箱>
node tools/pack-dist.mjs
node tools/fill-placeholders.mjs --check     # 期望「占位符已清零 ✓」
node tools/copyright-check.mjs               # 29/29
```

> 小建议：域名先不买。Cloudflare 的 `*.pages.dev` 子域免费、自带 HTTPS；将来买域名（约 ¥30–80/年）时再换 `--domain` 重跑一次即可，页面里的地址会全部跟着换。

---

## B. 先让站点上线：Cloudflare Pages 直接上传（免费，不用命令行）

1. 浏览器打开 `https://dash.cloudflare.com` → 注册/登录（邮箱 + 密码，验证邮件点一下）。
2. 左侧 **Workers & Pages** → **Create**（创建）→ 选 **Pages** 标签 → **Upload assets**（直接上传，旧版叫 Direct Upload）。
3. **Project name** 填 `mingshi-kline`（如果被占用就加后缀，如 `mingshi-kline-cn`；这个名字决定网址 `https://<name>.pages.dev`）。**记得把第 3 步定的名字告诉我**，我把它回填到 `--domain` 再打一次包，避免网址对不上。
4. 把电脑上的 `C:\Users\1\WorkBuddy\2027-01-01-10-54-51\dist` 整个文件夹拖进上传区 → **Deploy site**。
5. 等 10–30 秒，页面给出 `https://<name>.pages.dev` 链接，打开检查：
   - 首页能排盘、能出人生 K 线；
   - 底部链接「隐私说明 / 使用条款 / 许可与版权 / 隐私偏好」都能打开；
   - 古人区 10 张卡可点开人生短片；
   - 地址栏有 HTTPS 小锁。
6. **注意**：直接上传是「手动版」——以后你改了内容要重新打包再上传一次（或进入阶段 C 连上 GitHub 自动发布）。`_headers`（CSP/缓存头）只有 Cloudflare 会读，这一步已经自动生效。

**卡住了发我**：报错截图、项目名、看到的是哪个页面。常见：文件选成了整个压缩包（要拖 `dist` 文件夹不是 zip）；项目名重复（换后缀）。

---

## C. 建 GitHub 仓库 + 自动发布（免费，图形化）

1. 打开 `https://github.com` 注册/登录（用户名会出现在网址里，比如 `github.com/<你>/mingshi-kline`）。
2. 安装 **GitHub Desktop**（`https://desktop.github.com`，Windows 版；安装完登录同一账号）。
3. 在 GitHub Desktop 里：**File → Add local repository** → 选择 `C:\Users\1\WorkBuddy\2027-01-01-10-54-51` → 若提示「not a git repository」，点 **create a repository**（Name 填 `mingshi-kline`，不要勾 Git ignore / License —— 仓库里已经自带 `.gitignore`）。
4. 左下角写一句提交说明（如 `first publish`）→ **Commit to main** → **Publish repository**。
   - 选 **Public**（公开仓库：Actions 分钟数不受 2000 分钟/月的限制，且免费）；不想公开就选 Private，并在 `beacon.yml` 里把 cron 降为每日/每周一次。
   - 仓库自带 `.gitignore` 已排除 `node_modules/`、`dist/`、`beacon/`、`copyright/`、`.workbuddy/`——**不会**把模型密钥、账本、软著材料推上去。
5. 回到 Cloudflare Pages 项目 → **Settings → Builds & deployments → Connect to Git**（或 Create 时选 Connect to Git）：
   - Build command：`node tools/pack-dist.mjs`
   - Build output directory：`dist`
   - 环境变量（可选）：`NODE_VERSION` = `20`
   - 保存后它会自动用仓库构建并发布一次。
6. 以后你每次让我改完，我提交并让你在 GitHub Desktop 点 **Push origin**（或我自己用命令行推），Cloudflare 自动重新发布。

> 备选：不装 GitHub Desktop，等你说一声，我用本机 `git` 命令行初始化并推送，你只需要在浏览器完成一次登录授权。

---

## D. 让站点「关电脑也在跑」：Actions 定时 + Worker 发码（可后置，先做 A/B 也行）

**D1. GitHub Actions 定时值班（已有 `.github/workflows/beacon.yml`）**
1. 仓库页面 → **Settings → Secrets and variables → Actions → New repository secret**，按需添加（都可以先不填）：
   - `LLM_API_KEY`（不填 = 每天只跑纯脚本，零模型消耗；要开值班大脑才填，另需 `LLM_BASE_URL`、`LLM_MODEL`）
2. 仓库 **Actions** 标签 → 若提示启用就点启用 → 选 **beacon** → **Run workflow** 手动跑一次，看是否变绿、` .workbuddy/ops/reports/beacon-*.md` 是否被提交回仓库。
3. 以后每天 UTC 01:30（北京 09:30）自动跑：版权自查、打包检查、账本日报、司天观测；无 key 也能跑。
4. 两个部署工作流 **只启用一个**：`pages.yml` 与 `deploy-pages.yml` 二选一（默认保留 `pages.yml`，在 Actions 里 Disable 另一个）。用 Cloudflare Pages 时 GitHub Pages 可以不开。

**D2. 解锁码自动发放 Worker（可选，等你有量再上）**
- 没 Worker 时：每单在你电脑跑 `node tools/gen-license.mjs --plan month --days 30 --note "微信 订单#A1024"` 复制解锁码给买家；记账 `node tools/treasury.mjs --add ...`。
- 有 Worker 后：`ops-worker/README.md` 六步（wrangler 登录 → 建 KV → 改 `wrangler.toml` 的 id → `wrangler secret put` 三个密钥 → `wrangler deploy` → `curl /health`）。私钥**只**放 Worker Secret，绝不进仓库/前端/beacon 包。

---

## E. 收款账户与实名（只能你本人做，我负责把周边配好）

**选哪条路**（三选一，从轻到重）：
1. **爱发电**（推荐起步）：注册 → 实名认证（身份证 + 支付宝/微信，按平台指引）→ 开通「电铺」→ 建 4 个商品档位：单条 ¥3.9 / 月卡 ¥19.9 / 年卡 ¥128 / 终身 ¥299 → 自动回复写「付款后 24 小时内发解锁码，请在备注留订单号」。
2. **闲鱼**：挂 4 个虚拟商品链接（有担保交易），买家付款后 24 小时内发码；平台费率与规则以官方为准。
3. **微信/支付宝个人收款码**：零门槛，但个人码用于经营收款有平台规则风险，且无订单回调、对账靠备注，适合极少量测试。

**收到钱之后的两条命令**（我会给你一键脚本/话术，你复制粘贴即可）：

```bash
node tools/gen-license.mjs --plan month --days 30 --note "爱发电 订单#A1024"     # 生成 MSK1... 解锁码发给买家
node tools/treasury.mjs --add --plan month --price 19.9 --channel afdian --note "订单#A1024" --code-tail <码后6位>
```

- 每月 1 日：`node tools/treasury.mjs --report --month YYYY-MM` 看收入/净额/用户 1% 待结/TOKEN 池可撑天数。
- 退款：`--refund ...` 并在发码台账里作废该码（离线码无法远程吊销，见 `docs/TREASURY.md` §5）。
- **合规提醒**：不要向用户承诺收益或改运；定价对应的是「无水印高清短片导出」这一虚拟商品；未成年人需监护人同意。

---

## F. 上线后的 5 分钟自检（发我做，或你自己看）

1. `https://<你的网址>/` 首页 200、排盘与人生 K 线正常；
2. `/privacy.html`、`/terms.html`、`/licenses.html` 均 200，且页面上不再出现 `__OPERATOR__` 之类字样；
3. `/sitemap.xml`、`/robots.txt` 里的网址是正式地址；
4. 手机流量（不连 Wi-Fi）能打开 → 说明不依赖你电脑；
5. 生成短片（免费 12 秒带水印）与「解锁完整版」面板能正常唤起；解锁码能兑换。

---

## 进度勾选

- [x] A 三行信息已发我，占位符清零、dist 重打（2027-01-01 13:10：命势 K-LINE 运营组｜mingshikline@163.com；域名先按 pages.dev 填，13:27 已改为实际线上 https://mingshi-kline.mingshikline.workers.dev）
- [x] B 线上已能打开：https://mingshi-kline.mingshikline.workers.dev/（Workers 静态资源部署，非 Pages；canonical/sitemap 已同步为该域名，待把 13:27 后的 dist 再上传一次）
- [x] C GitHub 仓库已建并推上去（Public/Private 已定）：推送到 `https://github.com/ITQu/mingshi-kline`（main，首个提交 961b48a，现 HEAD 2d561dd）；Settings→Pages→Source 已选 GitHub Actions，pages.yml 绿灯，deploy-pages.yml 已停用；已删掉老仓库 `ITQu/ITQu.github.io` 遗留的 CNAME `itesti.cc`（它会让所有项目站 301 到死域）
- [ ] D1 Actions beacon 手动跑通一次
- [ ] D2（可选）Worker 部署，`/health` 返回 200
- [ ] E 收款通道开通并完成首笔试单（发码 → 兑换 → 记账）
- [ ] 网址、运营者、邮箱回填到 `docs/` 与本清单（我更新台账）

---

## 现状（2027-01-01 14:22，最新）

- **主入口（canonical）**：`https://itqu.github.io/mingshi-kline/`（GitHub Pages 项目站，由 `pages.yml` 在 push main 时自动部署；最近成功 run 对应提交 2d561dd）。
- **镜像**：`https://mingshi-kline.mingshikline.workers.dev/`（Cloudflare Worker + 静态资源，版本 46e32d19）。用 `npx wrangler login` 登录后 `npx wrangler deploy` 更新；`site-worker.mjs` 负责把 `/` 与无后缀路径回退到 `*.html`（`wrangler.toml`：`html_handling = "none"`、`binding = "ASSETS"`、`preview_urls = false`）。
- canonical / og:url / og:image / twitter:image / JSON-LD url / sitemap 4 条 loc / robots Sitemap 全部指向 `https://itqu.github.io/mingshi-kline/`；两个入口均已核对 200 且内容一致（2027-01-01 14:22）。
- GitHub Pages 侧无 CSP 等安全头（不读 `_headers`，仅 HSTS）；完整安全头在 workers.dev 镜像侧。
- 说明：`robots.txt` 只在主机根生效（`itqu.github.io/robots.txt`），项目子路径下的 robots.txt 搜索引擎不读，sitemap 需在 Search Console/Bing 手动提交（待办）。
- **15:18 大陆访问实测与决定（方案 A）**：`workers.dev` 在阿里 DNS 解析为 162.125.83.1（污染）、直连 15s 超时，**大陆不可用，只作海外镜像，不对外发**；`itqu.github.io` DNS 正常（185.199.108–111.153），直连 200 但 TLS 3.4s / 总约 4s、偶发超时。决定：对外统一只发 `https://itqu.github.io/mingshi-kline/`；已写入 `README.md`。若日后要真正快（0.2–0.5s），需走「自有域名 + 实名 + ICP 备案 + 国内节点（腾讯云 COS/EdgeOne 或阿里 OSS）」，域名费 ¥30–80/年，实名与备案只能本人办。
- ⚠️ 两个免费域名（`*.github.io`、`*.workers.dev`）在中国大陆网络都不稳定；长期面向大陆用户仍建议买自有域名绑定（用户操作）。

---

## 现状（2027-01-01 13:27，已被 14:22 段取代）

- 已上线地址：`https://mingshi-kline.mingshikline.workers.dev/`（用 Cloudflare Workers 静态资源上传的，不是 Pages 项目 → 没有 `pages.dev` 地址）。
- 已核对：首页可打开、隐私页显示「运营者：命势 K-LINE 运营组 / 联系邮箱：mingshikline@163.com」、无占位符。
- 已修正：`index.html` / `robots.txt` / `sitemap.xml` 里的 canonical、og:url、sitemap 原先是 `mingshi-kline.pages.dev`，已全部改为 live 的 workers.dev 域名并重打 `dist/`（13:27）。**需把新的 `dist/` 再上传一次**，线上才会同步。
- ⚠️ 可用性提醒：`*.workers.dev` 在中国大陆网络下经常被污染/打不开（不同运营商不同）；`*.pages.dev` 也可能不稳。要面向大陆用户长期运营，建议 ① 买一个自己的域名（约 ¥30–80/年）绑定到 Worker/Pages（«自定义域»），或 ② 同时建一个 Pages 项目当镜像。买域名与实名解析只能你本人操作，绑定步骤见 `docs/HOSTING-FREE.md`、`docs/DOMAIN-FREE.md`。
- ⚠️ 账号安全：**不要把邮箱/Cloudflare 的密码发在聊天里**。请立刻改密、开启两步验证（2FA）；自动化不要用登录密码，改为在 Cloudflare 后台创建「API 令牌」（权限只给 Workers Scripts:Edit / Pages:Edit，限定本账户），直接填进 GitHub Secrets 或本机环境变量，不要写进仓库或文档。


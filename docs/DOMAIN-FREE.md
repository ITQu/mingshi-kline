# 命势 K-LINE · 免费域名手册（方案、风险、绑域名步骤、SEO 提交）

> 适用版本：2027-01-01。免费域名的政策/后缀**经常变**，本文写清「当时检索到什么」并标注不确定处，动手前请以控制台实际显示为准。
> 部署怎么做看 [`docs/DEPLOY-FREE.md`](DEPLOY-FREE.md)。本文只讲「网址用什么、怎么绑上去、绑完要做什么」。

---

## 0. 结论速览

| 档位 | 例子 | 花钱 | 审核/门槛 | 稳定性 | 建议 |
|---|---|---|---|---|---|
| ① 托管平台送的子域名 | `mingshi-kline.pages.dev`、`<user>.github.io/mingshi-kline/`、平台上分配的 `*.edgeone.app` | 0 元、不绑卡 | 注册平台账号即可（GitHub/Cloudflare/腾讯云） | 平台级（Cloudflare/GitHub/腾讯云都不太可能明天消失，但地址归平台，规则它说了算） | **今天就上线用它**，零成本零审核 |
| ② 免费注册的"真域名"（可自己管 DNS） | DigitalPlat FreeDomain：`*.dpdns.org`、`*.qzz.io`、`*.us.kg`、`*.xx.kg`（另有 `*.qd.je`）；`*.eu.org` | 0 元（个别后缀要一次性小额费用，见 §2） | 要 GitHub 账号验证；要填 WHOIS；有审核/名额限制 | **无 SLA**：非营利/志愿者项目，后缀可能暂停、规则可能变、域名可能被回收 | 想要「短、好记、像个自己的站」时用；**当作可随时换掉的临时入口**，不要作为唯一入口 |
| ③ 付费域名 | `mingshi.com`、`mingshi.cn` 等 | `.com` 大约几十元/年（首年促销价更低，续费按原价）；`.cn` 需实名 | 要实名（国内注册商） | 注册商合同保障，最高 | **可选、不强制**；真要做长期品牌再买。本文**不承诺**任何「免费 .com」 |

**给这个项目的建议（按顺序）**：

1. **今天**：用 ① 的 `https://mingshi-kline.pages.dev` 上线（见 `DEPLOY-FREE.md` §3），能立刻分享、能被搜索引擎收录。
2. **这周内**：如果主理人/用户希望网址短一点、像"自己的站"，申请一个 ② 的 `xxx.dpdns.org`（DigitalPlat，GitHub 验证，通常当天下来），绑到 Cloudflare Pages 上（§3.A）。**同时保留 `pages.dev` 作为备用入口**（免费域名万一解析失效，还有退路）。
3. **确定要长期做**：再考虑 ③ 自费 `.com`（预算几十元/年）。买之前不用迁站：Cloudflare Pages 上换自定义域名只是加一条记录，站点文件不动。

> ⚠️ **最容易被忽略的坑：`localStorage` 是按「域名」隔离的。**
> 本项目的命盘、校准记录、日志都存在访客浏览器的 `localStorage`（键 `mingshi.kline.own.v2`）。**用户从 `mingshi-kline.pages.dev` 换到 `mingshi.example.com` 之后，旧域名下的存档不会跟过去**（数据还在那台浏览器里，但新域名读不到，页面也不会自动迁移）。
> 所以：**尽量在开始推广之前就把最终域名定下来**；如果先用 `pages.dev` 推广过一段时间再换域名，要在站内/公告里说明「换网址后需要重新起盘」，或者后续补一个「导出/导入存档」功能（不在本次上线范围）。换域**不会**丢服务端数据（本来就没有服务端），也不会影响已收录的 SEO（用 301 或 canonical 处理，见 §3.A 末尾）。

---

## 1. 方案 ①：直接用平台子域名（零成本、零审核，推荐先做）

| 平台 | 子域名形态 | 备注 |
|---|---|---|
| Cloudflare Pages | `https://mingshi-kline.pages.dev`（项目名可改；重名就换一个，如 `mingshi-kline-cn`） | **首选**。`_headers` 生效（安全头 + 缓存头）。每个部署还有 `<hash>.mingshi-kline.pages.dev` 预览地址（别拿去推广，会变） |
| GitHub Pages | `https://<user>.github.io/mingshi-kline/`（仓库叫 `<user>.github.io` 时是根路径 `https://<user>.github.io/`） | 备选。不读 `_headers`；无 CSP；HTML 缓存固定 10 分钟 |
| 腾讯云 EdgeOne Pages | 控制台分配的默认子域名（形如 `*.edgeone.app`，**后缀以后台为准**） | 国内访问较快；不读 `_headers`；要腾讯云实名 |

- 这些子域名的 DNS 由平台管，你**不需要**也**不能**自己改它们的解析；不需要备案；HTTPS 证书平台自动签发。
- 搜索引擎对 `*.pages.dev`、`*.github.io` 这类共享子域名的收录是正常的（能查到很多），但**权重不如独立域名**，且 `github.io` 历史上被部分滥用导致个别网络环境对其有额外拦截——这是选 ②/③ 的理由，不是选 ① 的障碍。
- 预览/测试地址不要外发：`<hash>.mingshi-kline.pages.dev` 每次部署都变，发出去很快失效。

---

## 2. 方案 ②：免费注册的"真域名"（能自己管 DNS，但要知道自己在借什么）

### 2.1 DigitalPlat FreeDomain（目前最现实的选择）

- 项目：<https://github.com/DigitalPlatDev/FreeDomain>；注册面板：<https://dash.domain.digitalplat.org/>（非营利组织 DigitalPlat 运营，开源，已有数十万域名注册；前身就是社区里常说的 `us.kg` 免费域名）。
- 提供的后缀（官方 README 列出的）：**`.dpdns.org`、`.qzz.io`、`.us.kg`、`.xx.kg`、`.qd.je`**（官方说还会加）。
- **2026 年下半年社区实测的可用性（政策常变，务必以面板为准）**：
  - `.dpdns.org`：免费、可注册，且已在 Public Suffix List（PSL）里 → **可以把整个域交给 Cloudflare 管 DNS**。**推荐选它。**
  - `.qzz.io`：注册页曾把它标成付费选项（社区 2026-10 实测），不一定是免费的。
  - `.us.kg` / `.xx.kg`：对免费新账号一度**暂停注册**；也有说法是「一次性 $3、续费免费」。两者说法并存说明规则在变，**别把它当默认选项**。
  - `.qd.je`：免费但**尚未进入 PSL** → Cloudflare 免费版多半加不进去（它把每个后缀当独立可注册域需要 PSL 收录）。别选它做 Pages 的自定义域名。
- **备案不可能**：境外注册局、无法实名核验 → 这些域名**不能用于中国大陆节点的 ICP 备案**（详见 `DEPLOY-FREE.md` §5.5）。它们只能配海外托管（Cloudflare Pages / GitHub Pages 等）。

**申请步骤（约 10–30 分钟，视审核）：**

1. 打开 <https://dash.domain.digitalplat.org/> → 注册账号（邮箱 + 用户名 + 密码）→ 邮箱点激活链接。
2. **绑定 GitHub 账号完成验证**（强制项：点 Connect/Verify with GitHub → GitHub 授权页点 Authorize，scope 只需读基本资料）。没有 GitHub 账号就先注册一个（免费）。
3. 在面板里搜想要的名字 + 选后缀（优先 `.dpdns.org`）→ 提交。按提示填 WHOIS 信息（姓名、邮箱等；可开 WHOIS 隐私保护）并同意服务条款/可接受使用政策。
4. 等审核（官方口径"通常很快"，社区反馈经常是分钟级到当天；也可能要等人工）。通过后域名出现在面板里。
5. **名额**：新账号默认只有 1 个域名名额（邀请注册、给官方仓库点 Star 可各多 1 个，规则可能调整）。**想清楚名字再提交**，别浪费名额。
6. **续期**：官方要求每年**提前约 120 天手动申请续期 1 年**（不会自动扣费，也不会自动续）；忘了续期会失效。→ 现在就在日历里设一个「每年 9 月 1 日」的提醒（或你注册日的 -120 天）。
7. **滥用会被回收**：钓鱼、垃圾信息、长期指向无效地址、批量抢注都可能被收回。正常做站没问题。

**接下来把 DNS 交给 Cloudflare（推荐，后面绑 Pages 最顺）：**

1. <https://dash.cloudflare.com/> → Add a site → 输入你的域名（如 `mingshi.dpdns.org`）→ 选 **Free** 计划。
2. Cloudflare 给你两个 NS（形如 `xxx.ns.cloudflare.com` / `yyy.ns.cloudflare.com`）。
3. 回 DigitalPlat 面板 → 该域名的 DNS/Nameservers 设置 → 填这两个 NS（有的界面要填 `ns1`/`ns2` 两条，有的要填 host+IP，以后台提示为准）→ 保存。
4. 等 Cloudflare 里该域状态变成 **Active**（几分钟到 24 小时）。**这一步是整条链路的第一个成败点**：不 Active 就别往下配，后面每一步都会以看不出原因的方式失败（证书签不下来、CNAME 不生效）。等超过 24 小时仍是 Pending → 回 DigitalPlat 检查 NS 是否填错/带空格，或换一个后缀重来。
5. 可选自检：确认后缀在 PSL 里（有输出才说明能被 Cloudflare 当独立域接纳）：
   ```bash
   curl -s https://publicsuffix.org/list/public_suffix_list.dat | grep -x 'dpdns.org'   # 有输出 = 在 PSL
   ```
   （`.qd.je` 不在 → 不要用。）

### 2.2 其他免费域名选项（现状与风险）

| 选项 | 现状（2027-01 检索） | 结论 |
|---|---|---|
| **eu.org**（`xxx.eu.org`） | 1996 年起的志愿者项目，人工审核；官方口径「几天到几周」，实际常见更久（以月计）；需要自己找 DNS 托管；已被 PSL 收录，可交给 Cloudflare | 想要 `.eu.org` 可以先排一个队（免费申请、不花钱、不占名额），**但不要等它上线** |
| **Freenom**（`.tk/.ml/.ga/.cf/.gq`） | **已停止免费新注册/续期**（2023 年起逐步停摆，2024 年后基本不可用） | 别再试；网上「Freenom 免费域名教程」全部过时 |
| 各种「免费 .com / 免费 .net」 | 不存在可持续的免费 .com。所谓免费通常是**首年 0–10 元促销**：要绑卡、自动续费、次年按原价（几十到上百元/年）扣款 | 不算免费方案。真想要 `.com` 就正大光明按年买（几十元/年），别为了省这几十块折腾 |
| 其他小众免费域名（各种 `.de5.net`、`.abrdns.com` 之类） | 多为个人/小团队运营的次级域名，无 PSL、随时可能停 | 不建议用于本项目 |

### 2.3 免费域名的风险清单（请如实告知主理人/用户）

1. **无 SLA、无合同**：服务方可以修改规则、后缀、名额，甚至收回某个域名或整批后缀；历史上 `us.kg` 等后缀确实经历过注册局层面的风波。
2. **控制权不在你手上**：域名掌握在 DigitalPlat 手里（你是二级使用者）。对方可以改委派、改解析规则；如果域名被他人控制，攻击者可以把域名指向仿冒站——**这会伤害品牌信任**。
3. **续期靠人肉**：每年要手动续期，忘了就没了（见 §2.1 第 6 步）。
4. **不能备案**：见 §2.1 与 `DEPLOY-FREE.md` §5.5 → 以后想搬到大陆节点走不走这条路。
5. **部分场景被"另眼相看"**：某些安全软件/浏览器/企业网络对免费后缀的拦截率更高；微信/QQ 里发链接，免费后缀被拦截或展开成风险提示的概率高于 `.com`/`pages.dev`；百度等国内搜索引擎对这类后缀收录意愿低。**上线后请用微信/QQ 实际发一次链接、用手机流量打开一次**再判断。
6. **不适合关键身份**：不要拿它做收件邮箱主域、账号登录主域名、对外名片上的唯一网址。
7. **别把唯一入口放在它上面**：永远保留 `*.pages.dev` 地址可用，并把自定义域名当作"好记的别名"。

> 一句话：免费域名解决的是「**好看、好记、能自己管 DNS**」，不是「**永久稳定**」。把它当消耗品，把 `pages.dev` 当即刻可用的本体。

---

## 3. 把自定义域名绑到托管平台

前置：域名已经能加到 Cloudflare（对 DigitalPlat 的域名，就是 §2.1 第 7 步做完、zone 显示 **Active**）。

### 3.A Cloudflare Pages（推荐路径）

1. 确认域名在 Cloudflare 账户里处于 **Active**（Overview 页可见）。
2. 进入 **Workers & Pages** → 选中项目 `mingshi-kline` → **Custom domains** 标签 → **Set up a custom domain**。
3. 输入想用的名字：
   - 子域名：`mingshi.example.com`（推荐先绑子域名，最省事；也叫 `www`）；
   - 裸域（apex）：`example.com` —— Cloudflare 会用 **CNAME flattening** 处理，同样可以，不需要 A 记录。
4. 点 **Continue**。因为域名 DNS 已在 Cloudflare 托管，Cloudflare 会**自动**在该 zone 里加一条 CNAME：
   - `mingshi` → `mingshi-kline.pages.dev`（或 `@` → `mingshi-kline.pages.dev`）。
   - 如果提示要手动加：到 Cloudflare DNS → Records → Add record → Type `CNAME`、Name `mingshi`、Target `mingshi-kline.pages.dev`、**Proxy status 开橙云（Proxied）**、TTL Auto → Save。
   - 如果 DNS 不在 Cloudflare 托管（比如你选了别家 DNS）：到那家加同一条 CNAME，名 `mingshi`、值 `mingshi-kline.pages.dev`（**值不要带 `https://`、不要带路径**）；裸域则用 Cloudflare 或支持 ALIAS/ANAME 的 DNS 提供商做 flatten。
5. 等证书：Custom domains 列表里该域会经历 `Initializing` / `Pending` → **Active**（通常 1–5 分钟；DNS 刚改可能要等解析生效，最长按 DNS TTL 算，最多几小时）。期间页面可能报「SSL handshake failed」，属于正常等待。
6. 如果**域名还是 Pending 状态**就把域加到 Pages：可以加，但会卡在「验证中」——先把 zone 弄成 Active 再来。
7. 验证（把域名换成你的）：
   ```bash
   D=mingshi.example.com
   curl -sI https://$D/ | grep -iE '^(HTTP/|cache-control|content-security-policy|x-frame-options|server)'
   # 期望：HTTP/2 200；cache-control: public, max-age=0, must-revalidate；有 CSP；x-frame-options: SAMEORIGIN
   curl -s -o /dev/null -w 'http %{http_code} -> https %{redirect_url}\n' http://$D/
   # 期望：http 301/308 跳到 https://$D/（Cloudflare 的 Always Use HTTPS 默认开启时）
   curl -sI https://$D/assets/fonts/noto-serif-sc-500.woff2 | grep -i cache-control
   # 期望：public, max-age=31536000, immutable
   ```
   浏览器点小锁看证书：签发者应为 Cloudflare 的通用证书（如 Google Trust Services / Let's Encrypt，取决于 Cloudflare 选择），域名匹配。
8. （可选）在 Cloudflare 该 zone → **SSL/TLS → Edge Certificates** 里把 **Always Use HTTPS** 打开（默认一般已开）、**Automatic HTTPS Rewrites** 打开；`HSTS` 等你确认全站 HTTPS 无问题后再开（`_headers` 里也留了注释版）。
9. （可选）**保留两处入口**：`mingshi-kline.pages.dev` 仍可访问（Cloudflare 不会关掉它），所以免费域名出问题时把用户导回 pages.dev 即可。
10. 换域名后的 SEO：`index.html` 里的 canonical / `og:url` 替换成最终域名（见 §4）后，搜索引擎会以新域名为准；`pages.dev` 上的旧地址仍存在，属重复内容但 canonical 指向新域即可，不必删除。若以后从旧自定义域名换到新域名，则应在 Cloudflare 用 **Redirect Rules** 把旧域 301 到新域（免费版自带少量 Redirect Rules 额度，单条规则够用；具体条数以控制台为准）。

### 3.B GitHub Pages（备选路径）

1. 仓库根目录：把 `CNAME.example` **复制/改名**为 `CNAME`（无扩展名），内容只留一行你的域名：
   ```
   mingshi.example.com
   ```
   ⚠️ 规则：一行、纯域名、**不带 `https://`、不带 `/`、不带端口**；不要在里面写注释（改名后多一行 `#` 注释会导致 GitHub Pages 解析失败）。`CNAME.example` 只是模板，不会生效；`CNAME` 才是生效文件。
   - 子域名用 `www.example.com` / `mingshi.example.com` 均可；裸域 `example.com` 也行（GitHub 会同时配 apex 的 A 记录）。
2. 推送到 `main`（工作流会自动把那一次提交重新部署；`CNAME` 已在制品里）。
3. 仓库 **Settings → Pages → Custom domain** 填同一个域名 → **Save**（等价于写 CNAME 文件；两者必须一致）。若提示要验证域名归属，按提示在 DNS 加一条 `_github-pages-challenge-<user>` 的 TXT 记录。
4. 到你的 DNS 服务商加记录（**如果域名托管在 Cloudflare，注意把代理（橙云）关掉，改成 DNS only**，否则 GitHub 的证书签发与验证会被 Cloudflare 代理干扰）：
   - 用子域名（推荐）：`Type CNAME`，`Name www`（或 `mingshi`），`Value <user>.github.io`（**不是** `https://…`，不要带仓库名，不要带路径）。
   - 用裸域：`A` 记录 4 条，值 `185.199.108.153`、`185.199.109.153`、`185.199.110.153`、`185.199.111.153`；以及 `AAAA` 4 条：`2606:50c0:8000::153`、`2606:50c0:8001::153`、`2606:50c0:8002::153`、`2606:50c0:8003::153`（GitHub 官方文档里的值，2027-01 仍在用；如文档更新以文档为准）。
5. 等 DNS 生效（Cloudflare 的 TTL 是 Auto，一般 1–5 分钟）→ 回 Settings → Pages，等 **DNS check successful** → 勾选 **Enforce HTTPS**（证书签发可能要几分钟到几小时；期间 Enforce HTTPS 可能点不了，等）。
6. 验证：
   ```bash
   curl -sI https://mingshi.example.com/ | grep -iE '^(HTTP/|server|cache-control|location)'
   # 期望：HTTP/2 200；server: GitHub.com；cache-control: max-age=600；**没有** content-security-policy（这是 GitHub Pages 的已知差异）
   ```
7. 注意：绑了自定义域名后站点从「子路径 `/<repo>/`」变成「根路径 `/`」；本站全是相对路径，两者都能正常工作（已在 `DEPLOY-FREE.md` §4 说明）。
8. 回退：删掉 `CNAME` 文件并 push + 清空 Settings 里的 Custom domain，就回到 `https://<user>.github.io/<repo>/`。

### 3.C 常见报错对照

| 现象 | 多半是 | 处理 |
|---|---|---|
| Pages 里「Custom domain」一直 Pending / 证书签不下来 | 域名 zone 不是 Active；或 DNS 还没传播；或 CNAME 写成了 `https://xxx.pages.dev` | 等 zone Active；用 `dig +short mingshi.example.com CNAME` / `nslookup -type=CNAME` 看是否解析到 `mingshi-kline.pages.dev`；去掉协议头、路径、结尾多余的点 |
| Cloudflare 加站点后一直 Pending | NS 没填对 / 填在注册商的其他字段 / 用了未进 PSL 的后缀 | 回 DigitalPlat 面板核对两条 NS；换 `.dpdns.org`；等满 24h 再判断 |
| 浏览器「您的连接不是私密连接」 | 证书没签完；或 GitHub Pages 没勾 Enforce HTTPS；或 Cloudflare 代理与 GitHub 证书冲突 | 等 10 分钟；GitHub 路径下把 Cloudflare 代理改成 DNS only |
| 访问显示 Cloudflare 的 "Error 522/523" | 回源（GitHub Pages）连不上，或 CNAME 指向错 | 检查 CNAME 值是不是 `<user>.github.io`；先用 `*.github.io` 原地址确认站点本身是通的 |
| 微信里打开提示风险/被拦截 | 免费后缀/新域名信誉低；或被举报 | 换 `pages.dev` 或买 `.com`；微信内可点「继续访问」验证是否只是提示 |
| 换域名后老用户说「我的命盘没了」 | `localStorage` 按域名隔离（见 §0 警告） | 提前公告；后续做导出/导入功能 |

---

## 4. 上线后必做：替换 `__SITE_URL__`（🟡 eng-index 负责，部署方只提醒）

`index.html`、`robots.txt`、`sitemap.xml` 里共有 **10 处** `__SITE_URL__` 占位（截至 2027-01-01：`index.html` 6 处 = canonical / og:url / og:image / twitter:image / JSON-LD 等；`robots.txt` 1 处 = Sitemap 行；`sitemap.xml` 3 处 = 三个 `<loc>`）。

- 确定最终网址后，把它全局替换为**主机名**（不带 `https://`、不带结尾 `/`，例：`mingshi-kline.pages.dev` 或 `mingshi.example.com`）——从模板 `https://__SITE_URL__/` 可以看出这是留给 host 的位置。
- 替换命令（跨平台；会改源文件，由 eng-index 执行并复核 diff；详见 `DEPLOY-FREE.md` §7）：
  ```bash
  node -e "const fs=require('fs');const u=process.argv[1];for(const f of ['index.html','robots.txt','sitemap.xml']){if(!fs.existsSync(f))continue;const s=fs.readFileSync(f,'utf8');const n=s.split('__SITE_URL__').join(u);if(n!==s)fs.writeFileSync(f,n);console.log(f,'replaced')}" mingshi.example.com
  grep -rn "__SITE_URL__" index.html robots.txt sitemap.xml   # 应无输出
  ```
- 残留占位的后果：分享卡（微信/微博/Twitter 的预览标题图）取不到 `og:image` → 显示成纯文字链接；canonical 指向不存在的域名 → 搜索引擎可能选错规范网址；sitemap 全是无效 URL → 提交会被拒。
- 之后每次重新打包部署（`DEPLOY-FREE.md` §2/§3）。**换域名 = 再替换一次 + 重新部署。**

---

## 5. SEO 提交（全部免费，约 15 分钟）

前置：§4 的占位已替换并重新部署；`https://<域名>/sitemap.xml`、`https://<域名>/robots.txt` 能正常打开（`curl -s -o /dev/null -w '%{http_code}\n'` 为 200）。

### 5.1 Google Search Console（GSC）

1. <https://search.google.com/search-console/> → 添加资源 → 推荐选 **网域（Domain）** 属性（覆盖所有子域与协议，一次搞定）。
2. 验证：GSC 给一条 `google-site-verification=…` 的 TXT 记录 → 到 Cloudflare DNS → Records → Add record → Type `TXT`、Name `@`、Content 粘贴那串值 → 保存 → 回 GSC 点「验证」（通常 1–3 分钟）。
   - 如果域名不在 Cloudflare 托管，就把 TXT 加在你 DNS 所在商那里。
3. 左侧 **Sitemaps** → 填 `sitemap.xml` → 提交 → 状态应为「成功」。
4. **网址检查** → 输入 `https://<域名>/` → 「请求编入索引」。
5. 等 1–7 天收录；可在「效果/网页」里看。

### 5.2 Bing Webmaster Tools（顺带覆盖 Bing / Copilot）

1. <https://www.bing.com/webmasters/> → 可以直接 **从 Google Search Console 导入**（最省事，免验证）或手动验证。
2. 提交 `sitemap.xml`（导入时通常会带上）。

### 5.3 百度搜索资源平台（面向大陆用户，重要但别期待快）

1. <https://ziyuan.baidu.com/> → 用户中心 → 站点管理 → 添加网站（`https://<域名>/`）。
2. 验证方式三选一：**文件验证**（下载 baidu 给的 `baidu_verify_xxxx.html` 放仓库根目录 → 会被自动打包上线）、**HTML 标签验证**（加 meta，由 eng-index 改 index.html）、**CNAME 验证**（在 DNS 加一条 baidu 给的 CNAME；与 Pages 自带 CNAME 不冲突时可用）。
3. 验证通过后 → **普通收录 → sitemap** → 提交 `https://<域名>/sitemap.xml`；也可用「API 提交」做主动推送（需要 token，可选）。
4. 用「抓取诊断」测试百度蜘蛛能否抓到首页；若抓取失败，多半是托管线路对百度不友好 → 考虑换自定义域名 + Cloudflare，或以后走大陆节点（需备案）。
5. 诚实预期：百度对 `*.pages.dev` / `*.github.io` 这类共享子域名收录意愿低、周期长（数周），自定义域名会好一些；不保证收录。Google/Bing 收录通常几天内。

### 5.4 其他检查

- **分享卡片**：把网址发到微信文件传输助手/QQ 群，看是否出现标题 + `og-cover.png` 大图；不出现就是占位没替换或域名被拦（换域名测试）。
- **`robots.txt`** 已允许全站抓取并声明 Sitemap（见文件内容）；不要加 `Disallow: /`。
- **预览地址**（`<hash>.mingshi-kline.pages.dev`）不要提交给搜索引擎；如果担心被收录，可在 `_headers` 里加一条针对预览域名的 `X-Robots-Tag: noindex`（参考 Cloudflare 文档的 `https://:project.pages.dev/*` 写法；注意生产域名是你想收录的那个，别一刀切）。
- **不要**在换域名前大规模投放/推广（原因见 §0 的 localStorage 警告）。

---

## 6. 一页行动清单

**用户/主理人需要亲自做的（需要账号与授权，工程师不能代做）：**

- [ ] 注册 GitHub 账号（已有则跳过）→ 建仓库并授权推送/授权 Cloudflare 读取（Cloudflare 首次 Connect to Git 时会引导授权，只选这一个仓库）。
- [ ] 注册 Cloudflare 账号（邮箱即可，不绑卡）→ 建 Pages 项目（`DEPLOY-FREE.md` §3.A-1 或 A-2）。
- [ ] 决定域名档位：① `pages.dev` 直接用 / ② 申请 DigitalPlat `*.dpdns.org`（要 GitHub 授权验证）/ ③ 自费 `.com`。**建议先 ① 上线，再并行 ②。**
- [ ] 若走 ②：DigitalPlat 注册 + GitHub 验证 + 提交域名 +（拿到后）把 NS 指到 Cloudflare 并等 Active。
- [ ] 把最终选择的域名告诉 eng-index/主理人 → 由其替换 `__SITE_URL__` 并重新部署。
- [ ] 用微信/QQ/手机流量各实测一次链接与分享卡片。

**工程师已就绪的：**

- [x] `_headers`（Cloudflare Pages 安全头 + 缓存策略，16 条规则，已静态校验）
- [x] `.github/workflows/pages.yml` + `.nojekyll` + `CNAME.example`（GitHub Pages 备选路径）
- [x] `docs/DEPLOY-FREE.md`（三种部署方案 + 验证命令 + CSP 第三方加白 + 备案说明）
- [x] 本文（域名档位、DigitalPlat 申请、绑 Cloudflare Pages / GitHub Pages、SEO 提交）

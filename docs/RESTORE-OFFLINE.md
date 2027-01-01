# 命势 K-LINE · 断网 / 离线 / 全新机器 恢复手册（RESTORE-OFFLINE）

> 更新：2027-01-01 ｜ 作者：bk-offline（配合 e-beacon 灾备）｜ 上游：`docs/RESTORE.md` §3、`.workbuddy/eternity/BRIEF.md` §0
> 适用：主理人的电脑坏了 / 丢了 / 断网，手里只剩一个 `beacon-*.zip`（U 盘、网盘、加密归档都行）；或要在没有互联网的机房里把站点与账本按档案重建。
> 有网时的标准接管见 `docs/RESTORE.md`；本手册只补「没网 / 没 Node / 没账号」这三段。命令分开标注 **PowerShell** 与 **bash**，可整块复制。

## 0. 先说实话：什么能恢复、什么不能

| 你手里有 | 结果 |
|---|---|
| `beacon-*.zip`（任一版本） | 可恢复：站点成品 `dist/`、源码 `assets/` 与根目录 `*.html`、`docs/`、`tools/`、`.github/workflows/`、`ops-worker/`、角色档案与提示词、`MANIFEST.json`、`RESTORE.txt`、脱敏 `ledger-sample.json`。包里没有模型权重（权重从未导出）：它带的是「数字员工档案与自动化」= 提示词 + 流程脚本 + 记忆 |
| 没有 zip、没有源码包、也没有仓库镜像 | **无法重建**。zip 是唯一的源码载体；既丢了 zip 又进不了仓库，只剩已上线的 `dist/` 能继续服务，改不动、发不了码、跑不了回归 |
| zip + 有私钥离线备份 | 可继续发码（且备份的公钥与 `assets/js/video-pay.js` 的 `PUBLIC_KEY_JWK` 配对时才有效） |
| zip、**没有私钥备份** | 已发出的码在 `exp` 之前仍可验证（公钥还在前端）；**不能新签发同私钥的码**。只能人工轮换密钥对：`--init` 出新密钥 → 用 `--print-jwk` 的新公钥整行替换 `PUBLIC_KEY_JWK` → 重新部署 → 公告并给已购用户补发。口径见 `docs/PAY.md`、`docs/RESTORE.md` §3.2；若仓库后续产出 `docs/BACKUP.md`，以它为准 |
| zip、**没有外部账号 / Secrets** | 「关电脑也在跑」的云端部分**无法启用**：没有 GitHub 仓库就没有 cron 与自动发布，没有 Cloudflare 账号就没有 Worker `/issue` 与 Pages，没有 `LLM_API_KEY` 就没有模型报告。能做的只有：把 `dist/` 手工放到任意静态服务器（BRIEF §0） |

## 1. 10 分钟离线恢复清单（第 1–4 步全程不需要网络）

**第 1 步 · 解压到空目录**（下面的例子用 `beacon-20270101-1232.zip`，换成你手里的名字）

```powershell
# PowerShell（Windows 自带，离线可用）
Expand-Archive -LiteralPath .\beacon-20270101-1232.zip -DestinationPath .\restore -Force
(Get-ChildItem .\restore -Recurse -File).Count        # 期望 159 = 158 个载荷文件 + MANIFEST.json
```

```bash
# bash（Git Bash / macOS / Linux），在 zip 所在目录执行
mkdir -p restore && unzip -q beacon-20270101-1232.zip -d restore && find restore -type f | wc -l   # 期望 159
# 若 tar -xf 报 not a tar archive（本机实测会），按 §6 换 unzip 或 Expand-Archive
```

**第 2 步 · 校验**（对照包内 `MANIFEST.json`：`files[].path` / `bytes` / `sha256`，`fileCount`=158，`entryCount`=159）

```powershell
# PowerShell 抽检：哈希应与 MANIFEST.json 里对应 path 的 sha256 完全相同（小写十六进制）
(Get-FileHash .\restore\tools\treasury.mjs -Algorithm SHA256).Hash.ToLower()
(Get-Content .\restore\MANIFEST.json -Raw | ConvertFrom-Json).fileCount        # 期望 158
```

```bash
# 全量核对：Python 3 一行（在 restore 的上一级目录执行；输出 bad 0 才算过）
python -c "import json,hashlib,os,sys;m=json.load(open('restore/MANIFEST.json',encoding='utf-8'));bad=[f['path'] for f in m['files'] if not os.path.isfile('restore/'+f['path']) or hashlib.sha256(open('restore/'+f['path'],'rb').read()).hexdigest()!=f['sha256']];print('expected',m['fileCount'],'checked',len(m['files']),'bad',len(bad),bad[:5]);sys.exit(1 if bad else 0)"
unzip -l beacon-20270101-1232.zip | grep -Ei 'keys/|\.pem|\.key|\.env|node_modules|copyright/'   # 应零命中
```

**第 3 步 · 检测 Node**

```bash
node -v        # 期望 v18 及以上（本机 v22）；报「command not found」= 没装，走纯静态路线
```

| 功能 | 有 Node（≥18） | 没有 Node（纯静态路线） |
|---|---|---|
| 打开站点：首页 / `privacy.html` / `terms.html` / `licenses.html` | 可以 | 可以（纯 HTML + CSS + JS） |
| 解锁码兑换、验签、解锁面板 | 可以 | 可以（浏览器 WebCrypto 完成，零请求） |
| 打包 `dist/`、`qa` 回归、发码、记账月结、占位符脚本 | 可以 | **不可以**（都是 `tools/*.mjs`，等装 Node 或换机器再补） |

**第 4 步 · 本地预览**

```bash
# 有 Node：在解压目录里执行（serve.mjs 托管项目根，默认端口 4173，只监听本机）
node tools/serve.mjs                 # 打开 http://localhost:4173/
# 无 Node：只要 Python 3.7+
python -m http.server -d dist 8080   # 打开 http://localhost:8080/
# npx serve dist 也能用，但它要联网下载包，断网时不可用
```

**第 5 步 · 上线（这步要网络；没网就拷 `dist` 给内网静态服务器）**

- Cloudflare Pages：控制台 → Workers & Pages → Create → Pages → 直接上传，把 `restore/dist` 整个文件夹拖进去（`_headers` 里的 CSP 只在 Cloudflare 生效）。
- GitHub Pages：新建 public 仓库 → 推 `main` → Settings → Pages → Source 选 GitHub Actions；仓库里 `pages.yml` 与 `deploy-pages.yml` **只留一个生效**（`docs/HOSTING-FREE.md` §1）。

```bash
cd restore && git init -b main && git add -A && git commit -m "restore from beacon"
git remote add origin https://github.com/<你的账号>/mingshi-kline.git && git push -u origin main
```

## 2. 恢复联网后：重建运行环境

```bash
npm ci                            # 只有 qa / 打包 / 字体等工具需要依赖；站点运行时零 npm 依赖
node tools/copyright-check.mjs    # 纯静态自查，秒级
node tools/qa.mjs                 # 端到端回归，需本机 Chrome/Edge；全绿才算「可发」
node tools/pack-dist.mjs          # 重新生成 dist/（包里的 dist 是导出时快照，可能落后于源码）
```

断网时怎么跳过：不跑 `npm ci`，直接 `python -m http.server -d dist` 先把站开起来；`qa`、`pack-dist`、`gen-license`、`treasury` 全是 Node 脚本，等有 Node 有网再补。

**必须人工补的 Secrets（包里一个都没有，详见 `docs/ETERNITY-CHECKLIST.md` §2）**

| Secret | 放到哪 | 必填？ | 来源 |
|---|---|---|---|
| `LLM_API_KEY` | GitHub 仓库 Actions secrets | 否（不配＝模型报告跳过，脚本照跑） | 用户自备的外部模型 API key |
| `LLM_BASE_URL` / `LLM_MODEL` | 同上 | 否 | 所选服务商文档 |
| `ADMIN_SECRET` | Cloudflare Worker secret（`wrangler secret put`） | 要云端 `/issue` 则必填 | 自己生成的随机串，存密码管理器 |
| `LICENSE_PRIVATE_JWK` / `LICENSE_PUBLIC_JWK` | 同上 | 要云端发码必填 | 由离线备份的私钥导出的 JWK |
| `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID` | 本机 wrangler 环境或 GitHub secrets | 否 | Cloudflare 控制台，最小权限 |

**放回账本与私钥：它们在包里「不在」，必须从离线备份拷回**

```powershell
# PowerShell（把 D:\offline-backup 换成你自己的离线备份路径）
Copy-Item D:\offline-backup\ledger.json              .\.workbuddy\ops\treasury\ledger.json
Copy-Item D:\offline-backup\license-private.pem      .\.workbuddy\media\keys\license-private.pem
Copy-Item D:\offline-backup\license-public.jwk.json  .\.workbuddy\media\keys\license-public.jwk.json
```

```bash
# bash（/media/usb/backup 换成你的离线备份挂载点）
cp /media/usb/backup/ledger.json             .workbuddy/ops/treasury/ledger.json
cp /media/usb/backup/license-private.pem     .workbuddy/media/keys/license-private.pem
cp /media/usb/backup/license-public.jwk.json .workbuddy/media/keys/license-public.jwk.json
```

没有账本备份时，先用包内 `ledger-sample.json` 起步（**它是脱敏示例，不是真实账目**，真实流水要按 `docs/TREASURY.md` 重记）。私钥只放本机 `.workbuddy/media/keys/`，不提交、不进包、不贴聊天。

## 3. 手工应急路径（无 Node、无网络也能做）

1. **核对公钥**：任意编辑器打开 `assets/js/video-pay.js`，文件开头（本仓库副本在第 7 行，以 `var PUBLIC_KEY_JWK` 那一行为准）是 `var PUBLIC_KEY_JWK = {"kty":"EC","crv":"P-256","x":"…","y":"…"};`，把它与离线备份里 `license-public.jwk.json` 的 `x` / `y` 逐字比对（公钥本可公开，这步是核对，不是取密钥）。
2. **已发的码仍可兑换**：验签由用户浏览器完成，恢复后的静态站只要 `PUBLIC_KEY_JWK` 没变，未过期的码照常生效（离线码无法远程吊销，这是设计如此）。
3. **新码只能等**：① 恢复 Node 后 `node tools/gen-license.mjs --plan month --days 30 --note "渠道+订单号"`；或 ② 云端 Worker `POST /issue`（要网络与 `ADMIN_SECRET`）。
4. **记账**：无 Node 时先用表格记「时间 / 套餐 / 金额 / 渠道 / 订单号 / 码后 6 位」，恢复后 `node tools/treasury.mjs --add …` 补录；只记订单与渠道，不记姓名、手机号。
5. **占位符**：包内 `index.html` 仍有 6 处 `__SITE_URL__`，`privacy.html` 有 `__OPERATOR__` 与 `__CONTACT_EMAIL__`。无 Node 时用编辑器逐处替换成真实值；有 Node 时 `node tools/set-site-url.mjs <域名>` 再重新打包。
6. **客服话术（一行，照抄）**：「您好，发码因维护延迟，我们会在您付款后 24 小时内把解锁码发到您的联系方式；您手里已有的解锁码在到期前仍可正常兑换。」
   时限口径按 `docs/TREASURY.md` §2「24 小时内发解锁码」；确实做不到就先道歉、给新时限，不空口承诺。

## 4. 离线「交接信封」模板（密封保存：只写「在哪」，不写密钥值）

打印两份，一份随身、一份交可信亲友。信封里**不写任何密钥、口令、恢复码本身**，只写存放处。

- GitHub：仓库地址、默认分支、public 还是 private、账号恢复码存在哪
- 托管平台：Cloudflare 账号邮箱（不写密码）、Pages 项目名、DNS 由谁管、域名注册商与域名到期日
- 私钥：介质编号或密码管理器条目名、两份副本各在哪、最近一次核对公钥的日期
- 账本：`ledger.json` 最近备份日期与存放处
- 灯塔包：最后一个 `beacon-*.zip` 的日期与存放处（建议两地各一份）
- 联系邮箱：`__CONTACT_EMAIL__` 的实际值与登录方式存放处
- 最近一次「解压 → 校验 → 开站 → 兑一枚旧码」演练日期：`YYYY-MM-DD`，结果与卡住的地方；启封记录另附

## 5. 恢复检查清单（逐项勾，没勾完不算恢复完成）

- [ ] 1 zip 有第二份副本（异地盘或网盘），文件名带日期
- [ ] 2 解压到空目录，文件数 = `fileCount` 158 + `MANIFEST.json` 1 = 159
- [ ] 3 MANIFEST 抽检或全量 sha256 一致（`bad 0`）
- [ ] 4 包内无私钥、无依赖：`keys/` `.pem` `.key` `.env` `node_modules` `copyright/` 零命中
- [ ] 5 `node -v` 结果已记录（≥18，或「没装」）
- [ ] 6 本地能打开首页、`privacy.html`、`terms.html`、`licenses.html`
- [ ] 7 浏览器 F12 控制台无报错，能排盘
- [ ] 8 用一枚已发出的旧码兑换成功（证明 `PUBLIC_KEY_JWK` 与当初一致）
- [ ] 9 占位符 `__SITE_URL__` / `__OPERATOR__` / `__CONTACT_EMAIL__` 已全部替换
- [ ] 10 有网后 `npm ci` 成功
- [ ] 11 `node tools/qa.mjs` 全绿；跑不了要写明「无浏览器，以 qa 未跑 + copyright-check 通过」并记档
- [ ] 12 `node tools/pack-dist.mjs` 成功，`dist/` 是重新生成的
- [ ] 13 账本已放回 `.workbuddy/ops/treasury/ledger.json`，最后一笔与收款渠道后台对得上
- [ ] 14 私钥与公钥已放回 `.workbuddy/media/keys/`，`node tools/gen-license.mjs --verify "<旧码>"` 有效
- [ ] 15 `node tools/gen-license.mjs --plan month --days 1 --note "恢复自测"` 能出码且站内可兑换（自测码不外发）
- [ ] 16 Secrets 已按 §2 表格补齐，或明确写「暂不启用云端」
- [ ] 17 交接信封已更新，写上本次演练日期
- [ ] 18 在 `.workbuddy/ops/reports/YYYY-MM-DD-恢复演练.md` 留档：做了哪些、卡在哪

## 6. 常见故障

| 现象 | 处理 |
|---|---|
| `tar -xf beacon.zip` 报不是 tar 归档 | 改用 `unzip`（bash）或 `Expand-Archive`（PowerShell） |
| `Expand-Archive` 报目标已存在或权限不足 | 换一个空目录；别覆盖正在用的旧 `restore/`；必要时结尾加 `-Force` |
| 本地服务起不来或端口被占 | 确认在解压目录里执行、Python 3.7+；换端口：`python -m http.server -d dist 8090` 或 `node tools/serve.mjs 4180` |
| 页面样式或脚本 404 | 多半是目录不对：确认在解压目录里起服务且 `-d` 指向含 `index.html` 的 `dist`；别只把 `index.html` 单独拷走，也别用 `file://` 双击打开 |
| 兑换提示「当前环境无法校验解锁码」 | 该浏览器在此来源下没给 `crypto.subtle`；改用 `http://localhost` 或 https 访问 |
| 解压后 `node tools/qa.mjs` 报找不到模块 | 还没 `npm ci`；离线时先跳过 qa，先开站 |
| 旧码提示无效或过期 | 先看 `exp` 是否已过，再比 `PUBLIC_KEY_JWK` 的 `x` / `y` 与 `license-public.jwk.json` 是否一致 |

## 7. 红线

- 不在任何文档、报告、截图里写私钥、密码、恢复码、`ADMIN_SECRET` 的值；公钥（`PUBLIC_KEY_JWK`）可公开。
- 不写任何保证性、封顶式的承诺；能恢复的前提是「zip 在 + 私钥备份在 + 账号拿得回」，三者缺一就如实说缺哪一样。
- 不把 `.workbuddy/`、`tools/`、`docs/`、`copyright/`、`node_modules/` 直接放上公开站点，上线只发 `dist/`。
- 相关：`docs/RESTORE.md`、`docs/PAY.md`、`docs/TREASURY.md`、`docs/HOSTING-FREE.md`、`docs/ETERNITY-CHECKLIST.md`；机检 `node .workbuddy/eternity/tests/offline-doc-check.mjs`。

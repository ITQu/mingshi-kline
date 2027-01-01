# 命势 K-LINE · 异地容灾与 3-2-1 备份手册（BACKUP）

> 更新：2027-01-01 ｜ 作者：bk-mirror（灯塔备份小组）｜ 配合：e-beacon 灯塔包、e-host 双托管/镜像、e-memory 恢复手册
> 适用范围：把「上线 + 运营所需的一切」按 **3-2-1 原则**存到 ≥3 个地方，并证明每一份都能恢复。
> 相关：`docs/RESTORE.md`（有网时 10 分钟接管）、`docs/RESTORE-OFFLINE.md`（断网/无 Node 离线恢复）、`docs/HOSTING-FREE.md` §4–§5（双托管切流、`git push --mirror`）、`docs/PAY.md`（私钥与发码）、`docs/COPYRIGHT.md`（存证）。
> 命令在仓库根目录执行；Windows 的 PowerShell 片段单独标注。所有免费额度、平台规则**以官网/控制台为准**（文中数字为 2027-01-01 的了解）。

## 0. 一句话

**备份不是「多存一份」，而是「在原件、账号、本机三样同时没了之后，仍然能重来」。** 本文只管「存什么、存几份、放哪、多久一次、怎么加密、丢了多少、多久恢复、怎么证明活着」；具体怎么把站重新发出来，看 `docs/RESTORE.md` 与 `docs/RESTORE-OFFLINE.md`。

## 1. 3-2-1 原则落地表

- **3 份副本**：① GitHub 仓库 ② 第二平台镜像（GitLab / Codeberg，`git push --mirror`）③ 离线加密归档（灯塔包 + 账本 + 密钥备份）。
- **2 种介质**：云端（GitHub / GitLab / Codeberg）+ 本机磁盘 / U 盘 / 移动硬盘（可再加网盘「只放密文」）。
- **1 份异地**：另一平台的机房（镜像）、或离线介质放在**另一处物理地址**（不要和电脑同屋同抽屉）。

| 副本 | 放什么 | 谁做 | 多久一次 | 命令 / 操作 | 免费额度提醒（以官网为准） |
|---|---|---|---|---|---|
| ① GitHub 仓库（唯一真相源） | 源码、`assets/`、`tools/`、`docs/`、`ops-worker/`、`.github/workflows/`、`LICENSE` 等 | 磐石 / 掌柜（任何提交者） | 每次提交（日常 push） | `git add -A && git commit -m "…" && git push origin main` | 公开仓库免费；私有仓库 Actions 每月 2000 分钟（需降频并 `timeout-minutes`）；不依赖试用 |
| ② 第二平台镜像 | 与 ① 相同的 git 引用（分支 + 标签） | 磐石（命令）+ 主理人（账号） | 每季度 ≥1 次（建议每月发版时顺手推，把代码 RPO 压到 ≤1 月） | `git push --mirror gitlab && git push --mirror codeberg`；核对 `git ls-remote --heads --tags gitlab \| sort -k2 \| sha256sum` 与 origin 一致 | GitLab / Codeberg 免费账号可建公开仓库；私有仓库与 CI 分钟数各有上限，以官网为准；镜像只备份**代码**，不是托管承诺 |
| ③ 离线加密归档 | 灯塔包 `beacon/beacon-*.zip` +（单独加密的）`ledger.json` + 私钥/公钥备份 + 记忆 + 恢复码清单 | 掌柜（月结时）+ 磐石；主理人本人确认落盘 | 每月 1 日（随月结）；密钥与恢复码每半年 | `node tools/beacon-export.mjs` → 见 §3 打包加密 → 拷入 U 盘/移动硬盘（另一处） | 完全免费；成本是介质本身（U 盘/移动硬盘） |

**脚本能做的只是打包与校验；把介质放到另一个地方、把口令记住，只能由人做。**

## 2. 不可再生资产清单与保管规则

「不可再生」= 丢了不能靠 `npm ci`、不能靠重新部署、不能靠免费平台补回来。

| 资产 | 位置 | 进仓库？ | 进 beacon 包？ | 保管规则 |
|---|---|---|---|---|
| **解锁码私钥** | `.workbuddy/media/keys/license-private.pem`（PKCS8 PEM，ECDSA P-256） | **绝不**（`.workbuddy/` 被 `.gitignore` 忽略；也禁止 `git add -f`） | **绝不**（`beacon-export.mjs` 排除规则已屏蔽 `.workbuddy/media/keys/`、`*.pem`、`*private*`） | 本机一份工作副本 + **离线加密备份两处**（如 U 盘 + 移动硬盘/保险柜，或密码管理器附件）；不进 `dist/`、不进 `copyright/`、不进聊天/截图/工单/网盘公开链接 |
| 公钥文件 | `.workbuddy/media/keys/license-public.jwk.json`；同一把公钥以 `var PUBLIC_KEY_JWK` 写在 `assets/js/video-pay.js` 顶部 | 公开信息，前端本就公开 | 被排除（与私钥同目录） | 备份只为「核对与换机」；恢复后必须核对 `node tools/gen-license.mjs --print-jwk` 与 `video-pay.js` 一致 |
| **账本** `ledger.json` | `.workbuddy/ops/treasury/ledger.json`（截至 2027-01-01 12:50 尚未产生，第一笔成交后出现） | **不**（含经营数据） | **不**（包里只放脱敏的 `ledger-sample.json`） | 每月 1 日随月结做密文备份；每笔成交即 `node tools/treasury.mjs --add …` 追加到本机；**公开只发脱敏摘要**（月份、笔数、金额合计、分账比例），不公开订单备注原话、渠道账号、客户信息 |
| **`.workbuddy/` 记忆与报告** | `.workbuddy/eternity/*.md`、`.workbuddy/eternity/state/`、`.workbuddy/ops/roster.md`、`.workbuddy/ops/reports/`、`.workbuddy/ops/treasury/`、`.workbuddy/obs/` | **不**（整目录被 `.gitignore` 忽略）→ **镜像里没有记忆** | 部分：包含 `.workbuddy/eternity/`（顶层报告、state、tests）与 `ops/roster.md`；**不含** `ops/reports/`、`ops/treasury/ledger.json`、`obs/` | 每月 1 日把 `.workbuddy/` 其余部分打进 §3 的私有加密包；只镜像 GitHub 不等于备份了记忆 |
| `copyright/` 权利存证 | `copyright/`（含源码全文与存证清单） | **不**（`.gitignore` 忽略） | **不**（明确排除） | 主理人另存一份加密包（与私钥分开存）；可用 `node tools/copyright-pack.mjs` 重新生成，但登记材料原件不可再生 |
| **域名账户与 DNS 权限** | 注册商账号、Cloudflare 账号与 DNS 记录 | — | — | 2FA 全开；**到期日记入日历**（提前 30 天续费）；把「注册商 / 到期日 / DNS 由谁管」写进离线交接信封（`docs/RESTORE-OFFLINE.md` §4） |
| **GitHub / Cloudflare 账号** | 登录密码 + 2FA + **恢复码** | — | — | 恢复码打印或存密码管理器，**每半年重新生成**并确认旧码失效；不与域名、邮箱复用同一密码 |
| **`__CONTACT_EMAIL__` 邮箱** | 站点对外联系邮箱 | 占位符在仓库里 | — | 该邮箱常是其他账号的找回入口：单独强密码 + 2FA；收件权限交接写进 `docs/RESTORE.md` §4A |
| 云端 Secrets | GitHub `LLM_API_KEY`；Worker `ADMIN_SECRET`、`LICENSE_PRIVATE_JWK`、`LICENSE_PUBLIC_JWK` | 绝不 | 绝不 | 值记在密码管理器（与密文口令分开）；换环境时按 `docs/RESTORE.md` §3.2 重新录入 |

### 2.1 私钥丢失 / 泄露怎么办（只能人工）

- **丢了、但有离线备份**：把备份拷回 `.workbuddy/media/keys/license-private.pem`（和 `license-public.jwk.json`），跑 `node tools/gen-license.mjs --verify "<旧码>"` 与 `--print-jwk` 核对与 `video-pay.js` 一致即可继续发码。这是备份存在的主要理由。
- **丢了、也没有备份**：已售出的码**仍然有效**（前端 `PUBLIC_KEY_JWK` 还在，`exp` 前照常验签），但**无法再签发同一私钥的新码**。要恢复发码只能**轮换密钥对**：`node tools/gen-license.mjs --init` 生成新密钥 → `--print-jwk` 取新公钥 → 整行替换 `assets/js/video-pay.js` 的 `PUBLIC_KEY_JWK` → 重新部署 → 用 Worker 发码的还要 `npx wrangler secret put LICENSE_PRIVATE_JWK`（与 `LICENSE_PUBLIC_JWK`）同步为新值。**私钥、前端公钥、Worker Secret 三处必须一起换**，漏一处就会出现「签得出、验不过」或「验得过、签不出」。旧公钥签的码在新前端失效 → 公告并给已购用户补发。**此操作只能人工完成**（本机文件、仓库提交、账号控制台）。
- **怀疑泄露**：按轮换处理，已发出的码视为需补发（离线码无法远程吊销，见 `docs/PAY.md`）。

## 3. 加密与载体（可操作）

原则三条：**① 私钥、真实账本、恢复码只以密文离开本机；② 口令和密文不放同一处**（口令进密码管理器 + 纸质密封件存另一地点，不跟 U 盘放一起）；**③ 加密后先解一次**，解得开才算备份成功。

### 3.1 每月归档打包（Windows PowerShell，自带 `Compress-Archive`）

```powershell
# 在仓库根目录；把 D:\beacon-vault 换成你的离线介质盘符
$m = Get-Date -Format "yyyyMM"; $d = "D:\beacon-vault\$m"; New-Item -ItemType Directory -Force -Path $d | Out-Null
node tools/beacon-export.mjs                          # 产出 beacon\beacon-<日期>-<时分>.zip
Copy-Item .\beacon\beacon-*.zip $d -Force             # 灯塔包：对外可公开级别（不含私钥/真实账本）
# 私有包：私钥 + 公钥 + 真实账本 + 记忆（单独打成 private-<月>.zip，绝不外发）
Compress-Archive -Path .\.workbuddy\media\keys\license-private.pem, `
  .\.workbuddy\media\keys\license-public.jwk.json, `
  .\.workbuddy\ops\treasury\ledger.json, `
  .\.workbuddy\eternity, .\.workbuddy\ops\roster.md, .\.workbuddy\ops\reports, .\.workbuddy\obs `
  -DestinationPath "$d\private-$m.zip" -Force
Get-FileHash "$d\private-$m.zip" -Algorithm SHA256    # 记下哈希，填进 §6 演练记录
```

> `ledger.json` 或某目录尚不存在时 `Compress-Archive` 会报找不到路径：删掉那一项再打（保证已存在的先打包成功）。

### 3.2 加密：四种任选，`gpg` 对称加密为首选（本机已装，实测可加解密）

```bash
# A. gpg 对称加密（Git Bash 自带 /usr/bin/gpg，本机 GnuPG 2.4.9，2027-01-01 实测加密→解密 roundtrip 通过）
gpg --symmetric --cipher-algo AES256 --output "$d/private-$m.zip.gpg" "$d/private-$m.zip"
# 按提示输入口令两次（≥16 位随机短语，存密码管理器 + 纸质各一份）。
# 终端没出现输入提示时改用回环模式：gpg --pinentry-mode loopback --symmetric --cipher-algo AES256 -o X.gpg X
# ⚠ 桌面环境下 gpg 会弹出 GnuPG Pinentry 口令窗口（标题 Pinentry，请输 Passphrase ／ OK ／ Cancel）——这是 gpg 的正常口令输入框，不是病毒、不是系统弹窗，输入你设定的口令即可；
#   自动脚本 / CI / 无人值守 不要调用交互式 gpg（会卡在弹窗上），改用：gpg --batch --pinentry-mode loopback --passphrase-file <口令文件,权限收紧> --symmetric ... 或改用 7-Zip（-p 参数）
# 不要用 --passphrase 把口令写进命令行（会进 shell 历史）；它只适合自动化/自测。
rm "$d/private-$m.zip"                                # 只留密文；明文不进 U 盘/网盘
# 解密（换机 / 演练时）：
gpg --output private.zip --decrypt "$d/private-$m.zip.gpg"
```

```powershell
# B. 7-Zip（可选；本机 2027-01-01 未检测到 7z，装了才用）：AES-256 + 加密文件名
7z a -t7z -mhe=on -p "$d\vault-$m.7z" "$d\private-$m.zip"   # -p 不带值会提示输入口令
7z x "$d\vault-$m.7z" -o"$env:TEMP\drill"                    # 解密演练
```

- **C. `age`（可选，本机未安装）**：`age-keygen -o key.txt` 生成密钥对，`age -r <age1…> -o x.age x.zip`。公钥加密时不必带口令，但**丢了 `key.txt` 同样解不开**；装了再用，不装不勉强。
- **D. BitLocker To Go（Windows 专业版/企业版，可选）**：给整个 U 盘加密，多一层。管理员 PowerShell：`manage-bde -on E: -UsedSpaceOnly -RecoveryPassword`，再 `manage-bde -protectors -get E:` 查看恢复密钥 → **打印/抄下，与 U 盘分开存**。家庭版没有 BitLocker，跳过即可。
- **口令保管**：进密码管理器（KeePassXC 等），再抄一份纸质密封放**另一处**；不写 U 盘标签、不存同目录 txt、不发聊天/邮件、不提交仓库。**丢了口令 = 这份备份不存在**（对称加密没有后门）。

- 离线介质：U 盘（随身/异地） + 移动硬盘（家中/办公室）各一份；网盘只上传 `*.gpg` / `*.7z` 密文，**不做公开分享链接**。介质会老化：U 盘/硬盘每 1–2 年换新并重拷；每年复盘时确认旧密文仍解得开。

## 4. 频率表（谁在什么时候做什么）

| 周期 | 时间点 | 动作 | 命令 / 产物 | 谁 |
|---|---|---|---|---|
| **每月 1 日**（随掌柜月结） | 与 `node tools/treasury.mjs --report --month YYYY-MM` 同一天 | ① 导出灯塔包 ② 打私有包并 gpg 加密 ③ 拷到一个离线位置（本月 U 盘、下月移动硬盘，轮换） ④ 记哈希 | `node tools/beacon-export.mjs`；§3.1–§3.2；演练记录表加一行哈希 | 掌柜（做包）+ 主理人（落盘） |
| **每季度** | 1/4/7/10 月第一个工作周 | ① 镜像推送并核对 ② **恢复演练**（§6） | `git push --mirror gitlab && git push --mirror codeberg`；§6 步骤 1–6 | 磐石（命令）+ 主理人（确认结果） |
| **每半年** | 1 月 / 7 月 | 重新加密离线密钥备份（新口令/新介质）、重新生成 GitHub 与 Cloudflare 恢复码、核对域名到期日 | §3.2；平台账号设置页 | 主理人本人（账号与密钥只能人工） |
| **每年** | 1 月 | 复盘：域名续费与证书、GitHub/Cloudflare 套餐与免费额度变化、LLM API 与介质费用、本文与 `docs/RESTORE.md` §4 的账号清单是否过期 | 更新本文与 `docs/RESTORE.md` §4 | 主理人 + 磐石起草 |

## 5. RPO / RTO 表（业务口径，不夸大）

RPO = 最多丢多少数据；RTO = 从出事到恢复服务要多久。「按本手册做到位」前提下的大致范围：

| 场景 | RPO | RTO | 前提 / 说明 |
|---|---|---|---|
| 本机代码丢失（硬盘坏、误删工作区） | **≤ 1 天**（当天 push 过就在；未 push 的改动随本机消失） | 10–30 分钟（`git clone` 即可继续） | 每次提交都 push；`docs/RESTORE.md` §1 |
| GitHub 仓库整个没了（账号被封 / 误删） | **≤ 1 个月**（有镜像时回退到最近一次镜像推送；若按本文季度推送，最坏回退一个季度 → **建议镜像改每月推送**） | 30 分钟–2 小时（`git clone --mirror` → 推到新家 → 重连 Cloudflare Pages） | 镜像只在「另一平台账号还在」时有效；`docs/HOSTING-FREE.md` §5.4 |
| 账本 `ledger.json` 丢失 | **≤ 1 个月**（上月月结备份）；每笔成交后手工另存/抄录可降到接近 0 | 分钟级（把备份放回 `.workbuddy/ops/treasury/ledger.json`） | 没备份只能从收款渠道后台逐笔重记，费时且可能对不上 |
| 发码私钥丢失 | 不适用（丢的是「能力」不是「数据」） | **有离线备份：分钟级**；无备份：**人工轮换，数小时到数天**（改公钥、重部署、Worker Secret、公告、补发） | 已售码在 `exp` 前仍可验签；新码停发直到轮换完成。见 §2.1 |
| 主站宕机（Cloudflare Pages 故障） | 0（纯静态无状态） | 备用地址 `*.github.io` 平时就可用：**分钟级公告切换**；自定义域名 DNS 切到第二托管：**约 1–24 小时** | 依赖 DNS TTL 与 GitHub Pages 侧域名校验/证书签发等待；免费 DNS 无自动健康检查切换，只能人工或半自动改记录（`docs/HOSTING-FREE.md` §4.3–§4.4） |
| GitHub / Cloudflare 账号被停用 | 取决于镜像与灯塔包是否最新 | 数小时到数天（账号恢复或换平台重建） | 「人的事故」，只能账号持有人处理；期间另一个托管还活着则访客无感 |
| 整机损坏 / 被盗 | ≤ 1 个月（上次月度包） | 10 分钟–1 小时（解压 → 校验 → `npm ci` → `node tools/qa.mjs` → `node tools/pack-dist.mjs` → 部署） | 私钥与账本另从离线备份放回；`docs/RESTORE.md` §3.2 |
| 用户电脑关机 | 0 | 0 | 站点与 cron 在云端，不依赖本机（`docs/HOSTING-FREE.md` §6）；但本机不开就没有新的月度包 |

## 6. 恢复演练与验收（怎么证明备份是活的）

**没演练过的备份不算备份。** 每季度至少一次，任选一份离线包（两份介质轮流验），全程在临时目录里做，做完删掉明文。

```bash
# 1) 准备空目录并解出
mkdir -p .workbuddy/eternity/drill-tmp && cd .workbuddy/eternity/drill-tmp
unzip -q ../../../beacon/beacon-YYYYMMDD-HHmm.zip -d pkg && cd pkg

# 2) 文件数 + 逐文件 sha256 对照 MANIFEST.json（应输出 fileCount == files，checked N bad 0）
node -e "const fs=require('fs'),c=require('crypto');const m=JSON.parse(fs.readFileSync('MANIFEST.json','utf8'));const f=m.files;console.log('fileCount',m.fileCount,'files',f.length);let bad=0;for(const x of f){const p=x.path;if(!fs.existsSync(p)){console.log('MISSING',p);bad++;continue}if(c.createHash('sha256').update(fs.readFileSync(p)).digest('hex')!==x.sha256){console.log('MISMATCH',p);bad++}}console.log('checked',f.length,'bad',bad);process.exit(bad?1:0)"

# 3) 全部 JS 语法自检（应输出 js N bad 0）
node -e "const fs=require('fs'),cp=require('child_process');let n=0,bad=0;(function w(d){for(const e of fs.readdirSync(d,{withFileTypes:true})){if(['node_modules','.git'].includes(e.name))continue;const p=d+'/'+e.name;if(e.isDirectory())w(p);else if(/\.(mjs|js)$/.test(p)){n++;if(cp.spawnSync(process.execPath,['--check',p]).status!==0){bad++;console.log('SYNTAX',p)}}}})('.');console.log('js',n,'bad',bad)"

# 4) 回归与重建（新机器先 npm ci）
npm ci && node tools/qa.mjs && node tools/pack-dist.mjs

# 5) 站点存活（$S 换成主站与备站地址；首页/隐私/条款/许可应 200，/tools/qa.mjs 应 404）
for u in "$S/" "$S/privacy.html" "$S/terms.html" "$S/licenses.html" "$S/tools/qa.mjs"; do echo "$(curl -s -m 15 -o /dev/null -w '%{http_code}' "$u") $u"; done

# 6) 私有包：gpg 解密到本目录 → 核对私钥能验签一枚旧码（输出「有效」即可）→ 删掉演练目录明文
node tools/gen-license.mjs --verify "<任一枚已发出的码>"
cd ../../../.. && rm -rf .workbuddy/eternity/drill-tmp
```

可接受标准：2) `bad 0` 且 `fileCount == files.length`；3) `bad 0`；4) `qa` 全绿、`pack-dist` 成功；5) 四个 200、一个 404；6) 私有包解得开、旧码验签通过。任一项不过记「缺口」，下次月结前补上并**重做一次演练**。

### 6.1 演练记录表模板

记在 `.workbuddy/eternity/restore-check.md`（被 `.gitignore` 忽略的目录，随私有包一起备份）。每做一次追加一行：

| 日期 | 执行人 | 包路径 / 来源 | 文件数（MANIFEST / 实际） | 哈希核对 | 语法检查 | qa + pack-dist | 站点 200 | 旧码验签 | 结果 | 缺口与跟进 |
|---|---|---|---|---|---|---|---|---|---|---|
| 2027-02-01 | 主理人 | `E:\beacon-vault\202702\beacon-20270201-1015.zip` | 161 / 161 | bad 0 | bad 0 | 通过 | 4×200 + 404 | 有效 | 通过 | 无 |
| 2027-04-01 | ___ | ___ | ___ | ___ | ___ | ___ | ___ | ___ | 通过 / 不通过 | ___ |

（第一行仅为格式示例，数字以你当次实际输出为准。）

### 6.2 与另外两份恢复手册的分工

| 文件 | 回答的问题 | 什么时候看 |
|---|---|---|
| `docs/BACKUP.md`（本文） | 备份什么、存几份、放哪、多久一次、怎么加密、RPO/RTO、怎么演练验收 | 每月 1 日 / 每季度备份与复盘 |
| `docs/RESTORE.md` | **有网**时新机器/新维护者怎么 10 分钟接管（clone → `npm ci` → `qa` → `pack-dist` → 部署）、交接检查表、灾备分级 | 换人、换机、整机重装 |
| `docs/RESTORE-OFFLINE.md` | **断网 / 没有 Node / 只剩一个 zip** 时怎么离线还原、用 Python 起本地预览、离线交接信封 | 本机坏了又断网、离线机房 |
| `docs/HOSTING-FREE.md` §4–§5 | 双托管拓扑、DNS 切流步骤、`git push --mirror` 建镜像与从镜像恢复的具体命令 | 切流、建镜像、镜像恢复 |

## 7. 红线与诚实边界

1. **备份不等于永生**。备份只保证「材料还在、可以重来」；站点是否一直在线，取决于 GitHub/Cloudflare 账号有效、域名按时续费、免费额度政策不变、以及有人（或 cron）持续维护——这些不是备份能承诺的。
2. **加密备份丢了口令，就等于没有这份备份**。对称加密（gpg / 7-Zip / BitLocker）没有后门，也没有「官方找回」。
3. **私钥、真实 `ledger.json`、2FA 恢复码**：不进公开仓库（也不 `git add -f`）、不进 `dist/`、不进 beacon 包、不进 `copyright/`、不进未加密的网盘公开链接、不贴聊天/截图/工单。
4. 网盘只放**密文**，任何情况下不做公开分享链接；公开的账本只能是**脱敏摘要**。
5. **只镜像 GitHub 不等于备份了记忆**：`.workbuddy/` 被 `.gitignore` 忽略，镜像里没有账本、报告、观测记录，必须走 §3 的私有加密包。
6. 免费额度与平台条款会变；本文数字只是 2027-01-01 的了解，**以官网为准**；不依赖任何会过期试用的服务。
7. 不做「零风险」「一劳永逸」式的封顶承诺——本文只说「在……前提下，大约能恢复到什么程度」。
8. 账号、密钥、钱、实名**只能由人办**（BRIEF §0）。AI 能做的是把包打好、哈希算好、把演练脚本写成一行命令。

## 8. 可勾选检查清单

**一次性准备（首次）**
- [ ] GitLab、Codeberg 各建好空仓库并 `git push --mirror` 成功，`git ls-remote` 的 commit 与 GitHub 一致
- [ ] 确认 `.gitignore` 仍忽略 `.workbuddy/`、`copyright/`、`dist/`、`node_modules/`、`beacon/`，且历史里从未提交过私钥（`git log --all -- .workbuddy/media/keys` 应为空）
- [ ] 已跑通一次 `node tools/beacon-export.mjs`，把 zip 拷入离线介质
- [ ] 私有包已成功加密，并**解出来过一次**（§6）；明文已从 U 盘/网盘删除
- [ ] 加密口令已存密码管理器 + 纸质密封件，二者与密文**不在同一处**
- [ ] 私钥离线备份已做**两份**（两个不同物理位置）；`--print-jwk` 与 `video-pay.js` 的 `PUBLIC_KEY_JWK` 一致
- [ ] GitHub 与 Cloudflare 账号已开 2FA，恢复码已离线保存；域名到期日已进日历（提前 30 天提醒）
- [ ] `__CONTACT_EMAIL__` 邮箱能正常收件、已开 2FA、密码不与其他账号复用
- [ ] 演练记录表 `.workbuddy/eternity/restore-check.md` 已建立并填了首次演练

**每月 1 日（随掌柜月结）**
- [ ] `node tools/treasury.mjs --report --month YYYY-MM` 已跑，本月账本已入私有包
- [ ] `node tools/beacon-export.mjs` 打出新包，记下文件名与大小
- [ ] 私有包已加密并拷到离线位置（与上月轮换介质），明文已删
- [ ] 本月私有包哈希已记入演练记录表

**每季度**
- [ ] 镜像已推送并核对（`git push --mirror` + `git ls-remote … | sha256sum` 三方一致）
- [ ] 按 §6 做了一次恢复演练：`MANIFEST` 文件数吻合、sha256 `bad 0`、`node --check` 全过、`qa` 全绿、`pack-dist` 成功
- [ ] 主站与备站（`*.pages.dev` / `*.github.io`）均 200，`/tools/qa.mjs` 为 404
- [ ] 演练记录表新行已填，缺口已列跟进人

**每半年 / 每年**
- [ ] 私钥离线备份已用新口令/新介质重做，旧密文确认仍可解
- [ ] GitHub / Cloudflare 恢复码已重新生成，旧码作废
- [ ] 域名、HTTPS 证书、GitHub/Cloudflare 套餐与免费额度、LLM API 与介质费用已复盘
- [ ] 本文与 `docs/RESTORE.md` §4 的账号/路径/联系人信息已按现状更新

## 9. 相关文件

见文首「相关」；工具：`tools/beacon-export.mjs`、`tools/gen-license.mjs`、`tools/treasury.mjs`、`tools/pack-dist.mjs`、`tools/qa.mjs`、`tools/copyright-pack.mjs`。

# 灯塔包索引与版本台账（BEACON-INDEX）

> 本文件由 `node tools/beacon-index.mjs --write` 生成，请勿手改表格；要改口径请改脚本后重跑。
> 最近刷新：2027-01-01 12:58（Asia/Shanghai，UTC+08:00）　｜　扫描目录：`beacon/`　｜　登记包数：1（按导出时间倒序，最新包在最上）

## 1. 包列表

| 日期 | 包名 | 大小 | 文件数 | 状态 |
|---|---|---|---|---|
| 2027-01-01 | `beacon/beacon-20270101-1258.zip` | 6.42 MB（6,732,759 字节） | 200（条目 201） | 最新 · 与当前源码一致（比对 198 个文件） |

- **日期**：取自包名 `beacon-YYYYMMDD-HHmm.zip` 的导出时刻（本机时区 UTC+08:00）；包名不规范时退回 `MANIFEST.generatedAt` 或文件修改时间。
- **大小**：zip 文件本身字节数（不是解压后的载荷体积）。**文件数**：`MANIFEST.json` 的 `fileCount`（载荷文件数），括号内为 zip 实际条目数（正常 = fileCount + 1 个 `MANIFEST.json`）；包不可读时记 `—`。
- **状态**：`最新 · 与当前源码一致（比对 N 个文件）` / `最新 · 落后于当前源码（已过期 N 个文件）` / `历史包（未逐文件比对）` / `最新 · 不可用：原因`。只有导出时间最新的那一包参与 §2 的逐文件校验。

## 2. 最新包校验摘要

| 项 | 值 |
|---|---|
| 包名 | `beacon/beacon-20270101-1258.zip` |
| 导出时间 | 2027-01-01 12:58（取自包名）｜`MANIFEST.generatedAt` = `2027-01-01T04:58:39.817Z`（本机时间 2027-01-01 12:58） |
| zip 大小 | 6.42 MB（6,732,759 字节） |
| zip sha256（前 16 位） | `622678e3c5892bbc`（全量在 `--json` 的 `packages[].zipSha256`，也可用 `sha256sum <包>` 或 `certutil -hashfile <包> SHA256` 复算） |
| 包内条目 | 条目 201 个（载荷 200 + `MANIFEST.json`）｜含 `RESTORE.txt`：有｜含 `MANIFEST.json`：有 |
| 载荷总字节（解压后） | 9,642,447 字节（9.20 MB，不含 `MANIFEST.json`） |
| 占位符（待人工替换） | 179 处 / 40 个文件：`__SITE_URL__`×64、`__OPERATOR__`×52、`__CONTACT_EMAIL__`×63 |
| 包内自洽（zip 实际内容 vs MANIFEST 记录） | 通过：内容 sha256 一致 200/200；解压+CRC32 通过 200/200；zip 有但未登记 0；登记但 zip 缺失 0；解压/CRC 失败 0；计数不符 0 |
| 与当前工作区比对 | 一致 198 · 已过期 0 · 仅包内有 0 · 包内派生 2（合计 200） |
| 结论 | 最新包与当前源码一致：比对 198 个文件无差异 |

- **比对口径**：只比对「包内已有且当前工作区也有」的同名文件（按内容 sha256）；导出后工作区新增的文件不在比对范围。要判断「包是否落后」，看「已过期」是否大于 0。
- **仅包内有**：MANIFEST 登记、但当前工作区已不存在该路径的文件（导出后被删除或改名）。**包内派生**：导出时由脚本生成、工作区本就没有对应文件的条目（如 `RESTORE.txt`、`ledger-sample.json`）。

## 3. 如何使用

- 恢复见 `docs/RESTORE.md`（已存在）；断网 / 无 Node 的离线恢复见 `docs/RESTORE-OFFLINE.md`：解压到空目录 → 按 `RESTORE.txt` 校验 → `npm ci` → `node tools/qa.mjs` → `node tools/pack-dist.mjs` → 部署。
- 演练见 `docs/BACKUP.md`（已存在）。
- 校验见 `tools/beacon-audit.mjs`（已存在） / `tools/beacon-restore.mjs`（已存在）；可用：`node tools/beacon-audit.mjs`（审计最新包）、`node tools/beacon-restore.mjs --dry-run`（不落盘演练）；本页的 zip sha256 与逐文件比对由 `tools/beacon-index.mjs` 现算（zip 用流式 sha256；包内条目解压后逐个 sha256 并核 CRC32）。
- 导出新包：`node tools/beacon-export.mjs`（产物 `beacon/beacon-<YYYYMMDD-HHmm>.zip`；`beacon/` 已在 `.gitignore`，需要人另存到离线介质 / 网盘 / 私有 Release）。
- 刷新本页：`node tools/beacon-index.mjs --write`（不加只打印、不写文件；`--json` 机读；`--prune-candidate` 只列清理候选，不删任何包）。
- 边界：灯塔包不含私钥（`.workbuddy/media/keys/`、`*.pem`、`*.key`、`.env*`）、真实账本（只带脱敏的 `ledger-sample.json`）、`copyright/`、`node_modules/`、`.git/`；私钥与真实账本由人单独离线保管（见 `docs/RESTORE.md` §3.1）。包内是「数字员工档案与自动化」，运行仍需外部触发器 + 外部算力 + 模型 API key；模型相关步骤没有 key 时自动跳过，纯脚本部分照跑。
- 最近刷新：2027-01-01 12:58（Asia/Shanghai，UTC+08:00）

## 4. 清理候选（超过 90 天且非最新；只列不删）

本次无符合条件的旧包（没有「导出超过 90 天且非最新」的包）。

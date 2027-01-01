# 司验 · 对表校验与验收口径（VERIFY）

> 角色：观测小组（司天组）第 5 位「司验」——对表校验 / 漂移 / 验收员。工具：`node tools/obs/verify.mjs`（零 npm 依赖 + lunar-javascript）。
> 一句话：**司验只对表、只判定、只报告；不改引擎、不改口径、不替四道闸。** 阈值是工程内控线，不是天文定论。

## 1. 怎么跑

```bash
node tools/obs/verify.mjs                          # 北京时间今天（固定 UTC+08:00）：全年项 A/B/C/E + 当日 D/F/H + G + 模块 M1–M4
node tools/obs/verify.mjs --date 2027-01-01        # 指定日（同上）
node tools/obs/verify.mjs --range 2027             # 全年：A/B/C/E 整年 24 节气 + 12 个抽样日（每月 15 日）逐日 D/F/H
node tools/obs/verify.mjs --date 2027-01-01 --json # 纯 JSON（可 JSON.parse）；--strict：warn 也算不通过
node tools/obs/verify.mjs --range 2027 --out .workbuddy/obs/drift   # 显式落盘 verify-<key>.json；不加 --out 只打印
node .workbuddy/obs/tests/verify-test.mjs          # 本校验器自测（阈值边界 / 确定性 / 非法参数 / 缺模块容错）
```

退出码：`0` 无 fail（未开 `--strict` 时允许 warn）；`1` 有 fail / 参数非法 / 运行异常。默认只读，除 `--out` 指定目录外不写任何文件；不联网。

## 2. 独立基准（避免「同错同对」）

| 量 | 司验的独立来源 | 说明 |
|---|---|---|
| 节气交节时刻 | lunar-javascript `JieQiTable`（直接读，不经 obs-daily） | 公开节气表，北京时间 |
| 太阳视黄经 / 均时差 | 本文件自写 Meeus ch.25 / ch.28（`refSun()`） | **不 import obs-daily 内部函数**；与 obs-daily 同族公式但独立实现 |
| 朔 / 月龄 | 本文件自写 Meeus ch.49 朔时刻（平均朔 + 主要周期项，`newMoonJDE()`） | 与 obs-daily 的 Schlyter 牛顿求根不同路 |
| 二十八宿日躔 | 本文件自写 IAU 1976 岁差 + J2000 距星黄经（`refXiuAt()`） | 独立复算宿界 |
| 五星距日角 | 只做合理区间判据，不做星历对表 | 水 ≤ 28°、金 ≤ 48°、火木土 ≤ 180° |
| obs-daily 实产 | 子进程 `node tools/obs-daily.mjs --date D --json` | 只读它的输出，不改它 |
| 四个专业模块 | 子进程探测导出并抽检（solar / moon / mansions / planets） | 文件不存在 → `skip`（注明「待 obs-xxx 交付」） |

## 3. 校验项与阈值表（`VERIFY_THRESHOLDS`，工程内控）

| id | 校验项 | pass | warn | fail |
|---|---|---|---|---|
| A | 当年 24 节气交节时刻处太阳视黄经 vs 15° 整数倍 | 峰值 \|dλ\| ≤ 0.05° | ≤ 0.15° | > 0.15° |
| B | 24 节气严格单调递增 + 相邻间隔 | 14.7–15.8 天且递增 | — | 越界或非单调 |
| C | 全年逐日均时差 | −16.5 ~ +17 分；极小日 ∈ 02-01~02-21、极大日 ∈ 10-24~11-13 | 极值日偏出窗口 ≤ 10 天 | 越界或更远 |
| D | 月龄（obs-daily） | 0–29.6 天；与自身 `lastNewMoon` 差 ≤ 0.1 天；相邻朔间隔 29.2–29.9 天；与独立朔差 ≤ 1.5 天 | — | 任一不满足 |
| E | 四正日躔宿名（春分/夏至/秋分/冬至） | 命中传统基准集：壁/奎、参/井、翼/轸、斗/箕 | 未中传统集，但中现代岁差集且与独立岁差一致 | 其余 |
| F | 五星距日角（obs-daily） | 水 ≤ 28°、金 ≤ 48°、火木土 ≤ 180° 且 ≥ 0° | — | 越界或缺星 |
| G | 时区确定性 | TZ=UTC 与 TZ=Asia/Shanghai 下自身 + obs-daily 输出逐字节一致 | — | 任一不一致 |
| H | obs-daily 实产 vs 独立实现（同日 12:00 北京） | 黄经差 ≤ 0.05°、均时差差 ≤ 0.5 分、月龄差 ≤ 1 天、节气名一致 | 黄经 ≤ 0.15°／均时差 ≤ 1.5 分／月龄 ≤ 1.5 天 | 超出 |
| M1 | 司日 `solar.mjs` 抽检 | 黄经差 ≤ 0.05°；均时差差 ≤ 0.5 分 | ≤ 0.15°／≤ 1.5 分 | 超出或缺导出 |
| M2 | 司月 `moon.mjs` 抽检 | 月龄差 ≤ 1 天（导出或 CLI `--json` 均可） | ≤ 1.5 天 | 超出 |
| M3 | 司星 `mansions.mjs` 抽检 | 日躔宿名 = 独立岁差换算 | — | 不一致 |
| M4 | 司辰 `planets.mjs` 抽检 | 五星距日角在 F 的区间内 | — | 越界 |

- 阈值写入 `tools/obs/verify.mjs` 顶部 `VERIFY_THRESHOLDS`；改动阈值 = 改验收口径，须先在 `suggestions.md` 记「旧值 → 新值 + 理由」，经主理人评审。
- `skip` 不是通过：它表示「该项当前没有可对表的数据源」（模块未交付、obs-daily 缺失、接口未识别），报告里必须如实计数。

## 4. 判定含义与处置

| 状态 | 含义 | 处置 |
|---|---|---|
| `pass` | 在工程内控线内 | 记录即可 |
| `warn` | 偏离 pass 线但未越过 fail 线（含口径 / epoch 差异） | **可发布**；把该条写入 `.workbuddy/obs/suggestions.md`（日期 / 实测 / 阈值 / 理由 / 风险 / 影响文件 / 状态「待评审」），待司天 / 主理人评审；不得自行改引擎 |
| `fail` | 越过 fail 线：公式、数据源或口径出现实质不一致 | **冻结发布**并通知磐石：参照 `docs/OPS-TEAM.md` §3「任何 FAIL → 立即停止发布 → 回滚 → 列根因与修复」与 §5 叫停规则；先复跑确认（`--date` 是否写错、上游文件是否半成品），再定位到具体项（A–H / M1–M4），只写「建议 + 证据」，不自动改代码 |
| `skip` | 无数据源可对表 | 在报告写明缺谁（如「待 obs-moon 司月 交付」）；交付后重跑 |

## 5. 节奏（什么时候跑什么）

| 时机 | 命令 | 看什么 |
|---|---|---|
| 每日（司天 `--write` 之后） | `node tools/obs/verify.mjs --date <今天>` | 当日 D/F/H 与 G；warn / fail 进报告 |
| 每月 1 日 | `node tools/obs/verify.mjs --range <当年> --out .workbuddy/obs/drift` | 整年 24 节气 + 12 抽样日；留存漂移报告 |
| 换年首周 | `node tools/obs/verify.mjs --range <新年份>` | 新年节气表、E 项宿名、C 项极值日 |
| **每次改引擎 / 改观测公式 / 升级 lunar-javascript 之后** | `node tools/obs/verify.mjs --range <当年>` + `node .workbuddy/obs/tests/verify-test.mjs` | 必须全跑；A/B/C/H 任一变动都要能解释 |
| 任一专业模块交付或改动后 | `node tools/obs/verify.mjs --date <今天>` | 对应 M1–M4 是否由 skip 变 pass |
| 发布前（磐石四道闸之外加跑） | `node tools/obs/verify.mjs --date <今天> --strict` | 严格模式下 warn 也拦；由主理人决定是否放行 |

## 6. 流程与红线：观测 → 对表 → 建议 → 主理人评审 → 才可改口径

1. **观测**：司天 / 司日 / 司月 / 司星 / 司辰 各自出数（只记录，不改产品）。
2. **对表**：司验用独立基准比对（本文件 §2–§3），出 `pass / warn / fail / skip` 与漂移报告。
3. **建议**：warn / fail 只能转成「建议 + 实测数字 + 阈值 + 风险 + 影响文件」，写入 `.workbuddy/obs/suggestions.md`（待评审）。
4. **主理人评审**：通过后才由对应角色 / 人工执行；涉及排盘口径（真太阳时、晚子时、旺衰 / 五档阈值）一律主理人决策。
5. **改口径**：改完重跑 `--range` 与 `verify-test.mjs`，在 `docs/obs/VERIFY.md` 与此处记录「旧值 → 新值 + 理由」。

**红线**：AI 不自动改引擎；司验不改 `tools/obs-daily.mjs`、`assets/**`、`index.html`、`docs/` 既有文件；不把 `warn` 悄悄当 `pass`；不删 `skip` 项冒充全绿；不联网。

## 7. 与四道闸的关系（不替代）

- 四道闸 = 字体检查（`python tools/build-fonts.py --check`）、版权自查（`node tools/copyright-check.mjs`）、QA（`node tools/qa.mjs`）、打包（`node tools/pack-dist.mjs`）；另有 `npm run eternity:check`。**司验不是第五道闸，也不替代其中任何一道**。
- 司验只回答「天文数字彼此对不对得上」；页面能不能开、版权干不干净、包对不对，仍由磐石的四道闸与叫停规则负责。司验 `fail` 时，磐石按 `docs/OPS-TEAM.md` §3 决定是否冻结发布。

## 8. 已知发现（截至 2027-01-01，待评审，不改口径）

- **E 项 epoch 差异（warn）**：传统基准集「春分在壁/奎、冬至在斗/箕」对应汉唐 epoch；现代岁差下（2027）日躔实为 **春分→室宿、冬至→尾宿**（岁差约 1.4°/世纪，2000 年约 28°）。obs-daily、司星 `mansions.mjs` 与本文件独立岁差三者一致。
  - 现行判定：夏至→参、秋分→翼 命中传统集（pass）；春分→室、冬至→尾 命中现代岁差集且与独立计算一致（**warn**）。司星的 `TERM_WINDOWS` 用三宿窗口（室/壁/奎、尾/箕/斗），与司验兼容。
  - 建议（待主理人评审）：要么把 E 的传统基准集注明「汉唐 epoch 通说」，验收以「现代岁差集 + 独立一致」为准；要么正式改为现代集。评审前保持 warn，不冻结发布。
- **G 项宿主差异**：Windows 下 Node 响应 `TZ` 环境变量（UTC 与 Asia/Shanghai 偏移不同，实测有效）；若宿主不响应，报告会注明「TZ 未生效，仅证明输出不随环境变化」。

## 9. 验收清单（每次交付 / 发布前勾选）

- [ ] `node --check tools/obs/verify.mjs` 通过；`node --check` 各模块通过
- [ ] `node tools/obs/verify.mjs --date <今天>`：A / B / C / D / F / G / H 均 `pass`
- [ ] `node tools/obs/verify.mjs --range <当年> --json`：`JSON.parse` 成功，`summary.total` = 12，`summary` 计数与 `checks` 一致
- [ ] `node .workbuddy/obs/tests/verify-test.mjs`：`通过 N / N`（N = N）
- [ ] E 项：`warn` 已写入 `suggestions.md` 并注明 epoch 理由；或主理人已裁定
- [ ] 每个 `skip` 都已注明缺谁（「待 obs-xxx 交付」）或接口未识别原因
- [ ] `--strict` 结果与是否放行已由主理人确认；`fail` = 0
- [ ] `--out` 落盘仅写入指定目录；仓内无多余临时文件
- [ ] 四道闸另有记录（司验不替代）

## 10. 诚实边界

- 司验的「独立实现」仍是同一数学谱系（Meeus 低精度解析式 + lunar-javascript 节气表），只能发现「实现之间不一致」，不能证明与权威星历逐秒一致。
- 五星只做距日角区间判据，不做位置对表；二十八宿距星表为现代整理值，奎宿距星等存在认星分歧。
- 本文件与工具只做天文计算与工程验收记录，不做吉凶 / 涨跌类断言；所有阈值是工程内控，不是天文定论。

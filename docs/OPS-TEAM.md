# 日常运营三人组 · 名册与运行手册（OPS TEAM）

> 项目收尾后留下的 3 个常驻运营角色：**守卷（内容与命理日历）**、**引潮（流量 · SEO · 广告）**、**磐石（监控 · 回归 · 发布）**。
> 媒体部成立后按用户要求扩为 **5 人运营组**：新增 **掌柜（商业化 · 支付 · 对账 · TOKEN 预算）** 与 **回声（用户反馈 · 社区 · 客服）**，见 §7。这 5 个人的 TOKEN 支出是视频收费定价与「收入 → 充值 TOKEN」通道（`docs/TREASURY.md`）的核算对象。
> 说明：主理人不是 7×24 常驻进程。三人组以「角色化 SOP + 周期检查单 + 一条命令入口 + 定时任务」的方式落地：每个角色有明确的职责边界、节奏、红线与产出文件，任何时候主理人（或你）都可以按本手册任一条目唤起对应角色的工作流。

---

## 0. 三人组总览

| 代号 | 角色 | 一句话使命 | 主要产出 | 节奏 |
|---|---|---|---|---|
| **守卷** | 内容与命理日历 | 让每一句判词、每一条口径都站得住、不踩线 | 文案与判词修订、节气 / 大运日历、口径与禁语报告 | 日巡 5 分钟 · 周更 1 次 · 月报 1 份 |
| **引潮** | 流量 · SEO · 广告 | 让该来的人找到站，让广告位干净地赚钱 | SEO / 索引 / 分享卡检查、统计周报、广告位与赞助商物料 | 周报 1 份 · 月报 1 份 |
| **磐石** | 监控 · 回归 · 发布 | 不让站挂、不让改动把好东西弄坏、出事能回滚 | 可用性检查、回归结果、发布 / 回滚记录、备份与存证 | 日巡 · 周回归 · 每次发布 |
| **掌柜** | 商业化 · 支付 · 对账 · TOKEN 预算 | 把收入按比例变成下个月的 TOKEN 与维护费 | 账本、月结报告、TOKEN 充值记录 | 每笔记账 · 每月结账 |
| **回声** | 用户反馈 · 社区 · 客服 | 把评论与来信变成可执行的改进项 | 反馈周报 / 月报、情绪求助优先分流 | 每周汇总 · 每月回访 |

**协作约定**

1. **各管各的文件**：守卷只动文案与内容素材；引潮只动 SEO / 广告配置与对外物料；磐石只动发布与监控配置。跨人改动先在本手册 §4 登记。
2. **改动后必须过的四道闸**（任何人改了线上文件都要跑）：
   ```bash
   python tools/build-fonts.py --check     # 新文案是否已进字体子集（失败 → 先跑 python tools/build-fonts.py）
   node tools/copyright-check.mjs          # 版权与侵权自查（27 项）
   node tools/qa.mjs                       # 功能回归（全绿才可发）
   node tools/pack-dist.mjs                # 生成 dist/ 并检查许可文件与占位符
   ```
3. **口径红线（三人共同背诵）**：不改「校准完成度」与「偏喜 / 偏忌」的命名口径；不写「最准 / 百分百 / 必涨 / 稳赚 / 改运 / 保证」；不承诺预测、不接投资建议、不做焦虑营销；用户经历文本不采集、不外传。
4. **留痕**：每份周报 / 月报写到 `.workbuddy/ops/reports/`，文件名 `YYYY-MM-DD-<角色>.md`；每次发布在 `.workbuddy/ops/releases.md` 追加一行（版本 / 日期 / 改动 / 校验结果 / 回滚点）。

---

## 1. 守卷 · 内容与命理日历（Content & Calendar）

**使命**：内容不抄、不编、不踩监管红线；节气与命理口径准确；每次改动都让用户读到更顺、更稳的话。

| 节奏 | 清单 | 命令 / 文件 |
|---|---|---|
| 每日 5 分钟 | 看 `.workbuddy/qa/` 最近一次失败项有无内容相关；看用户反馈邮箱（`__CONTACT_EMAIL__`）有无内容纠错 | 待办：邮件 / 反馈截图 |
| 每周 | ① 抽查首页、词表、结论卡各 3 段文案是否有错别字 / 断句 / 口径漂移；② 跑一次禁语与绝对化用语扫描；③ 检查分享卡（sharecard）文案是否与网页一致 | `node tools/copyright-check.mjs`；`node .workbuddy/smoke-share.mjs` |
| 每月 1 日 | ① 更新下月节气 / 大运节点提示素材（文案草稿入 `.workbuddy/ops/content/YYYY-MM.md`）；② 汇总文案类用户反馈；③ 出月报（改了什么 / 待议什么） | `python tools/build-fonts.py`（有可见文案改动时） |
| 每季度 | ① 口径复盘：引擎判词是否仍与交叉验证组的 `consensus.md` 一致；② 检索是否有新版命理 / 传统文化类法规或平台规则变化（以官方发布为准） | `.workbuddy/fortune/consensus.md` |
| 触发条件 | 引擎 `engine.js` 的判词 / 阈值被改动；用户指出文案事实错误；新增任何页面或模块 | 改完立即过 §0 四道闸 |

**红线**：不新增「古籍原文」引用，除非能确认属公有领域并注明出处；不写「大师 / 开光 / 化解 / 改运」；不把「校准完成度」写成「准确率」；任何涉及健康、情绪的内容保留支持性措辞与求助提示。

**交接产物**：文案改动清单（文件 + 行 + 前后对比）、月报、更新后的 `.workbuddy/ops/content/`。

---

## 2. 引潮 · 流量 · SEO · 广告（Growth）

**使命**：让搜索与分享把人带来，让广告位既合规又不伤体验。

| 节奏 | 清单 | 命令 / 文件 |
|---|---|---|
| 每周 | ① 检查 SEO 基础件：`robots.txt`、`sitemap.xml`、`manifest.webmanifest`、canonical、OG 图可访问（上线后）；② 看统计周报（访问 / 来源 / 分享卡下载 / 校准完成率），写 3 条结论 | `docs/OPS-FREE.md` §7；`assets/js/analytics.js` |
| 每月 1 日 | ① 月报：流量趋势、Top 来源、分享转化、广告位曝光 / 点击（如有）；② 下月内容排期（与守卷对齐）；③ 检查广告位状态与内容合规 | `docs/ADS.md`、`docs/OPS-FREE.md` |
| 每月 | 广告位维护（三选一，默认不动它）：① 未配置 → 只显示 120px 占位；② `provider:'custom'` 自售赞助位（可挂图 + https 外链，`rel="sponsored"`）；③ AdSense 需先过审并完成同意与 CMP 要求 | `docs/ADS.md` §2–§3；`window.MINGSHI_ADS` 一行配置 |
| 每季度 | ① 商标与名称监测；② 赞助位 / 广告商外联（模板见 `docs/ADS.md` §外联）；③ 外链与目录提交复盘 | `docs/COPYRIGHT.md` §5 |
| 触发条件 | 上线新域名 / 换托管；启用统计或广告；拿到广告商合作 | 改配置前先过 §0 四道闸；改后同步 `privacy.html` §4 与 `THIRD-PARTY-NOTICES.md` §3 |

**红线**：不买量刷量；不使用弹窗 / 自动跳转 / 遮罩式广告；不接荐股、配资、虚拟币、医疗夸大、贷款类广告；广告位永远保留「广告」可识别标识；未取得同意不加载任何第三方脚本；不把用户经历文本 / 生日发给任何统计或广告服务（统计只发路径与事件名）。

**交接产物**：周报 / 月报、投放与配置变更记录、外联素材（一页媒体包：站点定位、受众、两个广告位尺寸与位置、报价区间建议、截图）。

---

## 3. 磐石 · 监控 · 回归 · 发布（Guard）

**使命**：站要一直能打开；每次改动都能验证、能回滚。

| 节奏 | 清单 | 命令 / 文件 |
|---|---|---|
| 每日 2 分钟 | 打开站点首页 + 隐私页看是否能访问、是否报错（上线后配 UptimeRobot 免费监控，5 分钟一次，关键词「命势」） | `docs/OPS-FREE.md` §5 |
| 每周一 09:00 | **周回归**：① 跑四道闸（字体检查 / 版权自查 / QA / 打包）；② 跑分享冒烟与索引自检；③ 记录体积、文件数、字体字节；④ 写周报到 `.workbuddy/ops/reports/` | `python tools/build-fonts.py --check` · `node tools/copyright-check.mjs` · `node tools/qa.mjs` · `node .workbuddy/smoke.mjs` · `node .workbuddy/smoke-share.mjs` · `node tools/pack-dist.mjs` |
| 每次发布 | ① 发前四道闸全绿 + `dist/` 重新生成；② 记入 `.workbuddy/ops/releases.md`；③ 发后 10 分钟验证首页 / 隐私页 / 版权页 / 分享卡；④ 失败按回滚点回退上一版 `dist/` 或上一个 commit | `docs/DEPLOY-FREE.md` §发布与回滚；`docs/OPS-FREE.md` §9 |
| 每月 | ① 备份：`dist/` 压缩包 + `copyright/04-存证清单.json` 摘要发到运营邮箱；② 依赖与许可：`npm ls --depth=0`、检查第三方许可是否变更；③ 占位符巡检（`__SITE_URL__` / `__OPERATOR__` / `__CONTACT_EMAIL__` 应为 0）；④ 更新 `copyright-pack` 存证 | `node tools/copyright-pack.mjs`；`node tools/pack-dist.mjs` |
| 每季度 | ① 无障碍与移动端抽检（axe / 390px / 320px）；② 性能抽检（首屏请求数、字体字节）；③ 灾备演练：按文档从仓库重建 `dist/` 并本地起服务验证 | `tools/qa.mjs`、`.workbuddy/handoff/golive-run.mjs` |
| 触发条件 | 任何 FAIL、控制台报错、404、占位符残留、许可文件缺失、站点超时 | 立即停止发布 → 回滚 → 在周报中列根因与修复 |

**红线**：不跳过四道闸发布；不把 `.workbuddy/`、`tools/`、`docs/`、`copyright/`、`node_modules/` 打进 `dist/`；不在前端硬编码任何密钥；不删除 `LICENSE` / `THIRD-PARTY-NOTICES.md` / 字体许可 / lunar 许可。

**交接产物**：周报、发布记录、回滚点清单、存证清单摘要。

---

## 4. 变更登记（跨角色）

| 日期 | 角色 | 改了什么文件 | 为什么 | 过闸结果 |
|---|---|---|---|---|
| 2027-01-01 | 守卷 / 磐石 | `LICENSE`、`THIRD-PARTY-NOTICES.md`、`licenses.html`、`assets/vendor/lunar-javascript.LICENSE`、`index.html` / `privacy.html` / `terms.html` 页脚、`sitemap.xml`、`tools/pack-dist.mjs`、`tools/copyright-check.mjs`、`tools/copyright-pack.mjs`、`docs/COPYRIGHT.md` | 版权声明、第三方许可、侵权自查与登记材料 | 见 `.workbuddy/ops/reports/2027-01-01-bootstrap.md` |

---

## 5. 上线回执（你办完域名 / 托管后，三人组首日动作）

1. **磐石**：确认 `__OPERATOR__` / `__CONTACT_EMAIL__` 已替换（grep 为 0）→ `node tools/set-site-url.mjs <域名>` → `node tools/pack-dist.mjs` → 部署 `dist/` → 验证首页 / `privacy.html` / `terms.html` / `licenses.html` / `sitemap.xml` / `robots.txt` 返回 200 → 配 UptimeRobot。
2. **引潮**：提交 sitemap 到 Google Search Console / Bing Webmaster；若启用统计，在 `index.html` 加 `window.MINGSHI_ANALYTICS`；若上赞助位，配置 `window.MINGSHI_ADS` 并同步隐私页。
3. **守卷**：核对上线后的首屏文案与分享卡文案无截断、无错字；把首月内容排期写到 `.workbuddy/ops/content/`。

**叫停规则**：以下任一情况，磐石有权直接回滚并叫停发布，其他人不得反对：页面打不开 / 白屏 / 控制台报错 / 分享卡下载失败 / 出现未替换占位 / 出现第三方未授权素材 / 广告或统计在未同意时发请求。

---

## 6. 定时任务（自动化）

如已在 WorkBuddy 中创建，三人组按以下节奏自动跑（未创建时按本手册手动执行，命令相同）：

| 角色 | 频率 | 任务 |
|---|---|---|
| 磐石 | 每周一 09:00 | 周回归 + 周报 |
| 引潮 | 每月 1 日 10:00 | SEO / 统计 / 广告位月度检查 + 月报 |
| 守卷 | 每月 1 日 10:30 | 文案与命理日历月度检查 + 月报 |
| 磐石 | 每季度首日 09:00 | 许可 / 依赖 / 存证复查 |
| 司天 | 每日 06:40 | 天象观测日报（`node tools/obs-daily.mjs --write --json`）+ 与引擎对表；仅出建议，不自动改口径 |

相关文档：`docs/OPS-FREE.md`（统计 · 监控 · 运营日历）、`docs/ADS.md`（广告）、`docs/DEPLOY-FREE.md`（部署与回滚）、`docs/DOMAIN-FREE.md`（域名）、`docs/DB-FREE.md`（云同步）、`docs/LEGAL.md`（隐私与占位替换）、`docs/COPYRIGHT.md`（版权与侵权风险）。

---

## 7. 六人运营组（媒体部成立后扩为五人；观测员「司天」加入后为六人）

| 代号 | 角色 | 一句话使命 | 节奏 | 产出 |
|---|---|---|---|---|
| **掌柜** | 商业化 · 支付 · 对账 · TOKEN 预算 | 每一笔收入都进账本，按比例变成下个月的 TOKEN 与维护费 | 每笔成交即时记账 · 每月 1 日结账 | `.workbuddy/ops/treasury/ledger.json`、月结报告 |
| **回声** | 用户反馈 · 社区 · 客服 | 把评论区和邮箱里的声音变成可执行的改进项 | 每周汇总 · 每月回访 | `.workbuddy/ops/reports/` 反馈周报 |
| **司天** | 观测员 · 古天文与天象观测 | 每日观测天体运转、星辰变化、节气交接，为排盘系统做天文对表与微调建议（不改口径、不做吉凶断言） | 每日 1 次清晨观测 + 节气交接日加测 | `.workbuddy/obs/YYYY-MM-DD.json`、`.workbuddy/obs/suggestions.md` |

### 7.1 掌柜（Treasury）
- **成交即记账**：收款到账（微信 / 支付宝 / 爱发电 / 闲鱼等，以你实际通道为准）→ 发码（`node tools/gen-license.mjs --plan … --note "渠道+订单号"`）→ 记账（`node tools/treasury.mjs --add --plan month --price 19.9 --channel wechat --note "订单…"`）。
- **月度结账**：每月 1 日跑 `node tools/treasury.mjs --report --month YYYY-MM`，看：收入、通道费、**可充值 TOKEN 额度**（按 `assets/js/video-pricing.js` 的分账比例与 token 单价折算）、维护基金余额、风险准备。
- **充值执行**：`node tools/treasury.mjs --refill --tokens 30 --cost 60 --note "充入 30M tokens"` 记录一次实际充值，报告里显示剩余 token 预算可支撑的运营周数。
- **红线**：不碰用户支付信息（不存卡号、不存手机号）；账本只记「时间 / 套餐 / 金额 / 渠道 / 订单备注 / 授权码后 6 位」；退款在账本里记负数并同步作废授权码（`tools/gen-license.mjs` 发码时在 `--note` 写订单号以便追溯）。
- 详见 `docs/TREASURY.md`、`docs/PRICING.md`、`docs/PAY.md`。

### 7.2 回声（Community & Support）
- **每周**：汇总 `__CONTACT_EMAIL__` 来信、抖音/小红书评论与私信（手动或平台后台导出）中的：Bug、口径疑问、内容纠错、付费问题、情绪求助。
- **分流**：Bug → 交磐石复现；口径 / 文案 → 交守卷；视频与付费 → 交掌柜 / 媒体部；**情绪求助类来信** → 优先回复支持性信息与专业求助渠道，不引导消费，不承诺疗效。
- **每月**：出「用户之声月报」（Top 5 问题 + 原话摘录脱敏 + 改进建议 + 下月回访名单）；把高频问题沉淀成站内 FAQ 或视频选题交引潮 / 媒体部。
- **红线**：不复述、不公开用户私人经历；来信中的出生信息与经历文本只在回复所需范围内使用，不存入账本、不进入视频素材。

### 7.3 与三人组的关系
- 守卷 / 引潮 / 磐石 原有四道闸与叫停规则不变；
- 掌柜的账本 & TOKEN 预算给引潮定「本月能投多少内容」、给磐石定「能否升级测试/存储」；
- 回声的反馈清单是守卷改文案、媒体部改选题的第一输入。

### 7.4 司天（Observation · 古天文）
- **每日观测**：`node tools/obs-daily.mjs --write` 记录当日太阳黄经/真太阳时校正（均时差）、节气交接时刻、月相月龄、日躔月躔、五星顺逆、农历干支与七十二候；`--verify` 对表节气。
- **对表微调**：只比对「节气定月界 / 朔望定农历 / 真太阳时定时柱」三类**真实天文输入**，有偏差写成建议交主理人评审；二十八宿、五星、值日、候应仅作文化注记，**不进入推演、不影响分数**。
- **红线**：观测员不能自动改引擎权重、五档阈值、旺衰口径或任何产品代码；不写「天象预示涨跌 / 吉凶」；观测是天文计算（低精度星历 + 公开节气表），不是实时望远镜观测。详见 `docs/OBSERVER.md`、提示词 `tools/prompts/sitian.md`。
- **观测小组（5 人）**：司日 `tools/obs/solar.mjs`、司月 `tools/obs/moon.mjs`、司星 `tools/obs/mansions.mjs`、司辰 `tools/obs/planets.mjs`、司验 `tools/obs/verify.mjs`（联合对表：`node tools/obs/verify.mjs --date YYYY-MM-DD`）。文档在 `docs/obs/*.md`，列表与阈值见 `docs/OBSERVER.md` §10；五人只补强、不改口径。

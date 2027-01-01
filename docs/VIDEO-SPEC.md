# 命势 K-LINE · 媒体部视频功能规格与验收标准（VIDEO-SPEC v1.0）

> 适用：`assets/js/video-*.js`、`assets/js/video-*.css`、`assets/data/figures.js`、`tools/gen-license.mjs`、`index.html` 视频片段。
> 读者：媒体部 10 位成员（开发）、主理人（合并）、验收人（测试）。
> 上游：`.workbuddy/media/BRIEF.md`（铁律、口径红线、文件归属）。本文件与 BRIEF 冲突时**以 BRIEF 为准**，并在 `.workbuddy/media/m-lead.md` 记录冲突。
> 配套：`.workbuddy/media/storyboards.md`（3 条手写分镜，同时是脚本层/渲染层的回归夹具来源）。
> 日期：2027-01-01　版本：v1.0　维护：m-lead

---

## 0. 速览（先看这一段）

| 项 | 取值 |
|---|---|
| 形态 | 竖屏短视频，站内 Canvas 2D 实时渲染 + WebAudio 合成配乐 + MediaRecorder 录制 |
| 画布 | 设计栅格 **1080 × 1920**（9:16），30 fps，布局按 1080 宽设计、等比缩放 |
| 时长 | 完整版 **24–34 s**（目标 30.0 s）；免费导出 **≤ 12 s**（断点落在 10.5–12.0 s） |
| 免费 | 面板内**看全片**；导出 720×1280、≤12 s、**带水印**；只能用默认主题 + 默认配乐 |
| 付费 | 导出 1080×1920、完整时长、无用户可见水印、全部 3 套主题 / 3 套配乐 |
| 内容 | 古人盘（`kind:'figure'`，10 位）与用户盘（`kind:'user'`，来自本站推演结果）两套 |
| 零依赖 | 无第三方库 / 字体 / 图片 / 音频 / CDN；全流程**零第三方请求**；可 `file://` 离线跑（录制除外） |
| 发布 | 不代发抖音：只能「保存到相册 / 系统分享 → 用户自行打开抖音上传」，文案不得暗示自动发布 |

---

## 1. 产品定位

### 1.1 一句话

**把一生做成一根 K 线，再把这张图拍成一支 24–34 秒的竖屏短片。** 古人盘讲已发生的历史（诗仙也跌停过），用户盘讲本站已经算出来的那套推演结果（"你的盘，76 年，402 个交易日"式叙事换成"90 年、18 个节点"）。短片的目的是**破圈**：在抖音信息流里 3 秒抓住人，结尾把人带回站内自己排一张盘。

### 1.2 为什么成立（产品逻辑，写文案时用得上）

- 站内已有：真排盘（四柱）、90 年 K 线、节点（换大运 / 关键流年）、校准（经历改写斜率）、命势卡（900×1200）。视频不是新内容源，而是**既有结果的另一种讲法**——用户盘不需要新增任何推算。
- 抖音上"历史人物一生 K 线 + 音乐 + 强张力画面"已验证是高完播题材；我们的差异点是**金句（outro）+ 校准（可交互的底稿）**，把"看客"变成"来排自己盘的人"。
- 视频是**转化漏斗**：3 秒钩子（hook）→ 一张全图（chart）→ 3–5 个节点（node）→ 转折（turn）→ 金句（outro）→ 品牌（brand）。

### 1.3 三种故事来源

| 来源 | kind | 入口 | 内容来源 | 口径 |
|---|---|---|---|---|
| 古人盘 | `figure` | `[data-video-figure="id"]`、`#figureStrip` 卡片 | `assets/data/figures.js`（10 位） | 只讲**已发生的历史**；score 是"人生势能"艺术化评分；带 `source` 出处 |
| 我的盘（含示例盘） | `user` | `[data-video-open]` → `MingshiVideoBridge.getCurrent()` | 当前排盘 + 引擎节点 + 校准记录 | 只把**本站已生成**的推演结果讲成故事；不新增断言 |
| 自定义故事（模板） | `user` | 同上（`opts.story` 直传） | 虚构模板（如"三十岁转行的人"） | 必须写明是示例模板、非真人真事；文案不得写具体吉凶 |

### 1.4 用户旅程（E2E 验收按此走）

1. 用户在 `index.html` 得到命盘（或直接进示例盘）→ 结果区看到 `[data-video-open]`。
2. 点击 → 全屏弹层（`role="dialog"`）：9:16 预览画布（显示 480×854，内部分辨率 1080×1920）。
3. 默认选中「我的盘」故事 + 系统推荐的主题/配乐；可切到古人模板（`#figureStrip` 10 张卡片）。
4. 点「预览播放」→ 面板内**免费看完整 30 秒**（不出声或带配乐均可，默认带）。
5. 点「生成视频（免费 12 秒）」→ 实时录制 → 得到 ≤12 s、带水印、720×1280 的 WebM/MP4 → 可预览、下载、分享。
6. 点「解锁完整版」→ `MingshiPay.openPanel()` → 输入 `MSK1.` 解锁码 → 验签 → 状态变 `unlocked`。
7. 重新生成 → 完整 30 s、无水印、1080×1920、可切全部主题/配乐。
8. 生成后：`<video>` 预览 + 下载 + 分享（`navigator.share({files})`，不支持则下载）+ 复制文案（caption + hashtags）。UI 文案：**"保存到相册 / 系统分享后，打开抖音点「+」上传"**。

### 1.5 明确不做

- 不自动发布、不调用任何平台开放接口、不内嵌抖音 SDK、不内置二维码以外的跳转（二维码由 `video-share.js` 负责，可缺省）。
- 不采集、不上传：录制全程在本地内存，`blob` 不出浏览器（除非用户点下载/分享）。
- 不做真人配音 / 语音合成 / 真人素材；不接入任何 AI 生成服务。
- 不给用户盘"预测未来"：`future` 节点只能引用引擎已有的「原判」措辞（顺势而起 / 稳中偏暖 / 震荡拉锯 / 承压蓄势 / 逆风探底）与"已校准 / 未校准"状态，不得新增结论。

---

## 2. 模块契约

### 2.1 总则（全模块）

| 约定 | 内容 |
|---|---|
| 模块形态 | 单个 IIFE `(function (root) { 'use strict'; ... root.MingshiXxx = API; if (typeof module !== 'undefined' && module.exports) module.exports = API; })(typeof window !== 'undefined' ? window : globalThis)`；**唯一**全局出口是约定的 `window.Mingshi*` |
| 文件名 | `assets/js/` 根下，统一 `video-` 前缀；数据放 `assets/data/figures.js`；样式 `assets/css/video.css` 全 `.mv-` 前缀 |
| 懒加载 | 除 `video-ui.js`、`video-bridge.js`、`video.css` 由 `index.html` 直接引入外，其余全部由 `video-ui.js` 在首次 `open()` 后**串行**注入 `<script src="...?v=1">`；同源、无 `crossorigin`、无 preload |
| 语法 | 每个 JS 过 `node --check`；ES5 语法为主（允许 `var/function`、`Promise`、`async` 仅出现在 export 的 `record` 上；不得用可选链 `?.`、空值合并 `??`、`class` 私有字段） |
| 副作用 | 加载时不发请求、不写 `localStorage`、不注册全局事件、不打 console（除开发期可删的 `console.warn` 于 catch 内）；不污染 `window` |
| 存储 | 只允许 `localStorage` 键：`mingshi.license.v1`（付费）、`mingshi.video.*`（其余，如 `mingshi.video.prefs.v1`）；读写一律 try/catch |
| 错误 | 对外 API 不抛未捕获异常；失败返回 `{ ok:false, reason:'中文可读说明' }` 或 reject 带中文 `Error.message` |
| 依赖 | 只依赖 `window.Mingshi*` 约定出口；对缺失依赖一律判空 + 中文提示，**不得**直接读其他模块私有变量 |
| 体积 | 单文件 ≤ 60 KB（未压缩），合计 ≤ 260 KB（见 §2.12 预算表） |
| 字体 | 只用本地字体族：衬线 `"Noto Serif SC","Songti SC","STSong","SimSun",serif`；无衬线 `"Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif`；等宽 `"DM Mono","SFMono-Regular",Consolas,monospace`。**不得** `@font-face`、不得请求字体文件 |
| 文案 | 所有面向用户的中文文案遵守 §6 口径红线与禁语表 |

### 2.2 数据：`assets/data/figures.js` → `window.MingshiFigures`

```js
{ version: 1, list: [ Story, ... ], get(id) }   // get 未命中返回 null；list 10 位，顺序固定：libai, sushi, dufu, liqingzhao, xinqiji, yuefei, wangyangming, wuzeitian, zhuyuanzhang, zhangjuzheng
```

**Story 字段表（`figure` 与 `user` 共用，渲染/脚本/导出全部以此为准）**

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `kind` | `'user' \| 'figure'` | 必填 | 决定底栏免责句、默认配乐/主题规则 |
| `id` | string | 必填，`/^[a-z0-9-]{2,24}$/` | 古人用拼音（`libai`）；用户盘 `user`；自定义 `custom-<slug>` |
| `name` | string | 1–12 字 | 眉标与 hook 副标用；不含表情符号 |
| `title` | string | ≤ 8 字，可空 | 身份标签：`诗仙`、`甲木·身弱`、`自定义人物` |
| `era` | string | ≤ 8 字 | `唐`、`当代`、`示例盘` 等；只作标签，不作断语 |
| `years` | `{start,end}` | 整数，`start<end`，`end-start+1 ∈ [20, 100]` | figure：生年–卒年；user：出生年–推演末年（示例盘 1992–2081） |
| `nodes` | `Node[]` | **5–10 个**，按 `year` 严格升序（同年不允许重复），`year ∈ [years.start, years.end]` | 见下表 |
| `hook` | string | **≤ 22 字（含标点）**，不含 `\n` | 开场钩子 |
| `turn` | string | ≤ 22 字 | 转折句 |
| `outro` | string | ≤ 22 字 | 收尾金句 |
| `caption` | string | 30–100 字（含话题标签） | 复制到抖音的文案；结尾可带 2–5 个话题（`figures.js` 实测 33–42 字） |
| `hashtags` | string[] | 3–8 个，每个以 `#` 开头，不含空格、不重复 | UI 复制时拼成 `caption + '\n' + hashtags.join(' ')`；不必与 caption 里的标签逐一重复 |
| `music` | `'war'\|'poem'\|'silk'\|'auto'` | 必填，默认 `'auto'` | 见 §3.7 |
| `theme` | `'ember'\|'jade'\|'gold'\|'auto'` | 必填，默认 `'auto'` | 见 §3.5；显式值优先于 auto 规则 |
| `source` | string | figure **必填**；user 可空（空串 `''`） | 出处/说明，≤ 64 字；自定故事必须写明"示例模板/虚构演绎" |

**Node 字段表**

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| `year` | int | 升序唯一 | 公历年份 |
| `age` | int | 0–120 | **年龄口径**：`figure` 用周岁 `year - years.start`（便于按年份核对）；`user` 用本站虚岁 `year - years.start + 1`（与页面一致）。渲染器**原样显示** `age`，不得重算 |
| `score` | number | `[-2, 2]`，最多两位小数（画面按一位小数显示，四舍五入） | figure：人生势能艺术化评分（正=上行段）；user：取引擎 `node.predSentiment`（原判 −2…+2）。**画面只显示数值 + 涨跌色，不下吉凶断语** |
| `label` | string | 2–8 字 | 节点短标题（`供奉翰林`、`入辛亥运`） |
| `text` | string | **≤ 16 字**（硬上限；超长由脚本层截断加 `…`，保证 56 px 字幕一行放得下：16×56=896 px ≤ 900 px） | 一句话说明；figure 只写史实性事实；user 写"换大运 / 关键流年 + 原判措辞 + 校准状态" |
| `tag` | string | 小写英文词；见下方词表（未知值合法，渲染器走默认色） | 只用于配色/图标与 music/theme 的 auto 判断，**不得**用 tag 判断“顶点/最低点”（一律按 score） |

**`tag` 词表**：以 `assets/data/figures.js` 实际词表为准——figure 用 23 词：`rise honor win peak work home cross power war hero reform awake love friend move post wander fall trouble exile loss release end`；user 用 2 词：`dayun`（换大运）、`key`（关键流年）；兜底 `event`。渲染器对未知 tag 走默认色。**提醒**：唯一标 `peak` 的不一定是全片最高点（李白/苏轼/杜甫/李清照/辛弃疾的最高点分别是 `honor/hero/friend/love`...），顶点/谷底判定一律用 `score`。

**user 故事桥（§2.10）的推荐构稿规则**（主理人写 `video-bridge.js` 时照此，可微调但须满足 Story 约束）：
- `name` = profile.name；`title` = `fields.dayMaster + fields.strengthText`（如 `甲木身弱`）；`era` = 示例盘 `'示例盘'` / 用户盘 `'我的盘'`；`years` = `{start: birthYear, end: birthYear + horizon - 1}`。
- 候选节点 = `engine.nodes` 的 `dy-*` 与 `key-*`，`score` 取 `predSentiment`，`label` 取 `shortTitle` 的紧凑化（`入庚戌运` / `甲午年`），`text` 用「原判措辞 + 校准状态」模板（见下）。
- 选点（最终 5–8 个，year 升序）：① 当前大运节点（`status==='now'` 的 dayun）；② 下一大运节点；③ 上一大运节点（若存在）；④ 未来 10 年内 `predSentiment` 最高的 key 节点；⑤ 过去 20 年内最低的 key 节点；⑥ 其余按 `|score - 中位数|` 从大到小补到 6 个。
- `text` 模板：dayun `换大运 · 原判「{predLabel}」`；已校准再追加 `你标了「{optionLabel}」`；key `关键流年 · 原判「{predLabel}」`。**不写**任何预测性动词。
- `hook/turn/outro`：由 `calibrationScore`、`peak/trough`、`futureSlope` 套模板生成，只描述图形（开盘 / 斜率 / 阳线 / 下影线 / 校准），≤ 22 字；`music:'silk'`、`theme:'ember'`、`source:''`。

### 2.3 脚本：`assets/js/video-script.js` → `window.MingshiVideoScript`

```js
build(story, opts) → { title, subtitle, total, scenes:[Scene], caption, hashtags, freeCut, theme, music }
Scene = { type:'hook'|'dawn'|'chart'|'node'|'turn'|'outro'|'brand', dur: 秒, title?, lines:[文案行], focus?: nodeIndex, accent?: 'up'|'down' }
```

**入参**：`story` 必须满足 §2.2（缺字段按默认值兜底：`nodes` 少于 5 个时用已有节点，最少 3 个；为 0 则 throw 同步错误 `Error('故事缺少节点')`——UI 捕获后提示）。`opts` 可选：`{ targetTotal: 30, previewLimit: 12, maxNodes: 5, minNodes: 3 }`。

**返回字段**：`title`（片名，如 `李白 · 诗仙`，≤ 16 字）、`subtitle`（副标，`唐 · 701–762`）、`total`（= scenes 的 dur 之和，四舍五入到 0.1 s）、`caption`、`hashtags`（透传 story）、**`freeCut`**（免费导出断点，秒，见下）、`theme`、`music`（解析后的**具体**值，非 `auto`）。

**硬约束（逐条可测，违反即不通过）**：

1. `scenes[0].type === 'hook'`；`scenes[scenes.length-1].type === 'brand'`；全片**恰好** 1 个 `hook`、1 个 `brand`、1 个 `chart`、1 个 `turn`、3–5 个 `node`。
2. `|Σ dur − total| ≤ 0.05`；`total ∈ [24, 34]`；每个 `dur` 落在 §3.3 的类型区间内（误差 ±0.05）。
3. `node` 场景的 `focus` 互不重复、为整数且 `0 ≤ focus < story.nodes.length`；`node` 场景按其 `focus` 节点的 `year` 升序出现。
4. `turn.focus` = 被选中的 node 中 `score` 最小者的下标（并列取 year 最早）；`turn` 出现在**该 node 场景之后**；`turn.accent === 'down'`；`turn.title === story.turn`。
5. `node.accent`：`score ≥ 0 → 'up'`，`score < 0 → 'down'`；`hook.title === story.hook`；`outro.title === story.outro`。
6. **`freeCut`**：按顺序累加 scenes 的 `dur`，遇到 `turn/outro/brand` 即停；`freeCut` = 累加过程中 ≤ 12.0 的最大前缀和。必须落在 **[10.5, 12.0]**，且该前缀至少包含 `hook`、`chart` 与**第一个** `node`。计算式：
   ```js
   let acc = 0, cut = 0;
   for (const s of scenes) {
     if (s.type === 'turn' || s.type === 'outro' || s.type === 'brand') break;
     if (acc + s.dur > 12.0 + 1e-6) break;
     acc += s.dur; cut = acc;
   }
   ```
   （脚本层须通过调 dur 让 `cut ∈ [10.5, 12.0]`；若无法达成，`build` 抛 `Error('免费断点无法落在 12 秒内')`，属实现缺陷。）
7. 文案长度：`title` ≤ 24 字（`\n` 不计；全角 1.0 em、半角 0.56 em 折算宽度 ≤ 936 px）；`lines` 长度 0–2，每条 ≤ 24 个字符且折算宽度 ≤ 900 px（≈ 16 个全角字宽 @56 px）；`title` 允许含 `\n` 表示显式换行（最多 2 个 `\n`，即 ≤ 3 行）。超长由脚本层**按标点折行**后截断，不得交给渲染器硬截。
8. **纯函数**：无 `Date.now()`、`Math.random()`、不读全局可变状态、不修改 `story`（深拷贝后再用）；同入参连续两次 `JSON.stringify` 结果完全一致。
9. 选点算法（node 场景）：① 必定入选：`score` 最大者、`score` 最小者；② 其余按 `|score − 中位数|` 降序补足到 `maxNodes`（默认 5）；③ 并列时取年份更早者；④ 若节点总数 ≤ maxNodes 则全选；⑤ 结果按 year 升序。
10. 主题/配乐解析（`auto` 时，具体值写回返回值）：
    - `theme`：`story.kind === 'user'` → `'ember'`；否则按被选节点 `tag`：含 `power/reform/honor` 且不含 `wander` → `'gold'`；含 `wander/love/friend/home/release` 且不含 `power` → `'jade'`；其余 `'ember'`。
    - `music`：`story.kind === 'user'` → `'silk'`；figure：被选节点 `tag` 命中 `war/trouble/exile/loss` 的个数 ≥ 2 → `'war'`；命中 `love/friend/awake/work` 且不含 `war` → `'silk'`；其余 `'poem'`。
    - **显式值优先**：`story.music` / `story.theme` 非 `auto` 时原样采用（`assets/data/figures.js` 10 位均已显式给值：李白 poem/gold、苏轼 poem/jade、杜甫 poem/ember、李清照 silk/jade、辛弃疾 war/ember、岳飞 war/gold、王阳明 silk/jade、武则天 war/gold、朱元璋 war/ember、张居正 silk/gold）。`auto` 规则只是兜底。

**时长归一算法（建议实现，结果必须满足约束 2 与 6）**：
```
1) 基准值：hook 2.8, dawn 2.0, chart 4.2, turn 2.8, outro 2.8, brand 2.0；
   node：2.2 + min(0.6, round(|score|*0.3, 1))   // 2.2–2.8
2) 若 Σdur < 24 或 > 34：把差值按「可伸缩余量」分摊（hook/chart/turn/outro ±0.4，每个 node ±0.4，dawn/brand ±0.4），
   从余量最大的类型开始加/减，直到 Σdur ∈ [29.5, 30.5] 或所有余量用尽。
3) 若仍 > 34：节点数减 1 重来（不低于 3）。
4) 计算 freeCut；若 < 10.5：把第一个 node 的 dur 加到 ≤3.2；若仍 < 10.5：chart 上调（≤5.2），hook 上调（≤3.2）；若 freeCut > 12.0：从第一个 node 开始下调（≥2.0）→ 再调 dawn（≥1.8）→ 再调 hook（≥2.4）。
5) 所有 dur 保留 1 位小数；total = round(Σ, 1)。
```

### 2.4 渲染：`assets/js/video-renderer.js` → `window.MingshiVideoRenderer`

```js
create(canvas, { w: 1080, h: 1920 }) → {
  setStory(story, script),   // 任意时刻可重调；之后 drawAt 画新故事
  duration,                  // 秒（读自 script.total）
  drawAt(t),                 // 画 t 秒那一帧；0 ≤ t ≤ duration；可任意跳帧、可乱序、可重复
  dispose()
}
```

**实现契约**

| 项 | 要求 |
|---|---|
| 尺寸 | `w/h` 默认 1080/1920；渲染器按 **设计栅格 1080×1920 × 缩放比 `s = w/1080`** 绘制（`ctx.setTransform(s,0,0,s,0,0)`），`h` 必须 ≈ `w*16/9`（容差 1px）；支持 `720×1280`（免费导出）与任意同比例尺寸；内部不写死像素位置以外的假设 |
| 额外可选 opts（缺省有值，不算改契约） | `watermark:''`（水印文本，空则不画）、`reduced:false`、`theme:undefined`（覆盖 story/script 解析结果）、`brand:'命势 K-LINE'`、`slogan:'命盘只写底稿，经历改斜率'`；不做 DPR 放大，始终按 `w×h` 出图 |
| 纯度 | `drawAt(t)` 的结果只依赖 `t`（与调用历史无关）：先 `save()` 全部状态 → 绘制 → `restore()`；禁止累计状态、禁止依赖上一帧。允许首帧惰性构建缓存（离屏画布/图案/预渲染光斑），缓存只依赖 `story/script/theme/w/h` |
| 越界 | `t<0` → 视为 0；`t>duration` → 画最后一帧；`setStory` 之前调用 `drawAt` → 画中性帧（深底 + 品牌字标），不抛错 |
| 异常 | 整体 try/catch；失败时画兜底帧（底色 + `命势 K-LINE` + 当前幕 title），**不得**抛到外部，不 `console.error` |
| 性能 | 1080×1920 下 `drawAt` 中位 ≤ 3 ms、**p95 ≤ 8 ms**（本地 Chrome，见 §5 RND-14 测法）；单帧内禁止：全屏 `shadowBlur`、逐帧 `createLinearGradient` 覆盖全屏、逐帧 `getImageData`、逐帧生成离屏画布 |
| 字体 | 只用 §2.1 三个字体族；不得触发字体下载；未知字体回退由系统处理 |
| 文字 | 统一走内部 `layoutText()`：全角 1.0 em、半角/数字 0.56 em 估算 + `measureText` 校正；超出可用宽度时先缩号（不低于该层级下限），仍超出则按字硬折，超过行数上限则末行加 `…` |
| 水印 | `opts.watermark` 非空时：① 主图区斜向平铺水印（3 行，旋转 −24°，44 px 衬线，`globalAlpha 0.10`）；② 眉标带右侧 `免费预览` 胶囊（40 px，金描边，alpha 0.85）。两层都必须落在安全区内（见 §3.1），且**不随场景淡出**（转场时保持 0.85 可见度） |
| 清理 | `dispose()` 释放离屏画布、清空引用；之后 `drawAt` 变为空操作不抛错；重复 `dispose` 幂等 |
| 依赖 | 不依赖其他 `Mingshi*` 模块（可独立单测） |

**视觉规格见 §3**（分区、字号、配色、动效全部是硬要求，验收对照 §5 RND 条目）。

### 2.5 配乐：`assets/js/video-music.js` → `window.MingshiVideoMusic`

```js
styles: ['war','poem','silk'],
create(style) → { style, start(ctx, when), stop(), output }   // output: AudioNode（GainNode），可连 ctx.destination 或 MediaStreamAudioDestination
```

| 项 | 要求 |
|---|---|
| 合成 | 全部 WebAudio 振荡器 / 噪声（`AudioBufferSourceNode` 白噪声，仅用于鼓与响度铺底，缓冲区本地生成）/ 包络（`gain.setValueAtTime/linearRampToValueAtTime/exponentialRampToValueAtTime`）；**零外部音频文件、零 `fetch`、零 `Audio` 元素** |
| 素材原创 | 旋律必须是五声音阶（宫商角徵羽对应 C D E G A 的移调）自写动机，**不得**引用、变奏、模仿任何可识别的现有歌曲/影视/游戏 BGM 旋律；每套风格 ≥ 3 个不同乐句，结构见 §3.7 |
| 长度 | 3 套风格各自是完整乐曲，**≥ 34 s** 不循环（允许 34–36 s），完整体验 24–34 s 内任何截断点都不突兀（末段为自然衰减收束） |
| 电平 | 主输出 GainNode 峰值 ≤ **−3 dBFS**（用 `DynamicsCompressorNode` 或手工包络保证；`output.gain.value ≤ 0.5` 起始 + 压缩上限）；无削波、无直流 |
| 时间对齐 | `start(ctx, when)`：`when` 缺省 `ctx.currentTime + 0.05`；所有事件用绝对时间 `when + offset` 调度；可重复调用（先隐式 stop 旧实例）；`stop()` 后 `disconnect` 全部节点并清计时器 |
| 停止 | `stop()` 必须做 0.25 s 主增益淡出（避免"咔"声），再断连；对未 `start` 过的实例调用 `stop()` 不抛错 |
| 节点复用 | 同一 `create()` 返回值不支持二次 `start`；如需重播再 `create()` |
| 输出 | `output` 由调用方连接；模块自身**不得**连接 `ctx.destination`（由 UI/导出层连接，保证静音录制不双路出声） |
| 可测 | 提供 `styles` 数组；未支持的 style 走 `silk` 兜底并在 `style` 字段回写实际值 |

### 2.6 导出：`assets/js/video-export.js` → `window.MingshiVideoExport`

```js
supported() → { ok:boolean, mime, ext, reason }
async record({ renderer, music, duration, fps=30, onProgress }) → Promise<{ blob, mime, ext, bytes, seconds }>
download(blob, filename)
async shareFile(blob, filename, { title, text }) → { shared:boolean, method:'web-share'|'download'|'none', reason }
```

| 项 | 要求 |
|---|---|
| `supported()` | 顺序探测 `'video/webm;codecs=vp9,opus'` → `'video/webm;codecs=vp8,opus'` → `'video/mp4'`（用 `MediaRecorder.isTypeSupported`）；`ext` 对应 `webm/webm/mp4`；都不支持 → `{ok:false, mime:'', ext:'', reason:'当前浏览器不支持站内录制视频，请用新版 Chrome / Edge 打开，或先保存命势卡图片。'}`；无 `MediaRecorder` / `captureStream` / `MediaStreamAudioDestinationNode` 任一 → 同上 `ok:false` 并说明缺哪项能力（可读即可） |
| `record` | `canvas.captureStream(fps)` 得视频轨；`music` 非空时 `ctx.createMediaStreamDestination()`，`music.output.connect(dest)`，`music.start(ctx, ctx.currentTime + 0.05)`，音频轨加入 stream；`MediaRecorder(stream, {mimeType, videoBitsPerSecond: 6_000_000, audioBitsPerSecond: 128_000})` |
| 帧驱动 | `requestAnimationFrame` 循环：`t = (performance.now() - t0)/1000`，`renderer.drawAt(min(t, duration))`；**帧驱动不得用 `setInterval` 累积误差**；录制前先 `drawAt(0)` 一帧并等 2 个 rAF 再 `recorder.start(250)` |
| 进度 | `onProgress(p)`，`p ∈ [0,1]`，至少每 200 ms 回调一次；到 1 前不得提前给 1；`onProgress` 抛错要被吞掉 |
| 结束 | `t ≥ duration` 时再画一帧 `drawAt(duration)` → `recorder.stop()` → `onstop` 里 `music.stop()`、`track.stop()`、`renderer` 不解绑（由 UI 管理）、`blob = new Blob(chunks, {type: recorder.mimeType})`、`seconds = duration`（**记录的计划时长**，用于校验）；resolve |
| 时长误差 | 真实 `blob` 时长与 `duration` 之差 ≤ **1.5 s**（验收 EXP-04：用 `<video>` 元数据 `duration` 对比）；若浏览器在最后一帧丢帧导致 < duration−1.5 s，实现应把结尾延长 0.2 s 重画最后一帧再 stop |
| 失败 | 任一环节失败 reject `Error('录制中断，请重试；若内存不足可先关闭其他标签页。')`（或更具体的 `Error('无法开始录制：' + 原因)`）；reject 前必须停轨、停音乐、清 rAF |
| `download` | `<a download>` + `URL.createObjectURL`，2 s 后 revoke；文件名默认 `命势K线-{name}-{seconds}s.{ext}`；无用户手势时不调用 |
| `shareFile` | 若 `navigator.canShare && navigator.canShare({files:[file]})` → `await navigator.share({files:[file], title, text})` 成功 → `{shared:true, method:'web-share'}`；用户取消（`AbortError`）→ `{shared:false, method:'none', reason:'已取消分享'}`；不可用/抛错 → `download(blob, filename)` → `{shared:false, method:'download', reason:'当前浏览器不支持直接分享文件，已改为下载到本地。'}`；`File` 构造失败（老 Safari）→ 走 `download` |
| 清理 | 所有 `<track>.stop()`、`ctx.close()`（若 record 内自建 ctx）、`URL.revokeObjectURL`；不泄漏 AudioContext（同一时刻最多 1 个） |

### 2.7 付费：`assets/js/video-pay.js` → `window.MingshiPay`；工具 `tools/gen-license.mjs`

```js
plans() → [{ id:'single'|'month'|'year'|'lifetime', name, price, days, desc }]   // 价格读 window.MingshiPricing.plans（缺失时用内置兜底并标 pricing:'fallback'）
status() → { unlocked:boolean, plan, exp, reason }
quote(planId) → { planId, price, days }
redeem(code) → { ok, plan, exp, reason }      // 同步返回对象；内部可 await crypto.subtle（见下）
canExport(kind) → boolean                     // kind:'preview'|'hd'；'preview' 永远 true；'hd' 需 unlocked
openPanel(onDone?)                            // DOM 自建解锁面板，z-index 400+，样式内联/自带
```

| 项 | 要求 |
|---|---|
| 码格式 | `MSK1.<base64url(payload)>.<base64url(sig)>`；payload JSON `{v:1, plan:'single'\|'month'\|'year'\|'lifetime', exp:'<毫秒时间戳字符串>', sub:'<≤32 字的订单备注/用户号>'}`；签名 = ECDSA P-256 + SHA-256，对 `base64url(payload)` 的 **ASCII 字节**签名（`video-pay.js` 用 `crypto.subtle.verify({name:'ECDSA', hash:'SHA-256'}, key, sig, data)`，WebCrypto 的 ECDSA 签名格式为 `r\|\|s`，与 Node `crypto.sign` 对 P-256 的默认输出一致——`gen-license.mjs` 必须用 `crypto.sign('sha256', Buffer.from(b64), {key, dsaEncoding:'ieee-p1363'})`） |
| 密钥 | 私钥 `copyright/../.workbuddy/media/keys/license-private.pem`（= `.workbuddy/media/keys/license-private.pem`），**绝不进仓库 / 不进 dist / 不进版权存证**；公钥以 JWK（`kty:'EC', crv:'P-256', x, y`）内联进 `video-pay.js`（主理人合并时粘贴，或由 `gen-license.mjs --init` 输出后手动替换占位）；`video-pay.js` 顶部注释写明"公钥公开、私钥离线保管" |
| `gen-license.mjs` | `node tools/gen-license.mjs --init` 生成密钥对（已存在则默认不覆盖，需 `--force`）；`--plan month --days 30 --note "抖音订单123" [--out license.txt]` 输出解锁码；支持 `--exp <ISO>` 直接指定到期、`--plan lifetime`（days 忽略，exp = `9999-12-31`）；同时打印码与到期日；退出码 0/1；**纯 Node 内置模块**（`crypto`/`fs`/`path`），不引依赖 |
| 存储 | `localStorage['mingshi.license.v1'] = {code, plan, exp, ts}`；`status()` 每次读取都重新验签（不信任缓存字段）；`exp ≤ Date.now()` → `{unlocked:false, plan:'', exp:0, reason:'已过期'}` 并清键 |
| 失败原因（中文，逐条） | 空/非字符串 → `'解锁码格式不对，应以 MSK1. 开头。'`；段数 ≠ 3 → 同上；base64 解码失败 → `'解锁码内容损坏，请重新复制。'`；JSON/字段不合法 → 同上；验签失败 → `'解锁码校验失败，请确认是否完整复制。'`；过期 → `'这个解锁码已过期。'`；未知 plan → `'解锁码类型不受支持。'`；无 `crypto.subtle`（非安全上下文）→ `'当前页面环境无法校验解锁码（需要 HTTPS 打开）。'`；任何内部异常 → `'校验出错，请稍后再试。'`。**均不抛异常** |
| `redeem` 返回值 | 因为 `crypto.subtle.verify` 是异步的，`redeem` 允许返回 **thenable**：`Promise<{ok,plan,exp,reason}>`；实现上返回 Promise，BRIEF 的 `redeem(code) → {ok,plan,exp,reason}` 语义不变（调用方 `await` 或用 `.then`，UI 二者兼容） |
| `openPanel` | 自建全屏遮罩（`role="dialog" aria-modal="true"`），含：说明"解锁完整 30 秒 · 无水印 · 1080×1920 · 全部配乐与主题"、套餐列表（`plans()`）、输入框（`autocomplete="off" spellcheck="false" inputmode="text"`）、「解锁」按钮、结果提示（`aria-live="polite"`）、关闭按钮；Esc 关闭、焦点陷阱、关闭后焦点还原并调用 `onDone(status())`；**不含任何支付跳转/二维码/第三方请求**（收款方式由运营在站外完成，文案不得出现"支付即得"以外的承诺性表述，不得写"保证""必"） |
| 边界 | `canExport('preview') === true` 恒成立；`canExport('hd')` 只在 `status().unlocked` 为真时为真 |
| `plans()` 与 `quote()` | `quote` 对未知 planId 返回 `{ok:false}` 同形对象或 `null`（实现须与 `docs/PAY.md` 一致；`plans()` 缺 `MingshiPricing` 时用内置 4 档占位价并标 `fallback:true`） |

### 2.8 定价：`assets/js/video-pricing.js` → `window.MingshiPricing`；文档 `docs/PRICING.md`

契约见 BRIEF §1.8（`{version, currency:'CNY', updated, assumptions, monthlyCost, plans, breakEven, tokenPerRole}`）。**视频侧只读以下字段**，其余字段名变化不影响视频：`plans[i] = { id:'single'|'month'|'year'|'lifetime', name, price, days, desc }`；`plans[].price` 为元的整数或一位小数；`assumptions` 每个数值必须带 `note` 标注"假设值，可改"。`video-pay.js` 的 `plans()` 直接映射此数组（字段完整同名），缺失时兜底并在 `status()` 的 `reason` 不外露。定价文档必须含：月度成本（5 角色 TOKEN + 维护 + 通道费率 + 税费/退款准备）、单条/月/年/终身价、回本销量、敏感性（token 涨价 3 倍 / 免费期 0 元 / 销量腰斩）。验收见 §5 PRC。

### 2.9 UI 与接入：`assets/js/video-ui.js` → `window.MingshiVideoStudio`；`assets/css/video.css`；片段 `.workbuddy/media/index-snippet.html`

```js
open(opts?) → void      // opts: { story?, figureId?, autoplay? }；不传 story 则用 MingshiVideoBridge.getCurrent()
close() → void
```

| 项 | 要求 |
|---|---|
| 入口 | 事件委托 `document.addEventListener('click', …)` 监听 `[data-video-open]`（打开当前故事）与 `[data-video-figure="<id>"]`（打开古人模板）；打开 `#figureStrip` 容器并在注入 `figures.js` 后渲染 10 张卡片（卡片含姓名、身份、一句钩子，`<button type="button">` 语义） |
| 面板 | 全屏弹层：`role="dialog" aria-modal="true"`、`aria-labelledby`、Esc 关闭、焦点陷阱（Tab 循环）、打开时记录 `document.activeElement`、关闭后 `.focus()` 还原、关闭时停 rAF / 停音乐 / 释放对象 URL；打开时 `document.documentElement` 不滚动（`overflow:hidden` 且关闭后还原原值） |
| 预览 | `<canvas>` 显示 480×854（CSS 尺寸；`width=1080 height=1920` 内部分辨率）；「预览播放」用 rAF 驱动 `drawAt`，播完停在末帧并显示「重播」；预览**始终可看全片**（免费）；`reduced` 遵循 `prefers-reduced-motion` 或设置开关 |
| 选择器 | 故事（我的盘 / 古人 10 位）、主题（ember/jade/gold）、配乐（war/poem/silk）：免费用户只能选**默认项**（推荐主题 + 推荐配乐），点其他项 → 弹解锁面板（`MingshiPay.openPanel`）并提示；解锁后全部可选；选择记 `mingshi.video.prefs.v1` |
| 生成 | 主按钮文案动态：「生成免费预览（≤12 秒 · 带水印）」/ 已解锁「生成完整视频（{total} 秒 · 无水印）」；录制中显示进度条 + 百分比 + 禁用二次点击；录制中禁用主题/配乐切换 |
| 免费导出参数 | `renderer.create(canvas720, {w:720, h:1280, watermark:'命势 K-LINE · 免费预览'})`；`duration = script.freeCut`；`law: canExport('preview')` 必真；解锁态：`create(canvas1080, {w:1080,h:1920})`，`watermark:''`，`duration = script.total` |
| 生成后 | `<video controls playsinline src=blobURL>` + 下载 + 分享 + 复制文案；文案 = `caption + '\n' + hashtags.join(' ')`；显示「保存到相册或系统分享后，打开抖音点「+」上传」三步引导（由 `video-share.js` 提供，可缺省为内置文案） |
| 兼容提示 | `MingshiVideoExport.supported().ok === false` → 面板顶部中文提示条 + 禁用生成按钮（预览仍可用）；`getCurrent()` 返回 `null` 且未选古人 → 提示「先生成你的命盘，再来生成视频。」 |
| 懒加载 | 按 §2.12 顺序串行注入，脚本带 `?v=1`；任一失败 → 中文提示「视频模块加载失败，请检查网络后重试。」+ 重试按钮；不重复注入已有 `<script>` |
| 样式 | 全部 `.mv-` 前缀 + 自带 CSS 变量（可复用 `--gold/--bg/--up/--down` 等但写回退值）；不依赖 `style.css`；不覆盖站点全局选择器；z-index 面板 380、付费面板 400+（由 `video-pay.js` 自建） |
| 文案合规 | 面板中不得出现 §6 禁语；不得写「一键发布抖音」「自动上传」 |

### 2.10 用户故事桥：`assets/js/video-bridge.js` → `window.MingshiVideoBridge`（主理人写）

```js
getCurrent() → Story | null     // 从当前排盘结果构造 story；无结果返回 null
hasResult() → boolean
```

约束：不得读 `MingshiVideo*` 模块内部状态；只读 app 暴露的公开接口或 DOM 数据（由主理人决定）；构造规则见 §2.2 末尾；**`getCurrent()` 必须是纯读取**（不写 `localStorage`、不改页面状态、不触发重算以外的副作用）；`nodes` 不足 5 个（如极度早期盘）时按实际数量返回（≥3），由脚本层兜底。

### 2.11 分享（可选，`m-dist` 所有）

`assets/js/video-share.js` → `window.MingshiVideoShare`：文案模板、话题、平台能力表、三步引导、可选二维码（Canvas 自绘，不请求外链）。UI 对它**只做判空使用**：缺失时用内置文案。UI 注入列表里把它放在最后、允许失败。

### 2.12 文件清单、加载顺序、体积预算

**A. 页面直接引入（主理人在 `index.html` 合并）**

| 顺序 | 文件 | 全局名 | 引入方式 | 预算(KB) | 说明 |
|---|---|---|---|---|---|
| 1 | `assets/css/video.css` | — | `<link>`（`style.css` 之后） | ≤ 12 | 全 `.mv-` |
| 2 | `assets/js/video-bridge.js` | `MingshiVideoBridge` | `<script defer>`（`app.js` 之后） | ≤ 6 | 只读桥 |
| 3 | `assets/js/video-ui.js` | `MingshiVideoStudio` | `<script defer>`（`bridge` 之后） | ≤ 24 | 入口 + 面板 + 懒加载器 |

页面片段（`.workbuddy/media/index-snippet.html`）：结果区 `[data-video-open]` 按钮 + `#figureStrip` 容器。**页面加载阶段新增请求仅这三个同源文件**。

**B. 首次 `open()` 后由 `video-ui.js` 串行注入（全部 `?v=1`）**

| 顺序 | 文件 | 全局名 | 必需 | 预算(KB) | 失败处理 |
|---|---|---|---|---|---|
| 1 | `assets/js/video-pricing.js` | `MingshiPricing` | 否 | ≤ 8 | 付费用内置兜底价 |
| 2 | `assets/data/figures.js` | `MingshiFigures` | 否（仅古人盘需要） | ≤ 30 | `#figureStrip` 隐藏并提示"古人盘暂不可用" |
| 3 | `assets/js/video-script.js` | `MingshiVideoScript` | 是 | ≤ 16 | 停用生成 |
| 4 | `assets/js/video-renderer.js` | `MingshiVideoRenderer` | 是 | ≤ 44 | 停用生成 |
| 5 | `assets/js/video-music.js` | `MingshiVideoMusic` | 否 | ≤ 20 | 静音模式（`music:null`）并提示"当前环境无法播放配乐，将静音导出" |
| 6 | `assets/js/video-export.js` | `MingshiVideoExport` | 是（生成时） | ≤ 14 | 显示兼容提示、禁用生成 |
| 7 | `assets/js/video-pay.js` | `MingshiPay` | 否（付费时） | ≤ 18 | 解锁按钮提示"付费模块不可用" |
| 8 | `assets/js/video-share.js` | `MingshiVideoShare` | 否 | ≤ 10 | 用内置文案 |

合计预算 ≤ 202 KB（≤ 260 KB 上限）。**任何模块不得在 `open()` 之前被注入**；`open()` 之前 `window` 上只应存在 `MingshiVideoStudio`、`MingshiVideoBridge`。

**C. 开发/交付专用（不进站）**：`tools/gen-license.mjs`、`docs/PAY.md`、`docs/PRICING.md`、`docs/SHARE-GROWTH.md`、`.workbuddy/media/keys/*`（gitignore）。

### 2.13 错误与降级矩阵（UI 文案以本表为准，一字不改可也）

| 场景 | 触发条件 | 行为 | 文案 |
|---|---|---|---|
| E1 无结果 | `getCurrent()===null` 且未选古人 | 不打开预览；轻提示 | `先生成你的命盘，再来生成视频。` |
| E2 注入失败 | 必需脚本 onerror / 超时 8 s | 面板内提示条 + 重试按钮 | `视频模块加载失败，请检查网络后重试。` |
| E3 不支持录制 | `supported().ok===false` | 提示条 + 禁用生成；预览仍可用 | 用 `supported().reason` |
| E4 录制失败 | `record` reject | toast + 可重试 | `录制中断，请重试；若内存不足可先关闭其他标签页。` |
| E5 未解锁导出完整版 | `canExport('hd')===false` 仍点完整版 | 弹解锁面板 | `完整 30 秒无水印版需要解锁码。` |
| E6 验签失败 | `redeem` → 验签不过 | 面板内红字 | `解锁码校验失败，请确认是否完整复制。` |
| E7 过期 | `exp ≤ now` | 同上 | `这个解锁码已过期。` |
| E8 无 WebCrypto | `file://` 或非安全上下文 | 同上（不抛错） | `当前页面环境无法校验解锁码（需要 HTTPS 打开）。` |
| E9 分享降级 | `navigator.share` 不可用 | 自动下载 | `当前浏览器不支持直接分享文件，已改为下载到本地。` |
| E10 无配乐能力 | `AudioContext` 不可用 | 静音导出 | `当前环境无法播放配乐，将静音导出。` |
| E11 故事缺节点 | `nodes.length < 3` | 不生成 | `这个故事还缺节点，换一个故事试试。` |

---

## 3. 分镜规范（Storyboard Spec）

> 本节所有坐标均为 **1080×1920 设计栅格**像素；实现时统一乘 `w/1080`。本节是 `m-render` 的施工图，也是 `m-script` 写 `title/lines` 的长度依据。

### 3.1 画布与安全区

| 区域 | 范围 | 规则 |
|---|---|---|
| 顶部遮挡区（抖音状态栏 / 频道切换 / 搜索） | `y ∈ [0, 220)` | **禁止**放任何文字、图标、节点标记；只允许背景、极淡网格、光晕 |
| 底部遮挡区（文案、音乐转盘、点赞评论、进度条） | `y ∈ (1500, 1920]` | **禁止**放任何信息；只允许背景渐隐（建议 `rgba(0,0,0,0)` → `rgba(0,0,0,0.35)` 的底部压暗保底）；水印也不放这里 |
| 横向安全边距 | `x ∈ [72, 1008]`（内容宽 936） | 所有文字与主图不得越界 |
| 安全内容带 | `y ∈ [220, 1500]`，高 1280 | 全部叙事信息必须在此带内 |

### 3.2 分区（自上而下）

| 带 | y 范围 | 内容 | 字体/字号 | 备注 |
|---|---|---|---|---|
| **G 眉标带** | 236–290 | 左：品牌字标 `命势 K-LINE`（`opts.brand`）；右：故事元信息 `{era} · {years.start}–{years.end}` | serif 700 **40 px**，金 `gold2`，alpha 0.88；右串 sans/mono 500 **36 px**，`inkDim`，右对齐 x=1008 | 常驻，全片不淡出（转场只让 alpha 在 0.6–0.88 间呼吸）；免费水印胶囊画在其右侧或元信息下方（见 3.8） |
| **B 标题带** | 320–590（图文版）/ 320–820（大字版） | `scene.title` | **T1 大字**：`hook/turn/outro` 整句；serif 900；1 行 128 px / 2 行 104 px / 3 行 96 px；行高 1.16；居中 x=540；色 `ink`，关键词可用 `accent2` 渐隐（≤ 2 个词）<br>**T2 幕标题**：`dawn/chart/node` 的 `title`；serif 700 **96 px**；居中；`node` 幕用 `accent` 色渐变（阳线红/阴线绿→金） | 大字版允许占进 C 区上半；文字块整体垂直居中于 [320, 820]；`reduced` 下不做逐字动效 |
| **C 主图区** | 600–1180（图文版）；大字版退为背景层（对比度 ≤ 30%） | K 线面板 / 蜡烛 / 节点标记 / 指数数字 | 面板圆角 20，`panel` 填充 + `grid` 网格；建议绘图区 `x 108–972, y 648–1120`（可微调，须距 C 区边界 ≥ 24 px） | 见 §3.4；`chart` 幕 = 全图铺开；`node/turn` = 镜头推近 focus 蜡烛；`dawn` = 起点 + 前段蜡烛；`hook` = 一根巨型蜡烛 |
| **D 字幕带** | 1200–1380 | `scene.lines[]`（0–2 行，每行 ≤ 24 字符且折算宽 ≤ 900 px @56 px，超出由脚本层先折/截） | **T3** serif 600 **56 px**（行数 1 时可用 60 px），行高 1.28，居中 x=540，最大宽 900，色 `ink` alpha 0.92；第二行可略降为 `inkDim` | 首行基线 y≈1250，第二行 y≈1322；每幕换幕时 0.18 s 淡出旧字幕、0.4 s 淡入新字幕；无 `lines` 时该带留空（不画占位） |
| **E 底栏** | 1392–1492 | 行1（y≈1440）：`story.source` 非空则显示 source（≤64 字，30 px，`inkDim`，左对齐 x=72，1 行省略）；为空显示 `命势 K-LINE · {years.start}–{years.end}`。<br>行2（y≈1484）：免责句（28 px，`inkFaint`，左对齐） | sans 400 30 px / 28 px；行1 上方 `y=1392` 处画 1 px 分隔线（`gold` alpha 0.18，x 72–1008） | 免责句：`figure` → `史实为骨、演绎为形 · 仅供文化娱乐与自我反思`；`user` → `算法生成的隐喻，仅供文化娱乐与自我反思`。**行2 底边不得越过 1492** |

**字阶总表**（与 BRIEF 一致，且给出手机可读性换算：1080 px 宽 ≈ 393 pt 逻辑宽，1 px ≈ 0.364 pt）

| 层级 | 字号 | 约合 pt | 用途 | 最小号 |
|---|---|---|---|---|
| T1 大字 | 128 / 104 / 96 px | 47 / 38 / 35 pt | hook / turn / outro 整句、brand 字标 | **96 px** |
| T2 幕标题 | 96 px（可 96–112） | 35–41 pt | node 的 label、dawn/chart 的标题 | **96 px** |
| T3 字幕 | 56–60 px | 20–22 pt | 每幕 1–2 行说明 | **52 px** |
| T4 数字/标签 | 44–88 px | 16–32 pt | 势能值、年份、轴标、节点卡片 | **44 px** |
| T5 辅助小字 | 28–40 px | 10–15 pt | 仅限来源、免责、品牌微型标、水印小字 | **28 px** |

**铁律**：承载剧情信息的文字（title / lines / 节点 label / 势能数字）**不得低于 44 px**；低于 44 px 只允许 T5 的法务/品牌文字。

### 3.3 七种场景（Scene）规范

`dur` 区间（秒）为硬约束；`title`/`lines` 语义为硬约束（脚本必须按此填，渲染器按此取位）。

| type | dur 区间 | title（→ B 带） | lines（→ D 带） | C 区主图与动效 | 转场出 |
|---|---|---|---|---|---|
| `hook` | 2.4–3.2 | `story.hook`（允许 `\n`，≤ 3 行） | `[{name} · {era} · {start}–{end}]`（≤ 24 字符；`title` 留给 B 带大字位） | **一根巨型阳线**从画布底部升起（高约 C 区 70%，红→金渐变，影线随柱体）；背景网格自下而上点亮；无坐标轴 | 垂直上移 24 px + 白闪 0.15（alpha 0.22） |
| `dawn` | 1.8–2.6 | `出生 · 开盘 100.00`（`user` 与 `figure` 同） | `[{years.start} 年，开盘 100.00]`（≤ 24 字符） | 面板出现，年份轴 0 → 全宽铺开（0.6 s）；起点 100.00 处亮一条金色基准线 + 圆形开盘标记 + 数字 `100.00`（88 px）；前 `max(3, round(N*0.12))` 根蜡烛依次生长 | 交叉淡化 0.3 s |
| `chart` | 3.8–5.2 | `一生 K 线 · {years.start}–{years.end}`（≤ 24 字）或 `{总年数} 年 · {节点数} 个节点` | 1 行汇总：figure `6 个节点：三起三落，全在一张图里`；user `已校准 {n} 个 · 校准完成度 {score}%`（≤ 24 字符） | **全图铺开**：全部蜡烛按 stagger 生长（总 1.6–2.2 s）；镜头 1.30 → 1.00（1.2 s 缓出），随后 1.00 → 1.04 缓慢推近；峰值/低谷/当下 三个标记（金圈 + 小旗标 44 px）；当下竖虚线（`gold`） | 推近切入 0.3 s |
| `node` | 2.0–3.2 | 节点 `label`（T2） | 行1 `[{year} · {age} 岁 · 势能 {+x.x/−x.x}]`（`user` 写作 `{year} · 虚岁 {age} · 势能 {…}`）；行2 `[{text}]`。<br>每条 ≤ 24 字符且折算宽度 ≤ 900 px @56 px（全角 1.0 em、半角 0.56 em；即 ≤ 16 个全角字宽） | 镜头推近 focus 蜡烛：zoom 1.0 → 1.55（0.5 s 缓出，以蜡烛中心为锚，锚点夹在 C 区内）；节点高亮 0.8 s（见 3.6）；右侧/左侧浮一张**节点卡**（宽 420，含 label 56 px、年份 44 px、势能值 72 px + 涨跌色、text 44 px）；已校准节点加金色角标 `已校准`（user） | 镜头回拉 0.3 s |
| `turn` | 2.4–3.2 | `story.turn`（整句） | `[{一句话语境，如 '757 年，流放夜郎路上'}]`（≤ 24 字符） | 全画面压暗（黑幕 alpha 0 → 0.45，0.3 s）+ 色相偏冷 20%；focus 蜡烛（同最低谷节点）单独亮着并向下延伸影线（0.5 s）；zoom 1.55 → 1.80；屏幕震动 0.6 s 内 3 次（±6 px 衰减，`reduced` 关闭）；进入瞬间白闪 0.35 峰值 | 白闪 + 压暗淡出 0.3 s |
| `outro` | 2.2–3.0 | `story.outro`（整句） | figure：`{末年} 年，{末节点 text}`（1 行，≤ 24 字符）；user：`十年斜率 +{x.x}% / 年`／`仍有 {m} 个节点可校准`（1–2 行）；自定义模板（`source` 含"示例模板"）：任意落款句（≤ 24 字符，如 `后面的路，还在画`） | 回到全景，亮度回升（黑幕 0.45 → 0）；一条金色水平线从当前蜡烛向右拉出（0.8 s，线到全图右边）；峰值/低谷标记保留 | 淡化，金色分隔线居中收束 0.3 s |
| `brand` | 1.6–2.4 | `命势 K-LINE`（T1，字标） | `[命盘只写底稿，经历改斜率]`（`opts.slogan`，≤ 24 字符） | 背景收为深底 + 金色细边框（同命势卡 28 px 圆角框风格）；中心字标 + 下方 1 px 金线 + slogan（56 px）；**免费版仍带水印**；`figure` 额外显示 source 一行（44 px，`inkDim`） | 无（黑场 0.2 s 末端） |

> 说明：`turn` 的 `focus` 与「最低分 node」相同是**刻意的回踩**——node 幕陈述事件，turn 幕放大情绪（更近、更暗、更慢）。脚本层不得因此去重。

### 3.4 主图（C 区）通用绘制规则

- **坐标**：横轴 = 年份（`years.start … years.end`）；纵轴 = 势能（由 `nodes[].score` 插值出的"势能曲线/蜡烛"）。
- **蜡烛数量 N**：`N = clamp(round((years.end − years.start + 1) / 3), 8, 30)`（示例盘 90 年 → 30 根；李白 61 年 → 20 根；自定义 80 年 → 27 根）。**每个节点必须落在其对应的蜡烛上**（按年份比例），节点蜡烛为该蜡烛加描边高亮。
- **蜡烛形态**：每根蜡烛 = 实体（开盘 → 收盘）+ 上/下影线。开盘价 = 前一根收盘（第一根 = 100）；收盘价由所有 `nodes[].score` 分段线性插值（节点年份处势能 = `score`，其余年份线性内插）+ 固定种子伪随机微扰（`hash(id + year)`，幅度 ±0.12，纯函数）。涨（close ≥ open）= `up` 红，跌 = `down` 绿；节点蜡烛实体加宽 1.4×。
- **节点标记**：落在蜡烛顶/底外侧 14 px 处的小三角 + 年份（44 px mono）；focus 节点额外画 0.8 s 高亮环（见 3.6）。
- **指数数字**：`dawn` 显示 `100.00`；`chart` 右上角显示全图区间涨跌幅（如 `+265%`，72 px，涨跌色）；`node` 幕在节点卡里显示 `势能 +1.6`（色随符号）。**必须用 `−`（U+2212）表示负数**，与引擎 `signText` 一致。
- **禁画**：不画成交量柱（无数据、易误导）；不画"预测虚线"穿过未来（user 盘的未来段用 `inkFaint` 虚线风格呈现"推演段"，并加 44 px 小字 `推演段`；figure 全段为"已发生"，不标推演段）。
- **`reduced` 差异**：无震动、无粒子、无闪烁、无呼吸光；粒子层整体省略；转场仅 0.15 s 交叉淡化；高亮环改为静态 4 px 描边（不做扩散）。

### 3.5 三套主题色值

`up`（阳线/涨）与 `down`（阴线/跌）三主题固定，与站点 `style.css` 一致：`--up #f0604f`、`--down #36b48a`。`ink` 系固定：`ink #f0eadc`、`inkDim rgba(240,234,220,0.62)`、`inkFaint rgba(240,234,220,0.38)`。

| token | `ember`（朱砂·默认，力量/起伏） | `jade`（青玉，文人/清冷） | `gold`（鎏金，帝王/荣耀） |
|---|---|---|---|
| `bg0`（顶部） | `#14100d` | `#0d1a17` | `#17120a` |
| `bg1`（底部） | `#07090a` | `#050b0a` | `#090805` |
| `glow` | `#f0604f` | `#36b48a` | `#d3ad6e` |
| `glowA` | `rgba(240,96,79,0.22)` | `rgba(54,180,138,0.20)` | `rgba(211,173,110,0.24)` |
| `accent` | `#f89365` | `#7fd6b4` | `#e8c276` |
| `accent2` | `#f1d59d` | `#cfe9dc` | `#f7e3b3` |
| `gold` | `#d3ad6e` | `#c7b78e` | `#e0b95f` |
| `gold2` | `#f1d59d` | `#ece0bf` | `#f8dfa8` |
| `panel` | `rgba(255,255,255,0.045)` | `rgba(214,240,230,0.05)` | `rgba(255,236,200,0.05)` |
| `grid` | `rgba(240,234,220,0.05)` | `rgba(214,240,232,0.05)` | `rgba(255,236,200,0.05)` |
| `up` | `#f0604f` | `#f0604f` | `#f0604f` |
| `down` | `#36b48a` | `#36b48a` | `#36b48a` |

背景：`bg0 → bg1` 垂直渐变 + 顶部右侧径向 `glowA` 光晕（半径 ≈ 900 px，中心 (760, 260)）+ 46 px 间距细网格（`grid`，1 px）+ 底部 300 px 黑色渐隐（保护抖音文案区）。**静态背景必须离屏预渲染一次，逐帧 `drawImage`**。

主题选择（`auto` 解析，脚本层执行，见 §2.3 规则 10）：`user → ember`；帝王/入朝类 → `gold`（武则天、朱元璋、张居正、岳飞等）；文人/漂泊类 → `jade`（李白、苏轼、杜甫、李清照、辛弃疾、王阳明）。`story.theme` 显式值优先。

### 3.6 动效节奏（硬参数）

| 动效 | 时长 | 曲线 | 说明 |
|---|---|---|---|
| 通用入场（标题/字幕/卡片） | **0.4 s** | `easeOutCubic: 1-(1-p)^3` | 透明度 0→1 + `translateY` 28 px→0 + `scale` 1.04→1.00；字幕相对标题延迟 0.10 s；每幕内只入场一次（幕内 t 超出 0.5 s 后不再动） |
| 逐字入场（仅 T1 大字，`reduced` 关） | 0.4 s + 0.04 s/字 | 同上 | 逐字 `translateY 24 px→0`，上限 24 字（0.4+0.96 s 内完成） |
| 蜡烛生长 | 单根 0.32 s；stagger = `clamp(1.8/N, 0.012, 0.05)` | `easeOutQuad: 1-(1-p)^2` | 实体从开盘价向收盘价"擦出"（用高度插值，不裁切亦可）；影线在柱体 0.7 时开始，0.32 s 内长满；`chart` 幕内整体生长不超过 2.4 s |
| 镜头（chart） | 1.2 s + 剩余慢推 | `easeOutCubic` / 线性 | 1.30 → 1.00 → 1.04 |
| 镜头（node/turn） | 0.5 s | `easeOutCubic` | 1.00 → 1.55（node）；1.55 → 1.80（turn，承接 node） |
| **节点高亮** | **0.8 s** | 分段 | 0–0.25 s 环 `r 24→84`、alpha 0.9→0；0.15–0.55 s 蜡烛描边 4 px `gold2` + 填充提亮 +12%；0.35–0.8 s 节点卡自下 24 px 上滑 + 势能数字 46→72 px 滚动（数字按 `easeOutCubic` 从 0 计到 `score`） |
| 转场 | **0.3 s**（以幕边界为中心前后各 0.15 s） | 线性 | 淡出 0.15 s + 淡入 0.15 s；`hook→dawn`/`turn` 用白闪（峰值 alpha 0.22 / 0.35）；`outro→brand` 用居中金线收束 |
| 背景呼吸 | 周期 4 s，`glowA` 强度 ±0.04 | 正弦 | `reduced` 关闭 |
| 粒子（尘埃） | 全片常驻 | 线性位移 + 正弦摆动 | 最多 40 粒，预计算初始位置/速度（`hash`），位置 = `f(t)` 纯函数；alpha ≤ 0.35；`reduced` 关闭；`brand` 幕淡出 |
| 震动（turn） | 0.6 s 内 3 次，±6 px 衰减 | — | 仅 `turn`；`reduced` 关闭 |
| 数字滚动 | ≤ 0.6 s | `easeOutCubic` | 所有大数字（势能、指数、百分比）统一；`reduced` 下直接显示终值 |

**每幕时间轴模板**（幕内相对时间 `u = t − sceneStart`，`d = dur`）：
```
u ∈ [0, 0.15)          转场淡入（承接上一幕的淡出）
u ∈ [0.10, 0.50]       标题入场
u ∈ [0.20, 0.60]       字幕入场
u ∈ [0.15, 0.15+3.2]   主图（蜡烛生长 / 镜头 / 高亮）
u ∈ [d-0.15, d)        转场淡出
```

### 3.7 配乐规范（`video-music.js` 施工参数）

| 风格 | BPM | 调式/音色 | 乐器（全合成） | 段落（相对 start） | 适配 |
|---|---|---|---|---|---|
| `war` | 96 | 羽调式（小调感），根音 D2 | 大鼓（正弦 55→38 Hz 下滑 + 噪声瞬态）、军鼓边击（带通噪声 1.8 kHz）、低音（锯齿 65 Hz + 低通 400 Hz）、五声短促动机（三角波 + 短衰减） | 0–4 鼓点铺底 → 4–12 加入低音与动机 → 12–22 全编制（加军鼓、八度叠奏）→ 22–30 抽掉鼓、只留低音与单音动机 → 30–34 衰减收束 | 起伏剧烈、有战事/跌落（转折多） |
| `poem` | 76 | 宫调式，根音 C3 | 拨弦（三角 + 快速衰减包络）、箫/笛（正弦 + 颤音 5 Hz ±8 cents）、铺底（双振荡器微失谐 + 低通 600 Hz）、轻鼓（每 2 小节一次） | 0–4 铺底 + 单音 → 4–12 拨弦分解和弦（五声） → 12–22 加入笛声长音与轻鼓 → 22–30 回到拨弦 → 30–34 长音渐弱 | 文人、诗人（李白/苏轼/李清照等） |
| `silk` | 68 | 商调式，根音 G2 | 丝竹：正弦/三角拨奏（短）、木质点击（1.2 kHz 带通噪声）、暖铺底（低通 300 Hz）+ 极轻的铃（正弦 2 kHz，每 4 小节） | 0–4 铺底 → 4–12 拨奏音型 → 12–22 加入上方对位 → 22–30 简化 → 30–34 渐弱 | 用户盘、日常、自省 |

通用要求：① 主输出经 `DynamicsCompressorNode(threshold −18 dB, ratio 6)` + 主增益，峰值 ≤ −3 dBFS（实测 30 s 内 `AnalyserNode` 峰值或离线渲染验证）；② 每套风格 ≥ 3 个自写乐句，**不得**出现可识别的现有旋律片段；③ 节拍网格与画面无硬同步要求（画面不依赖 BPM），但 `hook → chart` 的进入（约 4.6–5.2 s）应落在 `war` 的 4 s 段落切换附近，听感更"上劲"；④ `stop()` 0.25 s 淡出；⑤ `start(ctx, when)` 严格按 `when` 调度，不用 `setTimeout` 推进音乐（只可用于清理）。

### 3.8 免费/付费的画面差异（水印规范）

| 项 | 免费 | 付费（`unlocked`） |
|---|---|---|
| 面板内预览 | 全片（`total` 秒）可看 | 全片可看 |
| 导出时长 | `script.freeCut`（10.5–12.0 s） | `script.total`（24–34 s） |
| 导出分辨率 | 720×1280（`renderer.create(cv,{w:720,h:1280})`，等比缩放） | 1080×1920 |
| 水印 | 有（见下） | 无（`watermark:''`） |
| 主题/配乐 | 仅默认推荐（`script.theme` / `script.music`） | 全部 3+3 |
| 结尾 | 停在 freeCut（通常为第一个 node 幕末帧或淡出中） | 完整到 `brand` |

**水印两层（免费必画，付费不画）**：
1. **斜向平铺**：主图区内 3 行，行距 260 px，旋转 −24°，文本 `opts.watermark`（UI 传 `命势 K-LINE · 免费预览`），serif 700 **44 px**，`rgba(240,234,220,0.10)`；落在 `y ∈ [300, 1150]`、`x ∈ [72, 1008]` 内，不得进顶部/底部禁区，不得压住字幕带（D 带）与底栏（E 带）。
2. **眉标胶囊**：眉标带右侧、元信息下方（`x` 右对齐到 1008，`y ≈ 300`，高 48，圆角 24，描边 `gold` 0.7，填充 `rgba(0,0,0,0.35)`），文本 `免费预览`（40 px，`gold2`）；若元信息已占位，胶囊挪到左侧品牌字标下方（`y ≈ 296`）。
3. 水印**不参与**场景淡入淡出（始终 ≥ 0.85 可见度），`brand` 幕也画。
4. 验收口径：水印字符串必须包含 `命势` 与 `免费` 两个词（防被裁掉后无法识别为免费版）。

### 3.9 分镜自检公式（写完任何一条分镜，先跑这 6 条）

1. 幕序：`hook … chart … node×3~5 … turn … brand`，`hook` 开头、`brand` 结尾。
2. Σ`dur` ∈ [24, 34]，且每个 `dur` 在 §3.3 区间内。
3. 影响力曲线：`turn` 紧跟「被选节点中 score 最小者」之后；`chart` 前有 `hook+dawn`，后接至少 1 个 `node`。
4. `freeCut` ∈ [10.5, 12.0]（= hook+dawn+chart+第一个 node 之和）。
5. 文案：`hook/turn/outro` ≤ 22 字；每条 `lines` ≤ 24 字符且折算宽 ≤ 900 px、≤ 2 行；标题按 §3.2 字号能放下（全角 ≤ 9 字/行 @96 px、≤ 11 字/行 @104 px 两行、≤ 13 字/行 @128 px）。
6. 口径：全文过 §6 禁语正则；user 故事不出现预测性动词；figure 故事每条 node 的 `text` 能在正史本传找到依据（生卒/事件/年份）。

---

## 4. 免费 / 付费边界（一张表说清）

| 能力 | 未解锁 | 已解锁（`status().unlocked`） | 代码依据 |
|---|---|---|---|
| 打开面板 / 预览全片 | ✅ | ✅ | `MingshiVideoStudio.open`，预览不查 `canExport` |
| 免费导出 | ✅ 720×1280 · ≤`freeCut` 秒 · 带水印 · 默认主题/配乐 | — | `canExport('preview')===true`，`watermark` 非空，`record({duration: script.freeCut})` |
| 完整导出 | ⛔（点按钮 → 解锁面板） | ✅ 1080×1920 · `total` 秒 · 无水印 · 主题/配乐任选 | `canExport('hd')`，`record({duration: script.total})` |
| 切换主题 / 配乐 | ⛔（点即弹解锁） | ✅ | UI 判 `status().unlocked` |
| 古人盘模板 | ✅（内容免费看） | ✅ | — |
| 复制文案 / 下载 / 分享 | ✅（对免费成片） | ✅ | — |
| 数据 | 无账号、无云端、本地 `localStorage` | 同 | `mingshi.license.v1`、`mingshi.video.*` |

> **口径**：对外可以写"免费生成 12 秒带水印预览；解锁后 30 秒完整无水印 1080p、全部配乐与主题"。**不得**写"免费版画质差"之类贬损，也不要写"付费才能看全片"（预览全片是免费的，这是增长设计）。

---

## 5. 验收清单（逐条可勾选）

> 测法约定：**PW** = Playwright（`playwright-core` + 本机 Chrome，`tools/serve.mjs` 起本地静态服务）；**ND** = `node` 直接加载模块（IIFE 兼容 `module.exports`）；每条附测法；括号内为建议夹具 `.workbuddy/media/tests/`。所有条目默认在 Chromium 最新版通过；标注 WebKit/Firefox 的仅在主理人要求时跑。

### 5.1 契约与集成（CT）

- [ ] **CT-01** 11 个文件全部存在且 `node --check` 通过（`assets/js/video-*.js`、`assets/data/figures.js`、`tools/gen-license.mjs`）。ND/PW。
- [ ] **CT-02** 每个模块只暴露约定全局名（`Object.keys(window).filter(k=>/^Mingshi/.test(k))` 在加载前后对比，新增项 ⊆ 约定清单）。PW。
- [ ] **CT-03** 页面加载完成到 `[data-video-open]` 被点击前：`window.MingshiVideoScript/Renderer/Music/Export/Pay/Figures/Pricing` 均为 `undefined`；网络请求列表无新增（除 `video.css`、`video-bridge.js`、`video-ui.js`）。PW。
- [ ] **CT-04** `open()` 后各模块全局名按 §2.12-B 顺序全部就位，注入的脚本 URL 均带 `?v=1`。PW。
- [ ] **CT-05** 单文件体积 ≤ 60 KB、视频合计 ≤ 260 KB（未压缩，`fs.statSync`）。ND。
- [ ] **CT-06** 所有模块 `typeof window.MingshiXxx === 'object' && typeof API.<method> === 'function'`，方法签名与 §2 一致（列出方法名逐项断言）。ND。

### 5.2 数据（FIG）

- [ ] **FIG-01** `MingshiFigures.version === 1`，`list.length === 10`，id 与顺序符合 §2.2；`get(id)` 命中返回对象、未命中返回 `null`。ND。
- [ ] **FIG-02** 每位 story 通过 Story 字段表校验：`nodes 5–10`、strictly 升序、`year ∈ years`、`score ∈ [-2,2]`、`hook/turn/outro ≤ 22 字`、`caption 30–100 字`、`hashtags 3–8 且以 # 开头、不重复`、`music/theme ∈ 枚举`、`source` 非空且含书名号或"据"。ND（复用 `tests/validate-story.mjs`）。
- [ ] **FIG-03** 生卒年与常识一致（抽检：李白 701–762、苏轼 1037–1101、杜甫 712–770、李清照 1084–1155（卒年取通行说，`source` 已注“约”）、辛弃疾 1140–1207、岳飞 1103–1142、王阳明 1472–1529、武则天 624–705、朱元璋 1328–1398、张居正 1525–1582；有异说者在 `source` 标注"约"）。人工 + ND 断言年份区间。
- [ ] **FIG-04** 每位 figure 的 `source` 含"史实为骨，演绎为形"字样（或同义的"据《…》本传"），且不出现 §6 禁语。ND 正则。
- [ ] **FIG-05** `nodes[].text` 为史实性事实（人工评审），全部 `≤ 16 字`、`label ≤ 8 字`；`tag` ∈ 词表。ND + 人工。
- [ ] **FIG-06** 每位 figure 的 `score` 极差 ≥ 1.0（有起伏才可成片）；`music/theme` 显式值合法（允许 `auto`）。ND。

### 5.3 脚本（SCR）

- [ ] **SCR-01** 对 3 条示范分镜（storyboards.md 的 Story 字面量）+ 10 位古人：`build` 不抛错，返回字段齐全（含 `freeCut/theme/music`）。ND。
- [ ] **SCR-02** `scenes[0].type==='hook'`、末位 `'brand'`；`hook/brand/chart/turn` 各恰 1；`node` 数 ∈ [3,5]。ND。
- [ ] **SCR-03** `|Σdur − total| ≤ 0.05`；`total ∈ [24,34]`；每个 `dur` 在 §3.3 区间内。ND。
- [ ] **SCR-04** `focus` 合法、node 的 focus 不重复、node 按对应节点 year 升序；`turn.focus` = 选中节点中 score 最小者且 turn 在其后；`turn.accent==='down'`；node 的 `accent` 与 score 符号一致。ND。
- [ ] **SCR-05** `freeCut ∈ [10.5, 12.0]`，且等于「hook+dawn+chart+首个 node」之和；`freeCut ≤ 12.0`。ND（对 13 个 story 全测）。
- [ ] **SCR-06** 纯函数：同一 `(story, opts)` 连续两次 `JSON.stringify(build)` 完全一致；调用后 `story` 深度相等（未被修改）。ND。
- [ ] **SCR-07** 源码无 `Math.random`、`Date.now`、`new Date`（正则 + 运行时 mock 覆盖两者为抛错函数后再跑 build）。ND。
- [ ] **SCR-08** 文案长度：`title ≤ 24 字`（不含 `\n`）、`lines ≤ 2` 条且每条 ≤ 24 字符、折算宽度 ≤ 900 px @56 px；`hook.title === story.hook`、`outro.title === story.outro`、`turn.title === story.turn`。ND。
- [ ] **SCR-09** 选点规则：注入构造的 10 节点 story（含并列分数），断言选出集合 = §2.3 规则 9 预期。ND。
- [ ] **SCR-10** 主题/配乐解析：① 显式值优先——分镜 A `李白→jade/poem`、分镜 C 转行 `→ember/war`、`figures.js` 10 位均为显式值；② 三条演示分镜复制为 `theme:'auto', music:'auto'` 再 build：`李白→jade/poem`（有 `wander` 且无 `power` → jade；war/trouble/exile/loss 仅命中 `exile` 1 个 → poem）、`林见山→ember/silk`、`转行→ember/silk`（user 一律 silk）。ND。
- [ ] **SCR-11** 异常输入：`nodes` 为空 → 同步 `throw Error('故事缺少节点')`；`nodes` 3 个 → 正常返回 3 个 node 场景且 `total ∈ [24,34]`；`nodes` 2 个 → 抛错且消息为 `故事缺少节点`。ND。
- [ ] **SCR-12** 所有返回文案过禁语正则（§6.2）与「预测性动词」黑名单（`将会|一定会|必然|注定|预示着|意味着你`）。ND。

### 5.4 渲染（RND）

- [ ] **RND-01** `create(canvas,{w:1080,h:1920})` 后 `setStory(story, script)` → `duration === script.total`。PW。
- [ ] **RND-02** `drawAt(t)` 对 `t ∈ {0, 0.5, 5, 11.5, duration−0.01, duration}` 均不抛错；`drawAt(-1)` 与 `drawAt(0)` 像素一致；`drawAt(duration+5)` 与 `drawAt(duration)` 一致。PW。
- [ ] **RND-03** 确定性：`drawAt(t)` → `getImageData` 哈希 A；跳到别的 t 再回到 t → 哈希 B；`A === B`（对 6 个 t 测）。PW。
- [ ] **RND-04** `setStory` 前 `drawAt(0)` 不抛错且画面非全黑（中性帧）。PW。
- [ ] **RND-05** 安全区：对每一幕中点帧做像素扫描——`y ∈ [0,220)` 与 `y ∈ (1500,1920]` 区域内不得出现亮度 > 阈值（如 > 90/255 的像素占比 < 3%，且仅允许底部渐隐与光晕）；比对无背景层的差异应集中在安全带内。PW（截图 + 逐行亮度统计）。
- [ ] **RND-06** 字号：用 monkey-patch `CanvasRenderingContext2D.prototype.fillText` 记录每次调用的 `font` 字号与文本，断言：非 T5 文本（不含来源/免责/品牌/水印）字号 ≥ 44 px；`scene.title`（T1/T2）≥ 96 px；字幕（T3）≥ 52 px。PW。
- [ ] **RND-07** 文字不越界：hook 的 `fillText` 调用 x 坐标均在 `[72,1008]` 内（用 `measureText` 校验左右边）；`lines` 每条 ≤ 2 行渲染。PW。
- [ ] **RND-08** 场景可见性：`hook` 幕 0.6 s 后出现 `story.hook` 文本；`node` 幕出现节点 `label` 与 `{year}`；`brand` 幕出现 `命势 K-LINE` 与 slogan（用 RND-06 的 fillText 记录断言）。PW。
- [ ] **RND-09** 水印：同一 `t`，分别以 `watermark:''` 与 `watermark:'命势 K-LINE · 免费预览'` 创建两个渲染器，抽取 `y ∈ [300,1150]` 区域像素差：差异像素占比 ≥ 3%（平铺层）且在眉标带 `y ∈ [290,360]` 右侧存在差异（胶囊层）；`reduced:true` 下水印仍存在。PW。
- [ ] **RND-10** `reduced:true`：两帧差分（相邻 0.1 s）运动区域面积显著小于 `reduced:false`（阈值：差分像素减少 ≥ 40%）；且无随机闪烁（同一 t 两次完全一致）。PW。
- [ ] **RND-11** 三主题：`ember/jade/gold` 各渲染 `t = 10`，取背景角落像素验证基色与 §3.5 表一致（容差 ±8/通道）。PW。
- [ ] **RND-12** 尺寸缩放：`{w:720,h:1280}` 输出与 1080×1920 的版式一致——文字记录（RND-06）坐标应等比 ×0.6667（容差 1 px）。PW。
- [ ] **RND-13** `dispose()` 后再 `drawAt`、`setStory` 不抛错；连续 `dispose` 两次不抛错。PW。
- [ ] **RND-14** 性能：1080×1920，先 `drawAt` 预热 5 帧，再以 0.05 s 步长遍历全片（≥ 500 帧），记录每帧 `performance.now()` 耗时：**中位 ≤ 3 ms、p95 ≤ 8 ms、最大 ≤ 16 ms**；`reduced:true` 下同样达标。PW（`headless=new`，关闭节流）。
- [ ] **RND-15** 无泄漏：`drawAt` 500 帧后 `performance.memory.usedJSHeapSize` 增幅 < 30 MB（Chromium 专有；不达标需排查每帧新建对象/画布）。PW。
- [ ] **RND-16** 异常兜底：传入故意损坏的 `script`（`scenes:[]`）后 `drawAt(0)` 不抛错，控制台无 error。PW。
- [ ] **RND-17** 节点一致性：node 幕 focus 蜡烛的位置与 `story.nodes[focus].year` 对应（渲染器导出的调试信息或通过 fillText 记录的年份标注验证——实现须在 `drawAt` 后可通过 `renderer._debug()` 返回 `{focusYear, chartRect}` 仅用于测试，可选）。人工 + PW。
- [ ] **RND-18** `turn` 幕：`t` 在 turn 中点时画面平均亮度低于 `node` 幕中点（压暗生效，降幅 ≥ 8%）。PW。

### 5.5 配乐（MUS）

- [ ] **MUS-01** `styles` 深比较等于 `['war','poem','silk']`；`create('war').style === 'war'`；未知 style 回退 `silk`。PW。
- [ ] **MUS-02** 三套风格在 `OfflineAudioContext`（或 `start` 后接 `AnalyserNode`）下渲染 30 s：输出非静音（RMS > −40 dBFS）且**峰值 ≤ −3 dBFS**（采样最大绝对值 ≤ 0.708）。PW。
- [ ] **MUS-03** 三套风格频谱特征两两不同（`war` 低频能量占比最高；`silk` 2 kHz 以上占比高于 `war`）。PW（可选，作人工参考）。
- [ ] **MUS-04** 无外部资源：源码正则无 `fetch|XMLHttpRequest|new Audio|decodeAudioData|\.mp3|\.wav|\.ogg|data:audio`。ND。
- [ ] **MUS-05** `start(ctx, when)` 以 `ctx.currentTime + 2` 调度时不立即发声（接 analyser 前 1 s RMS ≈ 0，2 s 后 > −40 dBFS）。PW。
- [ ] **MUS-06** `stop()` 未 `start` 调用不抛错；`stop()` 后 0.3 s 内输出 RMS 降到 −60 dBFS 以下；重复 `stop` 不抛错。PW。
- [ ] **MUS-07** 模块不自行连接 `ctx.destination`：未连接 `output` 时 destination 无输出（用 `ctx.destination.channelCount` 无法测，改为代码审计：源码不出现 `destination`）。ND 正则。
- [ ] **MUS-08** 连续 `create` + `start` 3 次（每次新 ctx）后旧 ctx `close()`，无未捕获错误、无 `AudioContext was not allowed to start` 之外的警告（`start` 必须在用户手势后调用）。PW。
- [ ] **MUS-09** 旋律原创性人工评审：三套风格各导出一段（可用 `OfflineAudioContext` 渲染成 WAV 存 `.workbuddy/media/tests/out/`，仅测试用、不进站），评审确认无可识别既有旋律。人工。

### 5.6 导出（EXP）

- [ ] **EXP-01** `supported()` 返回 `{ok:true, mime, ext, reason:''}`（Chromium）；`mime` ∈ 三个候选且 `MediaRecorder.isTypeSupported(mime)` 为真。PW。
- [ ] **EXP-02** `record({renderer, music, duration: 6, fps:30, onProgress})`：resolve `{blob, mime, ext, bytes, seconds===6}`；`blob.size > 20 KB`；`onProgress` 被调用 ≥ 10 次且最后一次 ≥ 0.99、单调不回退。PW。
- [ ] **EXP-03** 成片可播放：`<video src=URL.createObjectURL(blob)>` `loadedmetadata` 触发、`videoWidth===1080 && videoHeight===1920`。PW。
- [ ] **EXP-04** **时长误差**：`abs(video.duration − 6) ≤ 1.5`（WebM 可能给 `Infinity` 直到 seek——测试脚本先 `video.currentTime = 1e3` 再读 duration；若浏览器仍不报，退化为比对 `seconds` 字段 + 人工抽检）。PW。
- [ ] **EXP-05** 免费档：720×1280 画布 + `duration=freeCut` 录制 → `videoWidth===720 && videoHeight===1280` 且 `|video.duration − freeCut| ≤ 1.5`。PW。
- [ ] **EXP-06** 帧率：30 fps 录 30 s，成片帧数（`video.getVideoPlaybackQuality().totalVideoFrames` 或解码帧计数）≥ 0.9 × 30 × 30；录制期间 `renderer.drawAt` p95 < 8 ms（与 RND-14 同口径，录制中再测一次）。PW。
- [ ] **EXP-07** 音频轨存在：成片 `mozHasAudio`/`webkitAudioDecodedByteCount > 0` 或 `audioTracks` 长度 1（Chromium 用 `video.webkitAudioDecodedByteCount > 0`）。PW。
- [ ] **EXP-08** `music` 为 `null` 时仍能录制成功（纯视频）。PW。
- [ ] **EXP-09** 中断清理：录制中调用 `recorder` 外部不可取消（无 cancel API），但 `record` reject 路径（手动让 `MediaRecorder` 构造抛错，如传入不支持 mime 的 mock）后 `music.stop` 已被调用、无悬挂 rAF、无 Activity 泄漏（`performance.memory` 稳定）。PW。
- [ ] **EXP-10** `download(blob,'x.webm')` 触发下载事件，文件名 `x.webm`（`page.waitForEvent('download')`）。PW。
- [ ] **EXP-11** `shareFile`：模拟 `navigator.canShare` 不存在 → `{shared:false, method:'download'}` 且触发下载；模拟 `navigator.share` reject `AbortError` → `{shared:false, method:'none', reason:'已取消分享'}`；模拟成功 → `{shared:true, method:'web-share'}` 且传入 `files` 长度为 1。PW（`page.addInitScript` 打桩）。
- [ ] **EXP-12** 源码无 `fetch|XMLHttpRequest|WebSocket|sendBeacon`；`record` 全程不产生网络请求。ND + PW 请求监听。
- [ ] **EXP-13** 录制结束后 `AudioContext.state === 'closed'`（同一时刻最多 1 个 ctx 存活）；再次录制正常。PW。

### 5.7 付费（PAY）

- [ ] **PAY-01** `node tools/gen-license.mjs --init` 生成 `.workbuddy/media/keys/license-private.pem` 与公钥 JWK 输出；私钥不入库（`git status` 干净、`.gitignore` 含该路径）。ND/人工。
- [ ] **PAY-02** `--plan month --days 30 --note "抖音订单123"` 输出形如 `MSK1.<b64>.<b64>` 的码；`--out license.txt` 写文件；`--plan lifetime` 的 exp 为 9999-12-31。ND。
- [ ] **PAY-03** `redeem(validCode)` → `ok:true, plan:'month'`，`status().unlocked === true`；写 `localStorage['mingshi.license.v1']` 含 `{code,plan,exp,ts}`。PW。
- [ ] **PAY-04** 篡改 payload（改 plan 或 exp）→ `ok:false` 且 `reason === '解锁码校验失败，请确认是否完整复制。'`；`localStorage` 未被写入。PW。
- [ ] **PAY-05** 过期码（`--exp` 过去时间）→ `ok:false, reason:'这个解锁码已过期。'`；`status()` 对已存过期码自动失效并清键。PW。
- [ ] **PAY-06** 格式错误：`''`、`'abc'`、`'MSK1.xxx'`、`'MSK1.@@@.###'`、`'MSK2.a.b'` → 各自返回对应的中文 reason（见 §2.7），不抛错。PW。
- [ ] **PAY-07** 无 WebCrypto（`page.addInitScript` 删除 `crypto.subtle`）→ `redeem` 返回 `{ok:false, reason:'当前页面环境无法校验解锁码（需要 HTTPS 打开）。'}`，无未捕获 Promise rejection。PW。
- [ ] **PAY-08** `canExport('preview') === true`（未解锁态）；未解锁时 `canExport('hd') === false`；解锁后 `true`。PW。
- [ ] **PAY-09** `plans()` 返回 4 档（single/month/year/lifetime），`price` 为数字、与 `MingshiPricing.plans` 一致；`MingshiPricing` 缺失时返回兜底 4 档且不抛错。PW。
- [ ] **PAY-10** `openPanel()` 生成 `role="dialog" aria-modal="true"` 节点、z-index ≥ 400、Esc 可关、关闭后 `onDone` 被调用且收到 `status()`；面板内无任何发往第三方域名的请求/资源。PW。
- [ ] **PAY-11** 解锁码在任何情况下不被 `console.log`、不被写入除 `mingshi.license.v1` 外的键。PW。
- [ ] **PAY-12** `tools/gen-license.mjs` 只 `require` Node 内置模块（`crypto/fs/path/url`）。ND。

### 5.8 定价（PRC）

- [ ] **PRC-01** `MingshiPricing` 含契约全部字段；`currency==='CNY'`；`plans` 4 档且价格与 `docs/PRICING.md` 表一致。ND。
- [ ] **PRC-02** `tokenPerRole` 覆盖 5 个角色：守卷 / 引潮 / 磐石 / 掌柜 / 回声，每人有月度 M tokens（输入/输出分开）与单价假设。ND。
- [ ] **PRC-03** `monthlyCost` 含 TOKEN、域名、托管、备份、杂项、通道费率、税费/退款准备；合计 = 分项之和（±0.01）。ND。
- [ ] **PRC-04** `breakEven` 给出回本所需单条/月/年销量且与 `monthlyCost`、`price` 自洽（允许 1 单误差）。ND。
- [ ] **PRC-05** `docs/PRICING.md` 每个假设值标注"假设值，可改"；含三类敏感性（token×3、免费期 0 元、销量腰斩）。人工。
- [ ] **PRC-06** 文档中出现"最准/保证/必"等禁语 = 0（禁语正则）。ND。

### 5.9 UI（UI）

- [ ] **UI-01** 点击 `[data-video-open]` → `role="dialog" aria-modal="true"` 弹层出现；预览画布 CSS 尺寸 480×854 且 `width===1080 height===1920`。PW。
- [ ] **UI-02** Esc 关闭；关闭后焦点回到触发按钮；`document.activeElement` 在弹层内循环（Tab 5 次不逃出）。PW。
- [ ] **UI-03** `#figureStrip` 渲染 10 张卡片（`button`），点击任一卡片 → 预览切到该古人故事（钩子文本出现在画布，见 RND-08 记录方式）。PW。
- [ ] **UI-04** 「预览播放」→ 30 s 内播完（用 `Date` 计时 ±2 s），结束显示「重播」；未解锁用户可看完整片（`freeCut` 之后仍继续播）。PW。
- [ ] **UI-05** 未解锁点「完整版」按钮 → 弹出 `MingshiPay` 面板；未解锁点非默认主题/配乐 → 同样弹解锁面板。PW。
- [ ] **UI-06** 未解锁点「生成」→ 录制结束得到 ≤12 s 成片，`videoWidth===720`、`videoHeight===1280`，页面出现 `<video controls playsinline>`、下载、分享、复制文案 4 个操作。PW。
- [ ] **UI-07** 解锁后（注入有效码）→ 主按钮文案含「完整视频」与秒数；生成得到 1080×1920、`total` 秒成片；重新生成的成片无水印（对比点击前后水印状态由 UI 显示的「免费预览」角标消失）。PW。
- [ ] **UI-08** 录制中：进度条可见、百分比单调递增、生成按钮 disabled、主题/配乐按钮 disabled；结束后恢复。PW。
- [ ] **UI-09** 复制文案 → 剪贴板内容 = `caption + '\n' + hashtags.join(' ')`（`navigator.clipboard.readText` 或打桩）。PW。
- [ ] **UI-10** 兼容提示：打桩 `MediaRecorder` 不存在 → 提示条出现且文案 = `supported().reason`、生成按钮禁用、预播放仍可用。PW。
- [ ] **UI-11** 无结果：打桩 `MingshiVideoBridge.getCurrent() → null` 且未选古人 → 提示「先生成你的命盘，再来生成视频。」且不打开预览。PW。
- [ ] **UI-12** 注入失败：拦截 `video-renderer.js` 返回 404 → 提示「视频模块加载失败，请检查网络后重试。」+ 重试按钮；恢复后重试成功。PW。
- [ ] **UI-13** 关闭弹层后：rAF 已停、`AudioContext` 已关、对象 URL 已 revoke、`documentElement` 滚动恢复、`localStorage` 仅新增允许键。PW。
- [ ] **UI-14** 文案合规：面板所有可见文本过禁语正则；且不含「一键发布」「自动上传抖音」等表述；含三步引导「保存到相册 / 分享 → 打开抖音 → 上传」。PW。
- [ ] **UI-15** 样式隔离：`.mv-` 前缀覆盖率 100%（`video.css` 中所有选择器以 `.mv-` 开头，允许 `:root` 自定义属性块与 `@media`/`@keyframes` 名以 `mv-` 前缀）。ND 正则。
- [ ] **UI-16** 无障碍：弹层内所有按钮/输入有可读名称（axe 扫描 0 critical）；`aria-live` 出现在进度与结果提示。PW（axe-core 已在 devDependencies）。

### 5.10 桥（BRG，主理人）

- [ ] **BRG-01** 示例盘下 `getCurrent()` 返回合法 Story：`name==='林见山'`、`title` 含「甲木」与「身弱」、`years.start===1992`、`years.end===2081`、`nodes 5–8`、全部 `score === 对应节点 predSentiment`。PW。
- [ ] **BRG-02** 示例盘默认校准（3 条 demo 记录）下 `getCurrent()` 的节点包含 `dy-2010/dy-2020/dy-2030` 且 `text` 反映「原判 + 校准」；`hook/turn/outro ≤ 22 字`。PW。
- [ ] **BRG-03** 无排盘结果时返回 `null`；`hasResult()` 与之一致。PW。
- [ ] **BRG-04** 纯读取：调用前后 `localStorage` 快照不变、DOM 不变。PW。
- [ ] **BRG-05** 与 storyboards.md 的 B 条（林见山）数值一致：`2010→−1.11`、`2014→−0.62`、`2020→0.22`、`2030→1.28`、`2032→1.44`（`predSentiment`），`校准完成度 74%`、`十年斜率 +4.4%/年`。PW。

### 5.11 分享（SHR，m-dist）

- [ ] **SHR-01** `MingshiVideoShare` 存在时 UI 使用其文案；缺失时 UI 内置文案可用。PW。
- [ ] **SHR-02** 平台能力表每条有 `support` 字段与中文说明；无「一键发布」类不实表述。人工。
- [ ] **SHR-03** 二维码（若提供）为 Canvas 自绘，零外部图片/请求。PW。
- [ ] **SHR-04** `docs/SHARE-GROWTH.md` 含发布时段建议、话题分组、20 条系列化选题。人工。

### 5.12 性能、隐私与零副作用（PRF）

- [ ] **PRF-01** **无控制台错误**：全流程（加载 → 打开 → 预览 → 免费导出 → 解锁 → 完整导出 → 关闭）`console.error` 与 `pageerror` 计数为 0。PW。
- [ ] **PRF-02** **零第三方请求**：全流程请求 URL 全部同源（`localhost` 自身）或 `blob:`/`data:`；外部域名请求数 = 0。PW。
- [ ] **PRF-03** 页面加载（含视频模块引入）后 3 s 内请求数与未引入视频模块的基线一致（只多 3 个同源静态文件）。PW。
- [ ] **PRF-04** `localStorage` 键白名单：全流程结束后新增/修改的键 ⊆ `{mingshi.license.v1}` ∪ `mingshi.video.*`；其他键（`mingshi.kline.*` 等）内容不变。PW。
- [ ] **PRF-05** 首屏不受影响：`index.html` 引入视频 3 文件后，LCP 变化 ≤ 50 ms、首屏脚本阻塞为 0（`defer`）。PW（可选，人工 Lighthouse）。
- [ ] **PRF-06** `file://` 打开：UI 可打开、预览可播（脚本注入同源相对路径可用）；`MingshiVideoExport.supported().ok === false` 时给中文提示；`redeem` 给 E8 文案；全程无未捕获错误。PW（`page.goto('file:///.../index.html')`，若站点自身不支持 file:// 则本项改为文档声明并由主理人决定）。
- [ ] **PRF-07** 移动端视口（390×844，touch）：弹层可滚动到所有控件、生成按钮可点、预览画布不溢出。PW。

### 5.13 端到端（E2E）

- [ ] **E2E-01** 示例盘 → 点 `[data-video-open]` → 预览 29.2 s 播完 → 免费生成 → 成片可播、可下载、可复制文案 → 关闭弹层：全流程无错误。PW。
- [ ] **E2E-02** 古人盘：点 `[data-video-figure="libai"]` → 生成完整版（解锁态）→ 成片时长 30.0 ± 1.5 s、无水印、包含「供奉翰林」「流放夜郎」「途中遇赦」三幕（用 RND-08 的 fillText 记录断言）。PW。
- [ ] **E2E-03** 自定义故事（storyboards C 条）直传 `open({story})` → 生成成功、`total≈30.0`。PW。
- [ ] **E2E-04** 回归：以上全部在 `npm run qa`（主理人现有脚本）之后仍通过。人工。

**通过线**：§5 全部条目 100% 通过（标"人工"的需在报告中留下结论与截图路径）；任何"未测"须在各自 `.workbuddy/media/<代号>.md` 写明原因。

---

## 6. 版权与口径红线

### 6.1 版权（硬红线，任一违反即回退）

1. **画面**：全部 Canvas 2D 自绘（蜡烛、网格、剪影、渐变、文字排版）。**禁止**任何图片文件、`<img>`、`drawImage(HTMLImageElement)`、SVG 外链、`data:image` 位图。允许离屏 Canvas 自绘缓存与 `createPattern(离屏canvas)`。
2. **字体**：只用系统字体族名，不打包、不 `@font-face`、不请求 `.woff/.ttf`。
3. **配乐**：只用 WebAudio 振荡器/噪声/包络实时合成。**禁止**：外部音频文件、`decodeAudioData` 加载任何音频、采样录音、以及**引用/变奏/模仿任何可识别的现有歌曲、影视、游戏、短视频 BGM 旋律**。旋律须原创五声动机（见 §3.7）。
4. **古人素材**：只写史实（生卒年、事件、年份、官职/作品名）；`source` 必须写明"史实为骨，演绎为形"与所据正史（《旧唐书》《新唐书》《宋史》《明史》等，正史属公有领域）；不得整段抄现代著作、网文、百科文案；引用正史原文 ≤ 1 句且加书名号与出处。`score` 是"人生势能"艺术化评分，**不是**命理推算，画面与文案均不得称其为"命盘/八字/预测"。
5. **用户文案**：`caption/hook/turn/outro` 为原创；不得搬运平台热门文案原句（可参考结构，不可逐字）。
6. **付费工具**：`gen-license.mjs` 仅用 Node 内置模块；私钥不入库、不进 dist；公钥可公开。
7. **许可**：本项目自有代码沿用站内 `LICENSE`；视频模块不引入任何第三方代码（故 `THIRD-PARTY-NOTICES.md` 无需新增条目；若新增，必须 MIT/Apache/BSD + 许可全文 + 放 `assets/vendor/`，但**默认否决**）。

### 6.2 口径红线

**必须这样写**：校准完成度 / 已校准 x 个节点 / 偏喜 · 偏忌 / 原判 / 推演 / 底稿 / 势能（艺术化评分）/ 仅供文化娱乐与自我反思 / 不构成任何现实决策建议。

**禁语表（全仓库视频相关文本、UI 文案、caption、分镜、文档一律禁止，含变体）**：

| 禁语 | 变体/近义也禁 |
|---|---|
| 最准 | 最灵、最准的、第一准、无人能及 |
| 百分百 | 百分之百、100%、100％、百分百准 |
| 必涨 | 必涨无疑、肯定涨、一定涨、必赚、稳涨 |
| 稳赚 | 包赚、躺赚、零风险、保本 |
| 改运 | 改命、转运、换运、化解、破灾、消灾、开运、旺运 |
| 保证 | 包准、包你、担保、承诺准确 |
| 改命 | （并入上一行） |
| 准确率 | 准确度、精准度、命中率（用于描述本站预测时） |
| 喜用神 | 用神、忌神、格局喜忌（视频文案一律写"偏喜/偏忌"） |
| 校准度 | （正确写法是"校准完成度"，不要简写） |
| 其他 | 命中注定、注定、铁口直断、预言、预测未来、预示着、必然会、包解、开天眼、大师、灵验 |

**正则（抄给 CI / 自测）**：
```
/最准|最灵|百分百|百分之百|100\s*[%％]|必涨|必赚|稳赚|稳赢|躺赚|零风险|保证|改运|改命|转运|化解|开运|准确率|准确度|喜用神|用神|忌神|校准度|注定|铁口|预言|必将|必会|肯定会|一定要涨|包赚|包准/
```
**扫描范围**（面向用户的文本与数据，不含规格/评审文档本身）：
- 必扫：`assets/data/figures.js`、`assets/js/video-script.js`、`assets/js/video-ui.js`、`assets/js/video-share.js`、`assets/js/video-pay.js` 中的**字符串字面量**（UI 文案、错误提示、套餐说明）；`docs/PRICING.md`、`docs/SHARE-GROWTH.md`、`docs/PAY.md` 的对外文案段。
- 免扫：`docs/VIDEO-SPEC.md`、`.workbuddy/media/storyboards.md` 的说明性正文与分镜表（其中引用禁语是为了"点名禁止"）；`.workbuddy/media/*.md` 报告；不可改文件（`engine.js`/`app.js` 等）的既有注释。
- 说明：`校准度` 不会命中"校准完成度"（不含该子串），无需负向预查。CI 落地建议：在 `tools/copyright-check.mjs` 白名单里把上述必扫 JS 加入扫描；当前基线应 0 命中（如 `video-pay.js` 的 `plans()` 说明由 `MingshiPricing` 提供，不得写"保证"）。

**其他口径规则**
- 不承诺预测：不用"将会/一定会/必然/预示"描述未来；user 盘未来段称"推演段"，措辞固定用引擎的 `predLabel` 五档（顺势而起 / 稳中偏暖 / 震荡拉锯 / 承压蓄势 / 逆风探底）。
- 不替用户算命：`user` 故事的每一句都必须是"本站已经生成的推演结果的转述"或"用户自己写下的记录"（校准记录的 `optionLabel` 可引用）。新增的 `hook/turn/outro` 只能是图形隐喻（开盘/斜率/阳线/下影线/清仓/均线/校准）。
- 古人盘只讲已发生的历史，不做"如果他还活着""他会怎么"类延展；不虚构对话当史实。
- 免责：每个成片底栏必须有免责句（§3.2-E）；面板底部与 `README/terms` 侧由主理人同步（不在本文件范围）。
- 数字口径：势能用一位小数并带符号（`+1.6`、`−1.9`，负号用 U+2212）；百分比保留整数或 1 位小数；"校准完成度 74%"必须写"校准完成度"，不写"校准度 74%"。
- 语言风格：短句、动词开头、有画面；不用"亲""宝宝""家人们"等营销腔；不踩性别/地域/职业刻板印象；不消费疾病、灾难与死亡细节（`end` 节点只写事实与年份）。

### 6.3 文案审校流程（每人自己走）

1. 写完跑禁语正则（0 命中）。
2. 逐句问：这句话是"本站已算出的结果/用户自己写的/史实"三者之一吗？不是就删。
3. 检查 `hook ≤ 22 字`、`lines ≤ 24 字符`（折算宽 ≤ 900 px）、`title` 节拍（3 秒内能读完 hook）。
4. 检查民族/宗教/疾病/死亡表述是否克制。
5. 结论写进各自 `.workbuddy/media/<代号>.md`（"禁语扫描：0 命中"）。

---

## 7. 附录

### 7.1 文案池（`video-script.js` 可用的中性短句，均 ≤ 22 字，已过禁语）

- 开场/开盘：`出生开盘 100.00，虚岁一岁` · `每一根蜡烛，都是一年`
- 全景：`三起三落，全在一张图里` · `红是上行，绿是回撤`
- 节点（通用）：`那一年，势能到了 +1.6` · `这不是结论，是一个节点`
- 转折：`图会骗人，影子不会` · `最难的那根，后来成了底`
- 收尾：`命盘只给底稿，斜率由你改写` · `人生是长线，别在最低点清仓`（李白用）· `校准完成度 74%，还在往上走`
- 品牌：`命盘只写底稿，经历改斜率`

### 7.2 常见坑（写给实现者）

| 坑 | 后果 | 规避 |
|---|---|---|
| 每帧 `createLinearGradient` 全屏 | drawAt 15–30 ms，录制掉帧 | 静态背景/网格离屏预热，首帧缓存后 `drawImage` |
| `ctx.shadowBlur` 画大蜡烛 | 单帧 > 20 ms | 用预渲染的径向光斑 sprite 叠在蜡烛周围 |
| 用 `setInterval(1000/30)` 驱动录制 | 音画不同步、时长误差 > 1.5 s | `requestAnimationFrame` + `performance.now()` 单调时钟，音频用 WebAudio 时钟 |
| `drawAt` 读上一帧状态（相机残留） | 抽帧/重播花屏 | 每帧从 `t` 重算全部状态（相机、透明度、生长进度） |
| 逐字入场用 `setTimeout` | 纯度破坏、录制定格 | 逐字进度 = `clamp((u - i*0.04)/0.4)` |
| 先 `new AudioContext()` 再等手势 | 移动端挂起、无声 | 在点击回调里创建/`resume()` |
| 用 `localStorage` 存录制结果 | 配额爆、泄露隐私 | 只用内存 `Blob` + `URL.createObjectURL`，关闭即 revoke |
| 面板里写"一键发布抖音" | 虚假宣传 + 平台封号风险 | 只用三步引导文案 |
| 画"预测线"延伸到未来并标"会涨" | 口径事故 | 推演段用虚线 + `推演段` 标注 + 引擎原判措辞 |

### 7.3 变更记录

| 版本 | 日期 | 变更 | 作者 |
|---|---|---|---|
| v1.0 | 2027-01-01 | 首版：契约细化、分镜规范、三主题色值、水印规范、验收清单 118 条 | m-lead |

### 7.4 待定 / 需主理人裁决（同步记录在 `m-lead.md`）

1. `redeem()` 因 WebCrypto 为异步，返回 Promise（thenable）；BRIEF 原文写同步对象——语义不变，接口形状需 m-ui/m-pay 对齐（UI 用 `await` 或 `.then` 均可）。
2. 免费导出分辨率定为 720×1280（付费 1080×1920），据此 `video-renderer.js` 必须支持 `w` 参数缩放；若主理人要求两档同尺寸，只需改 UI 一行传参。
3. 古人 `age` 用周岁、用户盘用本站虚岁（BRIEF 示例 725→24 即周岁）；若 m-figures 采用虚岁，需在 `figures.js` 顶部注明并在 `source` 中不写年龄以免冲突——渲染器只显示不重算。
4. `video-share.js` 是否纳入 UI 注入列表（当前列为最后、可失败）。
5. `file://` 场景下 `crypto.subtle` 不可用 → 解锁码校验必须在 HTTPS/`localhost` 下进行；文档与 UI 已给中文提示。

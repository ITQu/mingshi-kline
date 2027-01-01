# 第三方组件与许可声明 · THIRD-PARTY NOTICES

更新日期：2027-01-01　｜　适用：命势 K-LINE（含线上站点与 `dist/` 上线产物）

本站原创部分的权利声明见根目录 `LICENSE`。以下逐项列出**随站点分发**的第三方组件及其许可；凡未列明者，均为本站原创，不包含任何第三方图片、照片、插画、商业字库或未授权代码。

## 1. 运行时分发的第三方组件

| 组件 | 版本 | 文件位置 | 许可 | 权利人 | 许可全文 |
|---|---|---|---|---|---|
| lunar-javascript（农历 / 干支 / 节气 / 八字历法计算） | v1.8.3 | `assets/vendor/lunar.js` | MIT | Copyright (c) 2018 6tail | `assets/vendor/lunar-javascript.LICENSE` |
| Noto Serif SC（思源宋体，子集） | 500 / 700 / 900 | `assets/fonts/noto-serif-sc-*.woff2` | SIL Open Font License 1.1 | Copyright 2012 Google Inc. | `assets/fonts/licenses/OFL-NotoSerifSC.txt` |
| Noto Sans SC（思源黑体，子集） | 400 / 500 / 700 | `assets/fonts/noto-sans-sc-*.woff2` | SIL Open Font License 1.1 | Copyright 2014-2021 Adobe（Reserved Font Name: Source） | `assets/fonts/licenses/OFL-NotoSansSC.txt` |
| DM Mono（子集） | 300 / 400 / 500 | `assets/fonts/dm-mono-*.woff2` | SIL Open Font License 1.1 | Copyright 2020 The DM Mono Project Authors | `assets/fonts/licenses/OFL-DMMono.txt` |

### 1.1 说明与合规要点

- **lunar-javascript（MIT）**：仅用于公历 / 农历 / 干支 / 节气 / 八字四柱的历法换算，不包含任何命理判词或本站算法。按 MIT 要求，`assets/vendor/lunar.js` 文件头保留版本标识，许可全文随 `assets/vendor/lunar-javascript.LICENSE` 一同分发；`dist/` 上线产物已包含上述两份文件。
- **字体（OFL 1.1）**：`assets/fonts/*.woff2` 为按站点实际用字**子集化**后的衍生字体（由 `python tools/build-fonts.py` 从上游开源字体生成；源字体不在仓库内）。OFL 允许修改与再分发，但要求：① 不与原许可冲突；② 随附许可全文（已随 `assets/fonts/licenses/` 与 `dist/` 分发）；③ 不使用 Reserved Font Name 命名衍生字体。`assets/css/fonts.css` 中 `@font-face` 的 `font-family` 为上游族名 `Noto Serif SC` / `Noto Sans SC` / `DM Mono`（对应源字体未声明 Noto / DM Mono 为 Reserved Font Name；Noto Sans SC 许可中声明的保留名为 `Source`，本站未使用该名称，亦未将子集作为独立字体产品分发或销售）；仅作网页本机引用。字体通过本地 `url()` 加载，**不请求任何第三方 CDN / 字体服务**（无 Google Fonts 等外链，无个人信息出境）。
- **图标、封面与插画**：`assets/favicon.svg`、`assets/icons/icon-192.png`、`assets/icons/icon-512.png`、`assets/og-cover.png` 均由本站脚本（`.workbuddy/handoff/gen-assets.mjs`）使用矢量图形本地生成，未使用任何第三方素材、图库图片、AI 生成图或照片。页面内的 `✦`、`▲`、`▼` 等为 Unicode 字符，不构成美术作品。
- **代码**：`assets/js/` 下全部脚本（`engine.js`、`chart.js`、`share.js`、`sharecard.js`、`app.js`、`consent.js`、`cloud.js`、`analytics.js`、`ads.js`）与 `assets/css/` 样式均为本项目原创；未引入任何第三方 UI 框架、图表库（K 线为自写 canvas 绘制）或分析 SDK 的打包代码。`assets/vendor/lunar.js` 为唯一随站分发的第三方 JS。

## 2. 仅在开发 / 构建期使用、不随站点分发的工具（不构成上线产物的组成部分）

| 工具 | 许可 | 用途 |
|---|---|---|
| Node.js ≥ 18 | MIT 等 | 运行打包 / 校验脚本 |
| Python 3 + fonttools / brotli | MIT 等 | 字体子集化（`tools/build-fonts.py`） |
| playwright-core | Apache-2.0 | 本地无头浏览器测试（`tools/qa.mjs` 等） |
| axe-core | MPL-2.0 | 可访问性自检（仅测试期注入） |

上述工具不进入 `dist/`，不通过本站向访问者分发。

## 3. 按需启用的第三方服务（默认全部关闭，未配置 / 未同意时零请求）

| 服务 | 触发条件 | 性质 | 备注 |
|---|---|---|---|
| Google AdSense（`pagead2.googlesyndication.com`） | 仅在站长显式配置 `window.MINGSHI_ADS`（`enabled:true`、`provider:'adsense'`、合法 `client` 与 `slot`）**且**访问者同意广告（`mingshi.consent.ads===true`）后加载 | 广告脚本 | 需遵守 Google 合作伙伴计划政策；EEA/英国流量需认证 CMP，详见 `docs/ADS.md` |
| 统计服务（GoatCounter / Umami / Plausible / 百度统计，四选一） | 仅在站长显式配置 `window.MINGSHI_ANALYTICS` 且访问者同意统计后加载 | 匿名访问统计 | 详见 `docs/OPS-FREE.md` |
| Supabase（可选的云同步数据库） | 仅在站长显式配置 `window.MINGSHI_CLOUD` 且访问者主动开启云同步后访问 | 数据存储 | 详见 `docs/DB-FREE.md` |

以上服务的名称与商标归各自权利人所有，本站仅作说明性提及，与各服务商无隶属、代理或背书关系。若未来启用其它第三方服务或广告网络，应同步更新本文件与 `privacy.html`。

## 4. 内容原创性与公有领域素材

- 本站使用的命理术语（阴阳、五行、天干地支、十神、大运、流年、调候、扶抑等）与古籍书名、篇名属于**公有领域**的文化概念与事实性内容，不主张独占权利。
- 本站**未复制**任何现代出版物、培训教材、他站文案或付费命理报告的段落正文；所有判词、建议、解释性文案（`assets/js/engine.js` 的 `favorPhrase` / `dayunOracle` / `keyOracle` / `domainNote` 等）与页面说明均为原创撰写或算法生成。
- 页面未使用任何古籍影印图、书法字帖或他人排盘截图。

## 5. 侵权投诉与更正

若权利人认为本站某处内容、名称、标识或链接侵犯其合法权益，请按 `licenses.html` 所列方式联系（`__CONTACT_EMAIL__`），并提供权利证明、具体链接或截图与联系方式。核实后本站会在合理期限内删除、替换或断开相关链接，并在必要时同步更新 `dist/` 与缓存配置。详见 `docs/COPYRIGHT.md`。

---

**维护约定**：新增任何第三方脚本、字体、图片、图标、广告网络或统计服务前，先更新本文件（列明来源、许可、权利人、分发路径），再合入代码；`tools/pack-dist.mjs` 打包时会校验本文件、`LICENSE`、`licenses.html` 与 `assets/vendor/lunar-javascript.LICENSE` 是否随包分发。

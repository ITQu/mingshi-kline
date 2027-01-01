// 版权登记材料生成器：生成「计算机软件著作权登记」所需的源代码鉴别材料、说明书草稿、登记信息表与存证清单
// 用法：node tools/copyright-pack.mjs [outDir=copyright]
// 输出目录不随站点发布（已加入 .gitignore）。生成后仍需申请人本人实名账号在登记机构网站提交（见 docs/COPYRIGHT.md）。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.resolve(ROOT, process.argv[2] || 'copyright');

const SOFTWARE_FULL = '命势K线人生走势推演与可视化系统';
const SOFTWARE_SHORT = '命势K线';
const VERSION = 'V1.0';
const DATE = '2027-01-01';

// 源代码鉴别材料：按「前端展示 → 样式 → 核心逻辑 → 交互 → 分享 → 合规」排列，便于审查员理解
const SRC_FILES = [
  'index.html',
  'assets/js/engine.js',
  'assets/js/chart.js',
  'assets/js/app.js',
  'assets/js/share.js',
  'assets/js/sharecard.js',
  'assets/js/consent.js',
  'assets/js/cloud.js',
  'assets/js/analytics.js',
  'assets/js/ads.js',
  'assets/css/style.css',
  'assets/css/ads.css',
  'assets/css/fonts.css',
  // 媒体部：人生短片（视频生成、配乐、导出、解锁码、定价、分发）
  'assets/js/video-bridge.js',
  'assets/js/video-ui.js',
  'assets/js/video-script.js',
  'assets/js/video-renderer.js',
  'assets/js/video-music.js',
  'assets/js/video-export.js',
  'assets/js/video-pay.js',
  'assets/js/video-pricing.js',
  'assets/js/video-share.js',
  'assets/data/figures.js',
  'assets/css/video.css',
  'tools/gen-license.mjs',
  'tools/treasury.mjs',
  'privacy.html',
  'terms.html',
  'licenses.html'
];
const LINES_PER_PAGE = 50;
const PAGES_EACH_SIDE = 30; // 前 30 页 + 后 30 页（不足 60 页则全部提交）

function sha256(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }
function walk(dir, base = dir, acc = []) {
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) walk(p, base, acc);
    else acc.push(path.relative(base, p).split(path.sep).join('/'));
  }
  return acc.sort();
}

// ---------- 1. 汇总源码行 ----------
const allLines = [];
const srcStat = [];
for (const rel of SRC_FILES) {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) { console.warn('[copyright-pack] 跳过不存在的文件：' + rel); continue; }
  const text = fs.readFileSync(abs, 'utf8').replace(/\r\n?/g, '\n');
  const lines = text.split('\n');
  // 去掉文件末尾的空行，避免尾页全空
  while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
  srcStat.push({ file: rel, lines: lines.length, bytes: Buffer.byteLength(text) });
  for (const ln of lines) allLines.push(ln);
}
const totalPages = Math.ceil(allLines.length / LINES_PER_PAGE);
// 每页用 1 行页眉 + 50 行代码；行号连续编号（审查实践里常见「行号/代码」格式）
function pageChunk(fromLine, count) {
  return allLines.slice(fromLine, fromLine + count);
}
function renderPage(codeLines, pageNo, pageTotal) {
  // 页眉：软件全称 + 版本号 + 页码（登记机构常见要求）
  const head = SOFTWARE_FULL + ' ' + VERSION + '    第 ' + pageNo + ' 页 / 共 ' + pageTotal + ' 页';
  const body = codeLines.join('\n');
  return head + '\n' + body + '\n';
}
function buildSourceDoc() {
  // 取前 30 页（0..29）与后 30 页（total-30..total-1）；总页数 ≤ 60 时全部提交
  const pages = [];
  if (totalPages <= PAGES_EACH_SIDE * 2) {
    for (let i = 0; i < totalPages; i++) pages.push(i);
  } else {
    for (let i = 0; i < PAGES_EACH_SIDE; i++) pages.push(i);
    for (let i = totalPages - PAGES_EACH_SIDE; i < totalPages; i++) pages.push(i);
  }
  let out = '';
  pages.forEach((pi, idx) => {
    const chunk = pageChunk(pi * LINES_PER_PAGE, LINES_PER_PAGE);
    out += renderPage(chunk, pi + 1, totalPages);
    out += '\n' + '='.repeat(72) + ' [PAGE BREAK] ' + '='.repeat(72) + '\n\n';
  });
  return { text: out, submittedPages: pages.length, totalPages, totalLines: allLines.length };
}

// ---------- 2. 登记信息表 ----------
function buildForm(srcDoc) {
  const jsLines = srcStat.filter(s => s.file.endsWith('.js')).reduce((n, s) => n + s.lines, 0);
  const jsBytes = srcStat.filter(s => s.file.endsWith('.js')).reduce((n, s) => n + s.bytes, 0);
  return `# 计算机软件著作权登记 · 申请信息草稿

> 生成日期：${DATE}　｜　用途：在「中国版权保护中心」登记系统在线填写时对照使用。
> 带 ____ 的字段须由申请人按实际情况填写（本脚本无法代填）。

## 一、软件基本信息
| 项目 | 建议填写内容 | 备注 |
|---|---|---|
| 软件全称 | ${SOFTWARE_FULL} | ${VERSION}；若登记机构对名称有异议，备选：命势K线可视化互动系统、命势K线排盘与经历校准软件 |
| 软件简称 | ${SOFTWARE_SHORT} | 无简称可不填 |
| 版本号 | ${VERSION} | 须与源代码页眉、说明书一致 |
| 开发完成日期 | ${DATE} | 以实际完成日为准；首次发表日期同 |
| 首次发表日期 | ${DATE} | 若上线前登记可勾选「未发表」 |
| 发表状态 | 已发表（☐ 未发表） | 上线后选「已发表」，填写首次发表地点 |
| 开发方式 | 独立开发 | 如为合作/委托开发须附合同 |
| 权利取得方式 | 原始取得 | — |
| 权利范围 | 全部权利 | — |
| 软件分类 | 应用软件 | 本系统为纯前端（HTML/CSS/JavaScript）应用 |
| 开发的硬件环境 | 通用 x86-64 / ARM 个人电脑及手机浏览器 | — |
| 运行的硬件环境 | 支持现代浏览器的个人电脑、平板、手机 | — |
| 开发该软件的操作系统 | Windows / macOS | 按实际填 |
| 软件开发环境 / 开发工具 | 文本编辑器 + Node.js（≥18）+ Python 3（字体子集化脚本）；无第三方前端框架 | 详见 docs/ |
| 运行的软件环境 | 现代浏览器（Chrome / Edge / Safari / Firefox 近两年版本）；静态托管（GitHub Pages / Cloudflare Pages） | — |
| 编程语言 | HTML、CSS、JavaScript | — |
| 源程序量 | 约 ${srcDoc.totalLines} 行（其中 JavaScript 约 ${jsLines} 行，${(jsBytes / 1024).toFixed(0)} KB） | 脚本统计口径：${SRC_FILES.length} 个文本文件 |
| 主要功能 | ① 八字四柱排盘与大运/流年划分；② 人生 K 线（蜡烛图）可视化推演；③ 关键节点经历校准（用户填写真实经历后重算）；④ 命势卡生成、下载与分享；⑤ 本地存储与可选匿名统计/广告位（默认关闭） | — |
| 技术特点 | 纯静态零后端；内容与结构分离；本地开源历法库做历法换算（lunar-javascript，MIT）；字体按用字子集化本地加载；同意前置的隐私设计 | — |
| 面向领域 | 文化娱乐 / 传统文化数字化展示 | **避免**在名称与功能描述中使用「算命」「占卜」「预测吉凶」等表述，以免被以宣扬迷信为由不予登记 |

## 二、著作权人（申请人）信息
| 项目 | 填写内容 |
|---|---|
| 姓名 / 名称 | ____（与身份证 / 营业执照一致） |
| 证件类型与号码 | ____ |
| 国籍 / 注册地 | 中国 |
| 联系地址 / 邮编 | ____ |
| 联系人 / 电话 / 邮箱 | ____ |
| 代理人（如有） | ____ |

## 三、提交材料清单（电子件）
- [x] 申请表（登记系统在线生成后打印签名 / 盖章再上传）
- [ ] 身份证明（个人：身份证正反面复印件；单位：营业执照复印件加盖公章）
- [x] 源代码鉴别材料：\`02-源代码鉴别材料.txt\`（前、后各连续 30 页，共 ${srcDoc.submittedPages} 页；每页 50 行；页眉含软件全称、版本号、页码）
- [ ] 说明书 / 用户手册：\`03-说明书草稿.md\` + 补充截图（前、后各连续 30 页，每页不少于 30 行，图除外；页眉要求同上）
- [ ] 其他证明文件（合作开发合同、委托开发合同、权属变更证明等，如有）

## 四、源代码统计
| 文件 | 行数 | 字节 |
|---|---|---|
${srcStat.map(s => '| ' + s.file + ' | ' + s.lines + ' | ' + s.bytes + ' |').join('\n')}
| **合计** | **${srcDoc.totalLines}** | — |
`;
}

// ---------- 3. 说明书草稿 ----------
function buildManual() {
  return `# ${SOFTWARE_FULL} ${VERSION} · 用户手册（登记用草稿）

> 生成日期：${DATE}　｜　本文件是登记「文档鉴别材料」的底稿。提交前请：① 在「运行环境」「操作步骤」处补充实际截图（每页配 1–2 张，图不计行数）；② 导出为 DOC/PDF，按前、后各 30 页排版，页眉写「${SOFTWARE_FULL} ${VERSION}」与页码。
> 排版要求：每页不少于 30 行（图除外），A4 纵向。

## 1 引言
### 1.1 编写目的
本手册用于说明「${SOFTWARE_FULL}」${VERSION}（以下简称“本软件”）的运行环境、功能模块、操作方法、异常处理与安全注意事项，供软件著作权登记审查及使用者参考。

### 1.2 软件概述
本软件是一款运行于浏览器端的纯静态单页应用，以传统干支历法（四柱八字）为文化背景，将个人一生的大运与流年阶段映射为 K 线（蜡烛图）形式的“人生走势”图表，并允许用户填写关键年份的真实经历对推演结果进行校准与重算。本软件不设后端服务，全部计算在用户设备本地完成，用户可自主选择是否把结果保存在本机浏览器或生成分享图片。

### 1.3 术语与缩写
- 四柱：年柱、月柱、日柱、时柱，每柱由天干与地支组成。
- 大运：以月柱为基准顺逆排出的十年阶段序列。
- 流年：每一公历年对应的干支，用于描述年度起伏。
- K 线 / 蜡烛图：以开盘、收盘、最高、最低四值绘制的矩形加影线图形，本软件借用其视觉形式表示阶段内的相对走势。
- 校准完成度：用户填写关键节点经历与文本后，模型给出的完成度指标，不等同于准确率。

## 2 运行环境
### 2.1 硬件环境
客户端：个人电脑（x86-64 / ARM64）、平板或智能手机；建议内存不低于 2 GB；显示分辨率不低于 320×568 像素。
### 2.2 软件环境
操作系统：Windows 10 及以上、macOS 12 及以上、iOS / Android 近年版本；浏览器：Chrome、Edge、Safari、Firefox 近两年版本（需支持 Canvas 2D、CSS Grid、ES5 及以上）。
### 2.3 运行方式
本软件为静态文件集合，部署于任意静态网站托管服务即可运行，无需数据库、无需后端进程。

## 3 功能模块
### 3.1 出生信息输入
用户输入公历生日、出生时辰（支持早子时 / 晚子时口径）、性别与出生地经度（可选）。本软件按节气交节时刻划分年月，按立春划分生肖与年柱。
### 3.2 四柱排盘与五行统计
展示四柱干支、十神、藏干、五行能量分布（木火土金水加权占比），给出日主强弱、偏喜与偏忌的五行参考，并说明其简化口径。
### 3.3 人生 K 线图
以横轴为年龄 / 年份、纵轴为“命势指数”绘制蜡烛图：每根 K 线对应一个大运，影线表示区间内的高低点；叠加关键流年节点标记，点击节点可查看判词摘要。
### 3.4 关键节点校准
用户可在关键大运切换年、流年节点上选择“比预想差很多 / 差一些 / 差不多 / 好一些 / 好很多”，并填写真实经历文本；系统按文本信号识别维度（事业、财富、关系、身心等），重算后续曲线并更新结论与摘要。
### 3.5 结论、建议与报告
以文字展示强弱判断、喜忌说明、阶段建议与提示；支持复制纯文本报告。
### 3.6 命势卡与分享
将当前排盘与 K 线渲染为命势卡图片，可下载 PNG、复制一句话分享，或打开分享弹层预览。
### 3.7 隐私与设置
首次访问弹出同意条，选择是否允许匿名统计 / 广告；隐私说明页可随时打开设置面板更改或撤回选择。云同步为可选功能，默认关闭。

## 4 操作步骤
### 4.1 首次进入
打开站点首页 → 阅读方法说明 → 在输入卡片填入出生信息 → 点击生成。
### 4.2 查看排盘与图表
生成后页面滚动至结果区：先看到四柱卡片与五行分布，再看到人生 K 线图与结论卡。
### 4.3 校准经历
在 K 线下方节点列表点选一个节点 → 在表单中选择体验选项并填写经历 → 提交 → 曲线与结论即时重算，「校准完成度」随之更新。
### 4.4 导出与分享
点击「保存命势卡」→ 在弹层中预览 → 下载 PNG 或复制一句话分享。
### 4.5 撤回数据与同意
清除浏览器站点数据即可删除本机保存的排盘与校准记录；在隐私说明页可重新打开同意设置。

## 5 异常与提示
- 出生日期超出历法库支持范围：页面给出提示，不生成结果。
- 输入不完整或格式错误：表单高亮并给出文字提示。
- 浏览器禁用本地存储：仍可使用，但刷新后不保留记录。
- 图片生成失败：提示改用复制文本分享。
- 离线：站点为静态资源，已加载的页面可继续使用；刷新未命中缓存时会提示网络不可用。

## 6 安全与隐私设计
本软件不收集、不上传用户出生信息与经历文本；数据默认只保存在用户本机浏览器（localStorage）。广告、匿名统计、云同步均默认关闭，须用户明确同意并完成站点配置后才可能启用。所有页面与资源同源加载，不引入外部字体 CDN；同时提供内容安全策略响应头配置模板。

## 7 技术说明
前端使用原生 HTML / CSS / JavaScript 实现，无第三方前端框架；历法换算使用开源库 lunar-javascript（MIT）；图表使用 Canvas 2D 自绘；字体子集化后本地加载（SIL OFL 1.1）。

## 8 声明
本软件为文化娱乐与自我反思工具，所有结果均为算法生成的隐喻，不构成医疗、心理、投资、法律、财务、婚恋或任何现实决策建议。详见站内《使用条款》《隐私说明》《版权与许可》。
`;
}

// ---------- 4. 存证清单 ----------
function buildManifest() {
  const files = [];
  const skipDirs = new Set(['node_modules', '.workbuddy', 'dist', 'copyright', '.git', '_site']);
  (function walkAll(dir) {
    for (const name of fs.readdirSync(dir)) {
      const p = path.join(dir, name);
      const st = fs.statSync(p);
      const rel = path.relative(ROOT, p).split(path.sep).join('/');
      if (st.isDirectory()) { if (!skipDirs.has(name)) walkAll(p); continue; }
      if (!/\.(html|css|js|json|md|txt|xml|webmanifest|svg|png|woff2|sql|yml|mjs|py)$/.test(name)) continue;
      const buf = fs.readFileSync(p);
      files.push({ path: rel, bytes: buf.length, sha256: sha256(buf) });
    }
  })(ROOT);
  const rollup = sha256(files.map(f => f.path + ':' + f.sha256).join('\n'));
  return { generatedAt: new Date().toISOString(), version: VERSION, fileCount: files.length, rollupSha256: rollup, files };
}

// ---------- 5. 执行 ----------
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

const srcDoc = buildSourceDoc();
fs.writeFileSync(path.join(OUT, '02-源代码鉴别材料.txt'), srcDoc.text, 'utf8');
fs.writeFileSync(path.join(OUT, '03-说明书草稿.md'), buildManual(), 'utf8');
fs.writeFileSync(path.join(OUT, '01-软著登记信息表.md'), buildForm(srcDoc), 'utf8');

const manifest = buildManifest();
fs.writeFileSync(path.join(OUT, '04-存证清单.json'), JSON.stringify(manifest, null, 2), 'utf8');

// 简化依赖清单（来自 node_modules 的 package.json，仅运行时直接依赖）
const depNote = [];
for (const d of ['lunar-javascript']) {
  try {
    const pj = JSON.parse(fs.readFileSync(path.join(ROOT, 'node_modules', d, 'package.json'), 'utf8'));
    depNote.push('| ' + d + ' | ' + pj.version + ' | ' + (pj.license || '?') + ' |');
  } catch (e) { /* ignore */ }
}
fs.writeFileSync(path.join(OUT, '00-README.md'), `# 版权登记材料包（自动生成）

生成时间：${new Date().toISOString()}　｜　对应版本：${VERSION}

| 文件 | 说明 |
|---|---|
| \`01-软著登记信息表.md\` | 在线申请时对照填写的字段草稿（含 ____ 待申请人补填） |
| \`02-源代码鉴别材料.txt\` | 前、后各连续 30 页（共 ${srcDoc.submittedPages} 页，每页 ${LINES_PER_PAGE} 行，源程序共 ${srcDoc.totalPages} 页 / ${srcDoc.totalLines} 行）；页眉含软件全称、版本号与页码 |
| \`03-说明书草稿.md\` | 用户手册底稿（提交前补截图并按前后各 30 页排版） |
| \`04-存证清单.json\` | 站点与源码文件 SHA-256 清单（${manifest.fileCount} 个文件，总摘要 \`${manifest.rollupSha256.slice(0, 16)}…\`），用于证明某一时刻的内容同一性 |
| \`00-README.md\` | 本说明 |

## 运行时直接依赖
| 组件 | 版本 | 许可 |
|---|---|---|
${depNote.join('\n') || '| lunar-javascript | 见 package.json | MIT |'}

## 下一步（须申请人本人办理）
1. 打开中国版权保护中心登记系统，实名注册账号；
2. 按 \`01-软著登记信息表.md\` 在线填报，上传身份证明与 \`02\`、\`03\` 两份材料；
3. 等待受理与审查，领取《计算机软件著作权登记证书》。
详细步骤、免费政策、名称避坑与侵权风险清单见 \`docs/COPYRIGHT.md\`。
`, 'utf8');

console.log('[copyright-pack] 输出目录：' + path.relative(ROOT, OUT));
console.log('[copyright-pack] 源程序 ' + srcDoc.totalLines + ' 行，共 ' + srcDoc.totalPages + ' 页，提交 ' + srcDoc.submittedPages + ' 页（前/后各 30 页规则）');
console.log('[copyright-pack] 文件数 ' + manifest.fileCount + '，总摘要 ' + manifest.rollupSha256);
console.log('[copyright-pack] 请阅读 00-README.md 与 docs/COPYRIGHT.md；提交登记须申请人本人实名办理。');

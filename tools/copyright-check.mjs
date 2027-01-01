// 版权与商业侵权自查：许可文件齐全、外链白名单、无绝对化用语、依赖许可合规
// 用法：node tools/copyright-check.mjs   （退出码 0 = 全部通过；1 = 有必须修复项）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));
const results = [];
const add = (id, name, ok, detail) => results.push({ id, name, ok: ok === true ? 'PASS' : ok === 'note' ? 'NOTE' : 'FAIL', detail: detail || '' });

// A. 必须存在的权利与许可文件
const must = [
  'LICENSE', 'THIRD-PARTY-NOTICES.md', 'licenses.html',
  'assets/vendor/lunar-javascript.LICENSE',
  'assets/fonts/licenses/OFL-NotoSerifSC.txt',
  'assets/fonts/licenses/OFL-NotoSansSC.txt',
  'assets/fonts/licenses/OFL-DMMono.txt'
];
for (const f of must) add('C-' + f, '许可文件存在：' + f, exists(f), exists(f) ? (fs.statSync(path.join(ROOT, f)).size + ' B') : '缺失');

// B. 页面互链
const pages = ['index.html', 'privacy.html', 'terms.html', 'licenses.html'];
for (const p of pages) {
  const t = exists(p) ? read(p) : '';
  add('L-' + p, p + ' 含「版权与许可」链接', t.includes('licenses.html'), '');
}
add('L-sitemap', 'sitemap 收录 licenses.html', exists('sitemap.xml') && read('sitemap.xml').includes('licenses.html'), '');

// C. licenses.html 自包含：不得引用外部脚本/样式/字体
if (exists('licenses.html')) {
  const t = read('licenses.html');
  const extRes = /<(script|link|img|iframe)[^>]+(src|href)=["'](https?:)?\/\//gi.exec(t);
  add('E-licenses', 'licenses.html 不加载任何外部资源', !extRes, extRes ? extRes[0] : '自包含');
  const localAssets = /<(?:script|link)[^>]+(?:src|href)=["']assets\/[^"']*\.(?:js|css)["']/i.exec(t);
  add('E-licenses2', 'licenses.html 不依赖外部脚本 / 样式（仅本地图标）', !localAssets, localAssets ? '引用了 ' + localAssets[0] : '无脚本/样式依赖');
}

// D. 页面外链白名单
const ALLOW_HOSTS = [
  'schema.org', 'www.w3.org', 'www.sitemaps.org',
  'policies.google.com', 'myadcenter.google.com', 'supabase.com'
];
const htmlFiles = fs.readdirSync(ROOT).filter(f => /\.html$/.test(f));
// 本站自己的域名（从 canonical / sitemap 读出）：替换占位符后 canonical/og:url 会变成真实域名，不算外链
const OWN_HOSTS = new Set();
try {
  const can = read('index.html').match(/<link\s+rel=["']canonical["']\s+href=["']https?:\/\/([^\/"']+)/i);
  if (can) OWN_HOSTS.add(can[1].replace(/^www\./, '').toLowerCase());
  if (fs.existsSync(path.join(ROOT, 'sitemap.xml'))) {
    const sm = read('sitemap.xml');
    let mm; const reS = /<loc>https?:\/\/([^\/<]+)/g;
    while ((mm = reS.exec(sm))) OWN_HOSTS.add(mm[1].replace(/^www\./, '').toLowerCase());
  }
} catch (e) { /* ignore */ }
let badLinks = [];
for (const f of htmlFiles) {
  const t = read(f);
  const re = /(?:href|src)=["'](https?:\/\/[^"'#]+)["']/g;
  let m;
  while ((m = re.exec(t))) {
    if (m[1].includes('__')) continue;
    try {
      const h = new URL(m[1]).hostname.replace(/^www\./, '').toLowerCase();
      if (OWN_HOSTS.has(h)) continue; // 本站自身地址（canonical / og:image / 分享链接）
      if (!ALLOW_HOSTS.map(x => x.replace(/^www\./, '')).includes(h)) badLinks.push(f + ' → ' + m[1]);
    } catch (e) { /* ignore */ }
  }
}
add('X-html', '页面外链仅白名单（政策/规范/说明性链接）', badLinks.length === 0, badLinks.slice(0, 5).join(' ; ') || '0 条白名单外链接');

// E. 无 data: 图标残留（favicon 统一为 assets/favicon.svg）
let dataIcons = [];
for (const f of htmlFiles) {
  if (/rel=["'](icon|apple-touch-icon|shortcut icon)["'][^>]*href=["']data:/i.test(read(f))) dataIcons.push(f);
}
add('I-data', '页面图标不内嵌 data: URI（统一用 assets/favicon.svg）', dataIcons.length === 0, dataIcons.join(', ') || 'ok');

// F. CSS 不引用外部资源（字体/图片）
let cssExt = [];
for (const f of fs.readdirSync(path.join(ROOT, 'assets/css'))) {
  if (!/\.css$/.test(f)) continue;
  const t = fs.readFileSync(path.join(ROOT, 'assets/css', f), 'utf8');
  const re = /url\(\s*["']?(https?:)?\/\//g;
  let m; while ((m = re.exec(t))) cssExt.push(f);
}
add('X-css', '样式表不引用外部资源（无字体 CDN / 外链图）', cssExt.length === 0, [...new Set(cssExt)].join(', ') || 'ok');

// G. 第三方 JS 白名单：assets/js 与 vendor 下不得混入未知库
const vendor = fs.readdirSync(path.join(ROOT, 'assets/vendor'));
add('V-vendor', 'vendor 目录只有 lunar.js 与其许可', vendor.every(f => ['lunar.js', 'lunar-javascript.LICENSE'].includes(f)), vendor.join(', '));
const jsFiles = fs.readdirSync(path.join(ROOT, 'assets/js'));
add('V-js', 'assets/js 为站点自有脚本（无打包的第三方库）', jsFiles.every(f => /^(engine|chart|share|sharecard|app|consent|cloud|analytics|ads|video-(bridge|ui|script|renderer|music|export|pay|pricing|share))\.js$/.test(f)), jsFiles.join(', '));

// G2. 数据目录白名单（只允许自有数据文件）
const dataFiles = fs.existsSync(path.join(ROOT, 'assets/data')) ? fs.readdirSync(path.join(ROOT, 'assets/data')) : [];
add('V-data', 'assets/data 只有自有数据文件', dataFiles.every(f => /^figures\.js$/.test(f)), dataFiles.join(', ') || 'ok');

// H. 字体子集与许可对应
const fonts = fs.readdirSync(path.join(ROOT, 'assets/fonts')).filter(f => /\.woff2$/.test(f));
const covered = fonts.every(f => /^(noto-serif-sc|noto-sans-sc|dm-mono)-/.test(f));
add('F-fonts', '字体文件均可追溯到已声明许可的开源字体', fonts.length > 0 && covered, fonts.length + ' 个 woff2');

// I. package.json 不得对外默认开源授权；依赖许可不得为 GPL/AGPL
let pkg = {};
try { pkg = JSON.parse(read('package.json')); } catch (e) { /* ignore */ }
const lic = String(pkg.license || '');
add('P-license', 'package.json 许可为专有（非 MIT/Apache/ISC 等默认开源授权）', !/^(MIT|ISC|Apache|BSD|GPL|AGPL|MPL)/i.test(lic), 'license=' + (lic || '(空)'));
const deps = Object.keys(pkg.dependencies || {});
let depIssues = [];
for (const d of deps) {
  const p = path.join(ROOT, 'node_modules', d, 'package.json');
  if (!fs.existsSync(p)) { depIssues.push(d + ': 未安装，无法确认许可'); continue; }
  const dl = String(JSON.parse(fs.readFileSync(p, 'utf8')).license || '');
  if (/GPL|AGPL|SSPL/i.test(dl)) depIssues.push(d + ': ' + dl + '（传染性许可）');
  if (!dl) depIssues.push(d + ': 许可字段为空');
}
add('P-deps', '运行时依赖许可合规（允许 MIT/Apache/BSD/ISC/OFL；禁止 GPL/AGPL）', depIssues.length === 0, depIssues.join(' ; ') || deps.map(d => d).join(', '));
add('P-notice', 'THIRD-PARTY-NOTICES 覆盖全部运行时依赖', deps.every(d => exists('THIRD-PARTY-NOTICES.md') && read('THIRD-PARTY-NOTICES.md').includes(d)), deps.join(', '));

// J. 文案红线：绝对化用语 / 荐股 / 改运承诺（扫描页面与用户可见脚本）
const VISIBLE = ['index.html', 'privacy.html', 'terms.html', 'licenses.html',
  'assets/js/engine.js', 'assets/js/app.js', 'assets/js/share.js', 'assets/js/sharecard.js', 'assets/js/ads.js', 'assets/js/video-script.js', 'assets/js/video-share.js', 'assets/js/video-ui.js', 'assets/data/figures.js'];
const BANNED = /最准|最准确|百分百|绝对准|必涨|稳赚|包治|保证改运|保证发财|荐股|买入信号|卖出信号|喜用神|校准度|准确率/g;
let hits = [];
for (const f of VISIBLE) {
  if (!exists(f)) continue;
  const t = read(f);
  let m; const re = new RegExp(BANNED.source, 'g');
  while ((m = re.exec(t))) {
    const ctx = t.slice(Math.max(0, m.index - 44), m.index);
    if (/[不无禁非勿未≠]/.test(ctx)) continue; // 否定语境（如「不提供荐股」）不算违规
    const line = t.slice(0, m.index).split('\n').length;
    hits.push(f + ':' + line + ' 「' + m[0] + '」');
    if (hits.length > 20) break;
  }
}
add('T-banned', '用户可见文案无绝对化用语 / 荐股 / 改运承诺', hits.length === 0, hits.join(' ; ') || '0 命中');

// K. 关键免责声明存在：首页页脚、条款、许可页
const disc = exists('index.html') && read('index.html').includes('不构成医疗、心理、投资');
add('T-disclaimer', '首页含完整免责声明', disc, '');
const disc2 = exists('licenses.html') && read('licenses.html').includes('不构成任何现实决策建议') || (exists('licenses.html') && read('licenses.html').includes('不构成投资建议'));
add('T-disclaimer2', '许可页声明与证券 / 决策建议无关', disc2, '');

// L. 占位符状态（NOTE：提示待办，不作为失败）
const ph = [];
for (const f of ['index.html', 'privacy.html', 'terms.html', 'licenses.html', 'robots.txt', 'sitemap.xml']) {
  if (!exists(f)) continue;
  const t = read(f);
  for (const k of ['__SITE_URL__', '__OPERATOR__', '__CONTACT_EMAIL__']) {
    const n = t.split(k).length - 1;
    if (n) ph.push(f + ' ' + k + '×' + n);
  }
}
add('N-ph', '上线占位符状态（替换后才可公开上线）', ph.length ? 'note' : true, ph.join(' ; ') || '无残留');

// M. dist 若已生成：检查许可文件随包
if (exists('dist')) {
  const need = ['licenses.html', 'LICENSE', 'THIRD-PARTY-NOTICES.md', 'assets/vendor/lunar-javascript.LICENSE', 'assets/fonts/licenses/OFL-NotoSerifSC.txt'];
  const miss = need.filter(f => !exists('dist/' + f));
  add('D-dist', 'dist/ 已随包分发许可文件', miss.length === 0, miss.length ? '缺：' + miss.join(', ') : 'ok');
}

// 输出
let fails = 0;
for (const r of results) {
  if (r.ok === 'FAIL') fails++;
  const tag = r.ok === 'PASS' ? 'PASS' : r.ok === 'NOTE' ? 'NOTE' : 'FAIL';
  console.log('[' + tag + '] ' + r.id.padEnd(18) + ' ' + r.name + (r.detail ? ' → ' + r.detail : ''));
}
console.log('\n[copyright-check] ' + (results.length - fails) + '/' + results.length + ' 通过，' + fails + ' 项失败');
process.exit(fails ? 1 : 0);

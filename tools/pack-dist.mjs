// 打包上线目录：只复制运行站点需要的文件到 dist/（不包含 tools、.workbuddy、docs、supabase、node_modules、copyright）
// 用法：node tools/pack-dist.mjs [outDir=dist]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.resolve(ROOT, process.argv[2] || 'dist');

// 顶层文件 / 目录白名单（可缺省；缺省只在提示里列出，不算失败）
const ITEMS = [
  'index.html', 'privacy.html', 'terms.html', 'licenses.html',
  'robots.txt', 'sitemap.xml', 'manifest.webmanifest',
  'LICENSE', 'THIRD-PARTY-NOTICES.md',
  '_headers', '.nojekyll',
  'assets'
];
const REQUIRED = ['index.html', 'assets'];
// 版权 / 许可相关文件：缺失时必须失败（避免上线产物缺少第三方许可与权利声明）
const REQUIRED_LICENSE = [
  'licenses.html', 'LICENSE', 'THIRD-PARTY-NOTICES.md',
  'assets/vendor/lunar-javascript.LICENSE',
  'assets/fonts/licenses/OFL-NotoSerifSC.txt',
  'assets/fonts/licenses/OFL-NotoSansSC.txt',
  'assets/fonts/licenses/OFL-DMMono.txt'
];

function rmrf(p) { try { fs.rmSync(p, { recursive: true, force: true }); } catch (e) { /* ignore */ } }
const SKIP = new Set(['ad-slots.snippet.html']); // 施工片段，不进上线包
function copyRec(src, dst) {
  const st = fs.statSync(src);
  if (st.isDirectory()) {
    fs.mkdirSync(dst, { recursive: true });
    for (const name of fs.readdirSync(src)) { if (SKIP.has(name)) continue; copyRec(path.join(src, name), path.join(dst, name)); }
  } else {
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }
}

rmrf(OUT);
fs.mkdirSync(OUT, { recursive: true });
const missing = [], copied = [];
for (const item of ITEMS) {
  const src = path.join(ROOT, item);
  if (!fs.existsSync(src)) { missing.push(item); continue; }
  copyRec(src, path.join(OUT, item));
  copied.push(item);
}
let fail = false;
for (const req of REQUIRED) {
  if (!fs.existsSync(path.join(OUT, req))) { console.error('[pack-dist] 缺少必需项：' + req); fail = true; }
}
for (const req of REQUIRED_LICENSE) {
  if (!fs.existsSync(path.join(OUT, req))) { console.error('[pack-dist] 缺少版权/许可文件：' + req + '（上线前必须补齐，见 docs/COPYRIGHT.md）'); fail = true; }
}
if (fail) process.exit(1);

let count = 0, bytes = 0;
(function walk(dir) {
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) walk(p); else { count++; bytes += st.size; }
  }
})(OUT);

// 占位符自检：所有随包 HTML + 文本里不允许残留待替换项
const PH = ['__SITE_URL__', '__OPERATOR__', '__CONTACT_EMAIL__'];
const hits = {};
for (const f of ['index.html', 'privacy.html', 'terms.html', 'licenses.html', 'robots.txt', 'sitemap.xml']) {
  const p = path.join(OUT, f);
  if (!fs.existsSync(p)) continue;
  const text = fs.readFileSync(p, 'utf8');
  for (const k of PH) {
    const n = (text.split(k).length - 1);
    if (n > 0) hits[f + ' ' + k] = n;
  }
}
console.log('[pack-dist] out=' + path.relative(ROOT, OUT) + ' files=' + count + ' bytes=' + bytes + ' (' + (bytes / 1048576).toFixed(2) + ' MB)');
console.log('[pack-dist] copied=' + copied.join(', '));
if (missing.length) console.log('[pack-dist] optional-missing=' + missing.join(', '));
if (Object.keys(hits).length) {
  console.log('[pack-dist] 待替换占位（上线前必须清零）：');
  for (const k of Object.keys(hits)) console.log('  - ' + k + ' × ' + hits[k]);
  console.log('  换取域名：node tools/set-site-url.mjs <你的域名>；运营者/邮箱：按 docs/LEGAL.md §1 替换 __OPERATOR__ / __CONTACT_EMAIL__');
} else {
  console.log('[pack-dist] 占位检查：全部已替换，无残留 __SITE_URL__ / __OPERATOR__ / __CONTACT_EMAIL__');
}

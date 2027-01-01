// 把站点里的 __SITE_URL__ 占位统一替换为正式域名主机名（不带 https:// 与末尾斜杠）
// 用法：node tools/set-site-url.mjs mingshi-kline.pages.dev
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const raw = process.argv[2] || '';
const host = raw.replace(/^https?:\/\//i, '').replace(/\/+$/, '').trim();
if (!host || !/^[a-z0-9.-]+$/i.test(host) || host.indexOf('.') === -1) {
  console.error('用法：node tools/set-site-url.mjs <域名主机名>，例如 mingshi-kline.pages.dev 或 www.example.com');
  process.exit(1);
}
const TARGETS = ['index.html', 'robots.txt', 'sitemap.xml'];
let total = 0;
for (const f of TARGETS) {
  const fp = path.join(ROOT, f);
  if (!fs.existsSync(fp)) { console.log('[set-site-url] 跳过（不存在）' + f); continue; }
  const src = fs.readFileSync(fp, 'utf8');
  const n = (src.match(/__SITE_URL__/g) || []).length;
  if (!n) { console.log('[set-site-url] 无需替换 ' + f); continue; }
  fs.writeFileSync(fp, src.split('__SITE_URL__').join(host), 'utf8');
  total += n;
  console.log('[set-site-url] ' + f + ' 替换 ' + n + ' 处');
}
console.log('[set-site-url] 完成，共 ' + total + ' 处 → https://' + host + '/');

// 可选：GitHub Pages 需要 CNAME 文件；这里只提示，不自动生成，避免 Cloudflare Pages 场景多出无用文件
if (host.endsWith('github.io') === false) {
  console.log('[set-site-url] 若用 GitHub Pages + 自定义域名：cp CNAME.example CNAME 并把内容改成 ' + host + '；GitHub Pages 默认域名则写 <用户名>.github.io');
}

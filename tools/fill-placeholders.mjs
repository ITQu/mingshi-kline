#!/usr/bin/env node
// 上线前一次性替换三类占位符：__SITE_URL__ / __OPERATOR__ / __CONTACT_EMAIL__
// 用法：
//   node tools/fill-placeholders.mjs --domain mingshi-kline.pages.dev --operator "命势 K-LINE 运营组" --email hi@example.com
//   node tools/fill-placeholders.mjs --dry-run --domain ...        # 只统计不写
//   node tools/fill-placeholders.mjs --check                       # 检查还剩多少占位（有剩余退出 1）
// 说明：__SITE_URL__ 里不要带 https://，也不要带末尾斜杠；GitHub Pages 项目站可写 user.github.io/repo。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILES = ['index.html', 'privacy.html', 'terms.html', 'licenses.html', 'robots.txt', 'sitemap.xml'];
const KEYS = ['__SITE_URL__', '__OPERATOR__', '__CONTACT_EMAIL__'];

function parse(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const nxt = argv[i + 1];
      if (nxt === undefined || nxt.startsWith('--')) o[k] = true;
      else { o[k] = nxt; i++; }
    } else o._.push(a);
  }
  return o;
}
const opt = parse(process.argv.slice(2));
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const count = (s, k) => (s.match(new RegExp(k, 'g')) || []).length;

if (opt.check) {
  let left = 0;
  for (const f of FILES) {
    if (!fs.existsSync(path.join(ROOT, f))) continue;
    const s = read(f);
    for (const k of KEYS) {
      const n = count(s, k);
      if (n) { console.log('[check] ' + f + ' 仍有 ' + k + ' × ' + n); left += n; }
    }
  }
  console.log(left ? '[check] 还有 ' + left + ' 处占位符未替换（上线前必须清零）' : '[check] 占位符已清零 ✓');
  process.exit(left ? 1 : 0);
}

const map = {};
if (typeof opt.domain === 'string') {
  const host = opt.domain.replace(/^https?:\/\//i, '').replace(/\/+$/, '').trim();
  if (!/^[a-z0-9.-]+(\/[a-z0-9._-]+)*$/i.test(host) || host.split('/')[0].indexOf('.') === -1) {
    console.error('[fill] --domain 格式不对：写主机名即可（如 mingshi-kline.pages.dev），不要带 https:// 与末尾斜杠；GitHub 项目站写 user.github.io/repo');
    process.exit(1);
  }
  map.__SITE_URL__ = host;
}
if (typeof opt.operator === 'string') {
  const v = opt.operator.trim();
  if (!v || v.length > 60 || /[<>&\n\r]/.test(v)) { console.error('[fill] --operator 需 1–60 字，不含 < > & 与换行'); process.exit(1); }
  map.__OPERATOR__ = v;
}
if (typeof opt.email === 'string') {
  const v = opt.email.trim();
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(v)) { console.error('[fill] --email 不是合法邮箱地址'); process.exit(1); }
  map.__CONTACT_EMAIL__ = v;
}
if (!Object.keys(map).length) {
  console.error('用法：node tools/fill-placeholders.mjs --domain <主机名> --operator <运营者名称> --email <联系邮箱> [--dry-run]');
  console.error('      node tools/fill-placeholders.mjs --check');
  process.exit(1);
}

const dry = !!opt['dry-run'];
let total = 0;
const reports = [];
for (const f of FILES) {
  const fp = path.join(ROOT, f);
  if (!fs.existsSync(fp)) continue;
  let s = read(f);
  const per = {};
  for (const k of Object.keys(map)) {
    const n = count(s, k);
    if (n) { per[k] = n; total += n; s = s.split(k).join(map[k]); }
  }
  if (Object.keys(per).length) {
    if (!dry) fs.writeFileSync(fp, s, 'utf8');
    reports.push('[fill] ' + (dry ? '将替换 ' : '已替换 ') + f + '：' + Object.keys(per).map((k) => k + '×' + per[k]).join('，'));
  }
}
reports.forEach((l) => console.log(l));
console.log('[fill] ' + (dry ? '干跑（未写盘）：将替换 ' : '完成：已替换 ') + total + ' 处' + (Object.keys(map).length < 3 ? '（只处理了已提供的项）' : ''));
if (!dry && total) {
  console.log('[fill] 下一步：node tools/pack-dist.mjs 重新生成 dist/，再做一次 node tools/fill-placeholders.mjs --check 应清零');
}

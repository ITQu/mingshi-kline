/* 命势 K-LINE · 端到端验收脚本（本地 Chrome + playwright-core）
   用法：node tools/qa.mjs [--headed] [--only=desktop|mobile] [--axe]
   说明：断言以“体验五档 / 前瞻四档 / 中性路径维持不变 / 闪卡 cmp / demo-to-own / 文本需含 2 个中文或字母”为准。 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const AXE_PATH = require.resolve('axe-core/axe.min.js');
const CLI_ARGS = process.argv.slice(2);
const runAxe = CLI_ARGS.includes('--axe');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, '.workbuddy', 'qa');
fs.mkdirSync(OUT, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.ico': 'image/x-icon'
};
const server = http.createServer((req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0]);
  if (p === '/') p = '/index.html';
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const PORT = server.address().port;
const BASE = `http://127.0.0.1:${PORT}/`;

const args = CLI_ARGS;
const only = (args.find(a => a.startsWith('--only=')) || '').split('=')[1];
const headed = args.includes('--headed');

function log(...a) { console.log(...a); }
const results = [];
function check(name, ok, extra = '') { results.push({ name, ok, extra }); log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`); }

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: !headed, args: ['--no-sandbox', '--disable-gpu', '--hide-scrollbars']
});

async function newPage(width, height, touch = false) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, locale: 'zh-CN', hasTouch: touch, isMobile: touch });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text()); });
  page.on('requestfailed', r => errors.push('REQFAIL: ' + r.url() + ' ' + (r.failure()?.errorText || '')));
  return { ctx, page, errors };
}

async function shot(page, name, fullPage = false) {
  const f = path.join(OUT, name);
  await page.screenshot({ path: f, fullPage });
  return f;
}

/* ---------------- 读取页面状态的小工具 ---------------- */
const EXPERIENCE_LABELS = ['差很多', '差一些', '差不多', '好一些', '好很多'];
const FORESIGHT_LABELS = ['隐忧较多', '顺其自然', '稳步蓄力', '主动布局'];
// toast：校准已生效 · 关键流年路径上修/下修  或  校准已生效 · 【大运干支】运路径上修/下修
const TOAST_DIR_RE = /^校准已生效 · (关键流年|[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]运)路径(上修|下修)$/;
const TOAST_NEUTRAL = '校准已生效 · 路径与原判基本一致';

async function lastToast(page) {
  const t = await page.locator('#toastWrap .toast .toast-msg').allInnerTexts();
  return (t[t.length - 1] || '').trim();
}
async function closeVal(page) {
  return page.evaluate(() => {
    const e = document.querySelector('[data-stat="close"] .stat-value');
    return parseFloat((e ? e.textContent : '').replace(/[^0-9.\-]/g, ''));
  });
}
async function formInfo(page) {
  return page.evaluate(() => {
    const f = document.querySelector('.calib-form');
    if (!f) return null;
    return {
      title: (f.querySelector('.cf-title')?.textContent || '').trim(),
      meta: (f.querySelector('.cf-meta')?.textContent || '').trim(),
      opts: Array.from(f.querySelectorAll('.vibe')).map(v => (v.querySelector('b')?.textContent || '').trim()),
      checked: f.querySelector('input[name="vibe"]:checked')?.value || null,
      err: (f.querySelector('.cf-error')?.textContent || '').trim()
    };
  });
}
async function closeForm(page) {
  const btn = page.locator('.calib-form .cf-close');
  if (await btn.count()) { await btn.click(); await page.waitForTimeout(250); }
}
function numsOf(s) { return (String(s).match(/-?\d+(?:\.\d+)?/g) || []).map(Number); }
// 点击当前侧栏表单的提交按钮；找不到表单时返回 false 而不是抛异常，便于继续收集其余断言
async function clickSubmit(page, timeout = 6000) {
  try { await page.click('.calib-form button[type="submit"]', { timeout }); return true; }
  catch (e) { return false; }
}
async function ensureExperienceForm(page) {
  if (await page.locator('.calib-form').count()) return true;
  const fb = page.locator('.node-group').filter({ hasText: '已走过' }).locator('.node-row:not(.is-calibrated)').first();
  if (!(await fb.count())) return false;
  await fb.scrollIntoViewIfNeeded().catch(() => {});
  await fb.click({ timeout: 5000 }).catch(() => {});
  await page.waitForSelector('.calib-form', { timeout: 4000 }).catch(() => {});
  await page.waitForTimeout(350);
  return (await page.locator('.calib-form').count()) > 0;
}

async function axeAudit(page, label) {
  if (!runAxe) return;
  await page.addScriptTag({ path: AXE_PATH }).catch(() => {});
  const res = await page.evaluate(async () => {
    if (typeof axe === 'undefined') return null;
    const r = await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] } });
    return { violations: r.violations.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, sample: (v.nodes[0] && (v.nodes[0].target || []).join(' ')) || '' })), passes: r.passes.length };
  }).catch(e => ({ error: String(e) }));
  log(`AXE[${label}]`, JSON.stringify(res));
  if (res && res.violations) {
    check(`axe no serious/critical violations (${label})`, !res.violations.some(v => v.impact === 'serious' || v.impact === 'critical'), res.violations.map(v => v.id + ':' + v.nodes).join(', '));
  }
}

// ============================== 桌面端 ==============================
if (only !== 'mobile') {
  const { ctx, page, errors } = await newPage(1440, 900);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1100);
  await shot(page, '01-landing-hero-1440.png');
  await shot(page, '02-landing-full-1440.png', true);
  // 滚动到各区块触发 reveal 后逐块截图，便于视觉检查
  for (const [sel, name] of [['#method', '02a-method-1440.png'], ['#lexicon', '02b-lexicon-1440.png'], ['#start', '02c-start-1440.png'], ['#faq', '02d-faq-1440.png']]) {
    const loc = page.locator(sel);
    await loc.scrollIntoViewIfNeeded();
    await page.waitForTimeout(900);
    await loc.screenshot({ path: path.join(OUT, name) }).catch(() => {});
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);

  // 字体检查
  const fontInfo = await page.evaluate(() => {
    const loaded = [];
    document.fonts.forEach(f => { if (f.status === 'loaded') loaded.push(f.family + ' ' + f.weight); });
    const h1 = getComputedStyle(document.querySelector('.hero-title')).fontFamily;
    return { loaded: [...new Set(loaded)], h1 };
  });
  check('fonts loaded', fontInfo.loaded.some(x => /Noto Serif SC/i.test(x)), fontInfo.loaded.join(' | ').slice(0, 220));
  await axeAudit(page, 'landing');

  // 无横向溢出
  const overflow = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  check('landing no horizontal overflow', overflow.sw <= overflow.cw + 1, JSON.stringify(overflow));

  // 滚动动效触发
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(800);
  await page.evaluate(() => window.scrollTo(0, 0));

  // 打开示例
  await page.click('[data-action="load-demo"]');
  await page.waitForSelector('#dashboard:not(.hidden)', { timeout: 12000 });
  await page.waitForTimeout(1700);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  await shot(page, '03-dashboard-1440.png');
  await shot(page, '04-dashboard-full-1440.png', true);

  const canvasInfo = await page.evaluate(() => {
    const c = document.querySelector('#lifeChart');
    return { w: c.width, h: c.height, cw: c.clientWidth, ch: c.clientHeight };
  });
  check('life chart canvas sized', canvasInfo.w >= 900 && canvasInfo.h >= 380, JSON.stringify(canvasInfo));
  await axeAudit(page, 'dashboard');

  // 示例模式自带预设校准记录（非“无记录”状态），因此不会强制弹出表单；手动点开一个已走过且未校准的节点
  const demoPreset = await page.evaluate(() => ({
    records: document.querySelectorAll('.node-row.is-calibrated').length,
    active: document.querySelectorAll('.node-row.is-active').length,
    form: !!document.querySelector('.calib-form')
  }));
  log('INFO  demo preset state — ' + JSON.stringify(demoPreset));

  // 校准台存在节点
  const nodeCount = await page.locator('.node-row').count();
  check('demo node rows present', nodeCount >= 10, 'rows=' + nodeCount);
  const scoreBefore = await page.locator('#ringNum').innerText();
  const journalBefore = await page.locator('.journal-item').count();
  // 打开一个已走过且未校准的节点（自动选中只在“无记录”时发生，此处由用例主动点开）
  await ensureExperienceForm(page);
  const activeDemo = await page.evaluate(() => {
    const a = document.querySelector('.node-row.is-active');
    return a ? { kind: (a.querySelector('.nr-kind')?.textContent || '').trim(), title: (a.querySelector('.nr-title')?.textContent || '').trim() } : null;
  });
  check('clicks open calibration form for a past node', !!activeDemo && (await page.locator('.calib-form').count()) > 0, JSON.stringify(activeDemo));
  await shot(page, '05-calib-form-1440.png');

  // 空提交校验
  if (await clickSubmit(page)) await page.waitForTimeout(250);
  const err1 = ((await formInfo(page))?.err) || '';
  check('empty calibration validation', err1.length > 0, err1);

  // 只选体感不填字
  await page.locator('.calib-form .vibe').nth(3).click({ timeout: 5000 }).catch(() => {});
  if (await clickSubmit(page)) await page.waitForTimeout(250);
  const err2 = ((await formInfo(page))?.err) || '';
  check('textarea required validation', err2.length > 0, err2);

  // 纯符号 / 表情文本应被拒（要求至少 2 个中文或字母）
  await page.locator('.calib-form .vibe').filter({ hasText: '好很多' }).click({ timeout: 5000 }).catch(() => {});
  await page.locator('.calib-form textarea').fill('！？……😀🎉✨⭐~~~').catch(() => {});
  if (await clickSubmit(page)) await page.waitForTimeout(300);
  const err3 = ((await formInfo(page))?.err) || '';
  const journalAfterSym = await page.locator('.journal-item').count();
  check('symbol/emoji-only text rejected', err3.length > 0 && journalAfterSym === journalBefore, err3 || '(no error shown)');

  // 相对体感提交：选“好很多”→ 当前命势上升、闪卡 cmp 文本存在、toast 写路径上修
  const closeBeforeUp = await closeVal(page);
  await page.locator('.calib-form .vibe').filter({ hasText: '好很多' }).click();
  await page.locator('.calib-form textarea').fill('那一年我离开熟悉的行业，搬到新城市重新开始，前半年很焦虑，后来慢慢站稳了脚跟。');
  await page.waitForTimeout(150);
  await shot(page, '06-calib-form-filled-1440.png');
  if (await clickSubmit(page)) await page.waitForTimeout(50);
  await page.waitForTimeout(450);
  const toastUp = await lastToast(page);
  await page.waitForSelector('.calib-flash', { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const closeAfterUp = await closeVal(page);
  const flashUp = await page.evaluate(() => {
    const f = document.querySelector('.calib-flash');
    if (!f) return null;
    const cmp = f.querySelector('.cf-flash-cmp');
    return { text: (f.innerText || '').replace(/\s+/g, ' ').trim(), cmp: cmp ? (cmp.innerText || '').replace(/\s+/g, ' ').trim() : null, cmpClass: !!cmp };
  });
  const scoreAfter = await page.locator('#ringNum').innerText();
  const journalAfter = await page.locator('.journal-item').count();
  check('relative "好很多" submit -> direction toast', TOAST_DIR_RE.test(toastUp) && toastUp.endsWith('上修'), `toast="${toastUp}"`);
  check('relative "好很多" raises current fortune (stat)', isFinite(closeBeforeUp) && isFinite(closeAfterUp) && closeAfterUp > closeBeforeUp + 0.005, `${closeBeforeUp} -> ${closeAfterUp}`);
  check('flash shows .cf-flash-cmp with 当前命势 & 校准完成度', !!flashUp && flashUp.cmpClass && /当前命势/.test(flashUp.cmp || '') && /校准完成度/.test(flashUp.cmp || '') && /→/.test(flashUp.cmp || ''), flashUp ? String(flashUp.cmp).slice(0, 140) : 'no flash');
  if (flashUp && flashUp.cmp) {
    const n = numsOf(flashUp.cmp);
    // 期望形如：当前命势 a → b  校准完成度 c% → d%
    const closeOk = n.length >= 2 && n[1] > n[0] + 0.005;
    check('cmp text: 当前命势 rises (a → b)', closeOk, n.slice(0, 2).join(' -> '));
    check('cmp text: 校准完成度 rises (c% → d%)', n.length >= 4 && n[3] >= n[2], n.slice(2, 4).join(' -> '));
  } else {
    check('cmp text: 当前命势 rises (a → b)', false, 'no cmp');
    check('cmp text: 校准度 rises (c% → d%)', false, 'no cmp');
  }
  check('calibration updates score', scoreBefore !== scoreAfter, `${scoreBefore} -> ${scoreAfter}`);
  check('calibration appends journal', journalAfter > journalBefore, `${journalBefore} -> ${journalAfter}`);
  check('flash visible', await page.locator('.calib-flash').count() > 0, activeDemo ? activeDemo.title : '');
  await shot(page, '07-after-calibration-1440.png');
  await shot(page, '08-after-calibration-full-1440.png', true);

  // tooltip hover（先把 canvas 滚入视口）
  const canvas = page.locator('#lifeChart');
  await canvas.scrollIntoViewIfNeeded();
  await page.waitForTimeout(350);
  {
    const box = await canvas.boundingBox();
    if (box) {
      await page.mouse.move(box.x + box.width * 0.55, box.y + Math.min(box.height * 0.45, 220));
      await page.waitForTimeout(350);
      const tipVisible = await page.locator('#chartTip:not(.hidden)').count();
      const tipText = tipVisible ? (await page.locator('#chartTip').innerText()).replace(/\s+/g, ' ').slice(0, 120) : '';
      check('chart tooltip on hover', tipVisible > 0, tipText);
      await shot(page, '09-chart-tooltip-1440.png');
    }
  }

  // 大运节点表单标题干支 == 节点 bandGz（bandGz 由同段关键流年行的“行X运”取得，再与标题“入【X】运”比对）
  const dyInfo = await page.evaluate(() => {
    const rows = Array.from(document.querySelectorAll('.node-row')).map(r => ({
      id: r.getAttribute('data-node-id'),
      kind: (r.querySelector('.nr-kind')?.textContent || '').trim(),
      title: (r.querySelector('.nr-title')?.textContent || '').trim(),
      meta: (r.querySelector('.nr-meta')?.textContent || '').trim(),
      group: (r.closest('.node-group')?.querySelector('.ng-head span')?.textContent || '').trim()
    }));
    const dy = rows.filter(r => r.kind === '运' && r.group.includes('已走过') && /^入【(.+?)】运$/.test(r.title));
    if (!dy.length) return null;
    const pick = dy[0];
    const m = pick.title.match(/^入【(.+?)】运$/);
    const gzInTitle = m ? m[1] : '';
    const range = (pick.meta.match(/^(\d{4})–(\d{4})/) || []);
    const y1 = Number(range[1]), y2 = Number(range[2]);
    // 同段关键流年（或任意流年）行 meta 里的“行X运”即该大运 bandGz
    let bandGz = '';
    for (const r of rows) {
      if (r.kind !== '年') continue;
      // 行 meta 形如 “2040 · 49岁 · 癸丑运”（tip 里为“行癸丑运”），取该流年所在大运的干支即 bandGz
      const mm = r.meta.match(/^(\d{4})\s*·.*?·\s*(?:行)?([甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥])运/);
      if (!mm) continue;
      const y = Number(mm[1]);
      if (y >= y1 && y <= y2) { bandGz = mm[2]; break; }
    }
    return { id: pick.id, title: pick.title, meta: pick.meta, gzInTitle, bandGz, y1, y2 };
  });
  if (dyInfo) {
    await page.locator(`.node-row[data-node-id="${dyInfo.id}"]`).click();
    await page.waitForSelector('.calib-form');
    await page.waitForTimeout(350);
    const df = await formInfo(page);
    const expGz = dyInfo.bandGz || dyInfo.gzInTitle;
    check('dayun form title gz == node.bandGz', df.title === `${dyInfo.y1} · 入【${expGz}】运` && df.opts.length === 5, `title="${df.title}" expected 入【${expGz}】运 (bandGz from key-row meta="${dyInfo.bandGz}", row title="${dyInfo.gzInTitle}")`);
    await shot(page, '09b-dayun-form-1440.png');
  } else {
    check('dayun form title gz == node.bandGz', false, 'no past dayun row found');
  }

  // 中性选项：“差不多” → toast 为“路径与原判基本一致”，闪卡写“路径维持不变”类文案
  const neutralRow = page.locator('.node-group').filter({ hasText: '已走过' }).locator('.node-row:not(.is-calibrated)').first();
  const neutralCount = await neutralRow.count();
  if (neutralCount) {
    const neutralRowTitle = (await neutralRow.locator('.nr-title').innerText()).trim();
    await neutralRow.scrollIntoViewIfNeeded();
    await neutralRow.click();
    await page.waitForSelector('.calib-form');
    await page.waitForTimeout(350);
    const nf = await formInfo(page);
    check('neutral test node uses experience form (5 options)', nf && nf.opts.length === 5, nf ? (nf.title + ' | ' + nf.opts.join('/')) : 'no form');
    const closeBeforeNeutral = await closeVal(page);
    await page.locator('.calib-form .vibe').filter({ hasText: '差不多' }).click();
    await page.locator('.calib-form textarea').fill('那一年大体按原计划推进，没有太大的波折，换了个岗位，节奏和预期差不多。');
    await page.waitForTimeout(120);
    await shot(page, '09c-neutral-form-1440.png');
    if (await clickSubmit(page)) await page.waitForTimeout(50);
    await page.waitForTimeout(450);
    const toastNeutral = await lastToast(page);
    await page.waitForTimeout(1500);
    const closeAfterNeutral = await closeVal(page);
    const flashNeutral = await page.evaluate(() => {
      const f = document.querySelector('.calib-flash');
      if (!f) return null;
      const cmp = f.querySelector('.cf-flash-cmp');
      return { text: (f.innerText || '').replace(/\s+/g, ' ').trim(), cmp: cmp ? (cmp.innerText || '').replace(/\s+/g, ' ').trim() : null };
    });
    check('neutral "差不多" toast = 路径与原判基本一致', toastNeutral === TOAST_NEUTRAL, `"${toastNeutral}"`);
    check('neutral flash says 路径维持不变', !!flashNeutral && /路径维持不变|维持不变|保持基准不变|不再做方向性修正/.test(flashNeutral.text), flashNeutral ? flashNeutral.text.slice(0, 120) : 'no flash');
    check('neutral keeps current fortune unchanged', Math.abs(closeAfterNeutral - closeBeforeNeutral) < 0.005, `${closeBeforeNeutral} -> ${closeAfterNeutral} (${neutralRowTitle})`);
    if (flashNeutral && flashNeutral.cmp) {
      const n = numsOf(flashNeutral.cmp);
      check('neutral cmp text: 当前命势 a → a (unchanged)', n.length >= 2 && Math.abs(n[1] - n[0]) < 0.005, n.slice(0, 2).join(' -> '));
    } else {
      check('neutral cmp text: 当前命势 a → a (unchanged)', false, 'no cmp in neutral flash');
    }
    await shot(page, '09d-neutral-after-1440.png');
  } else {
    check('neutral test node uses experience form (5 options)', false, 'no uncalibrated past node left');
    check('neutral "差不多" toast = 路径与原判基本一致', false, 'no node');
    check('neutral flash says 路径维持不变', false, 'no node');
    check('neutral keeps current fortune unchanged', false, 'no node');
    check('neutral cmp text: 当前命势 a → a (unchanged)', false, 'no node');
  }

  // 复制命书
  await page.locator('[data-action="copy-report"]').scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await shot(page, '15-journal-1440.png');
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  await page.locator('[data-action="copy-report"]').click();
  await page.waitForTimeout(600);
  const toastCopy = await lastToast(page);
  check('copy report gives feedback', /复制|命书|clipboard/i.test(toastCopy), toastCopy);

  // 示例模式头部 #demoOwnBtn[data-action="demo-to-own"]：点击回落地页并滚到起盘表单
  const ownBtn = await page.evaluate(() => {
    const b = document.querySelector('#demoOwnBtn');
    if (!b) return { exists: false };
    const cs = getComputedStyle(b); const r = b.getBoundingClientRect();
    return { exists: true, action: b.getAttribute('data-action'), hidden: b.classList.contains('hidden'), visible: cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0 && r.width > 0 && r.height > 0 };
  });
  check('demo mode exposes #demoOwnBtn[data-action="demo-to-own"]', ownBtn.exists && ownBtn.action === 'demo-to-own' && ownBtn.visible, JSON.stringify(ownBtn));
  if (ownBtn.exists && ownBtn.visible) {
    await page.locator('#demoOwnBtn').scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    await page.locator('#demoOwnBtn').click();
    await page.waitForSelector('#landing:not(.hidden)', { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(1200); // 等平滑滚动结束
    const toOwn = await page.evaluate(() => {
      const vh = window.innerHeight;
      const form = document.querySelector('#birthForm');
      const start = document.querySelector('#start');
      const fr = form ? form.getBoundingClientRect() : null;
      const sr = start ? start.getBoundingClientRect() : null;
      return {
        landing: !document.querySelector('#landing').classList.contains('hidden'),
        dash: !document.querySelector('#dashboard').classList.contains('hidden'),
        y: Math.round(window.pageYOffset), vh,
        formTop: fr ? Math.round(fr.top) : null, formBottom: fr ? Math.round(fr.bottom) : null,
        startTop: sr ? Math.round(sr.top) : null,
        own: !!localStorage.getItem('mingshi.kline.own.v2')
      };
    });
    const formInView = toOwn.formTop != null && toOwn.formTop < toOwn.vh * 0.5 && toOwn.formBottom > 80;
    check('demo-to-own returns to landing', toOwn.landing && !toOwn.dash, JSON.stringify({ landing: toOwn.landing, dash: toOwn.dash }));
    check('demo-to-own scrolls birth form into view', formInView && toOwn.y > 100 && toOwn.startTop != null && toOwn.startTop <= 160, JSON.stringify(toOwn));
    check('demo-to-own does not write own store', toOwn.own === false, 'own=' + toOwn.own);
    await shot(page, '16-demo-to-own-landing-1440.png');
  } else {
    check('demo-to-own returns to landing', false, 'button missing');
    check('demo-to-own scrolls birth form into view', false, 'button missing');
    check('demo-to-own does not write own store', false, 'button missing');
  }

  // 示例模式刷新后按设计回到落地页（不写入 own）
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  const afterDemoReload = await page.evaluate(() => ({
    landing: !document.querySelector('#landing').classList.contains('hidden'),
    dash: !document.querySelector('#dashboard').classList.contains('hidden'),
    own: !!localStorage.getItem('mingshi.kline.own.v2')
  }));
  check('demo reload does not pollute own (returns to landing)', afterDemoReload.landing && !afterDemoReload.own, JSON.stringify(afterDemoReload));

  // 重新进入示例，测重新起盘弹窗
  await page.click('[data-action="load-demo"]');
  await page.waitForSelector('#dashboard:not(.hidden)', { timeout: 12000 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.click('.header-actions [data-action="restart"]');
  await page.waitForTimeout(350);
  await shot(page, '10-reset-modal-1440.png');
  await page.click('#modalConfirm');
  await page.waitForSelector('#landing:not(.hidden)', { timeout: 5000 });
  await page.waitForTimeout(500);
  await page.locator('#fDate').fill('1995-05-20');
  await page.locator('#fName').fill('测试者');
  await page.locator('#fTime').fill('08:30');
  await page.locator('input[name="focus"][value="wealth"]').check({ force: true });
  await page.locator('#birthForm button[type="submit"]').click();
  await page.waitForSelector('#dashboard:not(.hidden)', { timeout: 12000 });
  await page.waitForTimeout(1800);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  const ownInfo = await page.evaluate(() => ({
    name: document.querySelector('#dashName').textContent,
    demoHidden: document.querySelector('#demoPill').classList.contains('hidden'),
    ring: document.querySelector('#ringNum').textContent,
    meta: document.querySelector('#dashMeta').innerText.replace(/\s+/g, ' ').slice(0, 160),
    stats: document.querySelectorAll('#statRow .stat').length,
    nodes: document.querySelectorAll('.node-row').length,
    autoForm: !!document.querySelector('.calib-form'),
    autoKind: (document.querySelector('.node-row.is-active .nr-kind')?.textContent || '').trim(),
    autoGroup: (document.querySelector('.node-row.is-active')?.closest('.node-group')?.querySelector('.ng-head span')?.textContent || '').trim(),
    verdict: (document.querySelector('#verdictBody').innerText || '').slice(0, 120)
  }));
  check('own chart boot', ownInfo.name === '测试者' && ownInfo.stats === 4 && ownInfo.nodes >= 10, JSON.stringify(ownInfo));
  check('own state not marked demo', ownInfo.demoHidden === true);
  check('own dashboard auto-opens latest past node form', ownInfo.autoForm && ownInfo.autoGroup.includes('已走过'), `kind=${ownInfo.autoKind} group=${ownInfo.autoGroup}`);

  // 无记录进入仪表盘：自动选中“最近一个已走完的关键流年”，侧栏直接出现五档体验表单
  const ownAuto = await page.evaluate(() => {
    const a = document.querySelector('.node-row.is-active');
    const grp = a ? a.closest('.node-group') : null;
    const pastKeys = Array.from(document.querySelectorAll('.node-row')).filter(r => {
      const kind = (r.querySelector('.nr-kind')?.textContent || '').trim();
      const g = (r.closest('.node-group')?.querySelector('.ng-head span')?.textContent || '').trim();
      return kind === '年' && g.includes('已走过');
    }).map(r => {
      const m = (r.querySelector('.nr-meta')?.textContent || '').match(/^(\d{4})/);
      return m ? Number(m[1]) : 0;
    });
    const am = a ? (a.querySelector('.nr-meta')?.textContent || '').match(/^(\d{4})/) : null;
    return {
      form: !!document.querySelector('.calib-form'),
      activeId: a ? a.getAttribute('data-node-id') : null,
      kind: a ? (a.querySelector('.nr-kind')?.textContent || '').trim() : '',
      activeYear: am ? Number(am[1]) : null,
      latestPastKeyYear: pastKeys.length ? Math.max(...pastKeys) : null,
      sameNodeId: a ? document.querySelector('.calib-form')?.getAttribute('data-node-id') === a.getAttribute('data-node-id') : false,
      opts: Array.from(document.querySelectorAll('.calib-form .vibe')).map(v => (v.querySelector('b')?.textContent || '').trim())
    };
  });
  check('no-record dashboard auto-selects latest past key liunian', ownAuto.form && ownAuto.kind === '年' && ownAuto.activeYear === ownAuto.latestPastKeyYear && ownAuto.sameNodeId, JSON.stringify(ownAuto));
  check('experience form offers 5 relative options', JSON.stringify(ownAuto.opts) === JSON.stringify(EXPERIENCE_LABELS), ownAuto.opts.join('/'));
  await shot(page, '11-own-dashboard-1440.png');
  await shot(page, '12-own-dashboard-full-1440.png', true);

  // localStorage own key
  const ownStore = await page.evaluate(() => Object.keys(localStorage).filter(k => k.includes('mingshi')));
  check('own localStorage saved', ownStore.some(k => k.includes('own')), ownStore.join(','));

  // 自己的命盘刷新后应直接恢复（持久化）
  await page.waitForTimeout(400);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(1600);
  const ownReload = await page.evaluate(() => ({
    dash: !document.querySelector('#dashboard').classList.contains('hidden'),
    name: document.querySelector('#dashName').textContent,
    ring: document.querySelector('#ringNum').textContent,
    stats: document.querySelectorAll('#statRow .stat').length
  }));
  check('own state persists after reload', ownReload.dash && ownReload.name === '测试者' && ownReload.stats === 4, JSON.stringify(ownReload));

  // 触发未来节点校准（前瞻四档不变）
  const futureRows = page.locator('.node-row').filter({ hasText: '前瞻' });
  const fcount = await futureRows.count();
  if (fcount > 0) {
    await futureRows.first().scrollIntoViewIfNeeded();
    await futureRows.first().click();
    await page.waitForSelector('.calib-form');
    await page.waitForTimeout(350);
    const forms = await formInfo(page);
    check('future node uses foresight form (4 options)', forms && JSON.stringify(forms.opts) === JSON.stringify(FORESIGHT_LABELS), JSON.stringify({ title: forms?.title, opts: forms?.opts, meta: forms?.meta }));
    await page.locator('.calib-form .vibe').last().click();
    await page.locator('.calib-form textarea').fill('正在系统学习新技能，也在存一笔可以支撑一年探索的备用金。');
    await shot(page, '13-future-calib-1440.png');
    await clickSubmit(page);
    await page.waitForTimeout(450);
    const toastFuture = await lastToast(page);
    await page.waitForTimeout(1000);
    const futureDone = await page.locator('.calib-flash').count();
    check('future calibration submits', futureDone > 0);
    check('future "主动布局" submit -> direction toast (上修)', TOAST_DIR_RE.test(toastFuture) && toastFuture.endsWith('上修'), `toast="${toastFuture}"`);
    await shot(page, '14-after-future-calibration-1440.png');
  } else {
    check('future node exists for own profile', false, 'no future rows found');
  }

  check('no console/page errors (desktop)', errors.length === 0, errors.slice(0, 6).join(' || '));
  await ctx.close();
}

// ============================== 移动端 ==============================
if (only !== 'desktop') {
  const { ctx, page, errors } = await newPage(390, 844, true);
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1000);
  await shot(page, '20-landing-mobile.png');
  await shot(page, '21-landing-mobile-full.png', true);
  const mOverflow = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, bodyW: document.body.scrollWidth }));
  check('mobile landing no horizontal overflow', mOverflow.sw <= mOverflow.cw + 1, JSON.stringify(mOverflow));

  // 直接进入示例
  await page.locator('[data-action="load-demo"]').scrollIntoViewIfNeeded();
  await page.locator('[data-action="load-demo"]').click();
  await page.waitForSelector('#dashboard:not(.hidden)', { timeout: 12000 });
  await page.waitForTimeout(1700);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  await shot(page, '22-dashboard-mobile.png');
  await shot(page, '23-dashboard-mobile-full.png', true);
  const mDash = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, chartScrollW: document.querySelector('#chartScroll').scrollWidth, chartClientW: document.querySelector('#chartScroll').clientWidth }));
  check('mobile dashboard no page overflow', mDash.sw <= mDash.cw + 1, JSON.stringify(mDash));
  check('mobile chart scrolls horizontally inside card', mDash.chartScrollW > mDash.chartClientW + 50, JSON.stringify(mDash));

  // 示例模式自带预设校准记录，不触发“无记录自动选中”；移动端验证点击节点后表单出现并可滚入视口
  const mPreset = await page.evaluate(() => ({ calibrated: document.querySelectorAll('.node-row.is-calibrated').length, form: !!document.querySelector('.calib-form') }));
  log('INFO  mobile demo preset state — ' + JSON.stringify(mPreset));

  // 点节点，确认表单出现且能滚动到视口
  const row = page.locator('.node-row:not(.is-calibrated)').first();
  await row.scrollIntoViewIfNeeded();
  await row.click();
  await page.waitForSelector('.calib-form');
  await page.waitForTimeout(700);
  await shot(page, '24-calib-mobile.png');
  const formInView = await page.evaluate(() => { const r = document.querySelector('.calib-form').getBoundingClientRect(); return r.top < window.innerHeight && r.bottom > 100; });
  check('mobile calib form in view', formInView);

  // 360 宽溢出测试
  const small = await browser.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 1, locale: 'zh-CN', hasTouch: true, isMobile: true });
  const sp = await small.newPage();
  await sp.goto(BASE, { waitUntil: 'networkidle' });
  await sp.waitForTimeout(900);
  const smallO = await sp.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  check('360px landing no horizontal overflow', smallO.sw <= smallO.cw + 1, JSON.stringify(smallO));
  await shot(sp, '25-landing-360.png');
  await small.close();

  check('no console/page errors (mobile)', errors.length === 0, errors.slice(0, 6).join(' || '));
  await ctx.close();
}

// ============================== 上线合规 / 分享卡 / 广告位（存在才测） ==============================
// 长期回归：分享弹窗（打开/Esc/焦点恢复/画布 900×1200 有像素）、copy-share 有 toast、
// 旧文案「校准度」不再出现（只允许「校准完成度」）、`__SITE_URL__` 不裸露在可见文本、
// privacy/terms 存在时页脚有链接、.ad-slot 可见时高度 > 0 且不横向溢出、广告/同意条接入后 0 报错。
if (only !== 'mobile') {
  const { ctx, page, errors } = await newPage(1440, 900);
  // 默认（未配置广告/统计）不允许发出任何第三方请求：铁律「未配置 = 不请求」
  const externalReqs = [];
  page.on('request', r => { const u = r.url(); if (!u.startsWith(BASE) && !/^(data|blob|about):/.test(u)) externalReqs.push(u); });
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1000);

  // 1) 源码级旧文案扫描：去掉「校准完成度」后不应再有「校准度」
  const SRC_FILES = ['index.html', 'privacy.html', 'terms.html', 'assets/js/app.js', 'assets/js/engine.js', 'assets/js/chart.js', 'assets/js/share.js', 'assets/js/sharecard.js', 'assets/js/ads.js', 'assets/js/consent.js', 'assets/js/analytics.js'];
  const legacyHits = [];
  for (const rel of SRC_FILES) {
    const fp = path.join(ROOT, rel);
    if (!fs.existsSync(fp)) continue;
    const txt = fs.readFileSync(fp, 'utf8').replace(/校准完成度/g, '');
    if (txt.includes('校准度')) legacyHits.push(rel);
  }
  check('sources free of legacy wording 校准度 (校准完成度 allowed)', legacyHits.length === 0, legacyHits.join(', ') || 'scanned ' + SRC_FILES.filter(f => fs.existsSync(path.join(ROOT, f))).join(','));

  // 2) 可见文本：不含旧文案「校准度」、不含裸露的 __SITE_URL__
  const textScan = await page.evaluate(() => {
    const t = document.body.innerText || '';
    const stripped = t.replace(/校准完成度/g, '');
    const attr = {
      title: document.title || '',
      metas: Array.from(document.querySelectorAll('meta[content]')).map(m => m.getAttribute('content') || '').filter(c => c.includes('__SITE_URL__') || c.includes('__')).slice(0, 4),
      links: Array.from(document.querySelectorAll('link[href]')).map(l => l.getAttribute('href') || '').filter(c => c.includes('__')).slice(0, 4)
    };
    return {
      legacy: stripped.includes('校准度'), legacySample: stripped.includes('校准度') ? stripped.slice(Math.max(0, stripped.indexOf('校准度') - 18), stripped.indexOf('校准度') + 12) : '',
      siteUrlVisible: t.includes('__SITE_URL__'), titleUrl: attr.title.includes('__SITE_URL__'),
      placeholderInHead: attr.metas.concat(attr.links), hasDonePct: t.includes('校准完成度')
    };
  });
  check('landing visible text: no legacy 校准度', !textScan.legacy, textScan.legacySample);
  check('landing visible text: no raw __SITE_URL__', !textScan.siteUrlVisible && !textScan.titleUrl, textScan.titleUrl ? 'title=' + textScan.titleUrl : '');
  if (textScan.placeholderInHead.length) log('NOTE  placeholder left in <head> meta/link (not visible text; needs deploy-time replace): ' + JSON.stringify(textScan.placeholderInHead));

  // 3) 法律页存在时页脚必须有链接
  for (const doc of ['privacy.html', 'terms.html']) {
    if (!fs.existsSync(path.join(ROOT, doc))) { log(`NOTE  ${doc} not present yet — footer link check skipped`); continue; }
    const link = await page.evaluate(d => {
      const a = Array.from(document.querySelectorAll('.site-footer a[href]')).find(n => (n.getAttribute('href') || '').toLowerCase().includes(d));
      if (!a) return null;
      const r = a.getBoundingClientRect();
      return { href: a.getAttribute('href'), text: (a.textContent || '').trim().slice(0, 20), visible: r.width > 0 && r.height > 0 };
    }, doc);
    check(`footer links to ${doc} when page exists`, !!link && link.visible, link ? JSON.stringify(link) : 'missing link in .site-footer');
  }

  // 4) 广告位 / 广告与同意条脚本（未接入即 NOTE，不算失败）
  const AD_PROBE = () => Array.from(document.querySelectorAll('.ad-slot')).map(n => {
    const r = n.getBoundingClientRect();
    let offAncestor = false;
    for (let a = n; a; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if (cs.display === 'none' || cs.visibility === 'hidden') { offAncestor = true; break; }
    }
    return { slot: n.getAttribute('data-ad-slot') || '(unnamed)', h: Math.round(r.height), w: Math.round(r.width), offAncestor, text: (n.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 24) };
  });
  const auditAds = async (viewLabel) => {
    const probe = await page.evaluate(({ fnSrc }) => {
      const fn = new Function('return (' + fnSrc + ')')();
      return {
        slots: fn(), sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
        ads: typeof window.MingshiAds, consent: typeof window.MingshiConsent
      };
    }, { fnSrc: AD_PROBE.toString() });
    if (!probe.slots.length) { log(`NOTE  no .ad-slot in DOM (${viewLabel}) — ad layout checks skipped`); return; }
    const expected = probe.slots.filter(s => !s.offAncestor);
    log(`INFO  ad slots (${viewLabel}) — ` + JSON.stringify(probe.slots));
    check(`.ad-slot visible height > 0 (${viewLabel})`, expected.length > 0 && expected.every(s => s.h > 0), JSON.stringify(expected.map(s => ({ slot: s.slot, h: s.h, w: s.w }))));
    check(`no horizontal overflow with ad slots (${viewLabel})`, probe.sw <= probe.cw + 1, JSON.stringify({ sw: probe.sw, cw: probe.cw }));
  };
  await auditAds('landing');

  // 5) 进入示例（JS 触发，避免被同意条等浮层遮挡导致误报）
  await page.evaluate(() => { const b = document.querySelector('[data-action="load-demo"]'); if (b) b.click(); });
  await page.waitForSelector('#dashboard:not(.hidden)', { timeout: 12000 });
  await page.waitForTimeout(1800);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);

  const dashText = await page.evaluate(() => {
    const t = document.querySelector('#dashboard').innerText || '';
    const stripped = t.replace(/校准完成度/g, '');
    const i = stripped.indexOf('校准度');
    return { legacy: i >= 0, sample: i >= 0 ? stripped.slice(Math.max(0, i - 18), i + 12) : '', donePct: t.includes('校准完成度'), siteUrl: t.includes('__SITE_URL__') };
  });
  check('dashboard visible text: no legacy 校准度', !dashText.legacy, dashText.sample);
  check('dashboard uses 校准完成度', dashText.donePct);
  check('dashboard visible text: no raw __SITE_URL__', !dashText.siteUrl);

  await auditAds('dashboard');

  const runtime = await page.evaluate(() => ({
    ads: typeof window.MingshiAds, consent: typeof window.MingshiConsent,
    adsCfg: !!(window.MINGSHI_ADS && Object.keys(window.MINGSHI_ADS).length), consentCfg: typeof window.MINGSHI_CONSENT !== 'undefined',
    consentEl: !!document.querySelector('[class*="consent" i], [id*="consent" i]')
  }));
  if (runtime.ads !== 'undefined' || runtime.adsCfg) log(`NOTE  MingshiAds present (typeof=${runtime.ads}, configured=${runtime.adsCfg}) — placeholder/console checked`);
  else log('NOTE  window.MingshiAds / MINGSHI_ADS not wired yet — ads runtime note only');
  if (runtime.consent !== 'undefined' || runtime.consentCfg || runtime.consentEl) log(`NOTE  MingshiConsent present (typeof=${runtime.consent}, config=${runtime.consentCfg}, el=${runtime.consentEl})`);
  else log('NOTE  window.MingshiConsent not wired yet — consent runtime note only');

  // 6) 分享卡弹窗：#shareModal 打开 → #shareCanvas 900×1200 且有像素 → Esc 关闭并恢复焦点
  await page.evaluate(() => { const b = document.getElementById('copyShareBtn'); if (b) b.scrollIntoView({ block: 'center' }); });
  await page.waitForTimeout(400);
  const shareTrigger = await page.evaluate(() => {
    const b = document.getElementById('shareCardBtn');
    if (!b) return { exists: false };
    b.focus();
    return { exists: true, focused: document.activeElement === b, visible: b.getBoundingClientRect().height > 0 };
  });
  check('#shareCardBtn present & focusable', shareTrigger.exists && shareTrigger.focused && shareTrigger.visible, JSON.stringify(shareTrigger));
  await page.evaluate(() => { const b = document.getElementById('shareCardBtn'); if (b) b.click(); });
  const opened = await page.waitForSelector('#shareModal:not(.hidden)', { timeout: 6000 }).then(() => true).catch(() => false);
  await page.waitForTimeout(600);
  const modal = await page.evaluate(() => {
    const m = document.getElementById('shareModal');
    const c = document.getElementById('shareCanvas');
    if (!m || !c) return { ok: false, reason: 'missing #shareModal/#shareCanvas' };
    const g = c.getContext('2d');
    let nonEmpty = 0, sampleN = 0;
    try {
      const img = g.getImageData(0, 0, c.width, c.height).data;
      for (let i = 0; i < img.length; i += 4 * 37) { sampleN++; if (img[i + 3] > 0) nonEmpty++; }
    } catch (e) { return { ok: false, reason: 'getImageData: ' + e.message, w: c.width, h: c.height }; }
    return {
      ok: true, open: !m.classList.contains('hidden'), ariaHidden: m.getAttribute('aria-hidden'),
      focusInModal: m.contains(document.activeElement), activeId: document.activeElement && document.activeElement.id,
      w: c.width, h: c.height, cssW: Math.round(c.getBoundingClientRect().width), nonEmpty, sampleN,
      bgInert: ['siteHeader', 'main'].map(id => { const n = document.getElementById(id); return n ? n.hasAttribute('inert') : null; })
    };
  });
  check('#shareModal opens from 生成命势卡', opened && !!modal.ok && modal.open && modal.ariaHidden === 'false', JSON.stringify(modal).slice(0, 260));
  check('#shareModal keeps focus inside dialog', !!modal.ok && modal.focusInModal === true, modal.ok ? 'active=' + modal.activeId : '');
  check('#shareCanvas is 900×1200 with painted pixels', !!modal.ok && modal.w === 900 && modal.h === 1200 && modal.cssW > 0 && modal.nonEmpty > 1000, modal.ok ? `canvas=${modal.w}x${modal.h} cssW=${modal.cssW} painted=${modal.nonEmpty}/${modal.sampleN}` : JSON.stringify(modal));
  if (opened) await shot(page, '30-share-modal-1440.png').catch(() => {});

  await page.keyboard.press('Escape');
  await page.waitForTimeout(450);
  const closed = await page.evaluate(() => {
    const m = document.getElementById('shareModal');
    return { hidden: m.classList.contains('hidden'), ariaHidden: m.getAttribute('aria-hidden'), focusId: document.activeElement && document.activeElement.id, bgInert: ['siteHeader', 'main'].map(id => { const n = document.getElementById(id); return n ? n.hasAttribute('inert') : true; }) };
  });
  check('Esc closes #shareModal and restores focus to trigger', closed.hidden && closed.ariaHidden === 'true' && closed.focusId === 'shareCardBtn', JSON.stringify(closed));

  // 7) copy-share 有 toast 反馈
  await page.evaluate(() => { const b = document.getElementById('copyShareBtn'); if (b) b.scrollIntoView({ block: 'center' }); });
  await page.waitForTimeout(250);
  await page.evaluate(() => { const b = document.getElementById('copyShareBtn'); if (b) b.click(); });
  await page.waitForTimeout(600);
  const shareToast = await lastToast(page);
  check('copy-share gives toast feedback', /一句话分享已复制到剪贴板|复制失败/.test(shareToast), `toast="${shareToast}"`);

  check('no third-party requests in default (unconfigured) config', externalReqs.length === 0, externalReqs.slice(0, 5).join(' | ') || 'only same-origin requests');
  check('no console/page errors (compliance+share)', errors.length === 0, errors.slice(0, 6).join(' || '));
  await ctx.close();
}

await browser.close();
server.close();

const failed = results.filter(r => !r.ok);
log(`\n=== QA SUMMARY: ${results.length - failed.length}/${results.length} passed ===`);
if (failed.length) { log('FAILED:'); failed.forEach(f => log(' - ' + f.name + (f.extra ? ' — ' + f.extra : ''))); process.exitCode = 1; }
log('Screenshots: ' + OUT);

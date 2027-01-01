// 掌柜账本：把视频解锁收入记进流水，按比例分出「TOKEN 池 / 维护基金 / 风险准备 / 税费 / 成长」，
// 折算还能充值多少 tokens、能支撑 5 人运营组多少天。
// 用法：
//   node tools/treasury.mjs --add --plan month --price 19.9 --channel wechat --note "订单#123" [--code-tail ab12cd]
//   node tools/treasury.mjs --refund --plan month --price 19.9 --channel wechat --note "退款 订单#123"
//   node tools/treasury.mjs --founder-payout 50 --method wechat --note "2027-01 结给用户 1%"
//   node tools/treasury.mjs --refill --tokens 30 --cost 78.75 --note "充值 30M tokens"
//   node tools/treasury.mjs --expense --cost 60 --note "域名续费一年"
//   node tools/treasury.mjs --report [--month 2027-01] [--json]
// 账本位置：.workbuddy/ops/treasury/ledger.json（不随站点发布）
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, '.workbuddy', 'ops', 'treasury');
const LEDGER = path.join(DIR, 'ledger.json');

// 分账比例：founder 先按净额 1% 计提给用户（用户意愿「我仅希望得到收益的百分之1」）；
// 其余五项按扣掉 1% 之后「余下金额」的占比分，五项之和必须为 1。文档见 docs/TREASURY.md、docs/REVENUE-SHARE.md
const FOUNDER_RATE = 0.01;
const ALLOC = {
  tokenPool: 0.62,     // 充值模型 TOKEN
  maintenance: 0.13,   // 域名 / 备份 / 测试耗材 / 存证
  risk: 0.10,          // 退款、坏账、纠纷
  tax: 0.10,           // 税费与合规（如开票、代理记账）
  growth: 0.05         // 内容与推广（自制素材、抽奖、寄样）
};
const DEFAULT_FEE = { wechat: 0.006, alipay: 0.006, afdian: 0.06, xianyu: 0.01, douyin: 0.01, other: 0.03 };

function readPricing() {
  // 从 assets/js/video-pricing.js 读假设（vm 沙箱里给个 window 即可）
  try {
    const src = fs.readFileSync(path.join(ROOT, 'assets', 'js', 'video-pricing.js'), 'utf8');
    const sandbox = { window: {} };
    vm.runInNewContext(src, sandbox, { timeout: 1000 });
    const P = sandbox.window.MingshiPricing || {};
    const a = P.assumptions || {};
    const num = (k, d) => (a[k] && typeof a[k].value === 'number' ? a[k].value : d);
    const inP = num('tokenInputPerM', 1.5), outP = num('tokenOutputPerM', 6), outShare = num('outputShare', 0.25);
    const blended = inP * (1 - outShare) + outP * outShare;
    return {
      found: true,
      tokenPricePerM: Math.round(blended * 1000) / 1000,
      tokenMonthlyM: P.tokenPerRole ? P.tokenPerRole.reduce((s, r) => s + (Number(r.monthlyM) || 0), 0) : 30,
      monthlyCost: P.monthlyCost && typeof P.monthlyCost.total === 'number' ? P.monthlyCost.total : null,
      plans: Array.isArray(P.plans) ? P.plans : []
    };
  } catch (e) {
    return { found: false, tokenPricePerM: 2.625, tokenMonthlyM: 30, monthlyCost: null, plans: [] };
  }
}

function load() {
  if (!fs.existsSync(LEDGER)) return { version: 2, createdAt: new Date().toISOString(), entries: [] };
  try {
    const j = JSON.parse(fs.readFileSync(LEDGER, 'utf8'));
    if (!j || !Array.isArray(j.entries)) return { version: 2, createdAt: new Date().toISOString(), entries: [] };
    return j;
  } catch (e) { console.error('[treasury] 账本损坏，已停止（未覆盖）：' + LEDGER); process.exit(1); }
}
function save(l) {
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(LEDGER, JSON.stringify(l, null, 2), 'utf8');
}
function args(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) o[k] = true;
      else { o[k] = next; i++; }
    } else o._.push(a);
  }
  return o;
}
const money = (n) => (Math.round(n * 100) / 100).toFixed(2);
const r2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;
// 净额 → 分账：先提用户 1%（按笔取整到分），余下按 ALLOC 分；尾差入成长桶，保证 Σalloc === net
function splitNet(net) {
  const founder = r2(net * FOUNDER_RATE);
  const rest = r2(net - founder);
  const alloc = { founder };
  let sum = 0;
  for (const k of Object.keys(ALLOC)) { alloc[k] = r2(rest * ALLOC[k]); sum += alloc[k]; }
  alloc.growth = r2(alloc.growth + (rest - sum));
  return alloc;
}
function monthKey(ts) { const d = new Date(ts); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }

const o = args(process.argv.slice(2));
const pricing = readPricing();
const ledger = load();

function push(entry) {
  entry.id = 'e' + Date.now().toString(36) + crypto.randomBytes(2).toString('hex');
  entry.ts = entry.ts || new Date().toISOString();
  entry.month = monthKey(entry.ts);
  ledger.entries.push(entry);
  save(ledger);
  return entry;
}

/* ---------- 记账 ---------- */
if (o.add || o.refund || o.refill || o.expense || o['founder-payout']) {
  if (o.add || o.refund) {
    const sign = o.add ? 1 : -1;
    const price = Number(o.price);
    if (!isFinite(price) || price <= 0) { console.error('[treasury] --price 必须是正数（元）'); process.exit(1); }
    const plan = String(o.plan || 'single');
    const channel = String(o.channel || 'other');
    const feeRate = o.fee !== undefined ? Number(o.fee) : (DEFAULT_FEE[channel] !== undefined ? DEFAULT_FEE[channel] : DEFAULT_FEE.other);
    const gross = price * sign;
    const fee = Math.round(price * feeRate * 100) / 100 * sign;
    const net = Math.round((gross - fee) * 100) / 100;
    const alloc = splitNet(net);
    const e = push({
      type: o.add ? 'income' : 'refund', plan, price: gross, channel, feeRate, fee, net, alloc,
      note: String(o.note || ''), codeTail: o['code-tail'] ? String(o['code-tail']).slice(-8) : ''
    });
    console.log('[treasury] 已记 ' + (o.add ? '收入' : '退款') + '：' + e.plan + ' ¥' + money(price) + '（' + channel + '，通道费 ¥' + money(fee) + '，净额 ¥' + money(net) + '）');
    console.log('           分账：用户 1% ¥' + money(alloc.founder) + ' · TOKEN 池 ¥' + money(alloc.tokenPool) + ' · 维护 ¥' + money(alloc.maintenance) + ' · 风险 ¥' + money(alloc.risk) + ' · 税费 ¥' + money(alloc.tax) + ' · 成长 ¥' + money(alloc.growth));
  } else if (o['founder-payout']) {
    const amount = Number(o['founder-payout']);
    if (!isFinite(amount) || amount <= 0) { console.error('[treasury] --founder-payout 需要正的金额（元）'); process.exit(1); }
    const s0 = summarize(null);
    if (amount > s0.founderBalance + 1e-9) {
      console.error('[treasury] 待结用户 1% 仅 ¥' + money(s0.founderBalance) + '，不能结 ¥' + money(amount));
      process.exit(1);
    }
    const e = push({ type: 'founder-payout', amount: r2(amount), method: String(o.method || 'other'), note: String(o.note || '') });
    console.log('[treasury] 已结用户 1%：¥' + money(e.amount) + '（' + e.method + '）　待结余额 ¥' + money(summarize(null).founderBalance));
  } else if (o.refill) {
    const tokens = Number(o.tokens), cost = Number(o.cost);
    if (!isFinite(tokens) || tokens <= 0 || !isFinite(cost) || cost < 0) { console.error('[treasury] --refill 需要 --tokens（百万 tokens）与 --cost（元）'); process.exit(1); }
    const e = push({ type: 'refill', tokensM: tokens, cost, note: String(o.note || '') });
    console.log('[treasury] 已记充值：' + tokens + 'M tokens，花费 ¥' + money(cost) + '（单价 ¥' + money(cost / tokens) + '/M）');
  } else if (o.expense) {
    const cost = Number(o.cost);
    if (!isFinite(cost) || cost <= 0) { console.error('[treasury] --expense 需要 --cost（元）'); process.exit(1); }
    push({ type: 'expense', cost, note: String(o.note || '') });
    console.log('[treasury] 已记支出：¥' + money(cost) + '（' + String(o.note || '') + '）');
  }
}

/* ---------- 报表 ---------- */
function summarize(month) {
  const list = ledger.entries.filter(e => !month || e.month === month);
  const s = {
    month: month || 'ALL', count: list.length,
    income: 0, refund: 0, fee: 0, net: 0,
    alloc: { founder: 0, tokenPool: 0, maintenance: 0, risk: 0, tax: 0, growth: 0 },
    founderPaid: 0,
    refillCost: 0, refillTokensM: 0, expense: 0,
    byPlan: {}, byChannel: {}
  };
  for (const e of list) {
    if (e.type === 'income' || e.type === 'refund') {
      s.income += e.price; s.refund += (e.type === 'refund' ? Math.abs(e.price) : 0); s.fee += e.fee; s.net += e.net;
      for (const k of Object.keys(s.alloc)) s.alloc[k] += (e.alloc && e.alloc[k]) || 0;
      s.byPlan[e.plan] = (s.byPlan[e.plan] || 0) + e.price;
      s.byChannel[e.channel] = (s.byChannel[e.channel] || 0) + e.price;
    } else if (e.type === 'refill') { s.refillCost += e.cost; s.refillTokensM += e.tokensM; }
    else if (e.type === 'expense') { s.expense += e.cost; }
    else if (e.type === 'founder-payout') { s.founderPaid += e.amount; }
  }
  s.alloc.founder = r2(s.alloc.founder);
  s.founderPaid = r2(s.founderPaid);
  s.founderAccrued = s.alloc.founder;                                   // 用户 1% 累计应计
  s.founderBalance = Math.max(0, r2(s.founderAccrued - s.founderPaid)); // 待结
  s.tokenPoolBalance = s.alloc.tokenPool - s.refillCost;             // 未用于充值的 TOKEN 池余额（元）
  s.tokenPricePerM = pricing.tokenPricePerM;
  s.tokensAffordableM = s.tokenPoolBalance > 0 ? s.tokenPoolBalance / pricing.tokenPricePerM : 0;  // 还能买多少 M tokens
  s.maintBalance = s.alloc.maintenance - s.expense + s.alloc.growth * 0; // 维护基金余额（元）
  s.riskBalance = s.alloc.risk;
  s.monthlyTokenM = pricing.tokenMonthlyM;
  s.coveredDays = pricing.tokenMonthlyM > 0 && s.tokensAffordableM > 0 ? (s.tokensAffordableM / pricing.tokenMonthlyM) * 30 : 0;
  return s;
}

if (o.report || (!o.add && !o.refund && !o.refill && !o.expense && !o['founder-payout'])) {
  const month = typeof o.month === 'string' ? o.month : null;
  const s = summarize(month);
  if (o.json) { console.log(JSON.stringify(s, null, 2)); process.exit(0); }
  console.log('==== 掌柜账本 · ' + (month || '全部时间') + ' ====');
  console.log('笔数：' + s.count + '　收入：¥' + money(s.income) + '（含退款 ¥' + money(s.refund) + '）　通道费：¥' + money(s.fee) + '　净额：¥' + money(s.net));
  console.log('分账：用户 1% ¥' + money(s.alloc.founder) + ' · TOKEN 池 ¥' + money(s.alloc.tokenPool) + ' · 维护 ¥' + money(s.alloc.maintenance) + ' · 风险 ¥' + money(s.alloc.risk) + ' · 税费 ¥' + money(s.alloc.tax) + ' · 成长 ¥' + money(s.alloc.growth));
  console.log('用户 1%：累计应计 ¥' + money(s.founderAccrued) + ' · 已结 ¥' + money(s.founderPaid) + ' · 待结 ¥' + money(s.founderBalance) + '（≥¥50 或每季度末后 15 日内结算；见 docs/REVENUE-SHARE.md）');
  console.log('TOKEN：池余额 ¥' + money(s.tokenPoolBalance) + '　已充值 ' + s.refillTokensM + 'M（¥' + money(s.refillCost) + '）　可再购 ' + s.tokensAffordableM.toFixed(2) + 'M tokens（按 ¥' + s.tokenPricePerM + '/M 假设）');
  console.log('维护基金余额：¥' + money(s.maintBalance) + '　风险准备：¥' + money(s.riskBalance));
  console.log('可支撑 5 人运营组：' + s.coveredDays.toFixed(1) + ' 天（月耗约 ' + s.monthlyTokenM + 'M tokens）');
  if (pricing.monthlyCost) console.log('对照月成本：¥' + money(pricing.monthlyCost) + '（来自 video-pricing.js）　本月净额覆盖：' + (pricing.monthlyCost > 0 ? (s.net / pricing.monthlyCost * 100).toFixed(0) : '0') + '%');
  if (!pricing.found) console.log('提示：未读到 assets/js/video-pricing.js，使用兜底假设（¥' + pricing.tokenPricePerM + '/M）。');
  if (Object.keys(s.byPlan).length) console.log('按套餐：' + Object.keys(s.byPlan).map(k => k + ' ¥' + money(s.byPlan[k])).join('　'));
  if (Object.keys(s.byChannel).length) console.log('按通道：' + Object.keys(s.byChannel).map(k => k + ' ¥' + money(s.byChannel[k])).join('　'));
  console.log('账本：' + path.relative(ROOT, LEDGER) + '（不随站点发布；备份见 docs/TREASURY.md）');
}

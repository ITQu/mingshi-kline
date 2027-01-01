/*! 命势 K-LINE · MingshiPricing 视频定价（ES5 只读；token 数为假设值） */
(function (global) {
  'use strict';
  var VERSION = 1;
  function R(n) { return Math.round(n * 100) / 100; }

  /* 假设（每项带 label 与 editable:true） */
  var assumptions = {
    tokenInputPerM: { value: 1.5, label: '输入 token 单价（¥/百万）', editable: true, note: '假设值' },
    tokenOutputPerM: { value: 6.0, label: '输出 token 单价（¥/百万）', editable: true },
    outputShare: { value: 0.25, label: '输出 token 占比（0–1）', editable: true },
    channelFeeRate: { value: 0.03, label: '支付通道费率（2%–6% 取中值）', editable: true },
    refundRate: { value: 0.02, label: '退款与坏账准备（占营收）', editable: true },
    taxRate: { value: 0, label: '税费准备金（占营收，默认 0）', editable: true },
    domainPerYear: { value: 60, label: '域名续费（¥/年）', editable: true },
    hostingPerMonth: { value: 0, label: '托管（¥/月，Cloudflare / GitHub Pages）', editable: true },
    backupMiscPerMonth: { value: 6, label: '备份与杂项（¥/月）', editable: true },
    baseSales: { value: { single: 8, month: 5, year: 0.5, lifetime: 0.1 }, label: '基准月销量（假设）', editable: true }
  };
  function val(k) { return assumptions[k].value; }

  /* 综合单价 = 输入×(1-输出占比) + 输出×输出占比 = 2.625 */
  var blended = val('tokenInputPerM') * (1 - val('outputShare')) + val('tokenOutputPerM') * val('outputShare');

  /* 5 个运营角色月度 token（假设值）：[id, 名, 职责, 月运行次数, 单次百万 tokens, 推导] */
  var roleDefs = [
    ['shoujuan', '守卷', '内容/日历', 35, 0.20, '日巡30×0.13+周更4×0.45+月报1.3=7.0M'],
    ['yinchao', '引潮', '流量/SEO/广告', 6, 1.00, '月检3.0+周报4×0.5+外联1.0=6.0M'],
    ['panshi', '磐石', '监控/回归/发布', 7, 1.10, '周回归4×1.2+发布2×1.0+月检0.9=7.7M'],
    ['zhanggui', '掌柜', '商务/支付/对账', 10, 0.37, '对账8×0.3+月结0.8+对客0.5=3.7M'],
    ['huisheng', '回声', '社区/反馈/客服', 35, 0.10, '日巡30×0.06+周汇4×0.3+月报0.5=3.5M']
  ];
  var i, totalTokensM = 0, tokenPerRole = [];
  for (i = 0; i < roleDefs.length; i++) {
    var d = roleDefs[i];
    var m = R(d[3] * d[4]);
    totalTokensM += m;
    tokenPerRole.push({ id: d[0], name: d[1], duty: d[2], runsPerMonth: d[3], tokensPerRunM: d[4], monthlyM: m, editable: true, basis: d[5] });
  }
  totalTokensM = R(totalTokensM);

  /* 四档定价（与 video-pay.js 兜底一致）：[id, 名, 价, 天数, 单位, 心理锚点, 说明] */
  var planDefs = [
    ['single', '单条', 3.9, 7, '条', '≈ 一瓶水', '1 条完整无水印视频（30 秒 1080×1920），7 天内可重导'],
    ['month', '月卡', 19.9, 30, '月', '≈ 两杯奶茶', '30 天不限条数，全部配乐与主题'],
    ['year', '年卡', 128, 365, '年', '≈ 月卡 × 6.4', '365 天不限条数，优先体验新模板'],
    ['lifetime', '终身', 299, 36500, '永久', '≈ 年卡 × 2.3', '一次买断，含后续全部模板与篇目（长期有效）']
  ];
  var plans = [];
  for (i = 0; i < planDefs.length; i++) {
    d = planDefs[i];
    plans.push({ id: d[0], name: d[1], price: d[2], days: d[3], unit: d[4], anchor: d[5], desc: d[6] });
  }

  /* 月度成本 */
  var tokenCost = R(totalTokensM * blended);
  var domainCost = R(val('domainPerYear') / 12);
  var hostingCost = R(val('hostingPerMonth'));
  var backupMisc = R(val('backupMiscPerMonth'));
  var bs = val('baseSales'), baseRevenue = 0;
  for (i = 0; i < plans.length; i++) { baseRevenue += (bs[plans[i].id] || 0) * plans[i].price; }
  baseRevenue = R(baseRevenue);
  var feeRate = val('channelFeeRate'), refRate = val('refundRate'), taxRate = val('taxRate');

  var items = [
    { key: 'token', label: '模型 token（合计 ' + totalTokensM + 'M/月）', value: tokenCost, note: '综合 ' + (R(blended * 1000) / 1000) + ' 元/百万' },
    { key: 'domain', label: '域名（' + val('domainPerYear') + ' 元/年÷12）', value: domainCost },
    { key: 'hosting', label: '托管（Pages 免费档）', value: hostingCost, note: '视频在用户设备生成' },
    { key: 'backupMisc', label: '备份与杂项（存证/耗材/杂项）', value: backupMisc },
    { key: 'channelFee', label: '支付通道费（营收×' + (feeRate * 100).toFixed(0) + '%）', value: R(baseRevenue * feeRate) },
    { key: 'refund', label: '退款与坏账（营收×' + (refRate * 100).toFixed(0) + '%）', value: R(baseRevenue * refRate) },
    { key: 'tax', label: '税费（营收×' + (taxRate * 100).toFixed(0) + '%）', value: R(baseRevenue * taxRate) }
  ];
  var monthlyTotal = 0;
  for (i = 0; i < items.length; i++) { monthlyTotal += items[i].value; }
  monthlyTotal = R(monthlyTotal);
  var perDay = R(monthlyTotal / 30);

  var monthlyCost = {
    items: items, total: monthlyTotal, perDay: perDay, annual: R(monthlyTotal * 12),
    note: '边际成本≈0：视频在用户设备生成，收入几乎全用于运营 token 与维护。'
  };

  /* 只读函数与回本 */
  function net(price, channelRate) {
    var rate = (channelRate === null || channelRate === undefined) ? feeRate : channelRate;
    return R(Number(price) * (1 - rate));
  }
  function units(amount, unitNet) { return unitNet > 0 ? Math.ceil(R(amount) / unitNet) : null; }
  function daysBy(unitNet) { return perDay > 0 ? R(unitNet / perDay) : null; }
  function breakEvenAt(price) {
    var n = net(price);
    return { price: Number(price), net: n, unitsNeeded: units(monthlyTotal, n) };
  }
  function format(price) { return '¥' + Number(price).toFixed(2); }

  var pNet = {};
  for (i = 0; i < plans.length; i++) { pNet[plans[i].id] = net(plans[i].price); }

  var breakEven = {
    monthlyCost: monthlyTotal,
    perSingleNet: pNet.single, perMonthNet: pNet.month, perYearNet: pNet.year, perLifetimeNet: pNet.lifetime,
    singlesNeeded: units(monthlyTotal, pNet.single),
    monthsNeeded: units(monthlyTotal, pNet.month),
    yearsNeeded: units(monthlyTotal, pNet.year),
    lifetimesNeeded: units(monthlyTotal, pNet.lifetime),
    daysCovered: { single: daysBy(pNet.single), month: daysBy(pNet.month), year: daysBy(pNet.year), lifetime: daysBy(pNet.lifetime) },
    note: '净额=售价×(1−通道费率)。约 ' + units(monthlyTotal, pNet.month) + ' 位月卡覆盖一个月成本；1 位月卡≈' + daysBy(pNet.month) + ' 天。'
  };

  /* 敏感性 */
  function scen(id, name, mult, saleMult, note) {
    var rev = R(baseRevenue * saleMult);
    var t = R(tokenCost * mult);
    var total = R(t + domainCost + hostingCost + backupMisc + R(rev * feeRate) + R(rev * refRate) + R(rev * taxRate));
    return {
      id: id, name: name, tokenMultiplier: mult, salesMultiplier: saleMult,
      tokenCost: t, monthlyCost: total, revenue: rev,
      singlesNeeded: units(total, pNet.single), monthsNeeded: units(total, pNet.month),
      surplus: R(rev - total), breaksEven: rev >= total, note: note
    };
  }
  var half = scen('volumeHalved', '销量腰斩（基准销量×50%）', 1, 0.5, '');
  half.note = '营收 ' + half.revenue + ' ≥ 月成本 ' + half.monthlyCost + '，仍打平，盈余 ' + half.surplus + ' 元/月。';
  var sensitivity = {
    scenarios: [
      scen('tokenFree', 'token 0 元（免费额度/自托管）', 0, 1, '成本只剩域名、杂项与通道费。'),
      scen('base', '基准（token 按假设单价）', 1, 1, '基准销量下盈余=营收−成本。'),
      scen('tokenTriple', 'token 涨 3 倍', 3, 1, '需提价约 10% 或销量翻倍。')
    ],
    volumeHalved: half
  };

  global.MingshiPricing = {
    version: VERSION, currency: 'CNY', updated: '2027-01-01',
    assumptions: assumptions,
    derived: { blendedTokenPricePerM: R(blended * 1000) / 1000, totalTokensM: totalTokensM, baseRevenue: baseRevenue },
    tokenPerRole: tokenPerRole,
    monthlyCost: monthlyCost,
    plans: plans,
    breakEven: breakEven,
    sensitivity: sensitivity,
    net: net, breakEvenAt: breakEvenAt, format: format
  };
})(typeof window !== 'undefined' ? window : this);

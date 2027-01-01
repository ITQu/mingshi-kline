/* ==========================================================================
   命势 K-LINE · 推演引擎
   传统四柱八字（lunar-javascript 排盘） × 简化量化映射模型
   所有推演均在浏览器本地完成，仅作文化娱乐与自我反思。
   ========================================================================== */
(function (root) {
  'use strict';

  var STEMS = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
  var BRANCHES = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
  var ELEMENTS = ['木', '火', '土', '金', '水'];

  var STEM_ELEMENT = {
    '甲': '木', '乙': '木', '丙': '火', '丁': '火', '戊': '土', '己': '土',
    '庚': '金', '辛': '金', '壬': '水', '癸': '水'
  };
  var STEM_YINYANG = {
    '甲': 1, '乙': -1, '丙': 1, '丁': -1, '戊': 1, '己': -1,
    '庚': 1, '辛': -1, '壬': 1, '癸': -1
  };
  var BRANCH_ELEMENT = {
    '子': '水', '丑': '土', '寅': '木', '卯': '木', '辰': '土', '巳': '火',
    '午': '火', '未': '土', '申': '金', '酉': '金', '戌': '土', '亥': '水'
  };
  var BRANCH_HIDDEN = {
    '子': ['癸'], '丑': ['己', '癸', '辛'], '寅': ['甲', '丙', '戊'], '卯': ['乙'],
    '辰': ['戊', '乙', '癸'], '巳': ['丙', '戊', '庚'], '午': ['丁', '己'],
    '未': ['己', '丁', '乙'], '申': ['庚', '壬', '戊'], '酉': ['辛'],
    '戌': ['戊', '辛', '丁'], '亥': ['壬', '甲']
  };
  var REL = {
    '木': { resource: '水', self: '木', output: '火', wealth: '土', officer: '金' },
    '火': { resource: '木', self: '火', output: '土', wealth: '金', officer: '水' },
    '土': { resource: '火', self: '土', output: '金', wealth: '水', officer: '木' },
    '金': { resource: '土', self: '金', output: '水', wealth: '木', officer: '火' },
    '水': { resource: '金', self: '水', output: '木', wealth: '火', officer: '土' }
  };
  var BRANCH_CLASH = [
    ['子', '午'], ['丑', '未'], ['寅', '申'], ['卯', '酉'], ['辰', '戌'], ['巳', '亥']
  ];
  var BRANCH_COMBINE = [
    ['子', '丑'], ['寅', '亥'], ['卯', '戌'], ['辰', '酉'], ['巳', '申'], ['午', '未']
  ];

  var STRENGTH_TEXT = { weak: '身弱', strong: '身强', balanced: '中和' };
  var STRENGTH_LONG = {
    weak: '日主偏弱，像一株先扎根再抽枝的植物：把根扎在能滋养你的地方，再谈发力。',
    strong: '日主偏旺，能量充沛：需要出口、作品与结果来承接。',
    balanced: '日主中和，五行流通：不靠单点爆发，靠节奏与复利。'
  };
  var ELEMENT_TRAIT = {
    '木': '生长、学习与开创',
    '火': '表达、热度与影响力',
    '土': '承载、信用与落地',
    '金': '规则、判断与边界',
    '水': '流动、智慧与连接'
  };
  var GOD_THEME = {
    '比劫': '同辈、合作与竞争',
    '食伤': '表达、创造与破局',
    '财星': '资源、结果与现实回报',
    '官杀': '责任、位置与外在压力',
    '印星': '学习、贵人与内在积累'
  };
  var GOD_CATEGORY = {
    '比肩': '比劫', '劫财': '比劫', '食神': '食伤', '伤官': '食伤',
    '偏财': '财星', '正财': '财星', '七杀': '官杀', '正官': '官杀',
    '偏印': '印星', '正印': '印星', '日主': '日主'
  };
  var DOMAIN_KEYS = ['career', 'wealth', 'relationship', 'wellbeing'];
  var DOMAIN_INFO = {
    career: { label: '事业', en: 'CAREER', max: 100 },
    wealth: { label: '财富', en: 'WEALTH', max: 100 },
    relationship: { label: '关系', en: 'RELATION', max: 100 },
    wellbeing: { label: '身心', en: 'WELLBEING', max: 100 }
  };
  var TAG_LABELS = {
    career: '事业', wealth: '财富', relationship: '关系', wellbeing: '身心',
    study: '学业', mobility: '迁徙'
  };
  var TAG_DOMAIN_WEIGHTS = {
    career: { career: 1.0 },
    wealth: { wealth: 1.0, career: 0.18 },
    relationship: { relationship: 1.0, wellbeing: 0.15 },
    wellbeing: { wellbeing: 1.0 },
    study: { career: 0.72, wellbeing: 0.22 },
    mobility: { career: 0.5, relationship: 0.32, wellbeing: 0.2 }
  };

  /* ------------------------------ 文案词典 ------------------------------ */
  var TEXT_DICT = {
    career: ['工作', '转行', '跳槽', '升职', '晋升', '升迁', '创业', '公司', '事业', '项目', '被裁', '裁员', '失业', '离职', '辞职', '入职', '转岗', '调动', '编制', '体制内', '老板', '合伙', '副业', '开店', '融资', '团队', '同事', '客户', '业务', '成交', '签约', '提拔', '换赛道', '换行业', '换了个行业', '新行业', '被优化', '找工作', '面试', '大厂', '新技能', '新方向', 'offer', 'Offer', '退休', '下岗', '内退', '管理岗', '技术岗', '职称', '带团队', '改制', '单位改制', '退休返聘'],
    wealth: ['赚', '收入', '加薪', '涨薪', '薪资', '工资', '年薪', '年终奖', '奖金', '分红', '提成', '投资', '股票', '基金', '买房', '房产', '房贷', '负债', '欠款', '还清', '破产', '生意', '现金流', '存款', '退休金', '破财', '中奖', '亏', '亏钱', '亏损', '亏了', '亏光', '亏本'],
    relationship: ['结婚', '婚礼', '恋爱', '分手', '离婚', '对象', '伴侣', '遇见对的人', '遇到对的人', '遇见他', '遇见她', '遇到他', '遇到她', '孩子', '生子', '怀孕', '家庭', '父母', '亲人', '离世', '葬礼', '异地恋', '朋友', '背叛', '和好', '感情', '暗恋', '复合', '相亲', '失恋', '订婚'],
    wellbeing: ['生病', '住院', '手术', '康复', '抑郁', '焦虑', '失眠', '身体', '受伤', '车祸', '体检', '心理', '疗愈', '恢复', '崩溃', '疲惫', '很累', '筋疲力尽', '休养', '健身', '减重'],
    study: ['考研', '读博', '留学', '保研', '录取', '考试', '证书', '学习', '进修', '转专业', '论文', '毕业', '读研', '申博', '上岸', '高考', '中考'],
    mobility: ['搬家', '搬迁', '移民', '出国', '换城市', '换个城市', '北漂', '沪漂', '深漂', '广漂', '杭漂', '回到老家', '回老家', '离开', '来到新城市', '来到新环境', '来到这边', '搬到', '定居', '换地方']
  };
  var POSITIVE_WORDS = ['顺利', '很好', '惊喜', '起飞', '突破', '丰收', '幸福', '贵人', '超出预期', '重生', '逆袭', '圆梦', '幸运', '感恩', '值得', '开心', '自由', '上升', '翻倍', '遇到对的人', '如愿'];
  var NEGATIVE_WORDS = ['很累', '疲惫', '崩溃', '突然', '失去', '低谷', '焦虑', '抑郁', '煎熬', '打击', '重创', '迷茫', '痛苦', '艰难', '撑不住', '失望', '压力很大', '内耗', '不顺', '坎坷', '孤独'];
  // 情绪支持信号：命中时先给支持提示，身心维不做负向扣减（不把痛苦归因为命局或“你自己透支”）
  var SUPPORT_WORDS = ['抑郁', '绝望', '不想活', '活不下去', '轻生', '自杀', '自伤', '崩溃', '撑不住', '住院', '精神科', '心理医生', '安眠药'];

  /* ------------------------------ 工具函数 ------------------------------ */
  function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
  function round(v, digits) { var p = Math.pow(10, digits == null ? 2 : digits); return Math.round(v * p) / p; }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function hashStr(str) {
    var h = 2166136261 >>> 0;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function randn(rng) {
    return (rng() + rng() + rng() + rng() - 2) / 0.577; // approx N(0,1), bounded
  }
  function gzOfYear(year) {
    var s = ((year - 4) % 10 + 10) % 10;
    var b = ((year - 4) % 12 + 12) % 12;
    return STEMS[s] + BRANCHES[b];
  }
  function isClash(a, b) {
    return BRANCH_CLASH.some(function (p) { return (p[0] === a && p[1] === b) || (p[0] === b && p[1] === a); });
  }
  function isCombine(a, b) {
    return BRANCH_COMBINE.some(function (p) { return (p[0] === a && p[1] === b) || (p[0] === b && p[1] === a); });
  }
  // 天干相克（五行相克，不问阴阳）：a 克 b 或 b 克 a 皆算“克”；用于“天克地冲”
  // 注意不能用干序差 5：地支相冲的两柱必同阴阳，干序差为偶数；差 5 的五组恰是天干五合
  function isStemKe(a, b) {
    var ea = STEM_ELEMENT[a], eb = STEM_ELEMENT[b];
    if (!ea || !eb || ea === eb) return false;
    return REL[ea].wealth === eb || REL[eb].wealth === ea;
  }
  function relationKey(a, b) {
    var r = REL[a];
    for (var k in r) { if (r[k] === b) return k; }
    return 'self';
  }
  function tenGod(dayGan, otherGan) {
    var me = STEM_ELEMENT[dayGan], other = STEM_ELEMENT[otherGan];
    var same = STEM_YINYANG[dayGan] === STEM_YINYANG[otherGan];
    var key = relationKey(me, other);
    if (key === 'self') return same ? '比肩' : '劫财';
    if (key === 'resource') return same ? '偏印' : '正印';
    if (key === 'output') return same ? '食神' : '伤官';
    if (key === 'wealth') return same ? '偏财' : '正财';
    return same ? '七杀' : '正官';
  }
  function gzScore(gz, dayGan, fav) {
    if (!gz) return { val: 0, gan: 0, zhi: 0 };
    var g = gz[0], z = gz[1];
    var gv = fav[STEM_ELEMENT[g]];
    var hidden = BRANCH_HIDDEN[z];
    var bw = [0.66, 0.24, 0.10];
    var bv = 0;
    for (var i = 0; i < hidden.length; i++) { bv += fav[STEM_ELEMENT[hidden[i]]] * bw[i]; }
    return { val: gv * 0.42 + bv * 0.58, gan: gv, zhi: bv };
  }
  function elementTraitText(el) { return el + '（' + ELEMENT_TRAIT[el] + '）'; }

  /* ------------------------------ 文本分析 ------------------------------ */
  function analyzeText(text) {
    var t = String(text || '').trim();
    // “幸亏 / 多亏 / 吃亏 / 亏得”不是财务亏损，匹配词典前先遮掉，避免“亏”误判成财富主题
    var tMask = t.replace(/幸亏|多亏|吃亏|亏得/g, '＿');
    var tags = [];
    var counts = {};
    for (var tag in TEXT_DICT) {
      var words = TEXT_DICT[tag].slice().sort(function (a, b) { return b.length - a.length; });
      var work = tMask;
      var hits = 0;
      for (var i = 0; i < words.length; i++) {
        var w = words[i];
        if (work.indexOf(w) === -1) continue;
        var parts = work.split(w);
        hits += parts.length - 1;
        // 命中的片段用占位符覆盖，避免同一短语被更短的词重复计数（如“被裁员”只计 1 次）
        work = parts.join('＿');
      }
      if (hits) { tags.push(tag); counts[tag] = hits; }
    }
    var posHits = 0, negHits = 0;
    POSITIVE_WORDS.forEach(function (w) { if (t.indexOf(w) !== -1) posHits++; });
    NEGATIVE_WORDS.forEach(function (w) { if (t.indexOf(w) !== -1) negHits++; });
    var nuance = clamp((posHits - negHits) * 0.1, -0.24, 0.24);
    var support = SUPPORT_WORDS.some(function (w) { return t.indexOf(w) !== -1; });
    return { tags: tags, counts: counts, posHits: posHits, negHits: negHits, nuance: round(nuance, 3), length: t.length, support: support };
  }

  /* ------------------------------ 命盘构建 ------------------------------ */
  function buildBazi(profile) {
    var parts = String(profile.birthDate).split('-').map(Number);
    var timeParts = String(profile.time || '12:00').split(':').map(Number);
    var y = parts[0], m = parts[1], d = parts[2], hh = timeParts[0], mm = timeParts[1];
    var solar = root.Solar.fromYmdHms(y, m, d, hh, mm, 0);
    var lunar = solar.getLunar();
    var ec = lunar.getEightChar();
    // 晚子时（23:00–23:59）按次日排日柱，保证日柱与时柱符合五鼠遁；与多数排盘软件的“晚子时算次日”一致
    try { if (ec && typeof ec.setSect === 'function') ec.setSect(1); } catch (e) { /* 旧版历法库无此方法时保持默认 */ }
    var lateZi = hh === 23;
    var gz = { year: ec.getYear(), month: ec.getMonth(), day: ec.getDay(), time: ec.getTime() };
    var dayGan = ec.getDayGan();
    var dayEl = STEM_ELEMENT[dayGan];

    var pillars = {};
    ['year', 'month', 'day', 'time'].forEach(function (k) {
      var cap = k.charAt(0).toUpperCase() + k.slice(1);
      var g = gz[k][0], z = gz[k][1];
      pillars[k] = {
        gan: g, zhi: z,
        ganEl: STEM_ELEMENT[g], zhiEl: BRANCH_ELEMENT[z],
        ganGod: k === 'day' ? '日主' : tenGod(dayGan, g),
        zhiGods: (BRANCH_HIDDEN[z] || []).map(function (x) { return tenGod(dayGan, x); }),
        hidden: (BRANCH_HIDDEN[z] || []).slice(),
        naYin: ec['get' + cap + 'NaYin']()
      };
    });

    var counts = { '木': 0, '火': 0, '土': 0, '金': 0, '水': 0 };
    function addGan(g, w) { counts[STEM_ELEMENT[g]] += w; }
    function addZhi(z, mult) {
      var hidden = BRANCH_HIDDEN[z];
      var weights = [0.70, 0.25, 0.15];
      for (var i = 0; i < hidden.length; i++) counts[STEM_ELEMENT[hidden[i]]] += weights[i] * mult;
    }
    addGan(gz.year[0], 1.0); addGan(gz.month[0], 1.0); addGan(gz.time[0], 1.0);
    addZhi(gz.year[1], 1.0); addZhi(gz.month[1], 1.6); addZhi(gz.day[1], 1.15); addZhi(gz.time[1], 1.0);

    var total = 0;
    ELEMENTS.forEach(function (el) { total += counts[el]; });
    var rel = REL[dayEl];
    var support = counts[dayEl] + counts[rel.resource];
    var ratio = support / (total || 1);
    // 阈值以“仅比劫+印入生扶”的分布基线（中位≈0.40）等宽平移：0.47/0.33 使身弱≈身强、中和不增
    // 仍是本站简化判断，非子平旺衰定论
    var strength = ratio >= 0.47 ? 'strong' : ratio <= 0.33 ? 'weak' : 'balanced';

    var fav = {};
    if (strength === 'weak') {
      fav[rel.resource] = 1.0; fav[dayEl] = 0.8; fav[rel.output] = -0.15; fav[rel.wealth] = -0.55; fav[rel.officer] = -0.85;
    } else if (strength === 'strong') {
      fav[rel.officer] = 0.8; fav[rel.wealth] = 1.0; fav[rel.output] = 0.85; fav[rel.resource] = -0.85; fav[dayEl] = -0.9;
    } else {
      var avg = total / 5;
      ELEMENTS.forEach(function (el) {
        fav[el] = clamp((avg - counts[el]) / (avg || 1) * 0.85, -0.65, 0.65);
      });
    }
    var winter = ['亥', '子', '丑'].indexOf(gz.month[1]) !== -1;
    var summer = ['巳', '午', '未'].indexOf(gz.month[1]) !== -1;
    if (winter) { fav['火'] += 0.18; fav['水'] -= 0.08; }
    if (summer) { fav['水'] += 0.18; fav['火'] -= 0.08; }
    ELEMENTS.forEach(function (el) { fav[el] = clamp(round(fav[el], 3), -1, 1); });

    var sorted = ELEMENTS.slice().sort(function (a, b) { return fav[b] - fav[a]; });
    // 调候五行（冬火 / 夏水）即便偏弱也不列为偏忌，避免“调候喜用又被写成忌神”
    var warmEl = winter ? '火' : (summer ? '水' : null);
    var xi = sorted.filter(function (el) { return fav[el] >= 0.2; });
    if (xi.length < 2) {
      // 软兜底门槛 0.08：优势不显著的（fav<0.08）不硬凑成两个，只取一个并置 xiWeak
      var xiSoft = sorted.filter(function (el) { return fav[el] >= 0.08; });
      if (xiSoft.length >= 2) xi = xiSoft.slice(0, 2);
      else if (xiSoft.length === 1) xi = xiSoft.slice(0, 1);
      else xi = sorted.slice(0, 1);
    }
    // 偏忌只收喜忌分为负的五行；不足两个不拿正分五行凑数，一个都没有时才回退到分最低者
    var ji = sorted.slice().reverse().filter(function (el) { return fav[el] < 0 && el !== warmEl; });
    if (!ji.length) {
      // 兜底也不把调候五行（冬火/夏水）写成偏忌
      var jiPool = sorted.slice().reverse().filter(function (el) { return el !== warmEl; });
      ji = [jiPool.length ? jiPool[0] : sorted[sorted.length - 1]];
    }
    // 兜底标记：偏喜优势不显著（fav<0.08，只出现在中和盘兜底）；偏忌含凑数或整体偏弱
    var xiWeak = !!(xi.length && fav[xi[0]] < 0.08);
    var jiWeak = !!(ji.length && (ji.length < 2 || fav[ji[0]] > -0.2));

    var genderInt = profile.gender === 'female' ? 0 : 1;
    var yun;
    try { yun = ec.getYun(genderInt); } catch (e) { yun = ec.getYun(genderInt, 1); }
    var daYunRaw = yun.getDaYun();
    var daYunList = daYunRaw.map(function (d) {
      return {
        index: d.getIndex(), gz: d.getGanZhi() || '',
        startYear: d.getStartYear(), endYear: d.getEndYear(),
        startAge: d.getStartAge(), endAge: d.getEndAge()
      };
    });
    // 极长寿（虚岁 99+）时，历法库默认只给 10 步大运；按原顺逆方向补足到 105 岁。
    (function extendDaYun() {
      var items = daYunList.filter(function (d) { return !!d.gz; });
      if (items.length < 2) return;
      var a = items[items.length - 1], b = items[items.length - 2];
      var sStep = ((STEMS.indexOf(a.gz[0]) - STEMS.indexOf(b.gz[0]) + 10) % 10) === 1 ? 1 : -1;
      var bStep = ((BRANCHES.indexOf(a.gz[1]) - BRANCHES.indexOf(b.gz[1]) + 12) % 12) === 1 ? 1 : -1;
      var throughYear = Number(String(profile.birthDate).slice(0, 4)) + 105;
      var guard = 0;
      while (a.endYear < throughYear && guard < 6) {
        var ns = ((STEMS.indexOf(a.gz[0]) + sStep) + 10) % 10;
        var nb = ((BRANCHES.indexOf(a.gz[1]) + bStep) + 12) % 12;
        var nx = {
          index: a.index + 1, gz: STEMS[ns] + BRANCHES[nb],
          startYear: a.endYear + 1, endYear: a.endYear + 10,
          startAge: a.endAge + 1, endAge: a.endAge + 10
        };
        daYunList.push(nx);
        a = nx; guard++;
      }
    })();
    var startSolar = yun.getStartSolar();
    var qiyun = {
      years: yun.getStartYear(), months: yun.getStartMonth(), days: yun.getStartDay(), hours: yun.getStartHour(),
      date: startSolar.toYmd(),
      firstGz: daYunList[1] ? daYunList[1].gz : ''
    };

    return {
      gz: gz, pillars: pillars, dayGan: dayGan, dayEl: dayEl, rel: rel,
      counts: counts, total: total, supportRatio: round(ratio, 3),
      strength: strength, strengthText: STRENGTH_TEXT[strength], strengthLong: STRENGTH_LONG[strength],
      fav: fav, xi: xi, ji: ji, xiWeak: xiWeak, jiWeak: jiWeak, daYunList: daYunList, qiyun: qiyun, lateZi: lateZi,
      solarText: y + '年' + m + '月' + d + '日 ' + pad2(hh) + ':' + pad2(mm),
      lunarText: '农历' + lunar.getYearInGanZhi() + '年 ' + lunar.getMonthInChinese() + '月' + lunar.getDayInChinese(),
      // 生肖随年柱（立春为界），避免“春节晚于立春”的年份出现“属蛇”却年柱甲辰(龙)的自相矛盾
      zodiac: ['鼠', '牛', '虎', '兔', '龙', '蛇', '马', '羊', '猴', '鸡', '狗', '猪'][BRANCHES.indexOf(gz.year[1])] || lunar.getYearShengXiao()
    };
  }

  function parseProfileDate(profile) {
    var p = String(profile.birthDate).split('-').map(Number);
    return new Date(p[0], p[1] - 1, p[2], 12, 0, 0);
  }

  function buildEngine(profile, opts) {
    opts = opts || {};
    var now = opts.now ? new Date(opts.now) : new Date();
    var bazi = buildBazi(profile);
    var birthYear = Number(String(profile.birthDate).slice(0, 4));
    var currentYear = now.getFullYear();
    var ageNow = currentYear - birthYear + 1; // 虚岁，与排盘口径一致
    ageNow = Math.max(1, ageNow);
    var maxAge = clamp(Math.max(90, ageNow + 8), 90, 102);
    var horizon = maxAge;

    var seed = hashStr([profile.birthDate, profile.time, profile.gender, profile.focus || 'general'].join('|'));
    var rng = mulberry32(seed);

    var candles = [];
    var prevClose = 100;
    for (var i = 0; i < horizon; i++) {
      var year = birthYear + i;
      var age = i + 1;
      var d = null;
      for (var j = 0; j < bazi.daYunList.length; j++) {
        var dj = bazi.daYunList[j];
        if (year >= dj.startYear && year <= dj.endYear) { d = dj; break; }
      }
      if (!d) d = bazi.daYunList[bazi.daYunList.length - 1] || { index: 0, gz: '', startYear: birthYear, endYear: birthYear + horizon, startAge: 1, endAge: horizon };
      var gzY = gzOfYear(year);
      var lnSc = gzScore(gzY, bazi.dayGan, bazi.fav);
      var dySc = d.gz ? gzScore(d.gz, bazi.dayGan, bazi.fav) : { val: 0 };
      var signal = 0.48 * dySc.val + 0.52 * lnSc.val;

      var isTransition = !!(d.gz && year === d.startYear);
      var clashDay = !!(d.gz && isClash(d.gz[1], bazi.gz.day[1]));
      var clashYear = !!(d.gz && isClash(d.gz[1], bazi.gz.year[1]));
      var lnClash = isClash(gzY[1], bazi.gz.day[1]);
      var sameGz = !!(d.gz && d.gz === gzY);
      var lnFav = bazi.fav[BRANCH_ELEMENT[gzY[1]]];

      var lnCombine = isCombine(gzY[1], bazi.gz.day[1]);
      if (lnClash) signal += lnFav >= 0 ? 0.04 : -0.05;
      if (d.gz && (clashDay || clashYear)) {
        var dFav = bazi.fav[BRANCH_ELEMENT[d.gz[1]]];
        signal += dFav >= 0 ? 0.03 : -0.04;
      }
      if (sameGz) signal += signal >= 0 ? 0.08 : -0.08;
      if (lnCombine) signal += 0.015;
      signal = clamp(signal, -1, 1);

      var instability = (isTransition ? 0.75 : 0) + (clashDay ? 0.24 : 0) + (lnClash ? 0.2 : 0) + (sameGz ? 0.26 : 0);
      var mu = 0.011 + 0.038 * Math.tanh(signal * 1.35);
      var vol = 0.012 + 0.009 * instability + 0.006 * Math.abs(lnSc.val);
      var noise = randn(rng) * vol;
      var ret = clamp(mu + noise, -0.11, 0.13);
      var open = prevClose;
      var close = open * (1 + ret);
      var upWick = (0.18 + rng() * 1.05) * vol + instability * 0.0035;
      var dnWick = (0.18 + rng() * 1.05) * vol + instability * 0.0035;
      var high = Math.max(open, close) * (1 + upWick);
      var low = Math.min(open, close) * (1 - dnWick);
      var volBase = 16 + rng() * 26 + instability * 42;
      var volume = Math.round(volBase + Math.abs(ret) * 2300);

      candles.push({
        idx: i, year: year, age: age, gz: gzY,
        dayunIndex: d.index, dayunGz: d.gz || '', dayunStart: d.startYear, dayunEnd: d.endYear,
        open: open, close: close, high: high, low: low, ret: ret,
        signal: signal, lnVal: lnSc.val, dyVal: dySc.val,
        volume: volume, volBase: volBase, upWickPct: upWick, dnWickPct: dnWick,
        isTransition: isTransition, clashDay: !!lnClash, sameGz: sameGz, combineDay: !!lnCombine,
        calibrated: false, nodeIds: []
      });
      prevClose = close;
    }

    // 大运带
    var bands = [];
    var curBand = null;
    candles.forEach(function (c, idx) {
      if (!curBand || curBand.index !== c.dayunIndex) {
        curBand = {
          index: c.dayunIndex, gz: c.dayunGz, startIdx: idx, endIdx: idx,
          startYear: c.year, endYear: c.year, startAge: c.age, endAge: c.age
        };
        bands.push(curBand);
      } else {
        curBand.endIdx = idx; curBand.endYear = c.year; curBand.endAge = c.age;
      }
    });
    bands.forEach(function (b) {
      var dy = bazi.daYunList.filter(function (x) { return x.index === b.index; })[0];
      if (dy && dy.gz) {
        b.gz = dy.gz;
        b.endYear = Math.min(dy.endYear, candles[candles.length - 1].year);
        b.endAge = Math.min(dy.endAge, horizon);
        b.score = round(gzScore(dy.gz, bazi.dayGan, bazi.fav).val, 3);
      } else {
        b.gz = ''; b.score = 0;
      }
    });

    var engine = {
      profile: profile, bazi: bazi, birthYear: birthYear, currentYear: currentYear,
      currentAge: ageNow, currentIdx: Math.max(0, Math.min(horizon - 1, currentYear - birthYear)),
      maxAge: maxAge, horizon: horizon, seed: seed, now: now,
      fields: {
        name: profile.name || '无名氏',
        genderText: profile.gender === 'female' ? '坤造' : '乾造',
        genderShort: profile.gender === 'female' ? '坤' : '乾',
        dayMaster: bazi.dayGan + bazi.dayEl,
        strength: bazi.strength, strengthText: bazi.strengthText, strengthLong: bazi.strengthLong,
        supportRatio: bazi.supportRatio, xi: bazi.xi, ji: bazi.ji, xiWeak: !!bazi.xiWeak, jiWeak: !!bazi.jiWeak, fav: bazi.fav,
        timeKnown: !!profile.timeKnown,
        focus: profile.focus || 'general'
      },
      base: { candles: candles, bands: bands }
    };
    engine.nodes = buildNodes(engine);
    engine.base.candles.forEach(function (c) { c.nodeIds = []; });
    engine.nodes.forEach(function (n) {
      var c = engine.base.candles[n.idx];
      if (c) c.nodeIds.push(n.id);
    });
    return engine;
  }

  // 五档阈值（共识 v3 ④边界五）：0.30 / 0.90 取代 0.45 / 1.25，抵消 Σfav 结构性正偏，
  // 使“承压蓄势/逆风探底”与“稳中偏暖/顺势而起”两端的占比更接近真实分布
  function sentimentInfo(v) {
    if (v >= 0.9) return { label: '顺势而起', tone: 'strong-up' };
    if (v >= 0.3) return { label: '稳中偏暖', tone: 'up' };
    if (v > -0.3) return { label: '震荡拉锯', tone: 'flat' };
    if (v > -0.9) return { label: '承压蓄势', tone: 'down' };
    return { label: '逆风探底', tone: 'strong-down' };
  }
  function signText(v) { return (v > 0 ? '+' : (v < 0 ? '−' : '')) + Math.abs(v).toFixed(1); }

  function buildNodes(engine) {
    var base = engine.base, bazi = engine.bazi, nodes = [];
    var currentYear = engine.currentYear;

    function makeBase(id, type, idx, c, band) {
      var isFuture = c.year > currentYear;
      return {
        id: id, type: type, idx: idx, year: c.year, age: c.age, gz: c.gz,
        isFuture: isFuture,
        status: c.year < currentYear ? 'past' : (c.year === currentYear ? 'now' : 'future'),
        mode: isFuture ? 'foresight' : 'experience',
        bandIndex: band.index, bandGz: band.gz
      };
    }

    // 1) 换大运节点
    base.bands.forEach(function (band) {
      if (!band.gz) return;
      var c = base.candles[band.startIdx];
      var node = makeBase('dy-' + band.startYear, 'dayun', band.startIdx, c, band);
      // 原判只用不含随机噪声的大运喜忌分，保证“原判方向 = 喜忌方向”，不被某几年的噪声带偏
      node.predSentiment = round(clamp(band.score * 1.6, -2, 2), 2);
      node.startYear = band.startYear; node.endYear = band.endYear;
      node.startAge = band.startAge; node.endAge = band.endAge;
      node.bandScore = band.score;
      node.title = '入【' + band.gz + '】运';
      node.fullTitle = band.startYear + ' · 换大运 · 入【' + band.gz + '】运';
      node.shortTitle = '入' + band.gz + '运';
      node.kindLabel = '换大运';
      node.meta = (band.startYear === band.endYear ? ('' + band.startYear) : (band.startYear + '–' + band.endYear)) + ' · ' + (band.startAge === band.endAge ? (band.startAge + '岁') : (band.startAge + '–' + band.endAge + '岁'));
      var info = sentimentInfo(node.predSentiment);
      node.predLabel = info.label; node.predTone = info.tone;
      node.oracle = dayunOracle(node, bazi, band);
      nodes.push(node);
    });

    // 2) 每个大运挑选一个关键流年
    base.bands.forEach(function (band) {
      if (!band.gz) return;
      var best = null;
      for (var i = band.startIdx + 1; i <= band.endIdx; i++) {
        var c = base.candles[i];
        // 分档挑选，只用命理规则与去噪后的信号，不掺随机收益：
        // 岁运并临 > 天克地冲 > 冲日支 > 伏吟 > 六合；同档内按信号强度（|signal − 0.48·大运分|）排序
        var tier = 0;
        if (c.sameGz) tier = 1.00;
        if (c.clashDay && isStemKe(c.gz[0], bazi.gz.day[0])) tier = Math.max(tier, 0.86);
        if (c.clashDay) tier = Math.max(tier, 0.72);
        if (c.gz[1] === bazi.gz.day[1]) tier = Math.max(tier, 0.44);
        if (c.combineDay) tier = Math.max(tier, 0.18);
        // 同档内 bonus 上限 0.05、边界降权合计 ≤0.08，均小于最小档距 0.14，保证绝不跨档（共识 v3）
        var sc = tier + Math.min(0.05, Math.abs(c.signal - band.score * 0.48) * 0.05);
        if (i === band.startIdx + 1) sc -= 0.03;
        if (i === band.endIdx) sc -= 0.05;
        if (!best || sc > best.sc) best = { i: i, sc: sc };
      }
      if (!best) return;
      var kc = base.candles[best.i];
      var node = makeBase('key-' + kc.year, 'key', best.i, kc, band);
      // 与 mu 同源、不含噪声：(mu − 0.011) / 0.022 = 1.727·tanh(1.35·signal)
      node.predSentiment = round(clamp(1.727 * Math.tanh(1.35 * kc.signal), -2, 2), 2);
      node.startYear = kc.year; node.endYear = kc.year;
      node.startAge = kc.age; node.endAge = kc.age;
      node.bandScore = band.score;
      node.title = '关键流年 · ' + kc.gz;
      node.fullTitle = kc.year + ' · 关键流年 · ' + kc.gz + '年';
      node.shortTitle = kc.gz + '年';
      node.kindLabel = '关键流年';
      node.meta = kc.year + ' · ' + kc.age + '岁 · 行' + band.gz + '运';
      var info = sentimentInfo(node.predSentiment);
      node.predLabel = info.label; node.predTone = info.tone;
      node.oracle = keyOracle(node, bazi, kc);
      nodes.push(node);
    });

    nodes.sort(function (a, b) { return a.idx - b.idx || (a.type === 'dayun' ? -1 : 1); });
    return nodes;
  }

  // 判词与页面上的“原判”数值共用同一量纲（predSentiment：−2 … +2），避免“原判偏冷、判词却说顺风”的自相矛盾
  function favorPhrase(score) {
    if (score >= 0.9) return '偏喜到位，推力充足，适合把事做大';
    if (score >= 0.3) return '偏喜有气，顺逆之间仍有支撑，考验的是节奏感';
    if (score > -0.3) return '喜忌相抵，气势不偏不倚，方向比速度重要';
    if (score > -0.9) return '偏忌较重，阻力大于推力，宜先稳住基本盘';
    return '偏忌得势，压力与变动是底色，适合收缩战线、蓄力待发';
  }
  function dayunOracle(node, bazi, band) {
    var stemGod = tenGod(bazi.dayGan, band.gz[0]);
    var branchMain = BRANCH_HIDDEN[band.gz[1]][0];
    var branchGod = tenGod(bazi.dayGan, branchMain);
    var stemCat = GOD_CATEGORY[stemGod] || '比劫';
    var branchCat = GOD_CATEGORY[branchGod] || '比劫';
    var score = (node.predSentiment != null) ? node.predSentiment : ((band.score == null ? 0 : band.score) * 2);
    var tail;
    if (score >= 0.9) tail = '一次顺风换挡';
    else if (score >= 0.3) tail = '一次偏暖但带震的换挡';
    else if (score > -0.3) tail = '一次震荡换挡';
    else if (score > -0.9) tail = '一次逆风换挡';
    else tail = '一次需要保存实力的逆风换挡';
    return '天干透' + stemGod + '，主题落在「' + GOD_THEME[stemCat] + '」；地支以' + branchGod + '为主气，底盘在「' + GOD_THEME[branchCat] + '」。' + favorPhrase(score) + '，这十年更像' + tail + '。';
  }
  function keyOracle(node, bazi, c) {
    var stemGod = tenGod(bazi.dayGan, c.gz[0]);
    var branchMain = BRANCH_HIDDEN[c.gz[1]][0];
    var branchGod = tenGod(bazi.dayGan, branchMain);
    var stemCat = GOD_CATEGORY[stemGod] || '比劫';
    var ps = (node.predSentiment != null) ? node.predSentiment : clamp(1.727 * Math.tanh(1.35 * c.signal), -2, 2);
    var flow = ps >= 0.3 ? '这一年整体气机向上，值得提前为它做准备'
      : (ps <= -0.3 ? '这一年整体气机偏沉，宜守拙与复盘' : '这一年气机不急不缓，方向比蛮力更重要');
    var extra = '';
    if (c.sameGz) extra = '此年又与所行大运相同，岁运并临：' + (c.signal >= 0 ? '偏喜并临，顺势加码；' : '偏忌并临，压力加倍；') + '民间也有应期提前或延后一年的说法，本站不据此偏移年份。';
    else if (c.clashDay) extra = (isStemKe(c.gz[0], bazi.gz.day[0]) ? '流年与日柱天克地冲，变动感更强；' : '') + '流年地支冲动日支，关系、居所或角色容易发生转折。';
    else if (c.gz[1] === bazi.gz.day[1]) extra = '流年地支与日支伏吟，旧议题容易重来，适合复盘与修整。';
    else if (isCombine(c.gz[1], bazi.gz.day[1])) extra = '流年与日支相合，容易有人、事或机会把你“牵”进新局面，也可能是一段需要分辨的牵绊。';
    else extra = '这一年的主线，落在「' + GOD_THEME[stemCat] + '」与「' + GOD_THEME[GOD_CATEGORY[branchGod] || '比劫'] + '」之间。';
    return c.year + '年' + c.gz + '，' + stemGod + '透干、' + branchGod + '主气，' + flow + '。' + extra;
  }

  /* ------------------------------ 选项与记录 ------------------------------ */
  // 体验模式：五档统一以“命盘原判”为参照的相对体感，Δ 直接等于选项分值，不再与 predSentiment 相减
  var OPTIONS_EXPERIENCE = [
    { value: 'plunge', label: '差很多', short: '远低于原判', desc: '现实比命盘原判差很多', score: -2 },
    { value: 'worse', label: '差一些', short: '略低于原判', desc: '现实比命盘原判差一些', score: -1 },
    { value: 'flat', label: '差不多', short: '大致相符', desc: '现实与命盘原判大致相符', score: 0 },
    { value: 'better', label: '好一些', short: '略高于原判', desc: '现实比命盘原判好一些', score: 1 },
    { value: 'surge', label: '好很多', short: '远高于原判', desc: '现实比命盘原判好很多', score: 2 }
  ];
  var OPTIONS_FORESIGHT = [
    { value: 'worry', label: '隐忧较多', short: '阻力感强', desc: '更多是担心与阻力', score: -1.1 },
    { value: 'natural', label: '顺其自然', short: '尚未准备', desc: '还没有特别准备', score: 0 },
    { value: 'steady', label: '稳步蓄力', short: '有所积累', desc: '有方向，也在积累', score: 0.9 },
    { value: 'active', label: '主动布局', short: '已经落子', desc: '已在为下一程布局', score: 1.8 }
  ];

  function getOptions(node) {
    return node.mode === 'foresight' ? OPTIONS_FORESIGHT : OPTIONS_EXPERIENCE;
  }
  function getPrompt(node) {
    if (node.mode === 'foresight') {
      return node.type === 'dayun' ? '站在换运门前，你当下的准备状态是？' : '关于这个节点，你当下的真实状态是？';
    }
    var pre = '命盘原判「' + (node.predLabel || '') + '」';
    if (node.type === 'dayun') {
      return node.status === 'now'
        ? (pre + '：换入这步大运走到现在，现实比原判如何？')
        : (pre + '：这一次换挡，现实比原判如何？');
    }
    return node.status === 'now'
      ? (pre + '：走到现在，这一年现实比原判如何？')
      : (pre + '：那一年，现实比原判如何？');
  }
  function getTextPrompt(node) {
    if (node.mode === 'experience') {
      if (node.type === 'dayun') {
        if (node.status === 'now') return { label: '这步大运走到现在，真正发生了什么？', placeholder: '例如：换了城市、转行、结婚、创业，或是一段低谷……写下具体的人、事与转折。' };
        return { label: '那十年，真正发生了什么？', placeholder: '例如：换了城市、转行、结婚、创业，或是一段低谷……写下具体的人、事与转折。' };
      }
      return { label: '那一年，真正发生了什么？', placeholder: '例如：考研上岸、进入新行业、结束一段关系，或是一次意外的转折……' };
    }
    if (node.type === 'dayun') return { label: '为这次换挡，你正在做什么准备？', placeholder: '例如：正在攒钱、学新技能、维护人脉，或是对是否离开当前轨道仍有顾虑……' };
    return { label: '为这个节点，你正在做什么准备？', placeholder: '例如：已经在接触新机会、准备考试、调整作息，或还没想好要不要改变……' };
  }

  function makeRecord(node, option, text, nowISO) {
    var analysis = analyzeText(text);
    // 两种模式的选项都是“相对基准”的分值：体验模式相对命盘原判，前瞻模式相对基准判断
    var deltaRaw = option.score;
    var rec = {
      v: 3,
      nodeId: node.id, nodeType: node.type, nodeTitle: node.title, nodeYear: node.year,
      nodeScore: node.predSentiment, mode: node.mode,
      optionValue: option.value, optionLabel: option.label, optionDesc: option.desc, score: option.score,
      delta: round(deltaRaw, 2), text: String(text || '').trim(), analysis: analysis,
      updatedAt: nowISO || new Date().toISOString()
    };
    rec.effectText = effectText(node, rec);
    return rec;
  }
  function effectText(node, rec) {
    var d = Number(rec.delta) || 0;
    var neutral = Math.abs(d) < 0.05;
    var isDayun = node.type === 'dayun';
    if (node.mode === 'foresight') {
      var range = isDayun ? (node.startYear + '–' + node.endYear) : (node.year + ' 年起 6 年');
      if (neutral) return '已将「' + rec.optionLabel + '」记为中性信号，' + range + '的推演路径暂保持基准不变。';
      return '已将「' + rec.optionLabel + '」计入前瞻，' + range + '的推演路径已' + (d > 0 ? '上修' : '下修') + '。';
    }
    if (neutral) {
      return isDayun
        ? ('已核对 ' + node.startYear + '–' + node.endYear + ' 年的大运斜率：与命盘原判基本一致，路径维持不变。')
        : ('已核对 ' + node.year + ' 年起的流年斜率：与命盘原判基本一致，路径维持不变。');
    }
    return isDayun
      ? ('已重算 ' + node.startYear + '–' + node.endYear + ' 年的大运斜率，并外推至未来十年；路径' + (d > 0 ? '上修' : '下修') + ' ' + Math.abs(d).toFixed(1) + ' 档。')
      : ('已重算 ' + node.year + ' 年起 6 年的流年斜率，并外推至之后 6 年；路径' + (d > 0 ? '上修' : '下修') + ' ' + Math.abs(d).toFixed(1) + ' 档。');
  }

  /* ------------------------------ 校准后走势 ------------------------------ */
  // 记录对路径的修正量：新记录（v:3）直接取相对分值；旧记录（无 v）体验模式按“选项分 − 原判”还原
  function recDelta(rec, node) {
    if (!rec) return 0;
    if (rec.v === 3 && typeof rec.delta === 'number' && isFinite(rec.delta)) return rec.delta;
    if (rec.mode !== 'foresight' && node && typeof node.predSentiment === 'number' && typeof rec.score === 'number') {
      return rec.score - node.predSentiment;
    }
    var d = Number(rec.delta);
    return isFinite(d) ? d : (Number(rec.score) || 0);
  }
  function recNuance(rec) {
    var a = rec && rec.analysis;
    var n = a && typeof a === 'object' ? Number(a.nuance) : 0;
    return isFinite(n) ? clamp(n, -1, 1) : 0;
  }

  function computeAdjusted(engine, records) {
    var base = engine.base;
    var rets = base.candles.map(function (c) { return c.ret; });
    var effects = [];
    engine.nodes.forEach(function (node) {
      var rec = records[node.id];
      if (!rec) return;
      var delta = recDelta(rec, node);
      var amp = delta * (node.type === 'dayun' ? 0.0135 : 0.0105) * (node.mode === 'foresight' ? 0.62 : 1);
      amp *= (1 + recNuance(rec));
      amp = clamp(amp, -0.026, 0.026);
      var decay = node.type === 'dayun' ? 0.80 : 0.56;
      var len = node.type === 'dayun' ? 10 : 6;
      for (var k = 0; k < len; k++) {
        var at = node.idx + k;
        if (at >= rets.length) break;
        rets[at] += amp * Math.pow(decay, k);
      }
      effects.push({ node: node, rec: rec, amp: amp, delta: delta });
    });

    var calibratedIdx = {};
    engine.nodes.forEach(function (n) {
      if (records[n.id]) calibratedIdx[n.idx] = (calibratedIdx[n.idx] || 0) + 1;
    });
    var calibratedYear = {};
    engine.nodes.forEach(function (n) {
      if (records[n.id]) {
        if (n.type === 'dayun') {
          for (var y = n.startYear; y <= Math.min(n.endYear, engine.birthYear + engine.horizon - 1); y++) calibratedYear[y] = (calibratedYear[y] || 0) + 0.4;
        } else {
          calibratedYear[n.year] = Math.max(calibratedYear[n.year] || 0, 1);
        }
      }
    });

    var prev = 100;
    var candles = base.candles.map(function (c, i) {
      var ret = clamp(rets[i], -0.13, 0.16);
      var open = i === 0 ? 100 : prev;
      var close = open * (1 + ret);
      var deltaW = Math.min(0.018, Math.abs(ret - c.ret) * 0.16);
      var upW = c.upWickPct + deltaW;
      var dnW = c.dnWickPct + deltaW;
      var high = Math.max(open, close) * (1 + upW);
      var low = Math.min(open, close) * (1 - dnW);
      var volume = Math.round(c.volBase + Math.abs(ret) * 2300 + (calibratedIdx[c.idx] ? 20 : 0));
      prev = close;
      return {
        idx: c.idx, year: c.year, age: c.age, gz: c.gz,
        dayunIndex: c.dayunIndex, dayunGz: c.dayunGz,
        open: open, close: close, high: high, low: low, ret: ret, signal: c.signal,
        volume: volume, isTransition: c.isTransition, calibrated: !!calibratedIdx[c.idx],
        nodeIds: c.nodeIds || []
      };
    });
    return { candles: candles, bands: base.bands, effects: effects, calibratedYear: calibratedYear };
  }

  /* ------------------------------ 基础四维 ------------------------------ */
  function baseDomains(engine) {
    var b = engine.bazi, fav = b.fav, profile = engine.profile;
    var jitter = ((engine.seed % 900) / 900 - 0.5) * 6;
    var career = 64 + 14 * fav[b.rel.officer] + 9 * fav[b.rel.resource] + 9 * fav[b.rel.output] + 6 * fav[b.rel.wealth] + jitter;
    var wealth = 64 + 17 * fav[b.rel.wealth] + 10 * fav[b.rel.output] + (b.strength === 'strong' ? 3 : (b.strength === 'weak' ? -2 : 1)) - jitter * 0.5;
    var spouseEl = profile.gender === 'female' ? b.rel.officer : b.rel.wealth;
    var relation = 64 + 13 * fav[spouseEl] + 7 * fav[b.rel.resource] + (isClash(b.gz.day[1], b.gz.year[1]) ? -3 : 1) + (isCombine(b.gz.day[1], b.gz.month[1]) ? 2.5 : -0.5) + jitter * 0.4;
    var avg = b.total / 5, dev = 0;
    ELEMENTS.forEach(function (el) { dev += Math.abs(b.counts[el] - avg); });
    var balance = clamp(1 - dev / (5 * avg * 0.9), 0, 1);
    var wellbeing = 60 + 22 * balance + (b.strength === 'balanced' ? 4 : -2) + 5 * fav[b.rel.resource] + jitter * 0.3;
    return {
      career: clamp(Math.round(career), 36, 92),
      wealth: clamp(Math.round(wealth), 36, 92),
      relationship: clamp(Math.round(relation), 36, 92),
      wellbeing: clamp(Math.round(wellbeing), 36, 92),
      _balance: balance
    };
  }

  function focusOrder(focus) {
    var order = ['career', 'wealth', 'relationship', 'wellbeing'];
    if (focus && DOMAIN_KEYS.indexOf(focus) !== -1) {
      order = [focus].concat(order.filter(function (k) { return k !== focus; }));
    }
    return order;
  }

  function domainNote(key, score) {
    var notes = {
      career: [['势能充足，适合主动定方向、争位置', '稳中有进，关键是选对同伴与方向', '外部阻力偏大，先积累可迁移的能力']],
      wealth: [['资源聚合期，适合把收入分成几份，留出长期与应急的余地', '收入结构可以优化，稳中求进', '先保住手头的余钱与底线，别在情绪上做决定']],
      relationship: [['连接感强，关系容易成为助力', '需要在靠近与边界之间找平衡', '容易因忙碌或变动疏离，主动沟通比猜测有用']],
      wellbeing: [['恢复力在线，保持节律即可', '情绪与睡眠的消耗值得当作正事对待，这段时间先别硬撑', '压力容易落到身体上，先把休息排进日程；若持续困扰，寻求专业支持是稳妥的选择']]
    };
    var arr = notes[key][0];
    return score >= 75 ? arr[0] : (score >= 58 ? arr[1] : arr[2]);
  }

  function computeSummary(engine, records, adjusted) {
    var nodes = engine.nodes;
    var recList = [];
    nodes.forEach(function (n) { if (records[n.id]) recList.push({ node: n, rec: records[n.id] }); });

    var pNodes = nodes.filter(function (n) { return n.mode === 'experience'; });
    var fNodes = nodes.filter(function (n) { return n.mode === 'foresight'; });
    var pCal = pNodes.filter(function (n) { return !!records[n.id]; }).length;
    var fCal = fNodes.filter(function (n) { return !!records[n.id]; }).length;
    var pNeed = Math.min(4, pNodes.length);
    var fNeedRaw = Math.max(0, 6 - pNeed);
    var fNeed = fNodes.length ? Math.min(fNeedRaw, fNodes.length) : 0;
    // 没有可校准的过去节点时，经历覆盖按 0 计（初始即 44%），不再白送满格
    var covP = pNeed === 0 ? 0 : Math.min(1, pCal / pNeed);
    var covF = fNeed === 0 ? 1 : Math.min(1, fCal / fNeed);
    // 叙述具体度取“写得最具体的那一条”的达标度（只数中文/字母/数字，emoji 与标点不计）：多写一条短记录不会把已得的分数拉低
    var textAvg = 0;
    recList.forEach(function (x) {
      var meaningful = String(x.rec.text || '').replace(/[^\u4e00-\u9fa5A-Za-z0-9]/g, '').length;
      textAvg = Math.max(textAvg, clamp(meaningful / 36, 0, 1));
    });
    var calibrationScore = clamp(Math.round(44 + 26 * covP + 14 * covF + 12 * textAvg), 44, 96);

    // 四维基础分 + 校准修正
    var base = baseDomains(engine);
    var domains = { career: base.career, wealth: base.wealth, relationship: base.relationship, wellbeing: base.wellbeing };
    var tagCount = {};
    var adjustments = { career: 0, wealth: 0, relationship: 0, wellbeing: 0 };
    var supportCount = 0;
    recList.forEach(function (x) {
      var rec = x.rec;
      var anTags = (rec.analysis && Array.isArray(rec.analysis.tags)) ? rec.analysis.tags.filter(function (t) { return typeof t === 'string' && TAG_DOMAIN_WEIGHTS[t]; }) : [];
      anTags.forEach(function (t) { tagCount[t] = (tagCount[t] || 0) + 1; });
      var needsSupport = !!(rec.analysis && rec.analysis.support);
      if (needsSupport) supportCount++;
      // 只有符号 / 表情、没有实际叙述内容的记录，只计入覆盖度，不改写四维
      var hasContent = /[\u4e00-\u9fa5]{2,}|[A-Za-z]{2,}/.test(String(rec.text || ''));
      if (!hasContent) return;
      var driver = recDelta(rec, x.node);
      if (Math.abs(driver) < 0.06) return; // 体感与原判基本一致：不改写四维分数，只计入校准完成度
      var signed = Math.sign(driver) * (Math.min(2.4, Math.abs(driver)) * 0.92 + 0.5);
      var lenF = 0.55 + 0.45 * clamp((rec.text || '').length / 26, 0, 1);
      var applied = false;
      anTags.forEach(function (tag) {
        var w = TAG_DOMAIN_WEIGHTS[tag];
        if (!w) return;
        for (var dim in w) {
          // 情绪支持信号：身心维只保留正向调整，不再因“那段经历”二次扣分
          if (needsSupport && dim === 'wellbeing' && signed < 0) continue;
          adjustments[dim] += signed * w[dim] * lenF * 2.0;
          applied = true;
        }
      });
      if (!applied) {
        // 叙述里没有命中任何主题词：只有用户明确选了关注方向且叙述足够具体时，才把体感折给那一维；综合模式不凭空给四维加分
        var focusDim = engine.profile.focus && DOMAIN_KEYS.indexOf(engine.profile.focus) !== -1 ? engine.profile.focus : null;
        if (focusDim && String(rec.text || '').trim().length >= 8) {
          if (!(needsSupport && focusDim === 'wellbeing' && signed < 0)) adjustments[focusDim] += signed * lenF * 1.1;
        }
      }
    });
    DOMAIN_KEYS.forEach(function (d) {
      domains[d] = clamp(Math.round(base[d] + adjustments[d]), 26, 96);
    });

    // 统计
    var adj = adjusted.candles, baseCandles = engine.base.candles;
    var ci = engine.currentIdx;
    var n = adj.length;
    var currentClose = adj[ci].close;
    var currentRet = adj[ci].ret;
    var baseCurrent = baseCandles[ci].close;
    var horizonYears = Math.min(10, n - 1 - ci);
    var futureSlope = horizonYears > 0 ? Math.pow(adj[ci + horizonYears].close / currentClose, 1 / horizonYears) - 1 : 0;
    var baseSlope = horizonYears > 0 ? Math.pow(baseCandles[ci + horizonYears].close / baseCurrent, 1 / horizonYears) - 1 : 0;
    var fiveIdx = Math.min(n - 1, ci + 5);
    var fiveAdj = adj[fiveIdx].close;
    var fiveBase = baseCandles[fiveIdx].close;
    var curveDelta = fiveBase ? (fiveAdj / fiveBase - 1) : 0;

    var peak = adj[0], trough = adj[0];
    adj.forEach(function (c) { if (c.close > peak.close) peak = c; if (c.close < trough.close) trough = c; });

    var winCands = [];
    for (var k = 1; k <= horizonYears; k++) {
      var wc = adj[ci + k];
      winCands.push({ year: wc.year, age: wc.age, gz: wc.gz, ret: wc.ret, tone: wc.ret >= 0.011 ? 'up' : 'down' });
    }
    var sortedWin = winCands.slice().sort(function (a, b) { return b.ret - a.ret; });
    var topWins = sortedWin.slice(0, 2);
    var bottomWins = sortedWin.slice(-2).reverse().filter(function (w) { return !topWins.some(function (t) { return t.year === w.year; }); });

    var currentBand = null;
    adjusted.bands.forEach(function (b) { if (engine.currentAge >= b.startAge && engine.currentAge <= b.endAge) currentBand = b; });
    if (!currentBand) currentBand = adjusted.bands[adjusted.bands.length - 1];
    var currentBandNode = nodes.filter(function (nd) { return nd.type === 'dayun' && nd.bandIndex === currentBand.index; })[0] || null;

    var tags = Object.keys(tagCount).map(function (t) { return { key: t, label: TAG_LABELS[t] || t, count: tagCount[t] }; })
      .sort(function (a, b) { return b.count - a.count; });

    var upcoming = adj.slice(ci + 1, Math.min(n, ci + 11));
    var upSum = 0, upCount = 0;
    upcoming.forEach(function (c) { upSum += c.ret; upCount++; });
    var avgUp = upCount ? upSum / upCount : 0;
    var trendWord = avgUp >= 0.032 ? '偏强' : avgUp >= 0.012 ? '温和向上' : avgUp >= -0.005 ? '震荡分化' : '偏弱蓄势';

    return {
      calibrationScore: calibrationScore,
      calibratedCount: recList.length,
      totalNodes: nodes.length,
      pastCount: pNodes.length, futureCount: fNodes.length,
      calibratedPast: pCal, calibratedFuture: fCal,
      pNeed: pNeed, fNeed: fNeed, covP: covP, covF: covF, textAvg: textAvg,
      domains: domains, baseDomains: { career: base.career, wealth: base.wealth, relationship: base.relationship, wellbeing: base.wellbeing },
      domainOrder: focusOrder(engine.profile.focus),
      domainNotes: {
        career: domainNote('career', domains.career), wealth: domainNote('wealth', domains.wealth),
        relationship: domainNote('relationship', domains.relationship), wellbeing: domainNote('wellbeing', domains.wellbeing)
      },
      tagCounts: tagCount, tags: tags,
      currentClose: currentClose, currentRet: currentRet, currentYearClose: adj[ci].close, currentGz: adj[ci].gz,
      baseCurrent: baseCurrent, horizonYears: horizonYears, futureSlope: futureSlope, baseSlope: baseSlope,
      curveDelta: curveDelta, fiveDeltaPct: (adj[fiveIdx].close / adj[ci].close - 1),
      peak: { year: peak.year, age: peak.age, close: peak.close, gz: peak.gz, bandGz: peak.dayunGz || '童限' },
      trough: { year: trough.year, age: trough.age, close: trough.close, gz: trough.gz, bandGz: trough.dayunGz || '童限' },
      topWins: topWins, bottomWins: bottomWins,
      currentBand: { index: currentBand.index, gz: currentBand.gz, startYear: currentBand.startYear, endYear: currentBand.endYear, startAge: currentBand.startAge, endAge: currentBand.endAge, score: currentBand.score },
      currentBandNode: currentBandNode,
      avgUp: avgUp, trendWord: trendWord,
      hasCalibration: recList.length > 0,
      supportNeeded: supportCount > 0,
      recordsList: recList
    };
  }

  /* ------------------------------ 导出 ------------------------------ */
  var API = {
    STEMS: STEMS, BRANCHES: BRANCHES, ELEMENTS: ELEMENTS,
    STEM_ELEMENT: STEM_ELEMENT, BRANCH_ELEMENT: BRANCH_ELEMENT, BRANCH_HIDDEN: BRANCH_HIDDEN,
    GOD_THEME: GOD_THEME, GOD_CATEGORY: GOD_CATEGORY, DOMAIN_KEYS: DOMAIN_KEYS,
    DOMAIN_INFO: DOMAIN_INFO, TAG_LABELS: TAG_LABELS, ELEMENT_TRAIT: ELEMENT_TRAIT,
    buildEngine: buildEngine, buildBazi: buildBazi,
    computeAdjusted: computeAdjusted, computeSummary: computeSummary,
    analyzeText: analyzeText, getOptions: getOptions, getPrompt: getPrompt, getTextPrompt: getTextPrompt,
    makeRecord: makeRecord, effectText: effectText, gzOfYear: gzOfYear, isClash: isClash,
    tenGod: tenGod, sentimentInfo: sentimentInfo, signText: signText,
    round: round, clamp: clamp
  };
  root.MingshiEngine = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);

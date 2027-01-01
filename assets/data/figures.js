/*
 * 命势 K-LINE · 古人素材库（window.MingshiFigures）
 * ------------------------------------------------------------------
 * 数据性质声明：
 * 1) 本文件是「史实性事实 + 原创演绎文案」：生卒年、大事年份取自通行史实
 *    （正史本传 / 编年，属公有领域），每条结尾 source 注明所据史书；
 * 2) nodes[].score 是「人生势能」的【艺术化刻度】（-2 ~ +2），只服务于 K 线
 *    可视化节奏，不是命理预测、不是运势评分，也不代表任何现实评价；
 * 3) hook / turn / outro / caption 为原创短句，不抄录百科、网文或现代出版物；
 * 4) age 一律按 公元年份 - 生年 的周岁口径计算，与虚岁可能相差 1 岁。
 *
 * 契约：{ version: 1, list: Story[10], get(id) }（Story 见 BRIEF §1.2）
 * node.tag 词表（渲染层可据此取色，未知值走默认）：
 *   rise 起步 | honor 高光 | win 胜仗 | peak 巅峰 | work 立言 | home 安居
 *   cross 越级 | power 掌权 | war 战事 | hero 壮举 | reform 变法 | awake 顿悟
 *   love 姻缘 | friend 知己 | move 迁徙 | post 起复 | wander 漂流
 *   fall 回落 | trouble 受挫 | exile 贬谪 | loss 失去 | release 转机 | end 终局
 */
(function (global) {
  'use strict';

  var LIST = [
    /* ───────────────────────── 李白 ───────────────────────── */
    {
      kind: 'figure',
      id: 'libai',
      name: '李白',
      title: '诗仙',
      era: '唐',
      years: { start: 701, end: 762 },
      nodes: [
        { year: 724, age: 23, score: 1.1, label: '仗剑出蜀', text: '辞亲远游，沿江漫游江南', tag: 'wander' },
        { year: 742, age: 41, score: 1.8, label: '奉诏入京', text: '玄宗召见，命供奉翰林', tag: 'honor' },
        { year: 744, age: 43, score: -1.3, label: '赐金放还', text: '离开长安，再度漫游天下', tag: 'fall' },
        { year: 756, age: 55, score: -1.6, label: '入永王幕', text: '永王起兵东下，入其幕府', tag: 'trouble' },
        { year: 758, age: 57, score: -1.9, label: '长流夜郎', text: '流放夜郎，逆江而上', tag: 'exile' },
        { year: 759, age: 58, score: 1.5, label: '白帝遇赦', text: '行至白帝城，遇赦东返', tag: 'release' },
        { year: 762, age: 61, score: -0.8, label: '病逝当涂', text: '寄居当涂，病逝于族叔家中', tag: 'end' }
      ],
      hook: '大唐最亮的一根阳线，也会跌停',
      turn: '赐金放还那年，他跌破了均线',
      outro: '人生是长线，别在低点清仓',
      caption: '把李白的61年做成K线：有过涨停，也有跌停。#历史 #K线 #人生',
      hashtags: ['#历史', '#K线', '#人生', '#李白', '#唐诗', '#诗仙', '#涨知识'],
      music: 'poem',
      theme: 'gold',
      source: '史实为骨，演绎为形；生卒与行迹据《旧唐书》《新唐书》本传大略。'
    },

    /* ───────────────────────── 苏轼 ───────────────────────── */
    {
      kind: 'figure',
      id: 'sushi',
      name: '苏轼',
      title: '东坡居士',
      era: '宋',
      years: { start: 1037, end: 1101 },
      nodes: [
        { year: 1057, age: 20, score: 1.9, label: '兄弟同榜', text: '与弟苏辙同登进士第', tag: 'honor' },
        { year: 1079, age: 42, score: -2.0, label: '乌台诗案', text: '因诗文被劾，下御史台狱', tag: 'trouble' },
        { year: 1080, age: 43, score: -1.0, label: '贬谪黄州', text: '贬黄州团练副使', tag: 'exile' },
        { year: 1082, age: 45, score: 1.4, label: '赤壁名篇', text: '前后《赤壁赋》成于此时', tag: 'work' },
        { year: 1094, age: 57, score: -1.6, label: '远贬惠州', text: '再遭贬谪，远徙惠州', tag: 'exile' },
        { year: 1097, age: 60, score: -1.9, label: '再贬儋州', text: '贬琼州别驾，居儋州', tag: 'exile' },
        { year: 1100, age: 63, score: 1.2, label: '遇赦北归', text: '徽宗即位大赦，渡海北归', tag: 'release' },
        { year: 1101, age: 64, score: -0.6, label: '病逝常州', text: '北归途中病逝常州', tag: 'end' }
      ],
      hook: '他一生被贬三次，却越贬越通透',
      turn: '乌台诗案，一句话把他砸到谷底',
      outro: '被贬不是终点，是换赛道的起点',
      caption: '把苏轼的64年做成K线：砸到谷底之后，才是他的主升浪。#历史 #K线 #人生',
      hashtags: ['#历史', '#K线', '#人生', '#苏轼', '#宋词', '#东坡', '#古诗词'],
      music: 'poem',
      theme: 'jade',
      source: '史实为骨，演绎为形；生卒与贬谪历程据《宋史》本传大略。'
    },

    /* ───────────────────────── 杜甫 ───────────────────────── */
    {
      kind: 'figure',
      id: 'dufu',
      name: '杜甫',
      title: '诗圣',
      era: '唐',
      years: { start: 712, end: 770 },
      nodes: [
        { year: 736, age: 24, score: 0.8, label: '裘马清狂', text: '漫游齐赵，意气风发', tag: 'wander' },
        { year: 744, age: 32, score: 1.0, label: '初遇李白', text: '洛阳相识，同游梁宋', tag: 'friend' },
        { year: 747, age: 35, score: -1.2, label: '应举落第', text: '赴制举不中，困守长安', tag: 'fall' },
        { year: 756, age: 44, score: -2.0, label: '身陷长安', text: '奔灵武途中被俘，困居长安', tag: 'trouble' },
        { year: 759, age: 47, score: -1.4, label: '弃官西行', text: '弃华州司功参军，携家入蜀', tag: 'fall' },
        { year: 760, age: 48, score: 0.7, label: '浣花结庐', text: '在成都浣花溪畔营建草堂', tag: 'home' },
        { year: 768, age: 56, score: -1.0, label: '出峡漂泊', text: '出三峡，漂寓荆湘一带', tag: 'wander' },
        { year: 770, age: 58, score: -1.6, label: '舟中病逝', text: '病逝于湘江舟中', tag: 'end' }
      ],
      hook: '他的诗，是唐朝下跌的K线图',
      turn: '安史之乱后，他连阳线都难求',
      outro: '你没赶上他的时代，却读得懂他的低谷',
      caption: '把杜甫的58年做成K线：前半生鲜衣怒马，后半生满目风霜。#历史 #K线 #人生',
      hashtags: ['#历史', '#K线', '#人生', '#杜甫', '#唐诗', '#诗圣', '#古文'],
      music: 'poem',
      theme: 'ember',
      source: '史实为骨，演绎为形；生卒与行迹据《旧唐书》《新唐书》本传大略。'
    },

    /* ─────────────────────── 李清照 ─────────────────────── */
    {
      kind: 'figure',
      id: 'liqingzhao',
      name: '李清照',
      title: '易安居士',
      era: '宋',
      years: { start: 1084, end: 1155 },
      nodes: [
        { year: 1101, age: 17, score: 1.8, label: '新婚同好', text: '嫁与赵明诚，共研金石', tag: 'love' },
        { year: 1108, age: 24, score: 1.2, label: '屏居青州', text: '偕夫屏居青州，校勘金石', tag: 'work' },
        { year: 1121, age: 37, score: 0.8, label: '随夫赴莱', text: '赵明诚知莱州，随行赴任', tag: 'move' },
        { year: 1127, age: 43, score: -2.0, label: '靖康南渡', text: '金人南下，携金石文物南渡', tag: 'trouble' },
        { year: 1129, age: 45, score: -1.8, label: '明诚病故', text: '赵明诚卒于建康，年四十九', tag: 'loss' },
        { year: 1134, age: 50, score: 0.8, label: '金石后序', text: '为《金石录》作后序', tag: 'work' },
        { year: 1155, age: 71, score: -0.9, label: '飘零谢幕', text: '晚岁飘零临安，约卒于此时', tag: 'end' }
      ],
      hook: '她前半生写花，后半生写国破',
      turn: '南渡那年，半生收藏散作烟尘',
      outro: '时代砸下的坑，她一个人填了三十年',
      caption: '把李清照的71年做成K线：从金石同好到飘零江南。#历史 #K线 #人生',
      hashtags: ['#历史', '#K线', '#人生', '#李清照', '#宋词', '#婉约词', '#金石录'],
      music: 'silk',
      theme: 'jade',
      source: '史实为骨，演绎为形；生卒与经历据《宋史》及《金石录后序》大略，卒年取通行说法（约1155）。'
    },

    /* ─────────────────────── 辛弃疾 ─────────────────────── */
    {
      kind: 'figure',
      id: 'xinqiji',
      name: '辛弃疾',
      title: '稼轩',
      era: '宋',
      years: { start: 1140, end: 1207 },
      nodes: [
        { year: 1161, age: 21, score: 1.4, label: '聚众抗金', text: '聚众二千，投耿京义军', tag: 'war' },
        { year: 1162, age: 22, score: 1.9, label: '擒叛南归', text: '亲率五十骑，擒张安国南归', tag: 'hero' },
        { year: 1165, age: 25, score: 1.0, label: '美芹十论', text: '上《美芹十论》，力陈恢复大计', tag: 'work' },
        { year: 1181, age: 41, score: -1.8, label: '罢居带湖', text: '被劾落职，退居上饶带湖', tag: 'fall' },
        { year: 1192, age: 52, score: 0.8, label: '复起闽中', text: '起为福建提刑，主政一方', tag: 'post' },
        { year: 1194, age: 54, score: -1.5, label: '再遭罢黜', text: '被劾落职，归隐江西乡间', tag: 'fall' },
        { year: 1203, age: 63, score: 1.2, label: '起知绍兴', text: '起知绍兴府，召对临安', tag: 'honor' },
        { year: 1207, age: 67, score: -1.5, label: '壮志未酬', text: '授枢密都承旨，未受命而卒', tag: 'end' }
      ],
      hook: '二十一岁，他带五十人闯进敌营',
      turn: '南归之后，他的刀等了一辈子',
      outro: '壮志没兑现，也不妨碍他把词写成绝唱',
      caption: '把辛弃疾的67年做成K线：上过巅峰，也被按在谷底很多年。#历史 #K线 #人生',
      hashtags: ['#历史', '#K线', '#人生', '#辛弃疾', '#宋词', '#稼轩', '#英雄'],
      music: 'war',
      theme: 'ember',
      source: '史实为骨，演绎为形；生卒与仕履据《宋史》本传大略。'
    },

    /* ───────────────────────── 岳飞 ───────────────────────── */
    {
      kind: 'figure',
      id: 'yuefei',
      name: '岳飞',
      title: '武穆',
      era: '宋',
      years: { start: 1103, end: 1142 },
      nodes: [
        { year: 1122, age: 19, score: 0.8, label: '应募从军', text: '应募入伍，初为敢战士', tag: 'war' },
        { year: 1127, age: 24, score: -1.2, label: '上书被黜', text: '越职上书反对南渡，被夺官', tag: 'fall' },
        { year: 1130, age: 27, score: 1.2, label: '收复建康', text: '率部收复建康，崭露头角', tag: 'win' },
        { year: 1134, age: 31, score: 1.5, label: '收复襄汉', text: '收复襄阳六郡，升节度使', tag: 'win' },
        { year: 1140, age: 37, score: 2.0, label: '郾城大捷', text: '大破金军骑兵，进军朱仙镇', tag: 'peak' },
        { year: 1141, age: 38, score: -2.0, label: '解除兵权', text: '被召还朝，解除兵权', tag: 'fall' },
        { year: 1142, age: 39, score: -2.0, label: '含冤而终', text: '以莫须有罪名被害于大理寺', tag: 'end' }
      ],
      hook: '三十九岁，他停在了一根大阴线上',
      turn: '一日十二道金牌，把他的北伐喊停',
      outro: '有些人输了，却赢了一千年',
      caption: '把岳飞的39年做成K线：北伐走到最高点，却被强行收盘。#历史 #K线 #人生',
      hashtags: ['#历史', '#K线', '#人生', '#岳飞', '#南宋', '#满江红', '#精忠报国'],
      music: 'war',
      theme: 'gold',
      source: '史实为骨，演绎为形；生卒与北伐据《宋史》本传大略，遇害年取通行公元纪年（1142）。'
    },

    /* ─────────────────────── 王阳明 ─────────────────────── */
    {
      kind: 'figure',
      id: 'wangyangming',
      name: '王阳明',
      title: '心学宗师',
      era: '明',
      years: { start: 1472, end: 1529 },
      nodes: [
        { year: 1499, age: 27, score: 1.2, label: '金榜题名', text: '举进士，观政工部', tag: 'honor' },
        { year: 1506, age: 34, score: -2.0, label: '廷杖系狱', text: '上疏触怒刘瑾，廷杖下狱', tag: 'trouble' },
        { year: 1508, age: 36, score: 0.2, label: '龙场悟道', text: '谪居龙场，悟格物致知之失', tag: 'awake' },
        { year: 1510, age: 38, score: 1.2, label: '起复庐陵', text: '谪期届满，出任庐陵知县', tag: 'rise' },
        { year: 1519, age: 47, score: 2.0, label: '平定宸濠', text: '兴兵讨逆，一举平定宁王之乱', tag: 'peak' },
        { year: 1527, age: 55, score: 1.0, label: '受命平乱', text: '起复征思恩、田州之乱', tag: 'war' },
        { year: 1529, age: 57, score: -1.0, label: '南安谢幕', text: '平乱归途，病逝于南安舟中', tag: 'end' }
      ],
      hook: '被廷杖四十，扔进诏狱，他才三十四',
      turn: '众人以为他完了，他却在山洞里悟了道',
      outro: '跌到谷底那年，他涨出了自己的心法',
      caption: '把王阳明的57年做成K线：最低谷处，拉出最长那根阳线。#历史 #K线 #人生',
      hashtags: ['#历史', '#K线', '#人生', '#王阳明', '#知行合一', '#心学', '#龙场悟道'],
      music: 'silk',
      theme: 'jade',
      source: '史实为骨，演绎为形；生卒与仕历据《明史》本传大略，卒年取通行公元纪年（1529）。'
    },

    /* ─────────────────────── 武则天 ─────────────────────── */
    {
      kind: 'figure',
      id: 'wuzetian',
      name: '武则天',
      title: '一代女皇',
      era: '唐',
      years: { start: 624, end: 705 },
      nodes: [
        { year: 637, age: 13, score: 0.6, label: '入宫才人', text: '被选入宫，为太宗才人', tag: 'rise' },
        { year: 649, age: 25, score: -1.0, label: '感业寺为尼', text: '太宗崩，依例出居感业寺', tag: 'fall' },
        { year: 651, age: 27, score: 0.9, label: '还宫昭仪', text: '高宗召还宫中，后封昭仪', tag: 'rise' },
        { year: 655, age: 31, score: 1.6, label: '册立为后', text: '废王皇后，武则天立为皇后', tag: 'cross' },
        { year: 660, age: 36, score: 1.3, label: '参决朝政', text: '高宗苦风疾，武后代决政事', tag: 'power' },
        { year: 684, age: 60, score: 1.4, label: '临朝称制', text: '废中宗为庐陵王，立睿宗', tag: 'power' },
        { year: 690, age: 66, score: 2.0, label: '武周称帝', text: '改唐为周，称圣神皇帝', tag: 'peak' },
        { year: 705, age: 81, score: -1.6, label: '神龙谢幕', text: '政变退位，同年崩于上阳宫', tag: 'end' }
      ],
      hook: '从才人到皇帝，她走了五十三年',
      turn: '太宗驾崩，她被送去当了尼姑',
      outro: '跌到谷底的人，也能重写规则',
      caption: '把武则天的81年做成K线：每一次深蹲，都是为了跳得更高。#历史 #K线 #人生',
      hashtags: ['#历史', '#K线', '#人生', '#武则天', '#唐朝', '#武周', '#女性成长'],
      music: 'war',
      theme: 'gold',
      source: '史实为骨，演绎为形；生卒与在位据《旧唐书》《新唐书》及《资治通鉴》大略。'
    },

    /* ─────────────────────── 朱元璋 ─────────────────────── */
    {
      kind: 'figure',
      id: 'zhuyuanzhang',
      name: '朱元璋',
      title: '洪武大帝',
      era: '明',
      years: { start: 1328, end: 1398 },
      nodes: [
        { year: 1344, age: 16, score: -2.0, label: '家破入寺', text: '父母兄长相继离世，入寺为僧', tag: 'trouble' },
        { year: 1352, age: 24, score: 1.0, label: '投奔义军', text: '入濠州，隶郭子兴帐下', tag: 'rise' },
        { year: 1356, age: 28, score: 1.3, label: '攻取集庆', text: '克集庆路，改为应天府', tag: 'win' },
        { year: 1363, age: 35, score: 1.6, label: '鄱阳湖大战', text: '鄱阳湖决战，大败陈友谅', tag: 'win' },
        { year: 1368, age: 40, score: 2.0, label: '应天称帝', text: '正月即帝位，国号大明', tag: 'peak' },
        { year: 1380, age: 52, score: -0.2, label: '废中书省', text: '罢中书省与丞相，亲理政务', tag: 'reform' },
        { year: 1398, age: 70, score: -1.0, label: '洪武落幕', text: '崩于西宫，在位三十一年', tag: 'end' }
      ],
      hook: '十六岁家破人亡，他出家当了和尚',
      turn: '爹娘兄长接连饿死，他连葬地都没有',
      outro: '你现在的谷底，可能只是他的起点',
      caption: '把朱元璋的70年做成K线：从最低点一路拉到最高点。#历史 #K线 #人生',
      hashtags: ['#历史', '#K线', '#人生', '#朱元璋', '#明朝', '#洪武', '#逆袭'],
      music: 'war',
      theme: 'ember',
      source: '史实为骨，演绎为形；生卒与大事据《明史》本纪大略。'
    },

    /* ─────────────────────── 张居正 ─────────────────────── */
    {
      kind: 'figure',
      id: 'zhangjuzheng',
      name: '张居正',
      title: '万历首辅',
      era: '明',
      years: { start: 1525, end: 1582 },
      nodes: [
        { year: 1540, age: 15, score: 0.9, label: '少年中举', text: '乡试中举，名动江陵', tag: 'rise' },
        { year: 1547, age: 22, score: 1.2, label: '金榜题名', text: '中进士，选庶吉士', tag: 'honor' },
        { year: 1567, age: 42, score: 1.3, label: '入阁参政', text: '以裕邸旧臣入内阁', tag: 'rise' },
        { year: 1572, age: 47, score: 1.7, label: '出任首辅', text: '万历初年，代高拱为首辅', tag: 'peak' },
        { year: 1573, age: 48, score: 1.4, label: '考成法行', text: '立限考成，整饬吏治', tag: 'reform' },
        { year: 1581, age: 56, score: 1.6, label: '一条鞭法', text: '清丈田亩，推行一条鞭法', tag: 'reform' },
        { year: 1582, age: 57, score: -2.0, label: '病逝任上', text: '积劳病逝，不久夺谥抄家', tag: 'end' }
      ],
      hook: '他让国库重新装满，死后却被抄家',
      turn: '十年首辅，身后两年被夺谥抄家',
      outro: '是非留待后人，先把手上的事做成',
      caption: '把张居正的57年做成K线：一条陡峭的上升线，和一次断崖式收尾。#历史 #K线 #人生',
      hashtags: ['#历史', '#K线', '#人生', '#张居正', '#明朝', '#万历', '#一条鞭法'],
      music: 'silk',
      theme: 'gold',
      source: '史实为骨，演绎为形；生卒与改革据《明史》本传大略。'
    }
  ];

  var INDEX = Object.create(null);
  for (var i = 0; i < LIST.length; i++) INDEX[LIST[i].id] = LIST[i];

  global.MingshiFigures = {
    version: 1,
    list: LIST,
    /** 按 id 取故事；查不到返回 null（不抛异常）。返回对象只读，请勿原地修改。 */
    get: function (id) {
      return typeof id === 'string' && INDEX[id] ? INDEX[id] : null;
    }
  };
})(typeof window !== 'undefined' ? window : this);

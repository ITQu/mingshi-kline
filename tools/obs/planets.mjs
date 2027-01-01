#!/usr/bin/env node
/**
 * tools/obs/planets.mjs — 司辰 · 五星（行星历）低精度观测
 *
 * 定位：纯读不写的「行星历观象台」。只做低精度天文计算 + 传统文化注记，输出可复核数字；
 *       不改任何产品文件、不写盘、不联网、不调模型、零 npm 依赖（仅 node 内置模块）。
 *
 * 用法：
 *   node tools/obs/planets.mjs [--date YYYY-MM-DD] [--days N] [--events] [--json]
 *
 *   --date YYYY-MM-DD  观测日（默认：北京时间今天；时区固定按 UTC+08:00 计算）
 *   --days N           从观测日起连续 N 天（1–3660，默认 1；配合 --events 时默认 365）
 *   --events           扫描事件：合 / 冲 / 内行星大距 / 外行星方照 / 留（近似到日）
 *   --json             只输出纯 JSON（可被 JSON.parse）
 *   -h, --help         帮助
 *
 * 退出码：0 成功；1 参数非法 / 运行异常（只打印原因，不抛未捕获栈）。
 *
 * 口径（详见 docs/obs/PLANETS.md）：
 *   - 轨道根数：Paul Schlyter 风格经典低精度根数（J2000 线性变化）+ 木星/土星主要摄动项；
 *     与 tools/obs-daily.mjs 的「五星」段同一套根数与摄动（本文件只读复制，未改动 obs-daily）。
 *   - 太阳视黄经：Meeus《Astronomical Algorithms》ch.25 低精度式（用于距日角）。
 *   - 地心黄经/黄纬/地心距：日心黄道坐标 + 太阳向量 → 地心黄道坐标；保守标 approx ±1–2°（非视星历）。
 *   - 顺行/逆行/留：当日与前、后各 1 日的地心黄经中心差分（°/日）；> +0.05 顺行、< −0.05 逆行、其间为留。
 *   - 视星等：Schlyter 经验式（土星含环倾角项近似），误差约 ±0.5–1 等。
 *   - 合/冲/大距/方照/留：按日阈值的近似判定，日期约 ±1–2 天，范围首尾 1–2 天可能漏检。
 *   - 五星古名、岁星纪年、太岁、七政四余：只作传统文化注记，不进入排盘推演、不影响分数、不作吉凶 / 涨跌类断言。
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

/* ------------------------------ 常量 ------------------------------ */

export const SCHEMA = 'obs-planets/v1';
export const VERSION = '1.0.0';
export const TOOL = 'obs-planets';
const TZ_LABEL = 'Asia/Shanghai（固定 UTC+08:00）';
const BEIJING_OFFSET_MIN = 480;        // 北京时间 = UTC + 8h（固定偏移，与运行机器时区无关）
const DELTA_T_SEC = 69;                // 2026–2028 年 ΔT 约值；对行星黄经影响可忽略（< 0.001°）
const DAYS_MAX = 3660;                 // 逐日表 / 事件扫描上限 10 年
const EVENTS_DEFAULT_DAYS = 365;       // --events 未给 --days 时默认扫 1 年
const YEAR_MIN = 1900, YEAR_MAX = 2100;

export const STATION_THRESHOLD = 0.05; // 留的判据：|行度| ≤ 0.05 °/日
export const CONJUNCTION_DEG = 5;      // 合：距日角 < 5°
export const OPPOSITION_DEG = 175;     // 冲：距日角 > 175°
export const QUADRATURE_TOL = 5;       // 方照：|距日角 − 90°| ≤ 5°
export const MAX_ELONG_THRESHOLD = Object.freeze({ mercury: 22, venus: 46 }); // 大距判据（水星 ≥ 22°、金星 ≥ 46°）

/* ------------------------------ 数学小工具 ------------------------------ */

const RAD = Math.PI / 180;
const sinD = (d) => Math.sin(d * RAD);
const cosD = (d) => Math.cos(d * RAD);
const asinD = (x) => Math.asin(x) / RAD;
const atan2D = (y, x) => Math.atan2(y, x) / RAD;
const wrap360 = (d) => { const v = d % 360; return v < 0 ? v + 360 : v; };
const wrap180 = (d) => { const v = wrap360(d); return v > 180 ? v - 360 : v; };
const round = (v, n = 2) => { const p = Math.pow(10, n); const x = Math.round(v * p) / p; return Object.is(x, -0) ? 0 : x; };
const pad2 = (n) => String(n).padStart(2, '0');

/* ------------------------------ 时间 ------------------------------ */

function todayBeijing() {
  return new Date(Date.now() + BEIJING_OFFSET_MIN * 60000).toISOString().slice(0, 10);
}

export function parseYmd(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split('-').map(Number);
  if (y < YEAR_MIN || y > YEAR_MAX) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return { y, m, d };
}

export function addDays(ymd, n) {
  const p = parseYmd(ymd);
  if (!p) throw new RangeError(`日期非法：${ymd}`);
  const dt = new Date(Date.UTC(p.y, p.m - 1, p.d + n));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

/** 北京时间的墙上时刻 → UTC 毫秒（固定 +08:00） */
function beijingMs(y, m, d, hh = 0, mm = 0, ss = 0) {
  return Date.UTC(y, m - 1, d, hh, mm, ss) - BEIJING_OFFSET_MIN * 60000;
}
/** UTC 毫秒 → 儒略日（UT） */
function msToJd(ms) { return ms / 86400000 + 2440587.5; }
const jdTT = (jdUT) => jdUT + DELTA_T_SEC / 86400;

/** 观测日的儒略日（当日北京时间 12:00 = 午时中点，UT 04:00） */
export function jdOfDate(dateStr) {
  const p = parseYmd(dateStr);
  if (!p) throw new RangeError(`日期非法：${dateStr}`);
  return msToJd(beijingMs(p.y, p.m, p.d, 12, 0, 0));
}

/* ------------------------------ 太阳（Meeus ch.25 低精度，用于距日角） ------------------------------ */

/** 太阳视黄经（度，当日平春分点） */
export function sunApparentLon(jdTTin) {
  const T = (jdTTin - 2451545.0) / 36525;
  const L0 = wrap360(280.46646 + 36000.76983 * T + 0.0003032 * T * T);
  const M = 357.52911 + 35999.05029 * T - 0.0001537 * T * T;
  const Mr = M * RAD;
  const C = (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(Mr)
    + (0.019993 - 0.000101 * T) * Math.sin(2 * Mr)
    + 0.000289 * Math.sin(3 * Mr);
  const Om = 125.04 - 1934.136 * T;
  const dPsi = -0.00478 * Math.sin(Om * RAD);          // 黄经章动近似（度）
  return wrap360(L0 + C - 0.00569 + dPsi);             // 含光行差与章动
}

/* ------------------------------ 五星（Schlyter 轨道根数） ------------------------------ */

// 每项 [J2000 值, 每日变化率]；d = 自 1999-12-31 0:00 UT（JD 2451543.5）的天数。
// 与 tools/obs-daily.mjs 的 PLANET_ELEMENTS 完全一致（只读复制；如要改口径须两处同步并经主理人评审）。
export const PLANET_ELEMENTS = Object.freeze({
  mercury: { N: [48.3313, 3.24587e-5], i: [7.0047, 5.0e-8], w: [29.1241, 1.01444e-5], a: [0.387098, 0], e: [0.205635, 5.59e-10], M: [168.6562, 4.0923344368] },
  venus: { N: [76.6799, 2.46590e-5], i: [3.3946, 2.75e-8], w: [54.8910, 1.38374e-5], a: [0.723330, 0], e: [0.006773, -1.302e-9], M: [48.0052, 1.6021302244] },
  mars: { N: [49.5574, 2.11081e-5], i: [1.8497, -1.78e-8], w: [286.5016, 2.92961e-5], a: [1.523688, 0], e: [0.093405, 2.516e-9], M: [18.6021, 0.5240207766] },
  jupiter: { N: [100.4542, 2.76854e-5], i: [1.3030, -1.557e-7], w: [273.8777, 1.64505e-5], a: [5.20256, 0], e: [0.048498, 4.469e-9], M: [19.8950, 0.0830853001] },
  saturn: { N: [113.6634, 2.38980e-5], i: [2.4886, -1.081e-7], w: [339.3939, 2.97661e-5], a: [9.55475, 0], e: [0.055546, -9.499e-9], M: [316.9670, 0.0334442282] }
});

export const PLANET_KEYS = Object.freeze(['mercury', 'venus', 'mars', 'jupiter', 'saturn']);

// 古名与五行配属：纯文化注记，不参与任何计算。
export const PLANET_INFO = Object.freeze({
  mercury: { key: 'mercury', name: '水星', ancientName: '辰星', aliases: ['辰星'], wuxing: '水', wuchang: '智', season: '冬', direction: '北', inner: true },
  venus: { key: 'venus', name: '金星', ancientName: '太白', aliases: ['太白', '启明', '长庚'], wuxing: '金', wuchang: '义', season: '秋', direction: '西', inner: true },
  mars: { key: 'mars', name: '火星', ancientName: '荧惑', aliases: ['荧惑'], wuxing: '火', wuchang: '礼', season: '夏', direction: '南', inner: false },
  jupiter: { key: 'jupiter', name: '木星', ancientName: '岁星', aliases: ['岁星', '纪星'], wuxing: '木', wuchang: '仁', season: '春', direction: '东', inner: false },
  saturn: { key: 'saturn', name: '土星', ancientName: '镇星', aliases: ['镇星', '填星'], wuxing: '土', wuchang: '信', season: '四季（长夏）', direction: '中', inner: false }
});

/** 太阳（Schlyter 版，返回日心黄经与日地距 AU；用于地心归算的太阳向量） */
export function sunSchlyter(jdUT) {
  const d = jdUT - 2451543.5;
  const w = 282.9404 + 4.70935e-5 * d;
  const e = 0.016709 - 1.151e-9 * d;
  const M = wrap360(356.0470 + 0.9856002585 * d);
  const E = keplerSolve(M, e);
  const xv = Math.cos(E * RAD) - e;
  const yv = Math.sqrt(1 - e * e) * Math.sin(E * RAD);
  const v = atan2D(yv, xv);
  return { lon: wrap360(v + w), r: Math.hypot(xv, yv) };
}

/** 开普勒方程（角度制牛顿迭代） */
function keplerSolve(M, e) {
  let E = M + (180 / Math.PI) * e * sinD(M) * (1 + e * cosD(M));
  for (let k = 0; k < 8; k++) {
    const dE = (E - (180 / Math.PI) * e * sinD(E) - M) / (1 - e * cosD(E));
    E -= dE;
    if (Math.abs(dE) < 1e-10) break;
  }
  return E;
}

/**
 * 行星日心位置 → 地心黄道坐标（含木星/土星主要摄动，与 obs-daily 同项）
 * @returns {{lon:number, lat:number, dist:number, helioDist:number, vec:{x:number,y:number,z:number}}}
 */
export function planetGeo(jdUT, key) {
  const el = PLANET_ELEMENTS[key];
  if (!el) throw new RangeError(`未知行星：${key}`);
  const d = jdUT - 2451543.5;
  const g = (k) => el[k][0] + el[k][1] * d;
  const N = g('N'), i = g('i'), w = g('w'), a = g('a'), e = g('e'), M = wrap360(g('M'));
  const E = keplerSolve(M, e);
  const xv = Math.cos(E * RAD) - e;
  const yv = Math.sqrt(1 - e * e) * Math.sin(E * RAD);
  const v = atan2D(yv, xv);            // 真近点角（度）
  const r = a * Math.hypot(xv, yv);    // 日心距（AU）
  // 木星、土星的主要摄动（加在日心黄经 v+w 上；Schlyter 列出项，与 obs-daily 相同）
  const Mj = wrap360(19.8950 + 0.0830853001 * d);
  const Ms = wrap360(316.9670 + 0.0334442282 * d);
  let vP = v;
  if (key === 'jupiter') {
    vP += -0.332 * sinD(2 * Mj - 5 * Ms - 67.6) - 0.056 * sinD(2 * Mj - 2 * Ms + 21)
      + 0.042 * sinD(3 * Mj - 5 * Ms + 21) - 0.036 * sinD(Mj - 2 * Ms)
      + 0.022 * cosD(Mj - Ms) + 0.023 * sinD(2 * Mj - 3 * Ms + 52) - 0.016 * sinD(Mj - 5 * Ms - 69);
  } else if (key === 'saturn') {
    vP += 0.812 * sinD(2 * Mj - 5 * Ms - 67.6) - 0.229 * cosD(2 * Mj - 4 * Ms - 2)
      + 0.119 * sinD(Mj - 2 * Ms - 3) + 0.046 * sinD(2 * Mj - 6 * Ms - 69) + 0.014 * sinD(Mj - 3 * Ms + 32);
  }
  const lh = (vP + w) * RAD, Nh = N * RAD, ih = i * RAD;
  const xh = r * (Math.cos(Nh) * Math.cos(lh) - Math.sin(Nh) * Math.sin(lh) * Math.cos(ih));
  const yh = r * (Math.sin(Nh) * Math.cos(lh) + Math.cos(Nh) * Math.sin(lh) * Math.cos(ih));
  const zh = r * Math.sin(lh) * Math.sin(ih);
  const sun = sunSchlyter(jdUT);
  const xs = sun.r * cosD(sun.lon), ys = sun.r * sinD(sun.lon);
  const xg = xh + xs, yg = yh + ys, zg = zh;
  return {
    lon: wrap360(atan2D(yg, xg)),
    lat: atan2D(zg, Math.hypot(xg, yg)),
    dist: Math.hypot(xg, yg, zg),
    helioDist: r,
    vec: { x: xg, y: yg, z: zg }
  };
}

/* ------------------------------ 视星等近似（Schlyter 经验式） ------------------------------ */

const OBLIQ = 23.4392911 * RAD;  // J2000 黄赤交角（仅用于土星环倾角近似）
// 土星北极指向（IAU J2000 赤道坐标）：RA 40.589°, Dec 83.537°
const SAT_POLE = Object.freeze((() => {
  const ra = 40.589 * RAD, dec = 83.537 * RAD;
  return [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)];
})());

/** 土星环倾角近似：sin B（B = 地球所见的土星环面倾角），由地心赤道向量与土星极轴点积得到 */
function saturnRingSinB(vec, dist) {
  const xe = vec.x;
  const ye = vec.y * Math.cos(OBLIQ) - vec.z * Math.sin(OBLIQ);
  const ze = vec.y * Math.sin(OBLIQ) + vec.z * Math.cos(OBLIQ);
  // 土星→地球方向 = −(地心向量)
  return -(xe * SAT_POLE[0] + ye * SAT_POLE[1] + ze * SAT_POLE[2]) / dist;
}

/**
 * 视星等近似（Schlyter 经验式）
 * @param {string} key 行星键
 * @param {number} r 日心距（AU）
 * @param {number} R 地心距（AU）
 * @param {number} FV 位相角（度）
 * @param {number|null} sinB 土星环倾角正弦（仅土星用）
 */
export function visualMagnitude(key, r, R, FV, sinB = null) {
  const base = 5 * Math.log10(r * R);
  switch (key) {
    case 'mercury': return -0.36 + base + 0.027 * FV + 2.2e-13 * Math.pow(FV, 6);
    case 'venus': return -4.34 + base + 0.013 * FV + 4.2e-7 * Math.pow(FV, 3);
    case 'mars': return -1.52 + base + 0.016 * FV;
    case 'jupiter': return -9.40 + base + 0.005 * FV;
    case 'saturn': {
      const s = Math.abs(sinB === null ? 0 : sinB);
      // 含环倾角项；未计入环的细节（环缝、子午线亮度差）
      return -8.68 + base + 0.044 * FV - 2.60 * s + 1.25 * s * s;
    }
    default: throw new RangeError(`未知行星：${key}`);
  }
}

/** 行星综合状态：地心黄经/黄纬、地心距、日心距、位相角、视星等（近似） */
export function planetState(jdUT, key) {
  const geo = planetGeo(jdUT, key);
  const sun = sunSchlyter(jdUT);
  const r = geo.helioDist, R = geo.dist, rs = sun.r;
  const cosFV = Math.max(-1, Math.min(1, (r * r + R * R - rs * rs) / (2 * r * R)));
  const phaseAngleDeg = Math.acos(cosFV) / RAD;
  const sinB = key === 'saturn' ? saturnRingSinB(geo.vec, R) : null;
  const magnitude = visualMagnitude(key, r, R, phaseAngleDeg, sinB);
  return {
    key, lon: geo.lon, lat: geo.lat,
    dist: R, helioDist: r, phaseAngleDeg,
    sinB, magnitude
  };
}

/** 当日报度（°/日）：当日与前、后各 1 日的地心黄经中心差分 */
export function dailyMotion(jdUT, key) {
  const before = planetGeo(jdUT - 1, key).lon;
  const after = planetGeo(jdUT + 1, key).lon;
  return wrap180(after - before) / 2;
}

/** 行度 → 状态（> +0.05 顺行，< −0.05 逆行，其间为留） */
export function motionStatus(motionDeg) {
  if (motionDeg > STATION_THRESHOLD) return '顺行';
  if (motionDeg < -STATION_THRESHOLD) return '逆行';
  return '留';
}

/** 当日的合 / 冲 / 大距区间 / 方照附近提示（字符串或 null） */
function dailyEventLabel(key, elong, signed, motionDeg) {
  const info = PLANET_INFO[key];
  if (elong < CONJUNCTION_DEG) {
    if (info.inner) return motionDeg < 0 ? '接近下合（距日 < 5°，行度逆行）' : '接近上合（距日 < 5°）';
    return '接近合（距日 < 5°）';
  }
  if (elong > OPPOSITION_DEG) return '接近冲（距日 > 175°）';
  if (info.inner) {
    const th = MAX_ELONG_THRESHOLD[key];
    if (th && elong >= th) return `大距区间（距日 ≥ ${th}°）`;
    return null;
  }
  if (Math.abs(elong - 90) <= QUADRATURE_TOL) return `方照附近（距日 90°±${QUADRATURE_TOL}°）`;
  return null;
}

/* ------------------------------ 文化注记（只作说明，不参与计算） ------------------------------ */

const TWELVE_CI = Object.freeze([
  { ci: '星纪', chen: '丑' }, { ci: '玄枵', chen: '子' }, { ci: '娵訾', chen: '亥' }, { ci: '降娄', chen: '戌' },
  { ci: '大梁', chen: '酉' }, { ci: '实沈', chen: '申' }, { ci: '鹑首', chen: '未' }, { ci: '鹑火', chen: '午' },
  { ci: '鹑尾', chen: '巳' }, { ci: '寿星', chen: '辰' }, { ci: '大火', chen: '卯' }, { ci: '析木', chen: '寅' }
]);

export const CULTURE = Object.freeze({
  note: '以下仅为传统文化注记，不参与任何计算、不进入排盘推演、不影响分数、不作吉凶 / 涨跌类断言',
  fivePlanets: PLANET_KEYS.map((k) => {
    const i = PLANET_INFO[k];
    return { key: k, ancientName: i.ancientName, aliases: i.aliases, wuxing: i.wuxing, wuchang: i.wuchang, season: i.season, direction: i.direction };
  }),
  ancientNames: {
    title: '五星古名',
    text: '辰星 = 水星，太白 = 金星（晨见曰启明、昏见曰长庚），荧惑 = 火星，岁星 = 木星，镇星（填星）= 土星。五行配五常、五方、四时之说属传统象数体系，仅作文化对照。'
  },
  yearStar: {
    title: '岁星纪年与太岁',
    text: '木星古称岁星，约 11.86 年绕天一周（古测约 12 年）；古人分周天为十二次，岁星约每年行一次，遂以「岁星所在之次」纪年，另设与岁星反向运行的假想「太岁」以十二辰纪年。属古历法文化名相：本模块只列对照表，不与实算木星黄经自动绑定（岁差与历法沿革使古今名实已不严格对应）。'
  },
  twelveCi: TWELVE_CI,
  qiZhengSiYu: {
    title: '七政四余',
    text: '「七政」指日、月与五星（水金火木土）；「四余」指罗睺、计都、紫气、月孛四个虚星（传统星占中的虚点）。本模块只推五星实位，四余属文化概念，不实现、不参与任何判定。'
  },
  yingHuoShouXin: {
    title: '「荧惑守心」典故',
    text: '荧惑即火星，心指心宿（二十八宿之心宿，含心宿二）；火星逆行时若在心宿附近徘徊，古称「荧惑守心」。史载如秦始皇三十六年、汉成帝绥和二年等；现代学者对部分记载与实际天象的符合程度有不同意见，宜作政治—星占叙事与文化史料看待。'
  }
});

const NOTES = Object.freeze([
  '地心黄经 / 黄纬 / 地心距为低精度近似（approx，约 ±1–2° 级），非视星历，不可用于实际观测、导航、掩星或测时',
  '距日角 / 合 / 冲 / 大距 / 方照 / 留 均为按日阈值的近似判定，日期误差约 ±1–2 天；扫描范围首尾 1–2 天可能漏检',
  '视星等为经验式近似（土星含环倾角项），误差约 ±0.5–1 等，未计行星际消光等细节',
  '五星古名、岁星纪年、太岁、七政四余等只作传统文化注记，不进入排盘推演、不影响分数、不作吉凶 / 涨跌类断言'
]);

const METHOD_LINE = 'Schlyter 风格经典低精度轨道根数（J2000 线性变化）+ 木星/土星主要摄动项；太阳视黄经用 Meeus ch.25 低精度式；地心黄经约 ±1–2°（approx）';

/* ------------------------------ 单日 / 逐日 ------------------------------ */

function buildItems(jd) {
  const sunLon = sunApparentLon(jdTT(jd));
  const items = [];
  for (const key of PLANET_KEYS) {
    const info = PLANET_INFO[key];
    const st = planetState(jd, key);
    const motion = dailyMotion(jd, key);
    const status = motionStatus(motion);
    const signed = wrap180(st.lon - sunLon);
    const elong = Math.abs(signed);
    const side = signed > 0 ? '东' : signed < 0 ? '西' : '同';
    items.push({
      key,
      name: info.name,
      ancientName: info.ancientName,
      longitudeDeg: round(st.lon, 2),
      latitudeDeg: round(st.lat, 2),
      dailyMotionDeg: round(motion, 3),
      motion: status,
      elongationDeg: round(elong, 1),
      elongationSignedDeg: round(signed, 1),
      elongationSide: side,
      event: dailyEventLabel(key, elong, signed, motion),
      distanceAu: round(st.dist, 4),
      heliocentricDistanceAu: round(st.helioDist, 4),
      phaseAngleDeg: round(st.phaseAngleDeg, 1),
      magnitude: round(st.magnitude, 2),
      magnitudeNote: key === 'saturn' ? '含环倾角近似项；误差约 ±0.5–1 等' : '经验式近似；误差约 ±0.5–1 等',
      approx: true
    });
  }
  return { sunLon, items };
}

/** 单日观测记录（lean=true 时不带 culture/notes，用于逐日表） */
export function buildDayPayload(dateStr, { lean = false } = {}) {
  if (!parseYmd(dateStr)) throw new RangeError(`日期非法：${dateStr}`);
  const jd = jdOfDate(dateStr);
  const { sunLon, items } = buildItems(jd);
  const base = {
    date: dateStr,
    asOf: `${dateStr} 12:00:00 +08:00`,
    sun: { longitudeDeg: round(sunLon, 3), method: 'Meeus ch.25 低精度视黄经（近似）', approx: true },
    planets: {
      approx: true,
      method: METHOD_LINE,
      motionMethod: `当日与前、后各 1 日的地心黄经中心差分（°/日）；> +${STATION_THRESHOLD} 顺行、< −${STATION_THRESHOLD} 逆行、其间为留`,
      note: '纯文化注记：不进入排盘推演、不影响分数、不作吉凶 / 涨跌类断言',
      items
    }
  };
  if (lean) return base;
  return {
    schema: SCHEMA, tool: TOOL, version: VERSION,
    date: dateStr, timezone: TZ_LABEL,
    asOf: base.asOf,
    asOfNote: '五星位置取当日北京时间 12:00（午时中点）；行度为 ±1 日中心差分；所有量 approx',
    approx: true,
    method: METHOD_LINE,
    sun: base.sun,
    planets: base.planets,
    culture: CULTURE,
    notes: NOTES
  };
}

/* ------------------------------ 事件扫描 ------------------------------ */

function findGroups(pred, lo, hi) {
  const res = [];
  let start = null;
  for (let i = lo; i <= hi; i++) {
    const on = i < hi && pred(i);
    if (on && start === null) start = i;
    if (!on && start !== null) { res.push([start, i - 1]); start = null; }
  }
  return res;
}

/**
 * 扫描 [fromDate, fromDate+days-1] 内的行星事件（近似到日）
 * 合：距日角 < 5° 区间的极值日；冲：距日角 > 175° 区间的极值日；
 * 大距：内行星距日角局部极大且 ≥ 阈值（水星 22°、金星 46°）；
 * 方照：外行星距日角穿越 ±90° 之日；留：|行度| ≤ 0.05°/日 区间内 |行度| 极小之日。
 * @returns {{from:string,to:string,days:number,events:Array,summary:Object}}
 */
export function scanEvents(fromDate, days) {
  if (!parseYmd(fromDate)) throw new RangeError(`日期非法：${fromDate}`);
  if (!Number.isInteger(days) || days < 1) throw new RangeError(`天数非法：${days}`);
  const jd0 = jdOfDate(fromDate);
  const PAD = 2;
  const lo = -PAD, hi = days - 1 + PAD;
  const N = hi - lo + 1;
  const at = (i) => i - lo;
  const elong = {}, signed = {}, motion = {}, lon = {};
  for (const k of PLANET_KEYS) { elong[k] = new Array(N); signed[k] = new Array(N); motion[k] = new Array(N); lon[k] = new Array(N); }
  for (let i = lo; i <= hi; i++) {
    const jd = jd0 + i;
    const s = sunApparentLon(jdTT(jd));
    for (const k of PLANET_KEYS) {
      const p = planetGeo(jd, k);
      const sg = wrap180(p.lon - s);
      lon[k][at(i)] = p.lon;
      signed[k][at(i)] = sg;
      elong[k][at(i)] = Math.abs(sg);
      motion[k][at(i)] = wrap180(planetGeo(jd + 1, k).lon - planetGeo(jd - 1, k).lon) / 2;
    }
  }
  const dateAt = (i) => addDays(fromDate, i);
  const inRange = (i) => i >= 0 && i <= days - 1;
  const events = [];
  const push = (i, k, type, label, metric, value, extra = {}) => {
    if (!inRange(i)) return;
    const info = PLANET_INFO[k];
    events.push({
      date: dateAt(i), planet: k, planetName: info.name, ancientName: info.ancientName,
      type, label, metric, valueDeg: round(value, 2), approxDays: 1, ...extra
    });
  };

  for (const k of PLANET_KEYS) {
    const info = PLANET_INFO[k];
    const el = (i) => elong[k][at(i)];
    const sg = (i) => signed[k][at(i)];
    const mo = (i) => motion[k][at(i)];

    // a) 合：距日角 < 5°
    for (const [a, b] of findGroups((i) => el(i) < CONJUNCTION_DEG, lo, hi)) {
      if (a === lo || b === hi) continue; // 边界截断，可能不完整，跳过
      let best = a;
      for (let i = a; i <= b; i++) if (el(i) < el(best)) best = i;
      if (!inRange(best)) continue;
      let label;
      if (info.inner) label = mo(best) < 0 ? '下合（内合，行星位于地日之间，行度逆行）' : '上合（行星位于日地外侧）';
      else label = '合（与太阳同黄经方向）';
      push(best, k, 'conjunction', label, 'elongationDeg', el(best), { elongSignedDeg: round(sg(best), 1), motionDeg: round(mo(best), 3) });
    }

    // b) 冲：距日角 > 175°
    for (const [a, b] of findGroups((i) => el(i) > OPPOSITION_DEG, lo, hi)) {
      if (a === lo || b === hi) continue;
      let best = a;
      for (let i = a; i <= b; i++) if (el(i) > el(best)) best = i;
      if (!inRange(best)) continue;
      push(best, k, 'opposition', '冲（与太阳黄经相差约 180°，距日达极大）', 'elongationDeg', el(best), { elongSignedDeg: round(sg(best), 1), motionDeg: round(mo(best), 3) });
    }

    // c) 内行星大距：距日角局部极大且 ≥ 阈值
    if (info.inner) {
      const th = MAX_ELONG_THRESHOLD[k];
      for (let i = -1; i <= days; i++) {
        const e0 = el(i);
        if (e0 < th) continue;
        if (e0 >= el(i - 1) && e0 >= el(i + 1) && (e0 > el(i - 1) || e0 > el(i + 1))) {
          if (!inRange(i)) continue;
          if (events.some((ev) => ev.date === dateAt(i) && ev.planet === k && ev.type === 'greatestElongation')) continue;
          const label = sg(i) > 0 ? '东大距（昏见，日落后西方低空）' : '西大距（晨见，日出前东方低空）';
          push(i, k, 'greatestElongation', label, 'elongationDeg', e0, { elongSignedDeg: round(sg(i), 1), thresholdDeg: th });
        }
      }
    }

    // d) 外行星方照：距日角穿越 +90°（东方照）/ −90°（西方照）
    if (!info.inner) {
      for (const s of [1, -1]) {
        const target = s * 90;
        for (let i = lo; i <= hi - 1; i++) {
          const d0 = sg(i) - target, d1 = sg(i + 1) - target;
          if (Math.abs(sg(i)) > 170 || Math.abs(sg(i + 1)) > 170) continue; // 避开 ±180° 回绕
          if (d0 === 0) { push(i, k, 'quadrature', s > 0 ? '东方照（距日 90°，黄昏可见）' : '西方照（距日 90°，凌晨可见）', 'elongationDeg', el(i), { elongSignedDeg: round(sg(i), 1) }); continue; }
          if (d0 * d1 < 0) {
            const pick = Math.abs(d0) <= Math.abs(d1) ? i : i + 1;
            push(pick, k, 'quadrature', s > 0 ? '东方照（距日 90°，黄昏可见）' : '西方照（距日 90°，凌晨可见）', 'elongationDeg', el(pick), { elongSignedDeg: round(sg(pick), 1) });
          }
        }
      }
    }

    // e) 留：|行度| ≤ 阈值 的日子，或行度正负穿越零（快行星如火星/水星可能一日内跳过阈值带）
    //    两者合并后按日期聚簇（间隔 ≤ 4 天视为同一段留），取 |行度| 极小之日为该次留的代表日
    {
      const cand = [];
      for (let i = -1; i <= days; i++) if (Math.abs(mo(i)) <= STATION_THRESHOLD) cand.push(i);
      for (let i = -1; i <= days - 1; i++) {
        const a = mo(i), b = mo(i + 1);
        if (a * b < 0) cand.push(Math.abs(a) <= Math.abs(b) ? i : i + 1);
      }
      cand.sort((x, y) => x - y);
      const clusters = [];
      for (const i of cand) {
        if (clusters.length && i - clusters[clusters.length - 1][1] <= 4) clusters[clusters.length - 1][1] = i;
        else clusters.push([i, i]);
      }
      for (const [a, b] of clusters) {
        if (a <= lo || b >= hi) continue; // 边缘截断
        let best = a;
        for (let i = a; i <= b; i++) if (Math.abs(mo(i)) < Math.abs(mo(best))) best = i;
        if (!inRange(best)) continue;
        const before = mo(a - 1), after = mo(b + 1);
        let label;
        if (before > 0 && after < 0) label = '留（转逆：由顺行转逆行）';
        else if (before < 0 && after > 0) label = '留（转顺：由逆行转顺行）';
        else label = '留（行度近零）';
        push(best, k, 'station', label, 'dailyMotionDeg', mo(best), { stationWindowDays: b - a + 1 });
      }
    }
  }

  const typeOrder = { station: 0, conjunction: 1, opposition: 2, greatestElongation: 3, quadrature: 4 };
  const keyOrder = Object.fromEntries(PLANET_KEYS.map((k, i) => [k, i]));
  events.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : (keyOrder[x.planet] - keyOrder[y.planet]) || (typeOrder[x.type] - typeOrder[y.type])));

  const byType = {}, byPlanet = {};
  for (const ev of events) {
    byType[ev.type] = (byType[ev.type] || 0) + 1;
    byPlanet[ev.planet] = (byPlanet[ev.planet] || 0) + 1;
  }
  return {
    from: fromDate,
    to: addDays(fromDate, days - 1),
    days,
    events,
    summary: {
      totalEvents: events.length,
      byType,
      byPlanet,
      retrograde: retrogradeEpisodesFromMotion(motion, at, days, fromDate)
    }
  };
}

function retrogradeEpisodesFromMotion(motion, at, days, fromDate) {
  const out = {};
  for (const k of PLANET_KEYS) {
    const episodes = [];
    let start = null;
    for (let i = 0; i <= days; i++) {
      const on = i < days && motion[k][at(i)] < -STATION_THRESHOLD;
      if (on && start === null) start = i;
      if (!on && start !== null) {
        episodes.push({ from: addDays(fromDate, start), to: addDays(fromDate, i - 1), days: i - start });
        start = null;
      }
    }
    out[k] = { name: PLANET_INFO[k].name, ancientName: PLANET_INFO[k].ancientName, count: episodes.length, episodes };
  }
  return out;
}

/** 统计 [fromDate, fromDate+days-1] 内各行星逆行段数（行度 < −0.05°/日 的连续区间） */
export function retrogradeEpisodes(fromDate, days) {
  if (!parseYmd(fromDate)) throw new RangeError(`日期非法：${fromDate}`);
  if (!Number.isInteger(days) || days < 1) throw new RangeError(`天数非法：${days}`);
  const jd0 = jdOfDate(fromDate);
  const lo = -1, hi = days;
  const N = hi - lo + 1;
  const at = (i) => i - lo;
  const motion = {};
  for (const k of PLANET_KEYS) motion[k] = new Array(N);
  for (let i = lo; i <= hi; i++) {
    const jd = jd0 + i;
    for (const k of PLANET_KEYS) motion[k][at(i)] = wrap180(planetGeo(jd + 1, k).lon - planetGeo(jd - 1, k).lon) / 2;
  }
  return retrogradeEpisodesFromMotion(motion, at, days, fromDate);
}

/* ------------------------------ 文本输出 ------------------------------ */

function signed(v, n) { const s = Number(v).toFixed(n); return (v > 0 ? '+' : '') + s; }
const STATUS_CH = { 顺行: '顺', 逆行: '逆', 留: '留' };

function formatSingle(day) {
  const L = [];
  L.push(`【司辰 · 五星行度观测（近似）】${day.date}（${day.timezone}）`);
  L.push(`观测时刻：${day.date} 12:00 北京时间｜太阳视黄经 ${day.sun.longitudeDeg.toFixed(2)}°（Meeus 低精度）`);
  L.push('口径：Schlyter 风格经典低精度轨道根数 + 木/土主要摄动；地心黄经 approx ±1–2°，非视星历，不可用于实际观测/导航');
  L.push('说明：距日角 = 行星与太阳的地心黄经差（0–180°，东/西示行星在日之东或西）；行度 = ±1 日中心差分（°/日）；>+0.05 顺行、<−0.05 逆行、其间为留');
  for (const p of day.planets.items) {
    const parts = [
      `${p.name}（${p.ancientName}·${PLANET_INFO[p.key].wuxing}）`,
      `黄经 ${p.longitudeDeg.toFixed(2)}°`, `黄纬 ${signed(p.latitudeDeg, 2)}°`,
      `地心距 ${p.distanceAu.toFixed(3)} AU`, `日心距 ${p.heliocentricDistanceAu.toFixed(3)} AU`,
      `距日 ${p.elongationDeg.toFixed(1)}°（${p.elongationSide}）`, `位相角 ${p.phaseAngleDeg.toFixed(1)}°`,
      `视星等 ${signed(p.magnitude, 2)} 等`, `行度 ${signed(p.dailyMotionDeg, 3)}°/日`, p.motion
    ];
    L.push('  ' + parts.join('｜') + (p.event ? `｜${p.event}` : ''));
  }
  L.push('文化注记：辰星=水星、太白=金星、荧惑=火星、岁星=木星、镇星=土星；五星古名与五行配属只作文化说明，不进入排盘推演、不影响分数、不作吉凶 / 涨跌断言');
  L.push('注：纯读脚本，未写入任何文件；非实时观测，不构成预测。');
  return L;
}

function formatSeries(payload) {
  const L = [];
  L.push(`【司辰 · 五星逐日表（近似）】${payload.from} ~ ${payload.to}（${payload.count} 天）`);
  L.push('口径：同单日模式；每行依次为 太阳黄经｜各星「黄经(行度°,状态,距日°)」；顺=顺行、逆=逆行、留=留');
  for (const d of payload.days) {
    const toks = d.planets.items.map((p) => `${p.name[0]}${p.longitudeDeg.toFixed(1)}°(${signed(p.dailyMotionDeg, 2)}°,${STATUS_CH[p.motion]},距${p.elongationDeg.toFixed(0)}°)`);
    L.push(`${d.date} 太阳${d.sun.longitudeDeg.toFixed(1)}°｜${toks.join('｜')}`);
  }
  L.push('注：近似值（approx ±1–2°，事件日期约 ±1–2 天）；文化注记不进入排盘推演、不影响分数、不作吉凶 / 涨跌断言。');
  return L;
}

const TYPE_LABEL = {
  conjunction: '合', opposition: '冲', greatestElongation: '大距', quadrature: '方照', station: '留'
};

function formatEvents(ev) {
  const rng = ev.range || { from: ev.from, to: ev.to, days: ev.days };
  const L = [];
  L.push(`【司辰 · 行星事件扫描（近似到日）】${rng.from} ~ ${rng.to}（${rng.days} 天）`);
  L.push('口径：合=距日角<5°区间极值日；冲=距日角>175°区间极值日；大距=内行星距日角局部极大且≥阈值（水星22°、金星46°）；方照=外行星距日角穿越±90°之日；留=|行度|≤0.05°/日区间内 |行度| 极小之日');
  L.push('精度：事件日期约 ±1–2 天；范围首尾 1–2 天可能漏检；非视星历，不作实际观测依据');
  if (!ev.events.length) L.push('（本范围未检出事件）');
  for (const e of ev.events) {
    L.push(`${e.date}  ${(e.planetName + '（' + e.ancientName + '）').padEnd(9, '　')}  ${TYPE_LABEL[e.type] || e.type}｜${e.label}｜${e.metric === 'dailyMotionDeg' ? '行度' : '距日'} ${signed(e.valueDeg, 2)}°`);
  }
  const s = ev.summary;
  const typeTxt = Object.keys(s.byType).sort().map((t) => `${TYPE_LABEL[t] || t} ${s.byType[t]}`).join('，') || '无';
  L.push(`汇总：事件 ${s.totalEvents} 条（${typeTxt}）`);
  for (const k of PLANET_KEYS) {
    const r = s.retrograde[k];
    if (!r || r.count === 0) { L.push(`  ${r.name}（${r.ancientName}）逆行 0 段`); continue; }
    const segs = r.episodes.map((e) => `${e.from.slice(5)}~${e.to.slice(5)}（${e.days} 天）`).join('、');
    L.push(`  ${r.name}（${r.ancientName}）逆行 ${r.count} 段：${segs}`);
  }
  L.push('注：留/逆行段为阈值法近似（±0.05°/日），与真实留的日期差约数日；文化注记不进入排盘推演、不影响分数、不作吉凶 / 涨跌断言。');
  return L;
}

/* ------------------------------ CLI ------------------------------ */

class UsageError extends Error {}

const HELP = `用法：
  node tools/obs/planets.mjs [--date YYYY-MM-DD] [--days N] [--events] [--json]

选项：
  --date YYYY-MM-DD  观测日，默认北京时间今天（时区固定 UTC+08:00）
  --days N           连续天数 1–${DAYS_MAX}（默认 1；配合 --events 时默认 ${EVENTS_DEFAULT_DAYS}）
  --events           扫描行星事件：合 / 冲 / 内行星大距 / 外行星方照 / 留（近似到日）
  --json             输出纯 JSON
  -h, --help         显示本帮助

退出码：0 成功；1 参数非法 / 运行异常`;

function parseArgs(argv) {
  const o = { date: null, days: null, events: false, json: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') { o.help = true; continue; }
    if (a === '--json') { o.json = true; continue; }
    if (a === '--events') { o.events = true; continue; }
    const m = /^--(date|days)(?:=(.*))?$/.exec(a);
    if (!m) throw new UsageError(`未知参数：${a}`);
    const key = m[1];
    let val = m[2];
    if (val === undefined) {
      val = argv[i + 1];
      if (val === undefined || val.startsWith('--')) throw new UsageError(`参数 --${key} 缺少取值`);
      i++;
    }
    o[key] = val;
  }
  return o;
}

function validateOptions(o) {
  const res = { date: null, days: null, events: o.events, json: o.json };
  if (o.date !== null) {
    if (!parseYmd(o.date)) throw new UsageError(`--date 非法：「${o.date}」；应为真实存在的 YYYY-MM-DD（${YEAR_MIN}–${YEAR_MAX}）`);
    res.date = o.date;
  } else {
    res.date = todayBeijing();
  }
  if (o.days !== null && o.days !== undefined) {
    if (!/^\d+$/.test(String(o.days))) throw new UsageError(`--days 非法：「${o.days}」；应为 1–${DAYS_MAX} 的整数`);
    const n = parseInt(o.days, 10);
    if (n < 1 || n > DAYS_MAX) throw new UsageError(`--days 超出范围：${n}（允许 1–${DAYS_MAX}）`);
    res.days = n;
  }
  if (res.days === null) res.days = res.events ? EVENTS_DEFAULT_DAYS : 1;
  const end = addDays(res.date, res.days - 1);
  if (end > `${YEAR_MAX}-12-31`) throw new UsageError(`观测范围越界：末日 ${end} 超过 ${YEAR_MAX}-12-31，请减小 --days 或提前 --date`);
  return res;
}

function main() {
  let raw;
  try { raw = parseArgs(process.argv.slice(2)); } catch (e) { fail(e.message, true); return 1; }
  if (raw.help) { process.stdout.write(HELP + '\n'); return 0; }
  let opts;
  try { opts = validateOptions(raw); } catch (e) { fail(e.message, true); return 1; }

  if (opts.events) {
    const scan = scanEvents(opts.date, opts.days);
    const payload = {
      schema: SCHEMA, tool: TOOL, version: VERSION, mode: 'events',
      date: opts.date, timezone: TZ_LABEL,
      approx: true, method: METHOD_LINE,
      thresholds: {
        conjunctionDeg: CONJUNCTION_DEG, oppositionDeg: OPPOSITION_DEG,
        maxElongationDeg: MAX_ELONG_THRESHOLD, quadratureToleranceDeg: QUADRATURE_TOL,
        stationDegPerDay: STATION_THRESHOLD, approximateDays: 1
      },
      range: { from: scan.from, to: scan.to, days: scan.days },
      events: scan.events,
      summary: scan.summary,
      culture: CULTURE,
      notes: NOTES
    };
    if (opts.json) process.stdout.write(JSON.stringify(payload, null, 2) + '\n');
    else process.stdout.write(formatEvents(payload).join('\n') + '\n');
    return 0;
  }

  if (opts.days === 1) {
    const day = buildDayPayload(opts.date);
    if (opts.json) process.stdout.write(JSON.stringify(day, null, 2) + '\n');
    else process.stdout.write(formatSingle(day).join('\n') + '\n');
    return 0;
  }

  const days = [];
  for (let i = 0; i < opts.days; i++) days.push(buildDayPayload(addDays(opts.date, i), { lean: true }));
  const payload = {
    schema: SCHEMA, tool: TOOL, version: VERSION, mode: 'series',
    date: opts.date, from: opts.date, to: addDays(opts.date, opts.days - 1), count: days.length,
    timezone: TZ_LABEL, approx: true, method: METHOD_LINE,
    days, culture: CULTURE, notes: NOTES
  };
  if (opts.json) process.stdout.write(JSON.stringify(payload, null, 2) + '\n');
  else process.stdout.write(formatSeries(payload).join('\n') + '\n');
  return 0;
}

function fail(msg, usage) {
  process.stderr.write(`[planets] ${msg}\n`);
  if (usage) process.stderr.write('用 --help 查看用法。\n');
}

const isMain = process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (isMain) {
  let code = 1;
  try {
    code = main();
  } catch (e) {
    if (e instanceof UsageError) { fail(e.message, true); code = 1; }
    else { fail('运行异常：' + (e && e.message ? e.message : e), false); code = 1; }
  }
  process.exitCode = code;
}

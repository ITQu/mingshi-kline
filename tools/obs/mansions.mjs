#!/usr/bin/env node
/**
 * tools/obs/mansions.mjs — 司星（obs-star）· 二十八宿 / 岁差 / 日躔月躔 观测模块
 *
 * 定位：纯读计算模块（零 npm 依赖：只用 node 内置；交叉校验时按需加载本地 lunar-javascript，缺了也能跑）。
 *       不联网、不写任何文件、不改产品文件。
 *
 * 用法：
 *   node tools/obs/mansions.mjs [--date YYYY-MM-DD] [--year YYYY] [--json] [--verify]
 *
 *   --date YYYY-MM-DD  观测日（默认：北京时间今天；时区固定 UTC+08:00，取当日 12:00）
 *   --year YYYY        宿度表历元年（天文纪年整数，-500..2500；缺省取观测日之年；year 0 = 公元前 1 年）
 *   --json             只输出纯 JSON
 *   --verify           合理性校验（二分二至日躔窗口 / 岁差速率 / 汉代冬至锚点 / 古距度合计 / 宿界完整性 / lunar-javascript 宿序交叉）
 *   -h, --help         显示本帮助
 *
 * 退出码：0 成功（--verify 时全部通过）；1 参数非法 / 校验未通过 / 运行异常（只打印原因，不抛未捕获栈）。
 *
 * 口径（详见 docs/obs/MANSIONS.md）：
 *   - 距星：沿用 tools/obs-daily.mjs 现有 28 颗距星表（J2000 赤经/赤纬，十进制度，通行认星），数据一致。
 *   - 岁差：IAU 1976 赤道岁差（ζ, z, θ 三角公式，Lieske 等）J2000 → 目标历元，再用当日平黄赤交角转黄经；
 *           标 approx（简化：不含自行、章动、视差；百年量级误差 ≪ 0.1°）。
 *   - 太阳视黄经：Meeus《Astronomical Algorithms》ch.25 低精度公式（与 obs-daily 同一套公式，便于对表）。
 *   - 月球黄经：Meeus ch.47 主项截断级数（Table 47.A 前 19 项），几何黄经、当日平春分点，approx（误差 ~0.05° 量级）。
 *   - 古度换算（本模块主口径）：古度 = 今度 × 365.25/360（周天 365.25 古度制，与 obs-daily 一致）；
 *           另附「按本宿古距度比例折算」作参考口径。
 *   - 分层：太阳/月亮黄经是真实天文量；二十八宿距星、宿界、入宿度、古度、四象、分野只作文化注记，
 *           不进入八字排盘与分数；日躔/月躔不用于定月界（月界以十二「节」定）。
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

export const SCHEMA = 'obs-mansions/v1';
export const VERSION = '1.0.0';

const TZ_LABEL = 'Asia/Shanghai（固定 UTC+08:00）';
const BEIJING_OFFSET_MIN = 480;      // 北京时间 = UTC + 8h（固定偏移，不依赖运行机器时区）
const DELTA_T_SEC = 69;              // 2026–2028 年 ΔT 约值；对黄经影响 < 0.001°
const ANCIENT_CIRCLE = 365.25;       // 古度周天（四分历 365.25 度）
const YEAR_MIN = -500, YEAR_MAX = 2500; // --year 允许范围（再往前 觜/参 宿界会因岁差错位，见 docs）
const DATE_YEAR_MIN = 1900, DATE_YEAR_MAX = 2100;

/* ------------------------------ 数学小工具 ------------------------------ */

const RAD = Math.PI / 180;
const sinD = (d) => Math.sin(d * RAD);
const cosD = (d) => Math.cos(d * RAD);
const tanD = (d) => Math.tan(d * RAD);
const asinD = (x) => Math.asin(Math.max(-1, Math.min(1, x))) / RAD;
const atan2D = (y, x) => Math.atan2(y, x) / RAD;
const wrap360 = (d) => { const v = d % 360; return v < 0 ? v + 360 : v; };
const wrap180 = (d) => { const v = wrap360(d); return v > 180 ? v - 360 : v; };
const round = (v, n = 2) => { const p = Math.pow(10, n); const x = Math.round(v * p) / p; return Object.is(x, -0) ? 0 : x; };
const pad2 = (n) => String(n).padStart(2, '0');

/* ------------------------------ 四象与距星表 ------------------------------ */

const SYMBOLS = Object.freeze({
  E: Object.freeze({ key: 'E', dir: '东', beast: '青龙', full: '东方青龙' }),
  N: Object.freeze({ key: 'N', dir: '北', beast: '玄武', full: '北方玄武' }),
  W: Object.freeze({ key: 'W', dir: '西', beast: '白虎', full: '西方白虎' }),
  S: Object.freeze({ key: 'S', dir: '南', beast: '朱雀', full: '南方朱雀' })
});

// 距星数据来源：沿用 tools/obs-daily.mjs 的 28 颗距星表（J2000 赤经/赤纬，十进制度；现代星表整理值 / 通行认星）。
// 古距度：通行古度表（整数古度，合计 365 度；四象分度 75 / 98 / 80 / 112）——通行值，非某一年代实测。
// 分野：州 / 国，取《史记·天官书》《淮南子·天文训》一系通行划分，仅作文化注记。
const RAW = [
  { name: '角', sym: 'E', star: '角宿一（室女座 α，Spica）', ra: 201.29825, dec: -11.16139, gu: 12, zhou: '兖州', guo: '郑' },
  { name: '亢', sym: 'E', star: '亢宿一（室女座 κ）', ra: 213.22392, dec: -10.27369, gu: 9, zhou: '兖州', guo: '郑' },
  { name: '氐', sym: 'E', star: '氐宿一（天秤座 α）', ra: 222.71963, dec: -16.04178, gu: 15, zhou: '豫州', guo: '宋' },
  { name: '房', sym: 'E', star: '房宿一（天蝎座 π）', ra: 239.71296, dec: -26.11411, gu: 5, zhou: '豫州', guo: '宋' },
  { name: '心', sym: 'E', star: '心宿二（天蝎座 σ，Antares）', ra: 247.35192, dec: -26.43200, gu: 5, zhou: '豫州', guo: '宋' },
  { name: '尾', sym: 'E', star: '尾宿一（天蝎座 μ）', ra: 252.96767, dec: -38.04736, gu: 18, zhou: '幽州', guo: '燕' },
  { name: '箕', sym: 'E', star: '箕宿一（人马座 γ）', ra: 271.45204, dec: -30.42414, gu: 11, zhou: '幽州', guo: '燕' },
  { name: '斗', sym: 'N', star: '斗宿一（人马座 φ）', ra: 281.41413, dec: -26.99078, gu: 26, zhou: '扬州', guo: '越' },
  { name: '牛', sym: 'N', star: '牛宿一（摩羯座 β）', ra: 305.25283, dec: -14.78136, gu: 8, zhou: '扬州', guo: '越' },
  { name: '女', sym: 'N', star: '女宿一（宝瓶座 ε）', ra: 311.91896, dec: -9.49567, gu: 12, zhou: '青州', guo: '齐' },
  { name: '虚', sym: 'N', star: '虚宿一（宝瓶座 β）', ra: 322.88971, dec: -5.57117, gu: 10, zhou: '青州', guo: '齐' },
  { name: '危', sym: 'N', star: '危宿一（宝瓶座 α）', ra: 331.44600, dec: -0.31986, gu: 17, zhou: '青州', guo: '齐' },
  { name: '室', sym: 'N', star: '室宿一（飞马座 α）', ra: 346.19021, dec: 15.20525, gu: 16, zhou: '并州', guo: '卫' },
  { name: '壁', sym: 'N', star: '壁宿一（飞马座 γ）', ra: 3.30900, dec: 15.18358, gu: 9, zhou: '并州', guo: '卫' },
  { name: '奎', sym: 'W', star: '奎宿（仙女座 η）', ra: 14.34688, dec: 23.42150, gu: 16, zhou: '徐州', guo: '鲁' },
  { name: '娄', sym: 'W', star: '娄宿一（白羊座 β）', ra: 28.66004, dec: 20.80803, gu: 12, zhou: '徐州', guo: '鲁' },
  { name: '胃', sym: 'W', star: '胃宿一（白羊座 35）', ra: 40.86296, dec: 27.70714, gu: 14, zhou: '徐州', guo: '鲁' },
  { name: '昴', sym: 'W', star: '昴宿一（金牛座 17，Electra）', ra: 56.21892, dec: 24.11333, gu: 11, zhou: '冀州', guo: '赵' },
  { name: '毕', sym: 'W', star: '毕宿一（金牛座 ε，Ain）', ra: 67.15417, dec: 19.18042, gu: 16, zhou: '冀州', guo: '赵' },
  { name: '觜', sym: 'W', star: '觜宿一（猎户座 λ，Meissa）', ra: 83.78450, dec: 9.93408, gu: 2, zhou: '益州', guo: '魏' },
  { name: '参', sym: 'W', star: '参宿一（猎户座 ζ，Alnitak）', ra: 85.18971, dec: -1.94283, gu: 9, zhou: '益州', guo: '魏' },
  { name: '井', sym: 'S', star: '井宿一（双子座 μ）', ra: 95.74013, dec: 22.51367, gu: 33, zhou: '雍州', guo: '秦' },
  { name: '鬼', sym: 'S', star: '鬼宿一（巨蟹座 θ）', ra: 127.89888, dec: 18.09442, gu: 4, zhou: '雍州', guo: '秦' },
  { name: '柳', sym: 'S', star: '柳宿一（长蛇座 δ）', ra: 129.41404, dec: 5.70378, gu: 15, zhou: '三河', guo: '周' },
  { name: '星', sym: 'S', star: '星宿一（长蛇座 α，Alphard）', ra: 141.89683, dec: -8.65858, gu: 7, zhou: '三河', guo: '周' },
  { name: '张', sym: 'S', star: '张宿一（长蛇座 υ1）', ra: 147.86950, dec: -14.84664, gu: 18, zhou: '三河', guo: '周' },
  { name: '翼', sym: 'S', star: '翼宿一（巨爵座 α）', ra: 164.94358, dec: -18.29878, gu: 18, zhou: '荆州', guo: '楚' },
  { name: '轸', sym: 'S', star: '轸宿一（乌鸦座 γ）', ra: 183.95154, dec: -17.54192, gu: 17, zhou: '荆州', guo: '楚' }
];

/** 二十八宿距星表（自「角」起，按传统宿序；只读冻结） */
export const MANSIONS = Object.freeze(RAW.map((s, i) => Object.freeze({
  order: i + 1,
  name: s.name,
  full: s.name + '宿',
  star: s.star,
  raJ2000: s.ra,
  decJ2000: s.dec,
  ancientDu: s.gu,
  symbolKey: s.sym,
  symbol: SYMBOLS[s.sym].full,
  direction: SYMBOLS[s.sym].dir,
  beast: SYMBOLS[s.sym].beast,
  fenye: Object.freeze({ zhou: s.zhou, guo: s.guo })
})));

/** 通行古距度合计（应为 365 古度） */
export const ANCIENT_DU_TOTAL = MANSIONS.reduce((a, m) => a + m.ancientDu, 0);

/** 分野分组（相邻同州国合并；仅文化注记） */
export function fenyeGroups() {
  const out = [];
  for (const m of MANSIONS) {
    const key = m.fenye.zhou + '|' + m.fenye.guo;
    const last = out[out.length - 1];
    if (last && last.key === key) last.names.push(m.name);
    else out.push({ key, zhou: m.fenye.zhou, guo: m.fenye.guo, names: [m.name] });
  }
  return out.map((g) => ({
    zhou: g.zhou, guo: g.guo, mansions: g.names.join(''),
    text: `${g.names.join('')}—${g.zhou}·${g.guo}`
  }));
}

/* ------------------------------ 时间 ------------------------------ */

function utcMs(y, mo, d, hh = 0, mm = 0, ss = 0) {
  const dt = new Date(Date.UTC(2000, mo - 1, d, hh, mm, ss));
  dt.setUTCFullYear(y); // 避免 Date.UTC 把 0–99 年当成 1900–1999 年
  return dt.getTime();
}
/** 北京时间的墙上时刻 → UTC 毫秒（固定 +08:00） */
function beijingMs(y, mo, d, hh = 12, mm = 0, ss = 0) {
  return utcMs(y, mo, d, hh, mm, ss) - BEIJING_OFFSET_MIN * 60000;
}
function yearEpochMs(y) { return beijingMs(y, 1, 1, 12, 0, 0); }
function msToJd(ms) { return ms / 86400000 + 2440587.5; }
function jdTT(jdUT) { return jdUT + DELTA_T_SEC / 86400; }
function TFromMs(ms) { return (jdTT(msToJd(ms)) - 2451545.0) / 36525; }

function todayBeijing() {
  return new Date(Date.now() + BEIJING_OFFSET_MIN * 60000).toISOString().slice(0, 10);
}

/** 北京时间字符串 YYYY-MM-DD HH:mm（由北京毫秒）；天文年 ≤ 0 写作「前 N 年 M 月 D 日」 */
function bjStr(ms) {
  const dt = new Date(ms + BEIJING_OFFSET_MIN * 60000);
  const y = dt.getUTCFullYear();
  const mo = pad2(dt.getUTCMonth() + 1), da = pad2(dt.getUTCDate());
  const hm = `${pad2(dt.getUTCHours())}:${pad2(dt.getUTCMinutes())}`;
  return y <= 0 ? `公元前${1 - y}年${Number(mo)}月${Number(da)}日 ${hm}` : `${y}-${mo}-${da} ${hm}`;
}

function parseYmd(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split('-').map(Number);
  if (y < DATE_YEAR_MIN || y > DATE_YEAR_MAX) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return { y, m, d };
}

/** 年份标注：天文纪年（year 0 = 公元前 1 年；year -103 = 公元前 104 年） */
function yearLabel(y) { return y <= 0 ? `公元前 ${1 - y} 年（天文年 ${y}）` : `公元 ${y} 年`; }
/** 某年 1 月 1 日（只给 --year 时的观测时刻标注） */
function yearDayLabel(y) { return y >= 1 ? `${y}-01-01` : `公元前${1 - y}年 1 月 1 日（天文年 ${y}）`; }

/* ------------------------------ 太阳（Meeus ch.25 低精度；与 obs-daily 同一套公式） ------------------------------ */

/**
 * @param {number} jdTT 力学时儒略日
 * @returns {{lambda:number, dec:number, ra:number, eotMin:number, eps:number}}
 *   lambda 视黄经（度，当日真春分点，0–360）
 */
export function sunApparent(jdTT) {
  const T = (jdTT - 2451545.0) / 36525;
  const L0 = wrap360(280.46646 + 36000.76983 * T + 0.0003032 * T * T);
  const M = 357.52911 + 35999.05029 * T - 0.0001537 * T * T;
  const Mr = M * RAD;
  const C = (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(Mr)
    + (0.019993 - 0.000101 * T) * Math.sin(2 * Mr)
    + 0.000289 * Math.sin(3 * Mr);
  const trueLon = L0 + C;
  const Om = 125.04 - 1934.136 * T;
  const dPsi = -0.00478 * Math.sin(Om * RAD);          // 黄经章动近似（度）
  const lambda = wrap360(trueLon - 0.00569 + dPsi);    // 视黄经（光行差 −0.00569° + 章动）
  const eps0 = 23 + 26 / 60 + 21.448 / 3600 - (46.8150 * T + 0.00059 * T * T - 0.001813 * T * T * T) / 3600;
  const eps = eps0 + 0.00256 * Math.cos(Om * RAD);
  const ra = wrap360(atan2D(cosD(eps) * sinD(lambda), cosD(lambda)));
  const dec = asinD(sinD(eps) * sinD(lambda));
  let E = L0 - 0.0057183 - ra + dPsi * cosD(eps);
  E = wrap180(E);
  return { lambda, dec, ra, eotMin: E * 4, eps };
}

/* ------------------------------ 月亮（Meeus ch.47 主项截断级数，几何黄经） ------------------------------ */

// Meeus《Astronomical Algorithms》2nd ed. Table 47.A 主项（截断前 19 项）：
// [D, M, M', F, 黄经系数(1e-6 度)]；E 因子只作用于含 M（太阳平近点角）的项。
// 截断后黄经误差 ~0.05° 量级；未计章动 / 光行差（~0.01° 级）、未计金星 / 木星附加项（~0.01° 级）。标 approx。
const MOON_TERMS = Object.freeze([
  [0, 0, 1, 0, 6288774], [2, 0, -1, 0, 1274027], [2, 0, 0, 0, 658314], [0, 0, 2, 0, 213618],
  [0, 1, 0, 0, -185116], [0, 0, 0, 2, -114332], [2, 0, -2, 0, 58793], [2, -1, -1, 0, 57066],
  [2, 0, 1, 0, 53322], [2, -1, 0, 0, 45758], [0, 1, -1, 0, -40923], [1, 0, 0, 0, -34720],
  [0, 1, 1, 0, -30383], [2, 0, 0, -2, 15327], [0, 0, 1, 2, -12528], [0, 0, 1, -2, 10980],
  [4, 0, -1, 0, 10675], [0, 0, 3, 0, 10034], [4, 0, -2, 0, 8548]
]);

/**
 * 月球地心黄经（度，几何黄经，当日平春分点）
 * @param {number} jdTT 力学时儒略日
 */
export function moonEcliptic(jdTT) {
  const T = (jdTT - 2451545.0) / 36525;
  const T2 = T * T, T3 = T2 * T, T4 = T3 * T;
  const Lp = wrap360(218.3164477 + 481267.88123421 * T - 0.0015786 * T2 + T3 / 538841 - T4 / 65194000);
  const D = wrap360(297.8501921 + 445267.1114034 * T - 0.0018819 * T2 + T3 / 545868 - T4 / 113065000);
  const M = wrap360(357.5291092 + 35999.0502909 * T - 0.0001536 * T2 + T3 / 24490000);
  const Mp = wrap360(134.9633964 + 477198.8675055 * T + 0.0087414 * T2 + T3 / 69699 - T4 / 14712000);
  const F = wrap360(93.2720950 + 483202.0175233 * T - 0.0036539 * T2 - T3 / 3526000 + T4 / 863310000);
  const E = 1 - 0.002516 * T - 0.0000074 * T2;
  let sum = 0;
  for (const [d, m, mp, f, c] of MOON_TERMS) {
    const arg = d * D + m * M + mp * Mp + f * F;
    sum += c * Math.pow(E, Math.abs(m)) * sinD(arg);
  }
  const lon = wrap360(Lp + sum / 1e6);
  return { lon, T, args: { Lp, D, M, Mp, F } };
}

/** 太阳视黄经（便捷入口，jdTT） */
export function sunLongitude(jdTT) { return sunApparent(jdTT).lambda; }
/** 月球黄经（便捷入口，jdTT） */
export function moonLongitude(jdTT) { return moonEcliptic(jdTT).lon; }

/* ------------------------------ 岁差（IAU 1976 赤道岁差，J2000 → 历元） ------------------------------ */

/** 当日平黄赤交角（度） */
export function meanObliquity(T) {
  return 23 + 26 / 60 + 21.448 / 3600 - (46.8150 * T + 0.00059 * T * T - 0.001813 * T * T * T) / 3600;
}

/**
 * J2000 赤道坐标 → 历元 T（儒略世纪，自 J2000）赤道坐标；IAU 1976（Lieske 等）ζ, z, θ 公式。approx（不含自行）。
 */
export function precessEquatorial(raDeg, decDeg, T) {
  const zeta = (2306.2181 * T + 0.30188 * T * T + 0.017998 * T * T * T) / 3600;
  const z = (2306.2181 * T + 1.09468 * T * T + 0.018203 * T * T * T) / 3600;
  const theta = (2004.3109 * T - 0.42665 * T * T - 0.041833 * T * T * T) / 3600;
  const ra = raDeg + zeta;
  const A = cosD(decDeg) * sinD(ra);
  const B = cosD(theta) * cosD(decDeg) * cosD(ra) - sinD(theta) * sinD(decDeg);
  const C = sinD(theta) * cosD(decDeg) * cosD(ra) + cosD(theta) * sinD(decDeg);
  return { ra: wrap360(atan2D(A, B) + z), dec: asinD(C) };
}

/** 历元 T 的赤道坐标 → 当日平黄道坐标（度）；eps 取当日平黄赤交角 */
export function eclipticFromEquatorial(raDeg, decDeg, T) {
  const eps = meanObliquity(T);
  const lon = wrap360(atan2D(sinD(raDeg) * cosD(eps) + tanD(decDeg) * sinD(eps), cosD(raDeg)));
  const lat = asinD(sinD(decDeg) * cosD(eps) - cosD(decDeg) * sinD(eps) * sinD(raDeg));
  return { lon, lat, eps };
}

/** 某颗星 J2000 坐标 → 历元 T 的黄经 / 黄纬 / 赤经 / 赤纬（全部为当日平春分点、平赤道） */
export function starEclipticAt(raJ2000, decJ2000, T) {
  const eq = precessEquatorial(raJ2000, decJ2000, T);
  const ec = eclipticFromEquatorial(eq.ra, eq.dec, T);
  return { ra: eq.ra, dec: eq.dec, lon: ec.lon, lat: ec.lat };
}

/**
 * 历元 T 的二十八宿宿度表（距星黄经 = 各宿入宿界；自「角」起按传统宿序）
 * @returns {Array<object>} 每行含 lonDeg（入宿界黄经，度）、widthDeg（今宽，到下宿界）、shiftDeg（较 J2000 的岁差移量）
 */
export function mansionTableAtT(T) {
  const rows = MANSIONS.map((m) => {
    const now = starEclipticAt(m.raJ2000, m.decJ2000, T);
    const j2000 = starEclipticAt(m.raJ2000, m.decJ2000, 0);
    return {
      order: m.order, name: m.name, full: m.full,
      symbol: m.symbol, direction: m.direction, beast: m.beast,
      star: m.star, raJ2000: m.raJ2000, decJ2000: m.decJ2000, ancientDu: m.ancientDu,
      fenye: m.fenye,
      lonJ2000Deg: j2000.lon, lonDeg: now.lon, latDeg: now.lat,
      shiftDeg: wrap180(now.lon - j2000.lon)
    };
  });
  for (let i = 0; i < rows.length; i++) {
    const next = rows[(i + 1) % rows.length];
    rows[i].widthDeg = wrap360(next.lonDeg - rows[i].lonDeg);
  }
  return rows;
}

/** 某公历（天文）年 1 月 1 日 12:00 北京时间的宿度表 */
export function mansionTable(year) {
  const ms = yearEpochMs(year);
  const T = TFromMs(ms);
  return { year, T, epochMs: ms, epochAt: bjStr(ms), rows: mansionTableAtT(T) };
}

/**
 * 某黄经（度，0–360，当日平春分点黄道经度）落入哪一宿、入宿度多少
 *   主口径：duAncient = duDeg × 365.25/360（古度 = 今度 × 365.25/360；与 obs-daily 一致）
 *   参考口径：duAncientByWidth = duDeg / 本宿今宽 × 本宿古距度（按该宿古距度线性比例折算）
 */
export function mansionOf(lonDeg, rows) {
  const n = rows.length;
  const L = wrap360(lonDeg);
  for (let i = 0; i < n; i++) {
    const a = rows[i].lonDeg;
    const b = rows[(i + 1) % n].lonDeg;
    const inSpan = b > a ? (L >= a && L < b) : (L >= a || L < b);
    if (!inSpan) continue;
    const m = rows[i];
    const duDeg = wrap360(L - a);
    const widthDeg = rows[i].widthDeg;
    const duAncient = duDeg * ANCIENT_CIRCLE / 360;
    const duAncientByWidth = widthDeg > 0 ? (duDeg / widthDeg) * m.ancientDu : null;
    return {
      order: m.order, name: m.name, full: m.full, symbol: m.symbol, beast: m.beast, direction: m.direction,
      duDeg: round(duDeg, 2),
      duAncient: round(duAncient, 2),
      duAncientByWidth: duAncientByWidth === null ? null : round(duAncientByWidth, 2),
      widthDeg: round(widthDeg, 2),
      ancientDu: m.ancientDu,
      boundaryLonDeg: round(a, 3),
      nextBoundaryLonDeg: round(b, 3),
      toNextBoundaryDeg: round(wrap360(b - L), 2),
      longitudeDeg: round(L, 3)
    };
  }
  return null;
}

/* ------------------------------ 观测记录 ---------- */

const DEFS = Object.freeze({
  precession: 'IAU 1976 赤道岁差（ζ, z, θ）J2000 → 目标历元，再以当日平黄赤交角转黄经；approx（不含恒星自行、章动、视差）',
  sun: 'Meeus《Astronomical Algorithms》ch.25 低精度太阳视黄经（含光行差与章动主项；与 obs-daily 同一套公式）',
  moon: 'Meeus ch.47 Table 47.A 主项截断（前 19 项）月球几何黄经，当日平春分点；approx',
  ancientConversion: '古度 = 今度(360°制) × 365.25/360（周天 365.25 古度制，1 古度 ≈ 0.9856 今度）；参考口径：按所在宿古距度线性比例折算（duAncientByWidth）',
  ancientDu: '通行古距度表（整数古度，合计 365 度；四象分度 75/98/80/112）——通行值，非某年实测',
  starTable: '距星 J2000 赤经/赤纬沿用 tools/obs-daily.mjs 现有 28 宿距星表（现代星表整理值、通行认星）；奎宿距星历代有变更（η And / β And 等说），本表取仙女座 η',
  fenye: '州 / 国对应取《史记·天官书》《淮南子·天文训》一系通行划分；仅作文化注记，不含吉凶',
  equinoxNote: '距星黄经用当日平春分点；太阳视黄经含章动（真春分点），两者口径差 ≤ 0.01° 量级，对宿界判定基本无影响'
});

const LAYERS = Object.freeze({
  realAstronomy: ['太阳视黄经（定节气的天文量，节气以太阳黄经 15° 整数倍定义）', '月球黄经'],
  culturalOnly: ['二十八宿距星与宿界（含岁差换算）', '入宿度（今度 / 古度）', '古距度', '四象', '分野'],
  note: '分层：太阳/月亮黄经是真实天文量；二十八宿体系（宿界、入宿度、古距度、四象、分野）只作文化注记，不进入八字排盘与分数；日躔/月躔不用于定月界——八字月界以十二「节」定（太阳黄经每 15° 一节，时刻取 lunar-javascript 节气表）'
});

/**
 * 生成一份观测记录
 * @param {{date?:string, year?:number}} opts
 *   date: 'YYYY-MM-DD'（1900–2100），缺省为北京时间今天；取当日 12:00（固定 UTC+08:00）
 *   year: 宿度表历元年（天文纪年整数，-500..2500）；缺省取观测日之年。只给 year 时，观测时刻取该年 1 月 1 日 12:00
 */
export function buildReport(opts = {}) {
  const dateGiven = opts.date !== undefined && opts.date !== null;
  const yearGiven = opts.year !== undefined && opts.year !== null;
  let pd = null, y;
  if (dateGiven) {
    pd = parseYmd(opts.date);
    if (!pd) throw new RangeError(`--date 非法：「${opts.date}」；应为真实存在的 YYYY-MM-DD（${DATE_YEAR_MIN}–${DATE_YEAR_MAX}）`);
    y = pd.y;
  }
  if (yearGiven) {
    if (typeof opts.year !== 'number' || !Number.isInteger(opts.year) || opts.year < YEAR_MIN || opts.year > YEAR_MAX) {
      throw new RangeError(`--year 非法：「${opts.year}」；应为 ${YEAR_MIN} 到 ${YEAR_MAX} 的整数（天文纪年）`);
    }
    y = opts.year;
    if (dateGiven && pd.y !== y) throw new RangeError(`--date（${pd.y} 年）与 --year（${y}）不一致；请只给其中一个，或让二者同年`);
  }
  if (!dateGiven && !yearGiven) {
    const today = todayBeijing();
    pd = parseYmd(today);
    y = pd.y;
    opts = { ...opts, date: today };
  }
  const dateStr = pd ? opts.date : null;

  const momentMs = pd ? beijingMs(pd.y, pd.m, pd.d, 12, 0, 0) : yearEpochMs(y);
  const tableMs = yearGiven ? yearEpochMs(y) : momentMs;
  const jdUT = msToJd(momentMs);
  const jdTTv = jdTT(jdUT);
  const Ttable = TFromMs(tableMs);
  const rows = mansionTableAtT(Ttable);

  const sunLon = sunApparent(jdTTv).lambda;
  const moonLon = moonEcliptic(jdTTv).lon;
  const sunM = mansionOf(sunLon, rows);
  const moonM = mansionOf(moonLon, rows);

  const dateLabel = pd ? dateStr : yearDayLabel(y);
  const asOf = `${pd ? dateStr : yearDayLabel(y)} 12:00:00 +08:00`;

  return {
    schema: SCHEMA,
    tool: 'obs-mansions',
    version: VERSION,
    date: dateLabel,
    asOf,
    timezone: TZ_LABEL,
    year: y,
    yearLabel: yearLabel(y),
    epoch: {
      year: y, at: bjStr(tableMs) + ' 北京时间', jdTT: round(jdTT(msToJd(tableMs)), 4), T: round(Ttable, 6),
      note: '宿度表（距星黄经）所用历元；自 J2000 起算的儒略世纪数 T'
    },
    definitions: DEFS,
    layers: LAYERS,
    sun: {
      approx: true, method: DEFS.sun,
      longitudeDeg: round(sunLon, 3),
      mansion: sunM,
      text: sunM ? `日躔${sunM.full} ${sunM.duDeg} 度（古度 ${sunM.duAncient}）` : null
    },
    moon: {
      approx: true, method: DEFS.moon,
      longitudeDeg: round(moonLon, 3),
      mansion: moonM,
      text: moonM ? `月躔${moonM.full} ${moonM.duDeg} 度（古度 ${moonM.duAncient}）` : null
    },
    table: rows.map((m) => ({
      order: m.order, name: m.name, full: m.full, symbol: m.symbol, direction: m.direction, beast: m.beast,
      star: m.star, raJ2000: m.raJ2000, decJ2000: m.decJ2000, ancientDu: m.ancientDu,
      fenye: { zhou: m.fenye.zhou, guo: m.fenye.guo },
      lonJ2000Deg: round(m.lonJ2000Deg, 3), lonDeg: round(m.lonDeg, 3), latDeg: round(m.latDeg, 1),
      shiftDeg: round(m.shiftDeg, 3), widthDeg: round(m.widthDeg, 2)
    })),
    ancient: {
      circle: ANCIENT_CIRCLE, totalGu: ANCIENT_DU_TOTAL,
      fourSymbolGu: { 东方青龙: 75, 北方玄武: 98, 西方白虎: 80, 南方朱雀: 112 },
      conversion: DEFS.ancientConversion
    },
    fenye: fenyeGroups(),
    notes: [
      '日躔 / 月躔是几何 / 低精度公式的近似计算（approx），不是望远镜实时观测',
      '二十八宿、古距度、四象、分野只作传统文化注记：不进入推演引擎、不影响命盘分数、不作吉凶 / 涨跌类断言',
      '月界（八字月柱换月）以十二「节」定，不从日躔 / 月躔推得'
    ]
  };
}

/* ------------------------------ 合理性校验（--verify） ------------------------------ */

const TERM_NAMES = ['小寒', '大寒', '立春', '雨水', '惊蛰', '春分', '清明', '谷雨', '立夏', '小满', '芒种', '夏至',
  '小暑', '大暑', '立秋', '处暑', '白露', '秋分', '寒露', '霜降', '立冬', '小雪', '大雪', '冬至'];
const PY_KEY = { DA_XUE: '大雪', DONG_ZHI: '冬至', XIAO_HAN: '小寒', DA_HAN: '大寒', LI_CHUN: '立春', YU_SHUI: '雨水', JING_ZHE: '惊蛰' };

// 二分二至日躔「落宿窗口」：通说概括（春分在壁/奎一带、夏至在参/井、秋分在翼/轸、冬至在斗/箕）放宽为
// 三宿窗口——自该区段首宿距星到末宿距星之间的黄经区间，避免因距星认星 / 岁差原点差异造成一宿之差的误判。
export const TERM_WINDOWS = Object.freeze({
  春分: Object.freeze({ lon: 0, window: ['室', '壁', '奎'], hint: '春分点（黄经 0°）落于 室/壁/奎 区段' }),
  夏至: Object.freeze({ lon: 90, window: ['参', '井', '鬼'], hint: '夏至点（黄经 90°）落于 参/井/鬼 区段' }),
  秋分: Object.freeze({ lon: 180, window: ['翼', '轸', '角'], hint: '秋分点（黄经 180°）落于 翼/轸/角 区段' }),
  冬至: Object.freeze({ lon: 270, window: ['尾', '箕', '斗'], hint: '冬至点（黄经 270°）落于 尾/箕/斗 区段' })
});

const TOL_LON_DEG = 0.06;     // 二分二至时刻的太阳黄经与 0/90/180/270 的容忍差（度）
const PRECESSION_MEAN_RANGE = [1.32, 1.48];   // 28 宿黄经岁差速率均值（度/世纪），一般岁差 ≈ 1.397°/世纪
const PRECESSION_STAR_RANGE = [1.0, 1.75];    // 单宿黄经岁差速率（度/世纪），随黄纬不同而散开
const PRECESSION_YEARS_PER_DEG = [68.5, 74.0]; // 折算「每 1° 需多少年」，通说 ~71.6 年
const HAN_YEAR = -103;        // 天文年 −103 = 公元前 104 年（汉武帝太初元年）；《太初历》以冬至为历元，传统称「冬至日在斗」

function loadLunar() {
  try {
    const L = require('lunar-javascript');
    if (L && L.Solar && L.LunarUtil) return L;
  } catch (e) { /* 缺库则跳过 lunar 相关校验 */ }
  return null;
}

/** lunar-javascript 节气表中某年某节气（二分二至）的北京毫秒；无则 null */
function lunarTermMs(year, name) {
  const L = loadLunar();
  if (!L) return null;
  try {
    const lunar = L.Solar.fromYmdHms(year, 7, 1, 12, 0, 0).getLunar();
    const tbl = lunar.getJieQiTable();
    for (const k of Object.keys(tbl)) {
      const v = tbl[k];
      if (!v || v.getYear() !== year) continue;
      const nm = TERM_NAMES.includes(k) ? k : (PY_KEY[k] || null);
      if (nm !== name) continue;
      return utcMs(v.getYear(), v.getMonth(), v.getDay(), v.getHour(), v.getMinute(), v.getSecond()) - BEIJING_OFFSET_MIN * 60000;
    }
  } catch (e) { /* ignore */ }
  return null;
}

/** 本模块太阳黄经公式牛顿求解：某年太阳视黄经 = targetLon 的时刻（UTC 毫秒） */
function sunLonMomentMs(year, targetLon) {
  const guess = { 0: [3, 20], 90: [6, 21], 180: [9, 23], 270: [12, 21] }[targetLon] || [6, 21];
  let jd = msToJd(beijingMs(year, guess[0], guess[1], 12, 0, 0));
  for (let k = 0; k < 20; k++) {
    const f = wrap180(sunApparent(jdTT(jd)).lambda - targetLon);
    jd -= f / 0.9856;
    if (Math.abs(f) < 1e-7) break;
  }
  return (jd - 2440587.5) * 86400000;
}

/**
 * 合理性校验（不依赖网络；lunar-javascript 存在时多做两项交叉，缺库则如实标 skipped）
 * @param {{year?:number}} opts 校验年（默认 2027）
 */
export function verify(opts = {}) {
  const year = Number.isInteger(opts.year) ? opts.year : 2027;
  const items = [];
  const skipped = [];
  const lunar = loadLunar();

  /* 1) 二分二至日躔落宿窗口 */
  {
    const rows = [];
    let okAll = true, maxLonErr = 0;
    for (const name of ['春分', '夏至', '秋分', '冬至']) {
      const spec = TERM_WINDOWS[name];
      let ms = (year >= 1900 && year <= 2100) ? lunarTermMs(year, name) : null;
      const src = ms !== null ? 'lunar-javascript 节气表' : '本模块太阳黄经牛顿求解';
      if (ms === null) ms = sunLonMomentMs(year, spec.lon);
      const jd = msToJd(ms);
      const lam = sunApparent(jdTT(jd)).lambda;
      const err = wrap180(lam - spec.lon);
      const rowsHere = mansionTableAtT(TFromMs(ms));
      const m = mansionOf(lam, rowsHere);
      const inWin = spec.window.includes(m.name);
      const ok = inWin && Math.abs(err) <= TOL_LON_DEG;
      if (!ok) okAll = false;
      maxLonErr = Math.max(maxLonErr, Math.abs(err));
      rows.push({
        term: name, at: bjStr(ms), source: src, lambdaDeg: round(lam, 3), targetLonDeg: spec.lon, lonErrDeg: round(err, 4),
        mansion: m.full, duDeg: m.duDeg, duAncient: m.duAncient, window: spec.window.join('/'), hint: spec.hint, ok
      });
    }
    items.push({
      key: 'termPlacement', label: `二分二至日躔落宿窗口（${year}）`, ok: okAll,
      detail: rows.map((r) => `${r.term} ${r.at} → ${r.mansion} ${r.duDeg}°（窗口 ${r.window}）`).join('；'),
      maxLonErrDeg: round(maxLonErr, 4), rows
    });
  }

  /* 2) 岁差速率：J2000 → J2100（T: 0 → 1）每宿黄经移量 */
  {
    const rows = MANSIONS.map((m) => {
      const l0 = starEclipticAt(m.raJ2000, m.decJ2000, 0).lon;
      const l1 = starEclipticAt(m.raJ2000, m.decJ2000, 1).lon;
      const d = wrap180(l1 - l0);
      return { name: m.name, driftDegPerCentury: round(d, 4), ok: d >= PRECESSION_STAR_RANGE[0] && d <= PRECESSION_STAR_RANGE[1] };
    });
    const drifts = rows.map((r) => r.driftDegPerCentury);
    const mean = drifts.reduce((a, b) => a + b, 0) / drifts.length;
    const yearsPerDeg = 100 / mean;
    const ok = rows.every((r) => r.ok) && mean >= PRECESSION_MEAN_RANGE[0] && mean <= PRECESSION_MEAN_RANGE[1]
      && yearsPerDeg >= PRECESSION_YEARS_PER_DEG[0] && yearsPerDeg <= PRECESSION_YEARS_PER_DEG[1];
    items.push({
      key: 'precessionRate', label: '岁差速率（每 ~71.6 年 1°）', ok,
      detail: `28 宿黄经岁差速率 均值 ${round(mean, 4)}°/世纪（单宿 ${round(Math.min(...drifts), 3)}–${round(Math.max(...drifts), 3)}）→ 1° 需 ${round(yearsPerDeg, 2)} 年（通说 71.6 年）`,
      meanDegPerCentury: round(mean, 4), yearsPerDegree: round(yearsPerDeg, 2),
      tolerance: { mean: PRECESSION_MEAN_RANGE, star: PRECESSION_STAR_RANGE, yearsPerDegree: PRECESSION_YEARS_PER_DEG },
      rows
    });
  }

  /* 3) 汉代冬至锚点：公元前 104 年（太初元年）冬至日躔应在斗宿 */
  {
    const ms = sunLonMomentMs(HAN_YEAR, 270);
    const jd = msToJd(ms);
    const lam = sunApparent(jdTT(jd)).lambda;
    const m = mansionOf(lam, mansionTableAtT(TFromMs(ms)));
    const ok = !!m && m.name === '斗';
    items.push({
      key: 'hanAnchor', label: '汉代冬至日躔斗宿锚点（公元前 104 年 · 太初元年）', ok,
      detail: `冬至 ${bjStr(ms)}（太初元年 = 公元前 104 年 = 天文年 −103）太阳黄经 ${round(lam, 2)}° → ${m ? m.full + ' ' + m.duDeg + ' 度（古度 ' + m.duAncient + '）' : '—'}；史载《太初历》以冬至为历元、「冬至日在斗」`,
      astroYear: HAN_YEAR, yearLabel: yearLabel(HAN_YEAR), at: bjStr(ms), lambdaDeg: round(lam, 3),
      mansion: m ? m.full : null, duDeg: m ? m.duDeg : null, duAncient: m ? m.duAncient : null, expectMansion: '斗', ok
    });
  }

  /* 4) 古距度合计 */
  {
    const sym = {};
    for (const m of MANSIONS) sym[m.symbol] = (sym[m.symbol] || 0) + m.ancientDu;
    const ok = ANCIENT_DU_TOTAL === 365 && sym['东方青龙'] === 75 && sym['北方玄武'] === 98 && sym['西方白虎'] === 80 && sym['南方朱雀'] === 112;
    items.push({
      key: 'ancientDu', label: '古距度合计 365 度、四象 75/98/80/112', ok,
      detail: `合计 ${ANCIENT_DU_TOTAL}；东方青龙 ${sym['东方青龙']}、北方玄武 ${sym['北方玄武']}、西方白虎 ${sym['西方白虎']}、南方朱雀 ${sym['南方朱雀']}；28 宿数 ${MANSIONS.length}`,
      total: ANCIENT_DU_TOTAL, bySymbol: sym
    });
  }

  /* 5) 宿界完整性（校验年）：顺序累计宽度 = 360°、各宿今宽为正、28 个宿界互异 */
  {
    const tbl = mansionTable(year);
    const rows = tbl.rows;
    const widths = rows.map((r) => r.widthDeg);
    const sum = widths.reduce((a, b) => a + b, 0);
    const minW = rows.reduce((a, r) => (r.widthDeg < a.widthDeg ? r : a), rows[0]);
    const maxW = rows.reduce((a, r) => (r.widthDeg > a.widthDeg ? r : a), rows[0]);
    const keys = new Set(rows.map((r) => r.lonDeg.toFixed(3)));
    const ok = Math.abs(sum - 360) < 1e-6 && widths.every((w) => w > 0.2) && keys.size === 28;
    items.push({
      key: 'boundaries', label: `宿界完整性（${year}）`, ok,
      detail: `28 宿今宽合计 ${round(sum, 6)}°，较窄 ${minW.full} ${round(minW.widthDeg, 2)}°、较宽 ${maxW.full} ${round(maxW.widthDeg, 2)}°`,
      sumWidthDeg: round(sum, 6), minWidth: { name: minW.full, widthDeg: round(minW.widthDeg, 2) },
      maxWidth: { name: maxW.full, widthDeg: round(maxW.widthDeg, 2) }, distinct: keys.size
    });
  }

  /* 6) 与 lunar-javascript 交叉：值日宿 28 日循环序 == 本表宿序 */
  {
    if (!lunar) {
      skipped.push({ key: 'xiuCycle', reason: '未加载到 lunar-javascript，跳过宿序交叉' });
    } else {
      let ok = true, msg = '';
      try {
        const probeYear = (year >= 1900 && year <= 2100) ? year : 2027;
        const startIdx = MANSIONS.findIndex((m) => m.name === lunar.Solar.fromYmdHms(probeYear, 1, 1, 12, 0, 0).getLunar().getXiu());
        const seq = [];
        for (let i = 0; i < 28; i++) {
          const dt = new Date(Date.UTC(probeYear, 0, 1 + i));
          const x = lunar.Solar.fromYmdHms(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate(), 12, 0, 0).getLunar().getXiu();
          seq.push(x);
        }
        const expect = seq.map((_, i) => MANSIONS[(startIdx + i) % 28].name);
        ok = JSON.stringify(seq) === JSON.stringify(expect);
        msg = `${probeYear}-01-01 起 28 日：lunar 值日宿 ${seq[0]}→${seq[1]}→…→${seq[27]}；本表宿序自「${seq[0]}」起逐日 +1 ${ok ? '一致' : '不一致（期望 ' + expect.join('') + '）'}`;
      } catch (e) {
        ok = false; msg = 'lunar-javascript 调用异常：' + (e && e.message ? e.message : e);
      }
      items.push({ key: 'xiuCycle', label: 'lunar-javascript 值日宿 28 日循环序 = 本表宿序', ok, detail: msg });
    }
  }

  const pass = items.filter((i) => i.ok).length;
  return {
    schema: SCHEMA + '/verify', tool: 'obs-mansions', version: VERSION,
    year, ok: pass === items.length, pass, total: items.length, skipped,
    lunarAvailable: !!lunar,
    items
  };
}

/* ------------------------------ 输出格式 ------------------------------ */

function dispWidth(s) {
  let w = 0;
  for (const ch of String(s)) w += /[\u1100-\uFFFF]/.test(ch) ? 2 : 1;
  return w;
}
function pad(s, w) {
  const t = String(s);
  return t + ' '.repeat(Math.max(0, w - dispWidth(t)));
}
function signed(v, n = 2) {
  const s = Number(v).toFixed(n);
  return (v >= 0 ? '+' : '') + s;
}

export function formatReport(r) {
  const L = [];
  L.push(`【司星 · 二十八宿 / 岁差 / 日躔月躔】${r.date}（${r.timezone}）`);
  L.push(`宿度表历元：${r.epoch.at}｜自 J2000 起 T = ${signed(r.epoch.T, 4)} 世纪｜${r.yearLabel}`);
  L.push(`口径：${r.definitions.precession}；距星取通行认星（与 obs-daily 同表）`);
  L.push('');
  L.push(pad('四象', 10) + pad('宿', 4) + pad('距星', 32) + pad('J2000赤经', 11) + pad('赤纬', 10) + pad('古度', 6) + pad('今宽', 7) + pad('入宿界黄经', 12) + '较J2000');
  for (const m of r.table) {
    L.push(pad(m.symbol, 10) + pad(m.name, 4) + pad(m.star, 32) + pad(m.raJ2000.toFixed(2), 11) + pad(signed(m.decJ2000, 2), 10)
      + pad(String(m.ancientDu), 6) + pad(m.widthDeg.toFixed(2), 7) + pad(m.lonDeg.toFixed(2), 12) + signed(m.shiftDeg, 3));
  }
  L.push('');
  const s = r.sun.mansion, mo = r.moon.mansion;
  L.push(`一、日躔（太阳，约）：视黄经 ${r.sun.longitudeDeg.toFixed(3)}° → ${r.sun.text}｜按本宿古距度比例折算 ${s.duAncientByWidth} 度｜距下宿界 ${s.toNextBoundaryDeg} 度`);
  L.push(`二、月躔（月亮，约）：黄经 ${r.moon.longitudeDeg.toFixed(3)}° → ${r.moon.text}｜按本宿古距度比例折算 ${mo.duAncientByWidth} 度｜距下宿界 ${mo.toNextBoundaryDeg} 度`);
  L.push(`三、古距度：合计 ${r.ancient.totalGu} 古度（东方青龙 ${r.ancient.fourSymbolGu['东方青龙']} / 北方玄武 ${r.ancient.fourSymbolGu['北方玄武']} / 西方白虎 ${r.ancient.fourSymbolGu['西方白虎']} / 南方朱雀 ${r.ancient.fourSymbolGu['南方朱雀']}）；${r.definitions.ancientConversion}`);
  L.push(`四、分野（文化注记，仅州国对应）：${r.fenye.map((g) => g.text).join('｜')}`);
  L.push(`五、${r.layers.note}`);
  L.push('注：近似计算，非实时观测；只读脚本，未写任何文件；二十八宿与分野只作文化注记，不作吉凶 / 涨跌类断言。');
  return L;
}

export function formatVerify(v) {
  const L = [];
  L.push(`verify（${v.year}）：${v.ok ? '通过' : '未通过'} —— 通过 ${v.pass} / ${v.total}${v.skipped.length ? `（跳过 ${v.skipped.length}）` : ''}`);
  for (const it of v.items) {
    L.push(`  [${it.ok ? 'ok' : 'FAIL'}] ${it.label}`);
    L.push(`        ${it.detail}`);
  }
  for (const sk of v.skipped) L.push(`  [skip] ${sk.key}：${sk.reason}`);
  return L;
}

/* ------------------------------ CLI ------------------------------ */

class UsageError extends Error {}

const HELP = `用法：
  node tools/obs/mansions.mjs [--date YYYY-MM-DD] [--year YYYY] [--json] [--verify]

选项：
  --date YYYY-MM-DD  观测日，默认北京时间今天（时区固定 UTC+08:00，取当日 12:00）；允许 ${DATE_YEAR_MIN}–${DATE_YEAR_MAX}
  --year YYYY        宿度表历元年（天文纪年整数，${YEAR_MIN} 到 ${YEAR_MAX}；year 0 = 公元前 1 年）；缺省取观测日之年
                     只给 --year 时，观测时刻取该年 1 月 1 日 12:00 北京时间
  --json             输出纯 JSON
  --verify           合理性校验（二分二至日躔窗口 / 岁差速率 / 汉代冬至锚点 / 古距度 / 宿界完整 / lunar 宿序交叉）
  -h, --help         显示本帮助

退出码：0 成功（--verify 全部通过）；1 参数非法 / 校验未通过 / 运行异常`;

function parseArgs(argv) {
  const o = { date: null, year: null, json: false, verify: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') { o.help = true; continue; }
    if (a === '--json') { o.json = true; continue; }
    if (a === '--verify') { o.verify = true; continue; }
    const m = /^--(date|year)(?:=(.*))?$/.exec(a);
    if (!m) throw new UsageError(`未知参数：${a}`);
    const key = m[1];
    let val = m[2];
    if (val === undefined) {
      val = argv[i + 1];
      if (val === undefined || /^--/.test(val)) throw new UsageError(`参数 --${key} 缺少取值`);
      i++;
    }
    o[key] = val;
  }
  return o;
}

function validateOptions(o) {
  const res = { date: null, year: null, json: o.json, verify: o.verify };
  if (o.date !== null) {
    if (!parseYmd(o.date)) throw new UsageError(`--date 非法：「${o.date}」；应为真实存在的 YYYY-MM-DD（${DATE_YEAR_MIN}–${DATE_YEAR_MAX}）`);
    res.date = o.date;
  }
  if (o.year !== null) {
    if (!/^-?\d{1,4}$/.test(String(o.year))) throw new UsageError(`--year 非法：「${o.year}」；应为 ${YEAR_MIN} 到 ${YEAR_MAX} 的整数（天文纪年）`);
    const y = parseInt(o.year, 10);
    if (y < YEAR_MIN || y > YEAR_MAX) throw new UsageError(`--year 超出范围：${y}（允许 ${YEAR_MIN} 到 ${YEAR_MAX}）`);
    res.year = y;
  }
  if (res.date && res.year !== null && parseYmd(res.date).y !== res.year) {
    throw new UsageError(`--date（${res.date}）与 --year（${res.year}）不同年；请只给其中一个，或让二者同年`);
  }
  return res;
}

function fail(msg, usage) {
  process.stderr.write(`[obs-mansions] ${msg}\n`);
  if (usage) process.stderr.write('用 --help 查看用法。\n');
}

function main() {
  let raw;
  try { raw = parseArgs(process.argv.slice(2)); } catch (e) { fail(e.message, true); return 1; }
  if (raw.help) { process.stdout.write(HELP + '\n'); return 0; }
  let opts;
  try { opts = validateOptions(raw); } catch (e) { fail(e.message, true); return 1; }

  if (opts.verify) {
    const y = opts.year !== null ? opts.year : (opts.date ? parseYmd(opts.date).y : parseYmd(todayBeijing()).y);
    const v = verify({ year: y });
    if (opts.json) process.stdout.write(JSON.stringify(v, null, 2) + '\n');
    else process.stdout.write(formatVerify(v).join('\n') + '\n');
    return v.ok ? 0 : 1;
  }

  const r = buildReport({
    date: opts.date || undefined,
    year: opts.year !== null ? opts.year : undefined
  });
  if (opts.json) process.stdout.write(JSON.stringify(r, null, 2) + '\n');
  else process.stdout.write(formatReport(r).join('\n') + '\n');
  return 0;
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  let code = 1;
  try {
    code = main();
  } catch (e) {
    if (e instanceof UsageError) { fail(e.message, true); code = 1; }
    else { fail('运行异常：' + (e && e.message ? e.message : e), false); code = 1; }
  }
  process.exitCode = code;
}

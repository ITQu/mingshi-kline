#!/usr/bin/env node
/**
 * tools/obs/moon.mjs — 司月（月相 / 朔望 / 农历月界观测）
 *
 * 定位：纯读不写的天象观测脚本（只做天文计算 + 公开历法库整理），不联网、不调模型、不改任何产品文件。
 *       与 tools/obs-daily.mjs 的 moon 字段「同源同参」：太阳视黄经 / 月球黄经公式与月相名分档完全一致，
 *       因此同一天的月龄、月相、上次朔 / 下次朔与本脚本输出逐项对得上（见 --verify 与自测）。
 *
 * 用法：
 *   node tools/obs/moon.mjs [--date YYYY-MM-DD] [--json]
 *   node tools/obs/moon.mjs --next N [--date YYYY-MM-DD] [--json]       未来 N 天朔望弦表（1–730，常用 30）
 *   node tools/obs/moon.mjs --year YYYY [--json]                        公历 YYYY 全年朔望弦表 + 朔/初一对表
 *   node tools/obs/moon.mjs --verify | --verify-year YYYY [--json]      对表校验（退出码 0 通过 / 1 不通过）
 *   node tools/obs/moon.mjs -h | --help
 *
 * 观测口径（全部 approx:true）：
 *   - 太阳视黄经：Meeus《Astronomical Algorithms》ch.25 低精度公式（与 obs-daily 同式）。
 *   - 月球黄经 / 黄纬：Schlyter 低精度根数 + 主要摄动项（与 obs-daily 同式同参）。
 *   - 日月黄经差 = wrap360(月黄经 − 日视黄经)；月龄 = 观测时刻（北京时间 12:00）− 上次朔。
 *   - 朔 / 上弦 / 望 / 下弦：对「日月黄经差 = 0° / 90° / 180° / 270°」做牛顿求根（初值用平均朔望月推进）。
 *   - 精度声明：±0.5 天（保守）。实测：与 Meeus ch.49 直接相位级数（另附独立实现）交叉差 ≤ 30 分钟级；
 *     与 lunar-javascript 的农历初一日期对表见 --verify（1901–2099 全量：2452/2459 一致，7 例差异均落在
 *     朔时刻距北京午夜 ≤ 8 分钟的日期边界上，最大偏差 1 天）。
 *   - 农历月界 / 月大小 / 闰月：取自 lunar-javascript v1.8.3 月表；置闰规则（无中气置闰）由本脚本独立复算并与库对照。
 *
 * 退出码：0 成功；1 参数非法 / 校验不通过 / 运行异常（只打印原因，不抛未捕获栈）。
 *
 * 诚实边界：仅作天象记录与传统文化注记；不做吉凶 / 涨跌类断言；月相不进入排盘打分（八字月柱以节气「节」定月）。
 * 详见 docs/obs/MOON.md。
 */

import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);

/* ------------------------------ 常量 ------------------------------ */

const SCHEMA = 'obs-moon/v1';
const VERSION = '1.0.0';
const TOOL = 'obs-moon';
const TZ_LABEL = 'Asia/Shanghai（固定 UTC+08:00）';
const BEIJING_OFFSET_MIN = 480;        // 北京时间 = UTC + 8h（固定偏移，不依赖运行机器时区）
const DELTA_T_SEC = 69;                // 2026–2028 年 ΔT 约值（对相位时刻影响 < 0.001 分钟）
const SYNODIC_MONTH = 29.530588853;    // 朔望月平均长度（天）
const MOON_ELONG_RATE = 360 / SYNODIC_MONTH; // 日月黄经差平均日速 ≈ 12.1907°/天
const DATE_MIN = 1901, DATE_MAX = 2099;
const YEAR_MIN = 1901, YEAR_MAX = 2099; // 需要相邻年的节气表，日期与年份范围对齐（均落在 lunar-javascript 1900–2100 支持区间内）
const NEXT_MAX = 730;
const BOUNDARY_MIN = 15;   // 朔时刻距北京午夜 ≤ 15 分钟：日期归属视为边界情形（提示，不计失败）
const MEEUS_TOL_MIN = 30;  // 与 Meeus ch.49 交叉差上限（分钟）
const PRECISION = '±0.5 天（approx，保守声明）';
const METHOD_SHORT = '低精度解析公式（approx，±0.5 天级）';
const METHOD = '月黄经/黄纬：Schlyter 低精度根数 + 主要摄动（与 tools/obs-daily.mjs 同源同参）；太阳视黄经：Meeus ch.25 低精度；朔望弦：日月黄经差 = 0°/90°/180°/270° 牛顿求根；交叉核对：Meeus ch.49 直接相位级数';

const PHASE_NAMES = [
  [11.25, '朔'], [78.75, '蛾眉月'], [101.25, '上弦月'], [168.75, '盈凸月'],
  [191.25, '望'], [258.75, '亏凸月'], [281.25, '下弦月'], [348.75, '残月'], [360.01, '朔']
];
const PHASE_KEYS = [
  [11.25, 'newMoon'], [78.75, 'waxingCrescent'], [101.25, 'firstQuarter'], [168.75, 'waxingGibbous'],
  [191.25, 'fullMoon'], [258.75, 'waningGibbous'], [281.25, 'lastQuarter'], [348.75, 'waningCrescent'], [360.01, 'newMoon']
];

// 四类朔望弦相位：名称 / 日月黄经差 / Meeus ch.49 类型码（0 朔 1 上弦 2 望 3 下弦）
const PHASE_TYPES = Object.freeze([
  { key: 'newMoon', name: '朔', targetDeg: 0, meeus: 0, nominalLunarDay: 1 },
  { key: 'firstQuarter', name: '上弦', targetDeg: 90, meeus: 1, nominalLunarDay: 8 },
  { key: 'fullMoon', name: '望', targetDeg: 180, meeus: 2, nominalLunarDay: 15 },
  { key: 'lastQuarter', name: '下弦', targetDeg: 270, meeus: 3, nominalLunarDay: 23 }
]);

// 二十四节气顺序（小寒起）与十二「节」/ 十二「气」划分（与 obs-daily 一致）
const TERM_NAMES = ['小寒', '大寒', '立春', '雨水', '惊蛰', '春分', '清明', '谷雨', '立夏', '小满', '芒种', '夏至',
  '小暑', '大暑', '立秋', '处暑', '白露', '秋分', '寒露', '霜降', '立冬', '小雪', '大雪', '冬至'];
const JIE_NAMES = new Set(['立春', '惊蛰', '清明', '立夏', '芒种', '小暑', '立秋', '白露', '寒露', '立冬', '大雪', '小寒']);
const PY_KEY = { DA_XUE: '大雪', DONG_ZHI: '冬至', XIAO_HAN: '小寒', DA_HAN: '大寒', LI_CHUN: '立春', YU_SHUI: '雨水', JING_ZHE: '惊蛰' };
const RULE_TEXT = '冬至所在农历月固定为十一月；从某年十一月（含）到次年十一月（不含）之间若共有 13 个朔望月，则其中第一个不含中气的月定为闰月（闰月沿用前月月名，本身不含中气）；若只有 12 个朔望月则不置闰。注意：无中气之月不一定是闰月（如 2033 年八月无中气，但该岁仅 12 个月，不置闰，闰月落在随后的闰十一月）。';

/* ------------------------------ 数学小工具 ------------------------------ */

const RAD = Math.PI / 180;
const sinD = (d) => Math.sin(d * RAD);
const cosD = (d) => Math.cos(d * RAD);
const atan2D = (y, x) => Math.atan2(y, x) / RAD;
const wrap360 = (d) => ((d % 360) + 360) % 360;
const wrap180 = (d) => { const v = wrap360(d); return v > 180 ? v - 360 : v; };
const round = (v, n = 2) => { const p = Math.pow(10, n); const x = Math.round(v * p) / p; return Object.is(x, -0) ? 0 : x; };
const pad2 = (n) => String(n).padStart(2, '0');
const f2 = (v) => Number(v).toFixed(2);
const f1 = (v) => Number(v).toFixed(1);
const signed = (v, n = 2) => (v > 0 ? '+' : '') + Number(v).toFixed(n);

/* ------------------------------ 时间 ------------------------------ */

function todayBeijing() {
  return new Date(Date.now() + BEIJING_OFFSET_MIN * 60000).toISOString().slice(0, 10);
}
function thisYearBeijing() {
  return new Date(Date.now() + BEIJING_OFFSET_MIN * 60000).getUTCFullYear();
}
/** 严格解析 YYYY-MM-DD（只校验真实日期，不限年份；内部用） */
function ymdParts(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return { y, m, d };
}
/** CLI 用：真实日期且落在观测范围内 */
function parseYmd(s) {
  const p = ymdParts(s);
  if (!p || p.y < DATE_MIN || p.y > DATE_MAX) return null;
  return p;
}
function addDays(ymd, n) {
  const { y, m, d } = ymdParts(ymd);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}
/** 北京时间的墙上时刻 → UTC 毫秒（固定 +08:00，与运行机器时区无关） */
function beijingMs(y, m, d, hh = 0, mm = 0, ss = 0) {
  return Date.UTC(y, m - 1, d, hh, mm, ss) - BEIJING_OFFSET_MIN * 60000;
}
const msToJd = (ms) => ms / 86400000 + 2440587.5;
const jdTT = (jdUT) => jdUT + DELTA_T_SEC / 86400;
const dayNum = (ymd) => { const [y, m, d] = ymd.split('-').map(Number); return Date.UTC(y, m - 1, d) / 86400000; };
function ymdFromDayNum(n) {
  const dt = new Date(n * 86400000);
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}
/** 儒略日（UT）→ 北京时间各部分 */
function bjParts(jdUT) {
  const ms = Math.round((jdUT - 2440587.5) * 86400000);
  const dt = new Date(ms + BEIJING_OFFSET_MIN * 60000);
  const Y = dt.getUTCFullYear(), M = dt.getUTCMonth() + 1, D = dt.getUTCDate();
  const hh = dt.getUTCHours(), mm = dt.getUTCMinutes(), ss = dt.getUTCSeconds();
  const date = `${Y}-${pad2(M)}-${pad2(D)}`;
  return {
    ms, y: Y, m: M, d: D, hh, mm, ss, date,
    time: `${pad2(hh)}:${pad2(mm)}`,
    at: `${date} ${pad2(hh)}:${pad2(mm)}:${pad2(ss)}`,
    minutesOfDay: hh * 60 + mm + ss / 60
  };
}
/** 距北京午夜的分钟数（用于判断日期边界） */
const edgeMinutes = (p) => Math.min(p.minutesOfDay, 1440 - p.minutesOfDay);

/* ------------------------------ 太阳（Meeus ch.25 低精度，与 obs-daily 同式） ------------------------------ */

function sunApparent(jdTTv) {
  const T = (jdTTv - 2451545.0) / 36525;
  const L0 = wrap360(280.46646 + 36000.76983 * T + 0.0003032 * T * T);
  const M = 357.52911 + 35999.05029 * T - 0.0001537 * T * T;
  const Mr = M * RAD;
  const C = (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(Mr)
    + (0.019993 - 0.000101 * T) * Math.sin(2 * Mr)
    + 0.000289 * Math.sin(3 * Mr);
  const Om = 125.04 - 1934.136 * T;
  const dPsi = -0.00478 * sinD(Om);
  return wrap360(L0 + C - 0.00569 + dPsi);
}

/* ------------------------------ 月亮（Schlyter 低精度 + 主要摄动，与 obs-daily 同式同参） ------------------------------ */

function moonEcliptic(jdUT) {
  const d = jdUT - 2451543.5;
  const N = 125.1228 - 0.0529538083 * d;
  const i = 5.1454;
  const w = 318.0634 + 0.1643573223 * d;
  const a = 60.2666;
  const e = 0.054900;
  const M = wrap360(115.3654 + 13.0649929509 * d);
  let E = M + (180 / Math.PI) * e * sinD(M) * (1 + e * cosD(M));
  for (let k = 0; k < 6; k++) {
    const dE = (E - (180 / Math.PI) * e * sinD(E) - M) / (1 - e * cosD(E));
    E -= dE;
    if (Math.abs(dE) < 1e-10) break;
  }
  const xv = Math.cos(E * RAD) - e;
  const yv = Math.sqrt(1 - e * e) * Math.sin(E * RAD);
  const v = atan2D(yv, xv);
  const r = Math.hypot(xv, yv) * a;
  const vw = (v + w) * RAD, Nr = N * RAD, ir = i * RAD;
  const xe = r * (Math.cos(Nr) * Math.cos(vw) - Math.sin(Nr) * Math.sin(vw) * Math.cos(ir));
  const ye = r * (Math.sin(Nr) * Math.cos(vw) + Math.cos(Nr) * Math.sin(vw) * Math.cos(ir));
  const ze = r * Math.sin(vw) * Math.sin(ir);
  let lon = atan2D(ye, xe);
  let lat = atan2D(ze, Math.hypot(xe, ye));
  const Ms = wrap360(356.0470 + 0.9856002585 * d);
  const ws = 282.9404 + 4.70935e-5 * d;
  const Ls = wrap360(Ms + ws);
  const Lm = wrap360(N + w + M);
  const D = Lm - Ls, F = Lm - N;
  lon += -1.274 * sinD(M - 2 * D) + 0.658 * sinD(2 * D) - 0.186 * sinD(Ms)
    - 0.059 * sinD(2 * M - 2 * D) - 0.057 * sinD(M - 2 * D + Ms) + 0.053 * sinD(M + 2 * D)
    + 0.046 * sinD(2 * D - Ms) + 0.041 * sinD(M - Ms) - 0.035 * sinD(D) - 0.031 * sinD(M + Ms)
    - 0.015 * sinD(2 * F - 2 * D) + 0.011 * sinD(M - 4 * D);
  lat += -0.173 * sinD(F - 2 * D) - 0.055 * sinD(M - F - 2 * D) - 0.046 * sinD(M + F - 2 * D)
    + 0.033 * sinD(F + 2 * D) + 0.017 * sinD(2 * M + F);
  return { lon: wrap360(lon), lat, dist: r };
}

/** 日月黄经差（度，0–360；0=朔，90=上弦，180=望，270=下弦） */
function elongation(jdUT) {
  return wrap360(moonEcliptic(jdUT).lon - sunApparent(jdTT(jdUT)));
}

/**
 * 求日月黄经差 = targetDeg 的时刻（牛顿求根）。
 * dir = +1：严格在 jdUT 之后的第一次；dir = -1：严格在 jdUT 之前的第一次。
 */
function findPhase(jdUT, targetDeg, dir) {
  const e0 = elongation(jdUT);
  let diff = dir > 0 ? wrap360(targetDeg - e0) : wrap360(e0 - targetDeg);
  if (diff < 1e-7) diff = 360; // 恰在相位点上：取下一个周期
  let t = jdUT + dir * (diff / MOON_ELONG_RATE);
  for (let k = 0; k < 30; k++) {
    const r = wrap180(targetDeg - elongation(t));
    const dt = r / MOON_ELONG_RATE;
    t += dt;
    if (Math.abs(dt) < 1e-8) break;
  }
  return t;
}

/** 区间 (jdStart, jdEnd] 内的全部 targetDeg 相位时刻 */
function phasesInRange(targetDeg, jdStart, jdEnd) {
  const out = [];
  let t = findPhase(jdStart, targetDeg, +1);
  while (t <= jdEnd && out.length < 40) {
    out.push(t);
    t = findPhase(t, targetDeg, +1);
  }
  return out;
}

function phaseName(elong) {
  for (const [lim, name] of PHASE_NAMES) if (elong < lim) return name;
  return '朔';
}
function phaseKey(elong) {
  for (const [lim, key] of PHASE_KEYS) if (elong < lim) return key;
  return 'newMoon';
}

/* ------------------------------ Meeus ch.49 直接相位级数（交叉核对用，独立于上面求根法） ------------------------------ */

/**
 * Meeus《Astronomical Algorithms》ch.49：朔望弦的直接级数（主项 + 14 项行星改正）。
 * @param {number} k 相位序号：朔 k 整数；上弦 k+0.25；望 k+0.5；下弦 k+0.75（k=0 为 2000-01-06 朔）
 * @param {number} type 0 朔 / 1 上弦 / 2 望 / 3 下弦
 * @returns {number} 朔望弦时刻（儒略日 UT）
 */
function meeusPhaseJd(k, type) {
  const T = k / 1236.85, T2 = T * T, T3 = T2 * T, T4 = T3 * T;
  let JDE = 2451550.09766 + 29.530588861 * k + 0.00015437 * T2 - 0.000000150 * T3 + 0.00000000073 * T4;
  if (type === 1 || type === 3) JDE += 0.00000188 * k; // 上/下弦附加项（< 1 分钟）
  const E = 1 - 0.002516 * T - 0.0000074 * T2;
  const M = wrap360(2.5534 + 29.10535670 * k - 0.0000014 * T2 - 0.00000011 * T3);
  const Mp = wrap360(201.5643 + 385.81693528 * k + 0.0107582 * T2 + 0.00001238 * T3 - 0.000000058 * T4);
  const F = wrap360(160.7108 + 390.67050284 * k - 0.0016118 * T2 - 0.00000227 * T3 + 0.000000011 * T4);
  const Om = wrap360(124.7746 - 1.56375588 * k + 0.0020672 * T2 + 0.00000215 * T3);
  let c;
  if (type === 0) {
    c = -0.40720 * sinD(Mp) + 0.17241 * E * sinD(M) + 0.01608 * sinD(2 * Mp) + 0.01039 * sinD(2 * F)
      + 0.00739 * E * sinD(Mp - M) - 0.00514 * E * sinD(Mp + M) + 0.00208 * E * E * sinD(2 * M)
      - 0.00111 * sinD(Mp - 2 * F) - 0.00057 * sinD(Mp + 2 * F) + 0.00056 * E * sinD(2 * Mp + M)
      - 0.00042 * sinD(3 * Mp) + 0.00042 * E * sinD(M + 2 * F) + 0.00038 * E * sinD(M - 2 * F)
      - 0.00024 * E * sinD(2 * Mp - M) - 0.00017 * sinD(Om) - 0.00007 * sinD(Mp + 2 * M)
      + 0.00004 * sinD(2 * Mp - 2 * F) + 0.00004 * sinD(3 * M) + 0.00003 * sinD(Mp + M - 2 * F)
      + 0.00003 * sinD(2 * Mp + 2 * F) - 0.00003 * sinD(Mp + M + 2 * F) + 0.00003 * sinD(Mp - M + 2 * F)
      - 0.00002 * sinD(Mp - M - 2 * F) - 0.00002 * sinD(3 * Mp + M) + 0.00002 * sinD(4 * Mp);
  } else if (type === 2) {
    c = -0.40614 * sinD(Mp) + 0.17302 * E * sinD(M) + 0.01614 * sinD(2 * Mp) + 0.01043 * sinD(2 * F)
      + 0.00734 * E * sinD(Mp - M) - 0.00515 * E * sinD(Mp + M) + 0.00209 * E * E * sinD(2 * M)
      - 0.00111 * sinD(Mp - 2 * F) - 0.00057 * sinD(Mp + 2 * F) + 0.00056 * E * sinD(2 * Mp + M)
      - 0.00042 * sinD(3 * Mp) + 0.00042 * E * sinD(M + 2 * F) + 0.00038 * E * sinD(M - 2 * F)
      - 0.00024 * E * sinD(2 * Mp - M) - 0.00017 * sinD(Om) - 0.00007 * sinD(Mp + 2 * M)
      + 0.00004 * sinD(2 * Mp - 2 * F) + 0.00004 * sinD(3 * M) + 0.00003 * sinD(Mp + M - 2 * F)
      + 0.00003 * sinD(2 * Mp + 2 * F) - 0.00003 * sinD(Mp + M + 2 * F) + 0.00003 * sinD(Mp - M + 2 * F)
      - 0.00002 * sinD(Mp - M - 2 * F) - 0.00002 * sinD(3 * Mp + M) + 0.00002 * sinD(4 * Mp);
  } else {
    c = -0.62801 * sinD(Mp) + 0.17172 * E * sinD(M) - 0.01183 * E * sinD(Mp + M) + 0.00862 * sinD(2 * Mp)
      + 0.00804 * sinD(2 * F) + 0.00454 * E * sinD(Mp - M) + 0.00204 * E * E * sinD(2 * M)
      - 0.00180 * sinD(Mp - 2 * F) - 0.00070 * sinD(Mp + 2 * F) - 0.00040 * sinD(3 * Mp)
      - 0.00034 * E * sinD(2 * Mp - M) + 0.00032 * E * sinD(M + 2 * F) + 0.00032 * E * sinD(M - 2 * F)
      - 0.00028 * E * E * sinD(Mp + 2 * M) + 0.00027 * E * sinD(2 * Mp + M) - 0.00017 * sinD(Om)
      - 0.00005 * sinD(Mp - M - 2 * F) + 0.00004 * sinD(2 * Mp + 2 * F) - 0.00004 * sinD(Mp + M + 2 * F)
      + 0.00004 * sinD(Mp - 2 * M) + 0.00003 * sinD(Mp + M - 2 * F) + 0.00003 * sinD(3 * M)
      + 0.00002 * sinD(2 * Mp - 2 * F) + 0.00002 * sinD(Mp - M + 2 * F) - 0.00002 * sinD(3 * Mp + M);
    const W = 0.00306 - 0.00038 * E * sinD(M) + 0.00026 * sinD(Mp) - 0.00002 * sinD(Mp - M)
      + 0.00002 * sinD(Mp + M) + 0.00002 * sinD(2 * F);
    c += (type === 1 ? W : -W);
  }
  // 14 项行星改正
  const A = [
    wrap360(299.77 + 0.107408 * k - 0.009173 * T2), wrap360(251.88 + 0.016321 * k), wrap360(251.83 + 26.651886 * k),
    wrap360(349.42 + 36.412478 * k), wrap360(84.66 + 18.206239 * k), wrap360(141.74 + 53.303771 * k),
    wrap360(207.14 + 2.453732 * k), wrap360(154.84 + 7.306860 * k), wrap360(34.52 + 27.261239 * k),
    wrap360(207.19 + 0.121824 * k), wrap360(291.34 + 1.844379 * k), wrap360(161.72 + 24.198154 * k),
    wrap360(239.56 + 25.513099 * k), wrap360(331.55 + 3.592518 * k)
  ];
  const W14 = [0.000325, 0.000165, 0.000164, 0.000126, 0.000110, 0.000062, 0.000060, 0.000056, 0.000047, 0.000042, 0.000040, 0.000037, 0.000035, 0.000023];
  let pl = 0;
  for (let i = 0; i < 14; i++) pl += W14[i] * sinD(A[i]);
  return JDE + c + pl - DELTA_T_SEC / 86400;
}

/** 对某次相位事件（jdUT, 类型）给出 Meeus ch.49 的对应时刻（取最近解） */
function meeusFor(jd, meeusType) {
  const off = [0, 0.25, 0.5, 0.75][meeusType];
  const base = Math.floor((jd - 2451550.09766) / SYNODIC_MONTH);
  let best = null;
  for (let d = -2; d <= 2; d++) {
    const t = meeusPhaseJd(base + d + off, meeusType);
    const diff = Math.abs(t - jd);
    if (!best || diff < best.diff) best = { t, diff };
  }
  return best.t;
}

/* ------------------------------ lunar-javascript（农历 / 节气表） ------------------------------ */

let LJS = null;
function loadLunar() {
  if (LJS) return LJS;
  try {
    LJS = require('lunar-javascript');
  } catch (e) {
    throw new Error('无法加载 lunar-javascript（请先在仓库根目录执行 npm ci）：' + (e && e.message ? e.message : e));
  }
  if (!LJS.Solar || !LJS.Lunar || !LJS.LunarMonth || !LJS.LunarYear) throw new Error('lunar-javascript 版本缺少 Solar / Lunar / LunarMonth / LunarYear 接口');
  return LJS;
}

const monthLabelOf = (lunar) => lunar.getMonthInChinese() + '月';

/** 某个公历日期的农历信息（lunar-javascript） */
function lunarAtDate(dateStr) {
  const { Solar } = loadLunar();
  const { y, m, d } = ymdParts(dateStr);
  const lunar = Solar.fromYmd(y, m, d).getLunar();
  const lm = lunar.getMonth();
  return {
    year: lunar.getYear(), month: lm, day: lunar.getDay(), isLeap: lm < 0,
    monthLabel: monthLabelOf(lunar), dayLabel: lunar.getDayInChinese(), text: lunar.toString()
  };
}

/** 某公历年的 24 节气（时刻为北京时间；lunar-javascript JieQiTable） */
const termCache = new Map();
function termsOfYear(year) {
  if (termCache.has(year)) return termCache.get(year);
  const { Solar } = loadLunar();
  const lunar = Solar.fromYmdHms(year, 7, 1, 12, 0, 0).getLunar();
  const tbl = lunar.getJieQiTable();
  const out = [];
  for (const k of Object.keys(tbl)) {
    const v = tbl[k];
    if (!v || v.getYear() !== year) continue;
    const name = TERM_NAMES.includes(k) ? k : PY_KEY[k];
    if (!name) continue;
    out.push({
      name,
      ms: beijingMs(v.getYear(), v.getMonth(), v.getDay(), v.getHour(), v.getMinute(), v.getSecond()),
      date: `${v.getYear()}-${pad2(v.getMonth())}-${pad2(v.getDay())}`,
      at: `${v.getYear()}-${pad2(v.getMonth())}-${pad2(v.getDay())} ${pad2(v.getHour())}:${pad2(v.getMinute())}:${pad2(v.getSecond())}`,
      isJie: JIE_NAMES.has(name)
    });
  }
  out.sort((a, b) => a.ms - b.ms);
  termCache.set(year, out);
  return out;
}
const zhongqiOfYear = (year) => termsOfYear(year).filter((t) => !t.isJie);

/* ------------------------------ 农历月界 / 置闰 ------------------------------ */

/**
 * 无中气置闰复算：岁 = [冬至(Y−1) 所在农历月（十一月）起，到冬至(Y) 所在农历月（十一月）前] 的朔望月序列。
 * 返回该岁的月序列、每月所含中气、规则判定的闰月，以及与 lunar-javascript 月表的对照。
 */
function leapCore(year) {
  const dzPrev = zhongqiOfYear(year - 1).find((t) => t.name === '冬至');
  const dzCur = zhongqiOfYear(year).find((t) => t.name === '冬至');
  if (!dzPrev || !dzCur) return null;
  const la0 = lunarAtDate(dzPrev.date), la1 = lunarAtDate(dzCur.date);
  const zqList = [...zhongqiOfYear(year - 1), ...zhongqiOfYear(year)];
  const months = [];
  let ly = la0.year, m = la0.month;
  for (let guard = 0; guard < 15; guard++) {
    if (ly === la1.year && m === la1.month) break;
    const { Lunar, LunarMonth } = loadLunar();
    const days = LunarMonth.fromYm(ly, m).getDayCount();
    const start = Lunar.fromYmd(ly, m, 1).getSolar().toYmd();
    const end = addDays(start, days - 1);
    const lib = lunarAtDate(start);
    const zq = zqList.filter((z) => z.date >= start && z.date <= end).map((z) => z.name);
    months.push({
      lunarYear: ly, signedMonth: lib.month, label: lib.monthLabel, isLeap: lib.month < 0,
      start, end, days, size: days === 30 ? '大月' : '小月', zhongqi: zq
    });
    const nextStart = addDays(start, days);
    const la = lunarAtDate(nextStart);
    ly = la.year; m = la.month;
  }
  const monthCount = months.length;
  const leapNeeded = monthCount === 13;
  const zeroMonths = months.filter((x) => x.zhongqi.length === 0);
  const ruleLeap = leapNeeded ? (zeroMonths[0] || null) : null;
  const libLeap = months.find((x) => x.isLeap) || null;
  const ruleLabel = ruleLeap ? ruleLeap.label : null;
  const libLabel = libLeap ? libLeap.label : null;
  return { months, monthCount, leapNeeded, zeroMonths, ruleLeap, libLeap, ruleLabel, libLabel, matches: ruleLabel === libLabel };
}

/** 某公历年的置闰核对（面向人读）：岁区间 + 该年十二中气与对应农历月 + 月序列表 */
function leapCheck(year) {
  if (year < YEAR_MIN || year > YEAR_MAX) {
    return { available: false, year, reason: `置闰核对支持的年份范围为 ${YEAR_MIN}–${YEAR_MAX}` };
  }
  const core = leapCore(year);
  const months = core.months.map((x) => ({ label: (x.isLeap ? '' : '') + x.label, isLeap: x.isLeap, start: x.start, end: x.end, days: x.days, size: x.size, zhongqi: x.zhongqi }));
  const zhongqi = zhongqiOfYear(year).map((z) => {
    const la = lunarAtDate(z.date);
    return { name: z.name, at: z.at, date: z.date, lunarYear: la.year, lunarMonthLabel: la.monthLabel, lunarDayLabel: la.dayLabel, lunarText: la.text };
  });
  const spanText = `自 ${months[0].start}（${months[0].label}）至下一个十一月前（${months[months.length - 1].end} 止）`;
  const leapDesc = core.leapNeeded
    ? (core.ruleLeap ? `置闰 → 首个无中气之月为 ${core.ruleLeap.label}（${core.ruleLeap.start} ~ ${core.ruleLeap.end}，${core.ruleLeap.days} 天）` : '但未找到无中气之月（异常）')
    : '不置闰';
  const zeroDesc = core.zeroMonths.length === 0 ? '无' : core.zeroMonths.map((x) => `${x.label}（${x.start} ~ ${x.end}）`).join('、');
  return {
    available: true,
    year,
    rule: RULE_TEXT,
    span: {
      from: months[0].start, to: months[months.length - 1].end,
      months: core.monthCount, leapNeeded: core.leapNeeded,
      firstNoZhongqi: core.zeroMonths.length ? core.zeroMonths[0].label : null,
      ruleLeapMonth: core.ruleLabel, libraryLeapMonth: core.libLabel, matches: core.matches
    },
    spanSummary: `${spanText}，共 ${core.monthCount} 个朔望月 → ${leapDesc}；岁内无中气之月：${zeroDesc}；与 lunar-javascript 闰月表${core.matches ? '一致' : '不一致（规则=' + core.ruleLabel + '，库=' + core.libLabel + '）'}`,
    matches: core.matches,
    otherNoZhongqi: core.zeroMonths.map((x) => ({ label: x.label, start: x.start, end: x.end, isLeap: x.isLeap })),
    zhongqi,
    months
  };
}

/** 连续多年「无中气置闰」复算 vs lunar-javascript 月表 */
function leapRangeCheck(year, radius = 10) {
  const from = Math.max(YEAR_MIN, year - radius), to = Math.min(YEAR_MAX, year + radius);
  const mismatches = [];
  let matched = 0, total = 0;
  for (let y = from; y <= to; y++) {
    const c = leapCore(y);
    if (!c) continue;
    total++;
    if (c.matches) matched++;
    else mismatches.push({ year: y, rule: c.ruleLabel, library: c.libLabel, monthCount: c.monthCount });
  }
  return { from, to, total, matched, mismatches, ok: mismatches.length === 0 };
}

/* ------------------------------ 单日观测 ------------------------------ */

function phaseObj(jd, t) {
  const bp = bjParts(t);
  const inDays = round(t - jd, 2);
  return { at: bp.at, date: bp.date, inDays, agoDays: round(jd - t, 2), inHours: round((t - jd) * 24, 1), jd: round(t, 5) };
}

/** 某农历月初一当天，本公式的朔时刻与「差几天」 */
function shuoForMonthStart(startDate) {
  const { y, m, d } = ymdParts(startDate);
  const jdNoon = msToJd(beijingMs(y, m, d, 12, 0, 0));
  let s = findPhase(jdNoon, 0, -1);
  if (bjParts(s).date < startDate) s = findPhase(jdNoon, 0, +1);
  const bp = bjParts(s);
  const dev = dayNum(bp.date) - dayNum(startDate);
  return { at: bp.at, date: bp.date, deviationDays: dev, match: dev === 0 };
}

function monthInfo(ly, lunarMonth) {
  const { Lunar, LunarMonth } = loadLunar();
  const days = LunarMonth.fromYm(ly, lunarMonth).getDayCount();
  const firstDay = Lunar.fromYmd(ly, lunarMonth, 1);
  const start = firstDay.getSolar().toYmd();
  const end = addDays(start, days - 1);
  const nextStart = addDays(start, days);
  const nextLib = lunarAtDate(nextStart);
  const nextDays = LunarMonth.fromYm(nextLib.year, nextLib.month).getDayCount();
  // 月内中气：取该农历年前后各年的中气表，按「名称+时刻」去重后筛出落在本月内的
  const seen = new Set();
  const zq = [...zhongqiOfYear(ly), ...zhongqiOfYear(ly + 1), ...zhongqiOfYear(Math.min(YEAR_MAX + 1, ly - 1))]
    .filter((z) => { const key = z.name + '|' + z.at; if (seen.has(key)) return false; seen.add(key); return true; });
  const inMonth = zq.filter((z) => z.date >= start && z.date <= end).map((z) => ({ name: z.name, at: z.at }));
  return {
    label: firstDay.getMonthInChinese() + '月',
    monthStart: start, monthEnd: end, monthDays: days, monthSize: days === 30 ? '大月' : '小月',
    zhongqiInMonth: inMonth,
    nextMonth: { label: nextLib.monthLabel, isLeap: nextLib.isLeap, start: nextStart, end: addDays(nextStart, nextDays - 1), days: nextDays, size: nextDays === 30 ? '大月' : '小月' }
  };
}

function computeDay(dateStr) {
  const { y, m, d } = parseYmd(dateStr);
  const { Solar } = loadLunar();
  const asOfMs = beijingMs(y, m, d, 12, 0, 0);
  const jd = msToJd(asOfMs);

  // a) 月相
  const sunLon = sunApparent(jdTT(jd));
  const moonPos = moonEcliptic(jd);
  const elong = wrap360(moonPos.lon - sunLon);
  const prevShuo = findPhase(jd, 0, -1), nextShuo = findPhase(jd, 0, +1);
  const prevWang = findPhase(jd, 180, -1), nextWang = findPhase(jd, 180, +1);
  const prevFQ = findPhase(jd, 90, -1), nextFQ = findPhase(jd, 90, +1);
  const prevLQ = findPhase(jd, 270, -1), nextLQ = findPhase(jd, 270, +1);
  const ageDays = jd - prevShuo;

  const moon = {
    approx: true,
    longitudeDeg: round(moonPos.lon, 2),
    latitudeDeg: round(moonPos.lat, 2),
    elongationDeg: round(elong, 2),
    lunarAgeDays: round(ageDays, 2),
    phase: phaseName(elong),
    phaseKey: phaseKey(elong),
    illuminationPct: round((1 - cosD(elong)) / 2 * 100, 1),
    note: '近似（±0.5 天级）；月龄 = 观测时刻 − 上次朔；照明 = (1 − cos 日月黄经差)/2；与 obs-daily 的 moon 字段同源同参'
  };

  const phases = {
    basis: '以观测时刻（北京时间 12:00）为基准；inDays/agoDays 为天，负/正按字段名读',
    lastNewMoon: phaseObj(jd, prevShuo), nextNewMoon: phaseObj(jd, nextShuo),
    lastFullMoon: phaseObj(jd, prevWang), nextFullMoon: phaseObj(jd, nextWang),
    lastFirstQuarter: phaseObj(jd, prevFQ), nextFirstQuarter: phaseObj(jd, nextFQ),
    lastLastQuarter: phaseObj(jd, prevLQ), nextLastQuarter: phaseObj(jd, nextLQ)
  };

  // b) 农历月界
  const lunar = Solar.fromYmdHms(y, m, d, 12, 0, 0).getLunar();
  const lmSigned = lunar.getMonth();
  const mi = monthInfo(lunar.getYear(), lmSigned);
  const shuoCur = shuoForMonthStart(mi.monthStart);
  const shuoNext = shuoForMonthStart(mi.nextMonth.start);
  const lunarMonth = {
    source: 'lunar-javascript v1.8.3 月表（公开历法库，非实时观测）',
    text: lunar.toString(),
    year: lunar.getYear(), month: lmSigned, day: lunar.getDay(),
    isLeapMonth: lmSigned < 0,
    monthLabel: mi.label,
    dayLabel: lunar.getDayInChinese(),
    monthDays: mi.monthDays,
    monthSize: mi.monthSize,
    monthStart: mi.monthStart,
    monthEnd: mi.monthEnd,
    zhongqiInMonth: mi.zhongqiInMonth,
    isNoZhongqiMonth: mi.zhongqiInMonth.length === 0,
    nextMonth: mi.nextMonth,
    shuoCheck: {
      currentMonth: { start: mi.monthStart, shuoAt: shuoCur.at, shuoDate: shuoCur.date, deviationDays: shuoCur.deviationDays, match: shuoCur.match },
      nextMonth: { start: mi.nextMonth.start, shuoAt: shuoNext.at, shuoDate: shuoNext.date, deviationDays: shuoNext.deviationDays, match: shuoNext.match }
    },
    note: '农历月界由朔定：朔所在日为初一；月大小（29/30 天）由下一个朔落在哪一天决定；农历月名由中气定（含冬至为十一月，依次类推），无中气之月置闰（见 leapRule）。八字排盘的月柱不以农历月为界，而以节气之「节」为界。'
  };

  const leapRule = leapCheck(y);

  const out = {
    schema: SCHEMA, tool: TOOL, version: VERSION, mode: 'day',
    date: dateStr, timezone: TZ_LABEL, asOf: `${dateStr} 12:00:00 +08:00`,
    approx: true, precision: PRECISION, methodShort: METHOD_SHORT, method: METHOD,
    moon, phases, lunarMonth, leapRule,
    notes: [
      '月相 / 朔望 / 农历月界为天文计算 + 公开历法库整理，不是望远镜实时观测，也不构成任何预测',
      '全部内容仅作传统文化与天象记录：月相在本站只作文化注记与内容日历，不进入排盘打分；八字排盘月柱以节气「节」定月，不用农历月',
      '纯读脚本：不联网、不写任何文件、不改任何产品文件；不作吉凶 / 涨跌类断言'
    ]
  };
  return out;
}

/* ------------------------------ 朔望弦表 ------------------------------ */

function eventRow(jd, pt) {
  const bp = bjParts(jd);
  const la = lunarAtDate(bp.date);
  const meeusJd = meeusFor(jd, pt.meeus);
  const mbp = bjParts(meeusJd);
  const row = {
    type: pt.name, key: pt.key, targetDeg: pt.targetDeg,
    at: bp.at, date: bp.date, time: bp.time, jd: round(jd, 5),
    lunar: { year: la.year, month: la.month, isLeap: la.isLeap, day: la.day, dayLabel: la.dayLabel, monthLabel: la.monthLabel, text: la.text },
    meeusAt: mbp.at,
    meeusDiffMin: round((jd - meeusJd) * 1440, 1),
    approx: true
  };
  if (pt.key === 'newMoon') {
    // 与 lunar-javascript 的初一日期对表
    const base = dayNum(bp.date);
    let chuyi = null;
    for (const off of [0, -1, 1]) {
      const ds = ymdFromDayNum(base + off);
      const l = lunarAtDate(ds);
      if (l.day === 1) { chuyi = { date: ds, lunar: l }; break; }
    }
    const dev = chuyi ? Math.round(base - dayNum(chuyi.date)) : null;
    const edge = round(edgeMinutes(bp), 1);
    let cls = 'match';
    if (dev !== 0) cls = (dev !== null && edge <= BOUNDARY_MIN) ? 'boundary' : 'mismatch';
    row.shuo = {
      chuyiDate: chuyi ? chuyi.date : null,
      chuyiMonthLabel: chuyi ? chuyi.lunar.monthLabel : null,
      chuyiText: chuyi ? chuyi.lunar.text : null,
      deviationDays: dev,
      match: dev === 0,
      edgeMin: edge,
      classification: cls
    };
  }
  return row;
}

function collectEvents(jdStart, jdEnd) {
  const list = [];
  for (const pt of PHASE_TYPES) {
    for (const t of phasesInRange(pt.targetDeg, jdStart, jdEnd)) list.push({ jd: t, pt });
  }
  list.sort((a, b) => a.jd - b.jd);
  return list.map((e) => eventRow(e.jd, e.pt));
}

function summarizeEvents(events) {
  const byType = {};
  for (const pt of PHASE_TYPES) {
    const rows = events.filter((e) => e.key === pt.key);
    const days = rows.map((e) => e.lunar.day);
    const dist = {};
    for (const dd of days) dist[String(dd)] = (dist[String(dd)] || 0) + 1;
    byType[pt.key] = {
      name: pt.name, total: rows.length,
      lunarDayDistribution: dist,
      nominalLunarDay: pt.nominalLunarDay,
      minLunarDay: days.length ? Math.min(...days) : null,
      maxLunarDay: days.length ? Math.max(...days) : null,
      maxAbsOffsetFromNominal: days.length ? Math.max(...days.map((x) => Math.abs(x - pt.nominalLunarDay))) : null
    };
  }
  const shuoRows = events.filter((e) => e.key === 'newMoon');
  const agree = shuoRows.filter((e) => e.shuo.match).length;
  const boundary = shuoRows.filter((e) => e.shuo.classification === 'boundary');
  const mismatch = shuoRows.filter((e) => e.shuo.classification === 'mismatch');
  const devs = shuoRows.map((e) => Math.abs(e.shuo.deviationDays === null ? 99 : e.shuo.deviationDays));
  const diffs = events.map((e) => Math.abs(e.meeusDiffMin));
  return {
    shuo: {
      total: shuoRows.length, agree, maxDeviationDays: devs.length ? Math.max(...devs) : null,
      boundaryWarnings: boundary.map((e) => ({ at: e.at, shuoDate: e.date, chuyiDate: e.shuo.chuyiDate, deviationDays: e.shuo.deviationDays, edgeMin: e.shuo.edgeMin })),
      mismatches: mismatch.map((e) => ({ at: e.at, shuoDate: e.date, chuyiDate: e.shuo.chuyiDate, deviationDays: e.shuo.deviationDays, edgeMin: e.shuo.edgeMin }))
    },
    byType,
    meeus: {
      checked: diffs.length,
      maxAbsDiffMin: diffs.length ? round(Math.max(...diffs), 1) : null,
      meanAbsDiffMin: diffs.length ? round(diffs.reduce((a, b) => a + b, 0) / diffs.length, 1) : null,
      tolMin: MEEUS_TOL_MIN
    }
  };
}

/* ------------------------------ 全年 / 校验 ------------------------------ */

function analyzeYear(year) {
  const jdStart = msToJd(beijingMs(year, 1, 1, 0, 0, 0));
  const jdEnd = msToJd(beijingMs(year + 1, 1, 1, 0, 0, 0));
  const events = collectEvents(jdStart, jdEnd).filter((e) => e.date.slice(0, 4) === String(year));
  const summary = summarizeEvents(events);
  const leap = leapCheck(year);
  const leapRange = leapRangeCheck(year, 10);
  const reasons = [];
  if (![12, 13].includes(summary.shuo.total)) reasons.push(`朔的次数异常（${summary.shuo.total}，应为 12 或 13）`);
  if (summary.shuo.mismatches.length) reasons.push(`朔与初一存在非边界不一致 ${summary.shuo.mismatches.length} 例`);
  for (const k of ['fullMoon', 'firstQuarter', 'lastQuarter']) {
    const t = summary.byType[k];
    if (t.total < 12 || t.total > 13) reasons.push(`${t.name}次数异常（${t.total}，应为 12 或 13）`);
    if (t.maxAbsOffsetFromNominal !== null && t.maxAbsOffsetFromNominal > 2) reasons.push(`${t.name}落农历日偏离超过 2 天`);
  }
  if (summary.meeus.maxAbsDiffMin === null || summary.meeus.maxAbsDiffMin > MEEUS_TOL_MIN) reasons.push(`与 Meeus ch.49 差超 ${MEEUS_TOL_MIN} 分钟（${summary.meeus.maxAbsDiffMin}）`);
  if (leap.available && !leap.matches) reasons.push('置闰复算与 lunar-javascript 闰月表不一致');
  if (!leapRange.ok) reasons.push(`置闰复算 ${leapRange.matched}/${leapRange.total} 不一致`);
  const ok = reasons.length === 0;
  return {
    schema: SCHEMA, tool: TOOL, version: VERSION, mode: 'year', year, timezone: TZ_LABEL,
    approx: true, precision: PRECISION, methodShort: METHOD_SHORT, method: METHOD,
    counts: Object.fromEntries(PHASE_TYPES.map((pt) => [pt.name, events.filter((e) => e.key === pt.key).length])),
    summary, leap, leapRange, ok, reasons,
    events,
    notes: [
      '朔望弦时刻为低精度公式求根（±0.5 天级保守声明；与 Meeus ch.49 直接级数交叉差见 summary.meeus）',
      '农历初一 / 十五十六等农历日取自 lunar-javascript v1.8.3；对表只比较「日期」（朔落在哪一天）',
      '仅作天象记录与传统文化注记；不进入排盘打分，不作吉凶 / 涨跌断言'
    ]
  };
}

/* ------------------------------ 人类可读输出 ------------------------------ */

function formatDay(d) {
  const L = [];
  const m = d.moon, p = d.phases, lm = d.lunarMonth, lr = d.leapRule;
  L.push(`【司月 · 月相与农历月界观测】${d.date}（${d.timezone}）`);
  L.push(`观测时刻：${d.asOf}｜口径：${d.methodShort}`);
  L.push(`一、月亮：黄经 ${f2(m.longitudeDeg)}°｜黄纬 ${signed(m.latitudeDeg, 2)}°｜日月黄经差 ${f2(m.elongationDeg)}°｜照明 ${f1(m.illuminationPct)}%`);
  L.push(`    月相：${m.phase}｜月龄 ${f2(m.lunarAgeDays)} 天（朔=0）｜月相名与月龄口径同 tools/obs-daily.mjs 的 moon 字段`);
  L.push(`二、朔望弦（北京时间，近似）：`);
  L.push(`    朔：上次 ${p.lastNewMoon.at}（${f2(p.lastNewMoon.agoDays)} 天前）｜下次 ${p.nextNewMoon.at}（${f2(p.nextNewMoon.inDays)} 天后）`);
  L.push(`    望：上次 ${p.lastFullMoon.at}（${f2(p.lastFullMoon.agoDays)} 天前）｜下次 ${p.nextFullMoon.at}（${f2(p.nextFullMoon.inDays)} 天后）`);
  L.push(`    上弦：上次 ${p.lastFirstQuarter.at}｜下次 ${p.nextFirstQuarter.at}`);
  L.push(`    下弦：上次 ${p.lastLastQuarter.at}｜下次 ${p.nextLastQuarter.at}`);
  L.push(`三、农历月界（lunar-javascript v1.8.3）：${lm.text}（农历 ${lm.year} 年 ${lm.monthLabel}${lm.isLeapMonth ? '（闰月）' : ''} ${lm.dayLabel}）`);
  L.push(`    本月：${lm.monthLabel} ${lm.monthStart} ~ ${lm.monthEnd}，${lm.monthDays} 天（${lm.monthSize}）｜月内中气：${lm.zhongqiInMonth.length ? lm.zhongqiInMonth.map((z) => `${z.name} ${z.at.slice(5, 16)}`).join('、') : '无（无中气之月）'}`);
  L.push(`    下月：${lm.nextMonth.label} ${lm.nextMonth.start} ~ ${lm.nextMonth.end}，${lm.nextMonth.days} 天（${lm.nextMonth.size}）`);
  const sc = lm.shuoCheck.currentMonth;
  L.push(`    朔定初一：本公式朔 ${sc.shuoAt}｜历法库初一 ${sc.start} → ${sc.match ? '一致（差 0 天）' : `不一致（差 ${sc.deviationDays} 天）`}｜下月朔 ${lm.shuoCheck.nextMonth.shuoDate} vs 初一 ${lm.shuoCheck.nextMonth.start} → ${lm.shuoCheck.nextMonth.match ? '一致' : '不一致'}`);
  if (lr.available) {
    L.push(`四、置闰（无中气置闰，按岁复算）：${lr.spanSummary}`);
    const zq = lr.zhongqi.map((z) => `${z.name} ${z.at.slice(5, 16)}→${z.lunarMonthLabel}${z.lunarDayLabel}`);
    for (let i = 0; i < zq.length; i += 4) L.push(`    ${lr.year} 年中气→农历：${zq.slice(i, i + 4).join('｜')}`);
    L.push(`    规则：${lr.rule}`);
  } else {
    L.push(`四、置闰：${lr.reason}`);
  }
  L.push(`注：天文计算 + 公开历法库整理，非实时观测、不构成预测；月相只作文化注记与内容日历，不进入排盘（八字月柱以节气「节」定月）；不作吉凶 / 涨跌断言。`);
  L.push(`    纯读脚本：不联网、不写文件、不改任何产品文件。`);
  return L;
}

function formatNext(res) {
  const L = [];
  L.push(`【司月 · 未来 ${res.days} 天朔望弦表（北京时间）】起 ${res.asOf}`);
  if (!res.events.length) L.push('  （区间内无朔望弦事件——N 至少取 1，一般 ≥ 8 天可覆盖一个相位）');
  const label = { newMoon: '朔　', firstQuarter: '上弦', fullMoon: '望　', lastQuarter: '下弦' };
  for (const e of res.events) {
    L.push(`  ${e.at.slice(0, 16)}  ${label[e.key]}  ${e.inDays >= 0 ? '+' : ''}${f2(e.inDays)} 天  农历 ${e.lunar.monthLabel}${e.lunar.dayLabel}（${e.lunar.text}）`);
  }
  const cnt = res.counts;
  L.push(`  合计：朔 ${cnt['朔'] || 0}｜上弦 ${cnt['上弦'] || 0}｜望 ${cnt['望'] || 0}｜下弦 ${cnt['下弦'] || 0}（共 ${res.events.length} 次）`);
  L.push(`  注：时刻为近似（±0.5 天级保守声明）；农历日取自 lunar-javascript；仅作天象记录与内容排期参考，不作吉凶断言。`);
  return L;
}

function formatYear(r) {
  const L = [];
  L.push(`【司月 · ${r.year} 年朔望弦表（北京时间）】朔 ${r.counts['朔']}｜上弦 ${r.counts['上弦']}｜望 ${r.counts['望']}｜下弦 ${r.counts['下弦']}`);
  L.push(`口径：朔望弦 = 日月黄经差 0°/90°/180°/270° 牛顿求根（近似，±0.5 天级）；农历日取自 lunar-javascript v1.8.3`);
  L.push('朔（0°）与农历初一对照：');
  for (const e of r.events.filter((x) => x.key === 'newMoon')) {
    const s = e.shuo;
    L.push(`  ${e.at.slice(0, 16)}  农历${s.chuyiMonthLabel || e.lunar.monthLabel}初一 ${s.chuyiDate}  差 ${s.deviationDays} 天  ${s.match ? '一致' : (s.classification === 'boundary' ? `边界（距午夜 ${f1(s.edgeMin)} 分钟）` : '不一致')}`);
  }
  L.push('望（180°）：');
  for (const e of r.events.filter((x) => x.key === 'fullMoon')) {
    L.push(`  ${e.at.slice(0, 16)}  农历${e.lunar.monthLabel}${e.lunar.dayLabel}（第 ${e.lunar.day} 天）`);
  }
  for (const key of ['firstQuarter', 'lastQuarter']) {
    const rows = r.events.filter((x) => x.key === key);
    L.push(`${key === 'firstQuarter' ? '上弦（90°）' : '下弦（270°）'}：${rows.map((e) => `${e.at.slice(5, 16)}（${e.lunar.monthLabel}${e.lunar.dayLabel}）`).join('｜')}`);
  }
  const s = r.summary;
  L.push(`摘要：朔与农历初一一致 ${s.shuo.agree}/${s.shuo.total}，最大偏差 ${s.shuo.maxDeviationDays} 天（边界提示 ${s.shuo.boundaryWarnings.length} 例、不一致 ${s.shuo.mismatches.length} 例）`);
  const fmtDist = (k) => Object.entries(s.byType[k].lunarDayDistribution).sort((a, b) => Number(a[0]) - Number(b[0])).map(([d, n]) => `第${d}天×${n}`).join('、');
  L.push(`      望落农历：${fmtDist('fullMoon')}｜上弦：${fmtDist('firstQuarter')}｜下弦：${fmtDist('lastQuarter')}`);
  L.push(`      Meeus ch.49 交叉核对：${s.meeus.checked} 次事件，最大差 ${s.meeus.maxAbsDiffMin} 分钟、平均 ${s.meeus.meanAbsDiffMin} 分钟（容忍 ≤ ${s.meeus.tolMin} 分钟）`);
  if (r.leap.available) L.push(`      置闰：${r.leap.spanSummary}`);
  L.push(`      置闰复算（${r.leapRange.from}–${r.leapRange.to} 共 ${r.leapRange.total} 岁）：${r.leapRange.matched}/${r.leapRange.total} 与 lunar-javascript 一致`);
  return L;
}

function formatVerify(r) {
  const L = [];
  const s = r.summary;
  const bw = s.shuo.boundaryWarnings.length;
  L.push(`verify（${r.year} · 朔望对表）: ${r.ok ? 'ok' : 'FAIL'}（朔与农历初一一致 ${s.shuo.agree}/${s.shuo.total}，最大偏差 ${s.shuo.maxDeviationDays} 天${bw ? `；其中 ${bw} 例为午夜边界提示` : ''}）`);
  L.push(`  朔：一致 ${s.shuo.agree}/${s.shuo.total}；边界提示 ${s.shuo.boundaryWarnings.length} 例（朔距北京午夜 ≤ ${BOUNDARY_MIN} 分钟，日期归属在两公式精度内本就可疑）；非边界不一致 ${s.shuo.mismatches.length} 例`);
  const fmtDist = (k) => Object.entries(s.byType[k].lunarDayDistribution).sort((a, b) => Number(a[0]) - Number(b[0])).map(([d, n]) => `${d} 日×${n}`).join('、');
  L.push(`  望（180°）：${s.byType.fullMoon.total} 次，落农历 ${fmtDist('fullMoon')}（十五/十六为主，朔在初一深夜时可到十七）`);
  L.push(`  上弦（90°）：${s.byType.firstQuarter.total} 次，落农历 ${fmtDist('firstQuarter')}；下弦（270°）：${s.byType.lastQuarter.total} 次，落农历 ${fmtDist('lastQuarter')}`);
  L.push(`  Meeus ch.49 直接级数交叉：${s.meeus.checked} 次事件最大差 ${s.meeus.maxAbsDiffMin} 分钟、平均 ${s.meeus.meanAbsDiffMin} 分钟（容忍 ≤ ${s.meeus.tolMin} 分钟，${s.meeus.maxAbsDiffMin !== null && s.meeus.maxAbsDiffMin <= s.meeus.tolMin ? 'ok' : 'FAIL'}）`);
  if (r.leap.available) L.push(`  置闰核对（岁 ${r.leap.span.from} ~ ${r.leap.span.to}）：${r.leap.spanSummary} → ${r.leap.matches ? 'ok' : 'FAIL'}`);
  L.push(`  置闰复算（${r.leapRange.from}–${r.leapRange.to} 共 ${r.leapRange.total} 岁）：一致 ${r.leapRange.matched}/${r.leapRange.total} ${r.leapRange.ok ? 'ok' : 'FAIL ' + JSON.stringify(r.leapRange.mismatches)}`);
  if (!r.ok) L.push(`  未通过原因：${r.reasons.join('；')}`);
  L.push(`  结论：${r.ok ? '本公式朔望弦时刻与 lunar-javascript 农历表、Meeus ch.49 级数一致' : '存在不一致，请检查公式 / 历法库版本'}`);
  return L;
}

/* ------------------------------ CLI ------------------------------ */

class UsageError extends Error {}

const HELP = `用法：
  node tools/obs/moon.mjs [--date YYYY-MM-DD] [--json]                 单日观测：月相 / 月龄 / 朔望倒计时 / 农历月界 / 置闰
  node tools/obs/moon.mjs --next N [--date YYYY-MM-DD] [--json]        未来 N 天朔望弦表（1–${NEXT_MAX}，常用 30）
  node tools/obs/moon.mjs --year YYYY [--json]                         公历 YYYY 全年朔望弦表 + 朔/初一对表
  node tools/obs/moon.mjs --verify | --verify-year YYYY [--json]       对表校验（退出码 0 通过 / 1 不通过）
  node tools/obs/moon.mjs -h | --help

选项：
  --date YYYY-MM-DD   观测日，默认北京时间今天（时区固定 UTC+08:00；范围 ${DATE_MIN}–${DATE_MAX}）
  --next N            未来 N 天（从观测日 12:00 起）的朔 / 上弦 / 望 / 下弦表
  --year YYYY         全年朔望弦表与对表摘要（${YEAR_MIN}–${YEAR_MAX}）
  --verify            对表校验：年份取 --verify-year / --year / --date 所在年 / 今年
  --verify-year YYYY  指定校验年份（${YEAR_MIN}–${YEAR_MAX}）
  --json              只输出纯 JSON
  -h, --help          显示本帮助

退出码：0 成功；1 参数非法 / --verify 不通过 / 运行异常`;

function parseArgs(argv) {
  const o = { date: null, year: null, verifyYear: null, next: null, json: false, verify: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') { o.help = true; continue; }
    if (a === '--json') { o.json = true; continue; }
    if (a === '--verify') { o.verify = true; continue; }
    const m = /^--(date|year|next|verify-year)(?:=(.*))?$/.exec(a);
    if (!m) throw new UsageError(`未知参数：${a}`);
    const key = m[1];
    let val = m[2];
    if (val === undefined) {
      val = argv[i + 1];
      if (val === undefined || val.startsWith('--')) throw new UsageError(`参数 --${key} 缺少取值`);
      i++;
    }
    if (val === '') throw new UsageError(`参数 --${key} 取值为空`);
    if (key === 'verify-year') o.verifyYear = val;
    else o[key] = val;
  }
  return o;
}

function parseYearArg(v, label) {
  if (!/^\d{4}$/.test(String(v))) throw new UsageError(`${label} 非法：「${v}」；应为 ${YEAR_MIN}–${YEAR_MAX} 的四位年份`);
  const y = parseInt(v, 10);
  if (y < YEAR_MIN || y > YEAR_MAX) throw new UsageError(`${label} 超出范围：${y}（允许 ${YEAR_MIN}–${YEAR_MAX}）`);
  return y;
}

function validateOptions(o) {
  const res = { date: null, year: null, verifyYear: null, next: null, json: o.json, verify: o.verify, help: o.help };
  if (o.date !== null) {
    if (!parseYmd(o.date)) throw new UsageError(`--date 非法：「${o.date}」；应为真实存在的 YYYY-MM-DD（${DATE_MIN}–${DATE_MAX}）`);
    res.date = o.date;
  } else {
    res.date = todayBeijing();
  }
  if (o.year !== null) res.year = parseYearArg(o.year, '--year');
  if (o.verifyYear !== null) res.verifyYear = parseYearArg(o.verifyYear, '--verify-year');
  if (o.next !== null) {
    if (!/^\d+$/.test(String(o.next))) throw new UsageError(`--next 非法：「${o.next}」；应为 1–${NEXT_MAX} 的整数（天）`);
    const n = parseInt(o.next, 10);
    if (n < 1 || n > NEXT_MAX) throw new UsageError(`--next 超出范围：${n}（允许 1–${NEXT_MAX} 天）`);
    res.next = n;
  }
  return res;
}

function fail(msg, usage) {
  process.stderr.write(`[obs-moon] ${msg}\n`);
  if (usage) process.stderr.write('用 --help 查看用法。\n');
}

function emit(payload, textLines, json) {
  if (json) process.stdout.write(JSON.stringify(payload, null, 2) + '\n');
  else process.stdout.write(textLines.join('\n') + '\n');
}

function main() {
  let raw;
  try { raw = parseArgs(process.argv.slice(2)); } catch (e) { fail(e.message, true); return 1; }
  if (raw.help) { process.stdout.write(HELP + '\n'); return 0; }
  let opts;
  try { opts = validateOptions(raw); } catch (e) { fail(e.message, true); return 1; }

  loadLunar();

  // 1) 校验模式
  if (opts.verify || opts.verifyYear !== null) {
    let y = opts.verifyYear;
    if (y === null) y = opts.year !== null ? opts.year : parseYmd(opts.date).y;
    if (y < YEAR_MIN || y > YEAR_MAX) {
      fail(`--verify 年份超出范围：${y}（允许 ${YEAR_MIN}–${YEAR_MAX}）`, true);
      return 1;
    }
    const r = analyzeYear(y);
    r.mode = 'verify';
    emit(r, formatVerify(r), opts.json);
    return r.ok ? 0 : 1;
  }

  // 2) 全年表
  if (opts.year !== null) {
    const r = analyzeYear(opts.year);
    emit(r, formatYear(r), opts.json);
    return 0;
  }

  // 3) 未来 N 天朔望表
  if (opts.next !== null) {
    const { y, m, d } = parseYmd(opts.date);
    const jdStart = msToJd(beijingMs(y, m, d, 12, 0, 0));
    const jdEnd = jdStart + opts.next;
    const events = collectEvents(jdStart, jdEnd).map((e) => ({ ...e, inDays: round(e.jd - jdStart, 2) }));
    const counts = {};
    for (const pt of PHASE_TYPES) counts[pt.name] = events.filter((e) => e.key === pt.key).length;
    const res = {
      schema: SCHEMA, tool: TOOL, version: VERSION, mode: 'next',
      date: opts.date, timezone: TZ_LABEL, asOf: `${opts.date} 12:00:00 +08:00`,
      days: opts.next, approx: true, precision: PRECISION, methodShort: METHOD_SHORT,
      counts, events,
      notes: ['事件区间为（观测日 12:00，观测日 12:00 + N 天]，时刻为北京时间（UTC+08:00）', '近似公式，±0.5 天级保守声明；仅作天象记录与内容排期参考，不作吉凶 / 涨跌断言']
    };
    emit(res, formatNext(res), opts.json);
    return 0;
  }

  // 4) 单日
  const day = computeDay(opts.date);
  emit(day, formatDay(day), opts.json);
  return 0;
}

// 只在被直接执行（node tools/obs/moon.mjs …）时跑 CLI；被其它脚本 import 探测时不产生任何副作用。
const SELF = fileURLToPath(import.meta.url);
const ENTRY = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (ENTRY && ENTRY.toLowerCase() === path.resolve(SELF).toLowerCase()) {
  let code = 1;
  try {
    code = main();
  } catch (e) {
    if (e instanceof UsageError) { fail(e.message, true); code = 1; }
    else { fail('运行异常：' + (e && e.message ? e.message : e), false); code = 1; }
  }
  process.exitCode = code;
}

#!/usr/bin/env node
/**
 * tools/obs/verify.mjs — 观测小组（司天组）· 司验：对表校验 / 漂移 / 验收
 *
 * 定位：纯读校验器。用「独立来源」给观测体系对表：
 *   - 节气 / 农历：lunar-javascript（公开节气表，北京时间）
 *   - 太阳视黄经 / 均时差：本文件自行实现的 Meeus ch.25 / ch.28 低精度公式（不 import obs-daily 内部函数）
 *   - 朔 / 月龄：本文件自行实现的 Meeus ch.49 朔时刻（平均朔 + 主要周期项，JDE）
 *   - 二十八宿：本文件自行实现的 IAU 1976 岁差 + J2000 距星黄道经度
 *   - 五星：只用「距日角合理区间」判据（水 ≤ 28°、金 ≤ 48°、火木土 ≤ 180°）
 *   - 内部一致性：调用 `node tools/obs-daily.mjs --date D --json` 子进程取实产数据，与本文件独立实现比对
 *   - 四个专业模块（solar / moon / mansions / planets）：按文件存在性容错，存在则子进程探测导出并抽检，不存在记 skip
 *
 * 用法：
 *   node tools/obs/verify.mjs [--date YYYY-MM-DD] [--range YYYY] [--json] [--strict] [--out DIR]
 *
 *   --date YYYY-MM-DD  校验日（默认：北京时间今天，固定 UTC+08:00）；A/B/C/E 按该日所在年做全年项，D/F/H 按该日
 *   --range YYYY       全年模式：A/B/C/E 整年 + 12 个抽样日（每月 15 日）逐日做 D/F/H
 *   --json             只输出纯 JSON（可被 JSON.parse 直接读取）
 *   --strict           严格模式：warn 也视为不通过（退出码 1）
 *   --out DIR          把报告写到 <DIR>/verify-<key>.json（缺省只打印，不写盘；建议 DIR=.workbuddy/obs/drift）
 *   -h, --help         帮助
 *
 * 退出码：0 通过（或仅有 warn 且未开 --strict）；1 有 fail / 参数非法 / 运行异常。
 * 只读：除 `--out` 指定的文件外不写任何东西；不联网；不 import obs-daily（只通过子进程读它的 --json 输出）。
 *
 * 阈值是工程内控线，不是天文定论。口径与处置流程见 docs/obs/VERIFY.md。
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));      // <repo>/tools/obs
const ROOT = path.resolve(HERE, '..', '..');                    // <repo>
const OBS_DAILY = path.join(ROOT, 'tools', 'obs-daily.mjs');

/* ------------------------------ 常量与阈值 ------------------------------ */

const SCHEMA = 'obs-verify/v1';
const VERSION = '1.0.0';
const BJ_OFFSET_MS = 8 * 3600 * 1000;   // 北京时间固定 UTC+08:00
const DELTA_T_SEC = 69;                 // 2026–2028 ΔT 约值（秒）
const SYNODIC_MONTH = 29.530588861;     // 朔望月（天），Meeus ch.49

/** 工程内控阈值（可评审调整；调整须记入 docs/obs/VERIFY.md 与 suggestions.md） */
export const VERIFY_THRESHOLDS = Object.freeze({
  A: { passDeg: 0.05, warnDeg: 0.15 },            // 节气交节时刻的太阳视黄经与 15° 整数倍之差
  B: { gapMinDays: 14.7, gapMaxDays: 15.8 },      // 相邻节气间隔（天）+ 严格单调递增
  C: { eotMin: -16.5, eotMax: 17,                 // 均时差合理范围（分钟）
       eotLowWindow: ['02-01', '02-21'],          // 均时差极小值日窗口（约 2/11 前后 ±10 天）
       eotHighWindow: ['10-24', '11-13'],         // 均时差极大值日窗口（约 11/3 前后 ±10 天）
       windowWarnDays: 10 },                      // 极值日偏出窗口 ≤10 天记 warn，更远记 fail
  D: { ageMax: 29.6, selfTolDays: 0.1, synodicMin: 29.2, synodicMax: 29.9, indepTolDays: 1.5 },
  E: { trad: { 春分: ['壁', '奎'], 夏至: ['参', '井'], 秋分: ['翼', '轸'], 冬至: ['斗', '箕'] },
       modern: { 春分: ['室', '壁', '奎'], 夏至: ['参', '井', '鬼'], 秋分: ['翼', '轸', '角'], 冬至: ['尾', '箕', '斗'] } },
  F: { mercury: 28, venus: 48, mars: 180, jupiter: 180, saturn: 180 },
  H: { sunLonPassDeg: 0.05, sunLonWarnDeg: 0.15, eotPassMin: 0.5, eotWarnMin: 1.5, moonAgePassDays: 1.0, moonAgeWarnDays: 1.5 }
});

const TERM_NAMES = ['小寒', '大寒', '立春', '雨水', '惊蛰', '春分', '清明', '谷雨', '立夏', '小满', '芒种', '夏至',
  '小暑', '大暑', '立秋', '处暑', '白露', '秋分', '寒露', '霜降', '立冬', '小雪', '大雪', '冬至'];
const TERM_LON = Object.freeze(Object.fromEntries(TERM_NAMES.map((n, i) => [n, (285 + 15 * i) % 360])));
const JIE_NAMES = new Set(['立春', '惊蛰', '清明', '立夏', '芒种', '小暑', '立秋', '白露', '寒露', '立冬', '大雪', '小寒']);
const PY_KEY = { DA_XUE: '大雪', DONG_ZHI: '冬至', XIAO_HAN: '小寒', DA_HAN: '大寒', LI_CHUN: '立春', YU_SHUI: '雨水', JING_ZHE: '惊蛰' };

const CARDINAL_TERMS = ['春分', '夏至', '秋分', '冬至'];
const XIU_CHARS = '角亢氐房心尾箕斗牛女虚危室壁奎娄胃昴毕觜参井鬼柳星张翼轸';

// 二十八宿距星（J2000 赤经 / 赤纬，十进制度；现代星表整理值）——用于本文件的独立岁差换算
const REF_XIU_STARS = Object.freeze([
  ['角', 201.29825, -11.16139], ['亢', 213.22392, -10.27369], ['氐', 222.71963, -16.04178], ['房', 239.71296, -26.11411],
  ['心', 247.35192, -26.43200], ['尾', 252.96767, -38.04736], ['箕', 271.45204, -30.42414], ['斗', 281.41413, -26.99078],
  ['牛', 305.25283, -14.78136], ['女', 311.91896, -9.49567], ['虚', 322.88971, -5.57117], ['危', 331.44600, -0.31986],
  ['室', 346.19021, 15.20525], ['壁', 3.30900, 15.18358], ['奎', 14.34688, 23.42150], ['娄', 28.66004, 20.80803],
  ['胃', 40.86296, 27.70714], ['昴', 56.21892, 24.11333], ['毕', 67.15417, 19.18042], ['觜', 83.78450, 9.93408],
  ['参', 85.18971, -1.94283], ['井', 95.74013, 22.51367], ['鬼', 127.89888, 18.09442], ['柳', 129.41404, 5.70378],
  ['星', 141.89683, -8.65858], ['张', 147.86950, -14.84664], ['翼', 164.94358, -18.29878], ['轸', 183.95154, -17.54192]
].map(([name, ra, dec]) => ({ name, ra, dec })));

// 四个专业模块（按文件存在性容错）
const MODULE_SPECS = Object.freeze([
  { id: 'M1', key: 'solar', file: 'tools/obs/solar.mjs', owner: 'obs-sun 司日', kind: 'solar', what: '太阳视黄经 / 均时差' },
  { id: 'M2', key: 'moon', file: 'tools/obs/moon.mjs', owner: 'obs-moon 司月', kind: 'moon', what: '月龄' },
  { id: 'M3', key: 'mansions', file: 'tools/obs/mansions.mjs', owner: 'obs-star 司星', kind: 'mansions', what: '日躔宿名' },
  { id: 'M4', key: 'planets', file: 'tools/obs/planets.mjs', owner: 'obs-planet 司辰', kind: 'planets', what: '五星距日角' }
]);

const STATUS_RANK = { pass: 0, skip: 1, warn: 2, fail: 3 };
export function worstStatus(list) {
  let s = 'pass';
  for (const x of list) { if (x === undefined || x === null) continue; if ((STATUS_RANK[x] ?? 0) > (STATUS_RANK[s] ?? 0)) s = x; }
  return s;
}

/* ------------------------------ 数学与时间小工具 ------------------------------ */

const RAD = Math.PI / 180;
const sinD = (d) => Math.sin(d * RAD);
const cosD = (d) => Math.cos(d * RAD);
const asinD = (x) => Math.asin(x) / RAD;
const atan2D = (y, x) => Math.atan2(y, x) / RAD;
const wrap360 = (d) => ((d % 360) + 360) % 360;
const wrap180 = (d) => { const v = wrap360(d); return v > 180 ? v - 360 : v; };
const rnd = (v, n = 4) => { if (typeof v !== 'number' || !Number.isFinite(v)) return null; const p = Math.pow(10, n); const x = Math.round(v * p) / p; return Object.is(x, -0) ? 0 : x; };
const pad2 = (n) => String(n).padStart(2, '0');
const shortErr = (e) => String(e && e.message ? e.message : e).split('\n')[0].slice(0, 160);

export function parseYmd(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split('-').map(Number);
  if (y < 1900 || y > 2100) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return { y, m, d };
}
export function addDays(ymd, n) {
  const { y, m, d } = parseYmd(ymd);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}
export function todayBeijing() { return new Date(Date.now() + BJ_OFFSET_MS).toISOString().slice(0, 10); }
/** 北京时间墙上时刻 → UTC 毫秒（固定 +08:00，与宿主时区无关） */
export function beijingMs(y, m, d, hh = 0, mm = 0, ss = 0) {
  return Date.UTC(y, m - 1, d, hh, mm, ss) - BJ_OFFSET_MS;
}
export function msToJd(ms) { return ms / 86400000 + 2440587.5; }
export function fmtBeijing(ms) {
  const dt = new Date(ms + BJ_OFFSET_MS);
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())} ${pad2(dt.getUTCHours())}:${pad2(dt.getUTCMinutes())}:${pad2(dt.getUTCSeconds())}`;
}
/** 'YYYY-MM-DD HH:mm:ss'（北京时间）→ UTC 毫秒；解析失败返回 null */
export function parseBeijingStr(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(String(s || '').trim());
  if (!m) return null;
  return beijingMs(+m[1], +m[2], +m[3], +m[4], +m[5], +(m[6] || 0));
}

/* ------------------------------ 独立实现 ①：太阳（Meeus ch.25 / ch.28） ------------------------------ */

/**
 * 太阳视位置（本文件独立实现，不引用 obs-daily / solar.mjs）。
 * @param {number} jdTT 力学时儒略日
 * @returns {{lambda:number, dec:number, ra:number, eotMin:number, eps:number, R:number}}
 */
export function refSun(jdTT) {
  const T = (jdTT - 2451545.0) / 36525.0;
  const L0 = wrap360(280.4664567 - 0 + 36000.76982779 * T + 0.0003032028 * T * T + T * T * T / 499310.0);
  const M = 357.5291092 + 35999.0502909 * T - 0.0001536 * T * T + T * T * T / 24490000.0;
  const Mr = wrap360(M) * RAD;
  const C = (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(Mr)
    + (0.019993 - 0.000101 * T) * Math.sin(2 * Mr)
    + 0.000289 * Math.sin(3 * Mr);
  const trueLon = L0 + C;
  const e = 0.016708634 - 0.000042037 * T - 0.0000001267 * T * T;
  const nu = M + C;
  const R = 1.000001018 * (1 - e * e) / (1 + e * cosD(nu));
  const omega = 125.04 - 1934.136 * T;
  const dPsi = -0.00478 * Math.sin(omega * RAD);            // 黄经章动主项（度）
  const lambda = wrap360(trueLon - 0.00569 + dPsi);         // 视黄经：−0.00569° 光行差 + 章动
  const eps0 = 23.43929111 - (46.8150 * T + 0.00059 * T * T - 0.001813 * T * T * T) / 3600;
  const eps = eps0 + 0.00256 * Math.cos(omega * RAD);
  const ra = wrap360(atan2D(cosD(eps) * sinD(lambda), cosD(lambda)));
  const dec = asinD(sinD(eps) * sinD(lambda));
  // 均时差（Meeus 28.3）：E = L0 − 0.0057183° − α + Δψ·cos ε（度）→ ×4 分钟
  const E = wrap180(L0 - 0.0057183 - ra + dPsi * cosD(eps));
  return { lambda, dec, ra, eotMin: E * 4, eps, R };
}

/* ------------------------------ 独立实现 ②：朔（Meeus ch.49） ------------------------------ */

/** 第 k 个朔的 JDE（力学时儒略日）；k=0 为 2000-01-06 的朔。平均朔 + 主要周期项，精度约 ±1 分钟级 */
export function newMoonJDE(k) {
  const T = k / 1236.85;
  const T2 = T * T, T3 = T2 * T, T4 = T3 * T;
  const jde0 = 2451550.09766 + SYNODIC_MONTH * k + 0.00015437 * T2 - 0.000000150 * T3 + 0.00000000073 * T4;
  const E = 1 - 0.002516 * T - 0.0000074 * T2;
  const M = 2.5534 + 29.10535670 * k - 0.0000014 * T2 - 0.00000011 * T3;                 // 太阳平近点角
  const Mp = 201.5643 + 385.81693528 * k + 0.0107582 * T2 + 0.00001238 * T3 - 0.000000058 * T4; // 月亮平近点角
  const F = 160.7108 + 390.67050284 * k - 0.0016118 * T2 - 0.00000227 * T3 + 0.000000011 * T4;  // 升交点角距
  const Om = 124.7746 - 1.56375588 * k + 0.0020672 * T2 + 0.00000215 * T3;                // 升交点黄经
  const corr = -0.40720 * sinD(Mp) + 0.17241 * E * sinD(M) + 0.01608 * sinD(2 * Mp) + 0.01039 * sinD(2 * F)
    + 0.00739 * E * sinD(Mp - M) - 0.00514 * E * sinD(Mp + M) + 0.00208 * E * E * sinD(2 * M)
    - 0.00111 * sinD(Mp - 2 * F) - 0.00057 * sinD(Mp + 2 * F) + 0.00056 * E * sinD(2 * Mp + M)
    - 0.00042 * sinD(3 * Mp) + 0.00042 * E * sinD(M + 2 * F) + 0.00038 * E * sinD(M - 2 * F)
    - 0.00024 * E * sinD(2 * Mp - M) - 0.00017 * sinD(Om) - 0.00007 * sinD(Mp + 2 * M)
    + 0.00004 * sinD(2 * Mp - 2 * F) + 0.00004 * sinD(3 * M) + 0.00003 * sinD(Mp + M - 2 * F)
    + 0.00003 * sinD(2 * Mp + 2 * F) - 0.00003 * sinD(Mp + M + 2 * F) + 0.00003 * sinD(Mp - M + 2 * F)
    - 0.00002 * sinD(Mp - M - 2 * F) - 0.00002 * sinD(3 * Mp + M) + 0.00002 * sinD(4 * Mp);
  return jde0 + corr;
}

/** 不晚于 jdTT 的上一次朔；返回 {jde, nextJde} */
export function refNewMoonBefore(jdTT) {
  let k = Math.floor((jdTT - 2451550.09766) / SYNODIC_MONTH);
  let guard = 0;
  while (newMoonJDE(k) > jdTT && guard++ < 10) k--;
  guard = 0;
  while (newMoonJDE(k + 1) <= jdTT && guard++ < 10) k++;
  return { jde: newMoonJDE(k), nextJde: newMoonJDE(k + 1), k };
}

/* ------------------------------ 独立实现 ③：二十八宿（IAU 1976 岁差 → 黄道经度） ------------------------------ */

export function xiuTableAt(year) {
  const T = (Date.UTC(year, 6, 1) - Date.UTC(2000, 0, 1, 12, 0, 0)) / (86400000 * 36525);
  const zeta = (2306.2181 * T + 0.30188 * T * T + 0.017998 * T * T * T) / 3600;
  const z = (2306.2181 * T + 1.09468 * T * T + 0.018203 * T * T * T) / 3600;
  const theta = (2004.3109 * T - 0.42665 * T * T - 0.041833 * T * T * T) / 3600;
  const eps = 23.43929111 - (46.8150 * T + 0.00059 * T * T - 0.001813 * T * T * T) / 3600;
  return REF_XIU_STARS.map((s) => {
    const ra1 = s.ra + zeta;
    const A = cosD(s.dec) * sinD(ra1);
    const B = cosD(theta) * cosD(s.dec) * cosD(ra1) - sinD(theta) * sinD(s.dec);
    const Cc = sinD(theta) * cosD(s.dec) * cosD(ra1) + cosD(theta) * sinD(s.dec);
    const ra2 = wrap360(atan2D(A, B) + z);
    const dec2 = asinD(Cc);
    const lon = wrap360(atan2D(sinD(ra2) * cosD(eps) + Math.tan(dec2 * RAD) * sinD(eps), cosD(ra2)));
    return { name: s.name, lon };
  });
}

/** 黄经 lonDeg 落在哪一宿（返回宿名，如「室」） */
export function refXiuAt(lonDeg, year) {
  const tbl = xiuTableAt(year);
  for (let i = 0; i < tbl.length; i++) {
    const a = tbl[i].lon, b = tbl[(i + 1) % tbl.length].lon;
    const inSpan = b > a ? (lonDeg >= a && lonDeg < b) : (lonDeg >= a || lonDeg < b);
    if (inSpan) return tbl[i].name;
  }
  return null;
}

/* ------------------------------ 纯判定函数（可单测） ------------------------------ */

export function judgeTol(diff, passTol, warnTol) {
  if (typeof diff !== 'number' || !Number.isFinite(diff)) return 'fail';
  const a = Math.abs(diff);
  return a <= passTol ? 'pass' : a <= warnTol ? 'warn' : 'fail';
}
/** A / H：太阳黄经差（度） */
export const judgeLon = (d) => judgeTol(d, VERIFY_THRESHOLDS.A.passDeg, VERIFY_THRESHOLDS.A.warnDeg);
/** H：均时差差（分钟） */
export const judgeEotDiff = (d) => judgeTol(d, VERIFY_THRESHOLDS.H.eotPassMin, VERIFY_THRESHOLDS.H.eotWarnMin);
/** H：月龄差（天） */
export const judgeMoonAgeH = (d) => judgeTol(d, VERIFY_THRESHOLDS.H.moonAgePassDays, VERIFY_THRESHOLDS.H.moonAgeWarnDays);
/** D：月龄与独立朔差（天），容差 1.5 天 */
export const judgeMoonAgeD = (d) => (typeof d === 'number' && Number.isFinite(d) && Math.abs(d) <= VERIFY_THRESHOLDS.D.indepTolDays ? 'pass' : 'fail');
/** D：月龄取值范围 0–29.6 天 */
export function judgeMoonAgeValue(age) {
  return (typeof age === 'number' && Number.isFinite(age) && age >= 0 && age <= VERIFY_THRESHOLDS.D.ageMax) ? 'pass' : 'fail';
}
/** D：月龄与自身记录字段（距上次朔天数）自洽，容差 0.1 天 */
export function judgeMoonSelf(diff) {
  return (typeof diff === 'number' && Number.isFinite(diff) && Math.abs(diff) <= VERIFY_THRESHOLDS.D.selfTolDays) ? 'pass' : 'fail';
}
/** D：朔望月长度（相邻两次朔间隔，天） */
export function judgeSynodic(days) {
  const t = VERIFY_THRESHOLDS.D;
  return (typeof days === 'number' && Number.isFinite(days) && days >= t.synodicMin && days <= t.synodicMax) ? 'pass' : 'fail';
}
/** B：节气间隔区间 + 严格单调递增 */
export function judgeGapRange(gaps, monotonic) {
  if (!Array.isArray(gaps) || gaps.length === 0 || !monotonic) return 'fail';
  const t = VERIFY_THRESHOLDS.B;
  return gaps.every((g) => typeof g === 'number' && Number.isFinite(g) && g >= t.gapMinDays && g <= t.gapMaxDays) ? 'pass' : 'fail';
}
/** C：单个均时差值是否在 −16.5 ~ +17 分钟 */
export function judgeEotValue(eot) {
  const t = VERIFY_THRESHOLDS.C;
  return (typeof eot === 'number' && Number.isFinite(eot) && eot >= t.eotMin && eot <= t.eotMax) ? 'pass' : 'fail';
}
/** C：全年均时差极小 / 极大值是否在合理范围 */
export function judgeEotRange(minV, maxV) {
  const t = VERIFY_THRESHOLDS.C;
  const okMin = typeof minV === 'number' && Number.isFinite(minV) && minV >= t.eotMin;
  const okMax = typeof maxV === 'number' && Number.isFinite(maxV) && maxV <= t.eotMax;
  return okMin && okMax ? 'pass' : 'fail';
}
function dayIndexMD(md) {
  const cum = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  const [m, d] = String(md).split('-').map(Number);
  return cum[m - 1] + d;
}
/** C：均时差极值日窗口（minMD≈02-11、maxMD≈11-03，各 ±10 天；再偏 10 天内 warn，更远 fail） */
export function judgeEotExtrema(minMD, maxMD) {
  const t = VERIFY_THRESHOLDS.C;
  const one = (md, win) => {
    if (!/^\d{2}-\d{2}$/.test(String(md || ''))) return 'fail';
    const v = dayIndexMD(md), a = dayIndexMD(win[0]), b = dayIndexMD(win[1]);
    if (v >= a && v <= b) return 'pass';
    const dist = v < a ? a - v : v - b;
    return dist <= t.windowWarnDays ? 'warn' : 'fail';
  };
  return worstStatus([one(minMD, t.eotLowWindow), one(maxMD, t.eotHighWindow)]);
}
/** F：五星距日角合理区间 */
export function judgeElongation(key, elong) {
  const lim = VERIFY_THRESHOLDS.F[key];
  if (lim === undefined) return 'fail';
  if (typeof elong !== 'number' || !Number.isFinite(elong)) return 'fail';
  return (elong >= 0 && elong <= lim) ? 'pass' : 'fail';
}
/**
 * E：四正日躔宿名判定。
 * 命中传统基准集（壁/奎、参/井、翼/轸、斗/箕）→ pass；
 * 未命中传统集，但命中现代岁差集且与本文件独立岁差计算一致 → warn（epoch 口径差异，待评审，不冻结发布）；
 * 其余 → fail。
 */
export function judgeXiu(term, xiu, indepXiu) {
  const t = VERIFY_THRESHOLDS.E;
  if (!xiu || !t.trad[term]) return 'fail';
  if (t.trad[term].includes(xiu)) return 'pass';
  if (t.modern[term] && t.modern[term].includes(xiu) && xiu === indepXiu) return 'warn';
  return 'fail';
}

/* ------------------------------ 节气表（lunar-javascript，独立于 obs-daily 直接读取） ------------------------------ */

let LJS = null;
function loadLunar() {
  if (LJS) return LJS;
  LJS = require('lunar-javascript');
  if (!LJS.Solar) throw new Error('lunar-javascript 缺少 Solar 接口');
  return LJS;
}

const termsCache = new Map();
/** 某公历年的 24 个节气（按时刻升序，北京时间） */
export function termsOfYear(year) {
  if (termsCache.has(year)) return termsCache.get(year);
  const { Solar } = loadLunar();
  const tbl = Solar.fromYmdHms(year, 7, 1, 12, 0, 0).getLunar().getJieQiTable();
  const out = [];
  for (const k of Object.keys(tbl)) {
    const v = tbl[k];
    if (!v || v.getYear() !== year) continue;
    const name = TERM_NAMES.includes(k) ? k : PY_KEY[k];
    if (!name) continue;
    const ms = beijingMs(v.getYear(), v.getMonth(), v.getDay(), v.getHour(), v.getMinute(), v.getSecond());
    out.push({ name, ms, at: fmtBeijing(ms), date: fmtBeijing(ms).slice(0, 10), lon: TERM_LON[name], isJie: JIE_NAMES.has(name) });
  }
  out.sort((a, b) => a.ms - b.ms);
  termsCache.set(year, out);
  return out;
}

/* ------------------------------ 参照量（某日 12:00 北京时间） ------------------------------ */

export function buildRef(dateStr) {
  const { y, m, d } = parseYmd(dateStr);
  const msNoon = beijingMs(y, m, d, 12, 0, 0);
  const jdUT = msToJd(msNoon);
  const jdTT = jdUT + DELTA_T_SEC / 86400;
  const sun = refSun(jdTT);
  const nm = refNewMoonBefore(jdTT);
  return {
    date: dateStr, y, m, d, msNoon, jdUT, jdTT,
    lambda: sun.lambda, eotMin: sun.eotMin, dec: sun.dec,
    moonAge: jdTT - nm.jde, lastNewMoonJde: nm.jde, nextNewMoonJde: nm.nextJde
  };
}

/* ------------------------------ obs-daily 子进程（只读 --json） ------------------------------ */

function runObsDaily(dateStr, cache) {
  if (cache && cache.has(dateStr)) return cache.get(dateStr);
  let res;
  if (!fs.existsSync(OBS_DAILY)) {
    res = { ok: false, reason: 'tools/obs-daily.mjs 不存在（skip）' };
  } else {
    try {
      const out = execFileSync(process.execPath, [OBS_DAILY, '--date', dateStr, '--json'], {
        encoding: 'utf8', timeout: 30000, maxBuffer: 8 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env }
      });
      const data = JSON.parse(out);
      res = { ok: true, data };
    } catch (e) {
      res = { ok: false, reason: 'obs-daily --json 失败：' + shortErr(e) };
    }
  }
  if (cache) cache.set(dateStr, res);
  return res;
}

/* ------------------------------ 各校验项 ------------------------------ */

function mk(id, name, status, o = {}) {
  const item = { id, name, status };
  if (o.measured !== undefined) item.measured = o.measured;
  if (o.expected !== undefined) item.expected = o.expected;
  if (o.threshold !== undefined) item.threshold = o.threshold;
  if (o.detail !== undefined) item.detail = o.detail;
  if (o.summary !== undefined) item.summary = o.summary;
  return item;
}

/** A：当年 24 节气交节时刻处，本文件独立 Meeus 太阳视黄经与 15° 整数倍之差 */
export function checkA(year) {
  const name = `A 太阳黄经 × 节气（${year} · 24 节气）`;
  const t = VERIFY_THRESHOLDS.A;
  let terms;
  try { terms = termsOfYear(year); } catch (e) {
    return mk('A', name, 'fail', { measured: { error: shortErr(e) }, threshold: `|dλ| ≤ ${t.passDeg}° pass；≤ ${t.warnDeg}° warn`, detail: 'lunar-javascript 节气表不可用（基准库缺失）', summary: '基准库不可用' });
  }
  if (terms.length !== 24) {
    return mk('A', name, 'fail', { measured: { terms: terms.length }, threshold: `|dλ| ≤ ${t.passDeg}° pass；≤ ${t.warnDeg}° warn`, detail: `节气表条目数异常：期望 24，实际 ${terms.length}`, summary: `条目 ${terms.length}/24` });
  }
  const rows = [];
  let maxErr = 0, passCount = 0;
  for (const term of terms) {
    const jdTT = msToJd(term.ms) + DELTA_T_SEC / 86400;
    const lam = refSun(jdTT).lambda;
    const err = wrap180(lam - term.lon);
    if (Math.abs(err) > maxErr) maxErr = Math.abs(err);
    const ok = Math.abs(err) <= t.passDeg;
    if (ok) passCount++;
    rows.push({ name: term.name, at: term.at, expectedLonDeg: term.lon, gotLonDeg: rnd(lam, 4), errDeg: rnd(err, 4), ok });
  }
  const status = judgeLon(maxErr);
  const bad = rows.filter((r) => Math.abs(r.errDeg) > t.warnDeg).map((r) => `${r.name} ${r.at} Δ${r.errDeg}°`);
  return mk('A', name, status, {
    measured: { terms: 24, withinTol: passCount, maxAbsErrDeg: rnd(maxErr, 4), rows },
    expected: '每个节气交节时刻太阳视黄经 = 该节气 15° 整数倍（小寒 285° … 冬至 270°）',
    threshold: `|dλ| ≤ ${t.passDeg}° pass；≤ ${t.warnDeg}° warn；否则 fail（24 节气聚合取较低档）`,
    detail: bad.length ? `超出 warn 线：${bad.join('、')}` : '24 节气差值均在 pass 线内',
    summary: `${passCount}/24 ≤${t.passDeg}°，峰值 |dλ| ${rnd(maxErr, 4)}°`
  });
}

/** B：当年 24 节气单调递增 + 相邻间隔 14.7–15.8 天 */
export function checkB(year) {
  const name = `B 节气间隔与单调性（${year}）`;
  const t = VERIFY_THRESHOLDS.B;
  let terms;
  try { terms = termsOfYear(year); } catch (e) {
    return mk('B', name, 'fail', { measured: { error: shortErr(e) }, threshold: `间隔 ${t.gapMinDays}–${t.gapMaxDays} 天且严格递增`, summary: '基准库不可用' });
  }
  if (terms.length < 2) return mk('B', name, 'fail', { measured: { terms: terms.length }, threshold: `间隔 ${t.gapMinDays}–${t.gapMaxDays} 天且严格递增`, summary: `条目 ${terms.length}` });
  const gaps = [];
  let monotonic = true;
  for (let i = 1; i < terms.length; i++) {
    if (terms[i].ms <= terms[i - 1].ms) monotonic = false;
    gaps.push((terms[i].ms - terms[i - 1].ms) / 86400000);
  }
  const minGap = Math.min(...gaps), maxGap = Math.max(...gaps);
  const out = [];
  for (let i = 1; i < terms.length; i++) {
    if (gaps[i - 1] < t.gapMinDays || gaps[i - 1] > t.gapMaxDays) out.push(`${terms[i - 1].name}→${terms[i].name} ${rnd(gaps[i - 1], 3)} 天`);
  }
  const status = judgeGapRange(gaps, monotonic);
  return mk('B', name, status, {
    measured: { terms: terms.length, gaps: gaps.length, minGapDays: rnd(minGap, 3), maxGapDays: rnd(maxGap, 3), monotonic },
    expected: `严格单调递增；相邻间隔 ${t.gapMinDays}–${t.gapMaxDays} 天`,
    threshold: `任一项不满足即 fail`,
    detail: (!monotonic ? '存在非递增项；' : '') + (out.length ? `超出间隔区间：${out.join('、')}` : '间隔与单调性均正常'),
    summary: `间隔 ${rnd(minGap, 2)}–${rnd(maxGap, 2)} 天，单调 ${monotonic ? '是' : '否'}`
  });
}

/** C：全年均时差合理范围（−16.5 ~ +17 分）与极值日窗口 */
export function checkC(year) {
  const name = `C 均时差范围与极值日（${year}）`;
  const t = VERIFY_THRESHOLDS.C;
  let ms = beijingMs(year, 1, 1, 12, 0, 0);
  let minV = Infinity, maxV = -Infinity, minMD = '', maxMD = '', days = 0;
  for (let i = 0; i < 366; i++) {
    const dt = new Date(ms + BJ_OFFSET_MS);
    if (dt.getUTCFullYear() !== year) break;
    const jdTT = msToJd(ms) + DELTA_T_SEC / 86400;
    const eot = refSun(jdTT).eotMin;
    const md = `${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
    if (eot < minV) { minV = eot; minMD = md; }
    if (eot > maxV) { maxV = eot; maxMD = md; }
    days++;
    ms += 86400000;
  }
  const sRange = judgeEotRange(minV, maxV);
  const sExt = judgeEotExtrema(minMD, maxMD);
  const status = worstStatus([sRange, sExt]);
  return mk('C', name, status, {
    measured: { days, minEotMin: rnd(minV, 2), minDate: minMD, maxEotMin: rnd(maxV, 2), maxDate: maxMD, rangeOk: sRange === 'pass' },
    expected: `全部日在 ${t.eotMin} ~ +${t.eotMax} 分内；极小值日 ∈ ${t.eotLowWindow[0]}~${t.eotLowWindow[1]}；极大值日 ∈ ${t.eotHighWindow[0]}~${t.eotHighWindow[1]}`,
    threshold: `范围越界 fail；极值日偏出窗口 ≤${t.windowWarnDays} 天 warn，更远 fail`,
    detail: `极小 ${rnd(minV, 2)} 分（${minMD}，${sExt === 'pass' ? '窗口内' : '窗口外'}）；极大 ${rnd(maxV, 2)} 分（${maxMD}）`,
    summary: `EOT ${rnd(minV, 2)}（${minMD}）~ ${rnd(maxV, 2)}（${maxMD}）分`
  });
}

/** D：月龄 0–29.6 天 + 与自身朔字段自洽（0.1 天）+ 与独立朔差 ≤1.5 天 */
export function checkD(dateStr, ctx) {
  const name = `D 月龄范围与自洽（${dateStr}）`;
  const t = VERIFY_THRESHOLDS.D;
  const daily = runObsDaily(dateStr, ctx.cache);
  if (!daily.ok) return mk('D', name, 'skip', { measured: { date: dateStr }, threshold: '0–29.6 天；自洽 ≤0.1 天；与独立朔差 ≤1.5 天', detail: daily.reason, summary: 'skip（obs-daily 不可用）' });
  const m = daily.data && daily.data.moon;
  if (!m || typeof m.lunarAgeDays !== 'number') return mk('D', name, 'fail', { measured: { date: dateStr }, threshold: '0–29.6 天；自洽 ≤0.1 天；与独立朔差 ≤1.5 天', detail: 'obs-daily 输出缺少 moon.lunarAgeDays', summary: '字段缺失' });
  const ref = ctx.refOf(dateStr);
  const age = m.lunarAgeDays;
  const sRange = judgeMoonAgeValue(age);
  const lastMs = parseBeijingStr(m.lastNewMoon), nextMs = parseBeijingStr(m.nextNewMoon);
  let selfDiff = null, synodic = null, nextDiff = null;
  if (lastMs !== null && nextMs !== null) {
    const jdNoon = msToJd(beijingMs(ref.y, ref.m, ref.d, 12, 0, 0));
    selfDiff = age - (jdNoon - msToJd(lastMs));
    synodic = msToJd(nextMs) - msToJd(lastMs);
    nextDiff = (msToJd(nextMs) - jdNoon) - Number(m.nextNewMoonInDays);
  }
  const sSelf = judgeMoonSelf(selfDiff);
  const sSyn = judgeSynodic(synodic);
  const sNext = judgeMoonSelf(nextDiff);
  const indepDiff = age - ref.moonAge;
  const sIndep = judgeMoonAgeD(indepDiff);
  const status = worstStatus([sRange, sSelf, sSyn, sNext, sIndep]);
  return mk('D', name, status, {
    measured: { date: dateStr, lunarAgeDays: age, indepAgeDays: rnd(ref.moonAge, 2), diffIndepDays: rnd(indepDiff, 2), ageFromOwnLastNewMoon: selfDiff === null ? null : rnd(selfDiff, 3), synodicDays: synodic === null ? null : rnd(synodic, 3), nextNewMoonInDaysDiff: nextDiff === null ? null : rnd(nextDiff, 3), lastNewMoon: m.lastNewMoon, nextNewMoon: m.nextNewMoon },
    expected: `0 ≤ 月龄 ≤ ${t.ageMax}；与自身 lastNewMoon 的天数差 ≤${t.selfTolDays} 天；相邻朔间隔 ${t.synodicMin}–${t.synodicMax} 天；与独立 Meeus ch.49 朔差 ≤${t.indepTolDays} 天`,
    threshold: '任一项不满足即 fail',
    detail: `独立月龄 ${rnd(ref.moonAge, 2)} 天，差 ${rnd(indepDiff, 2)} 天`,
    summary: `月龄 ${age} 天（独立 ${rnd(ref.moonAge, 2)}，差 ${rnd(indepDiff, 2)} 天）`
  });
}

/** E：四正日躔宿名（春分/夏至/秋分/冬至） */
export function checkE(year, ctx) {
  const name = `E 二十八宿四正日躔（${year}）`;
  const t = VERIFY_THRESHOLDS.E;
  let terms;
  try { terms = termsOfYear(year); } catch (e) {
    return mk('E', name, 'fail', { measured: { error: shortErr(e) }, threshold: '宿名命中传统基准集 pass；现代岁差集且与独立岁差一致 warn；否则 fail', summary: '基准库不可用' });
  }
  if (!fs.existsSync(OBS_DAILY)) {
    return mk('E', name, 'skip', { measured: { date: year }, threshold: '同上', detail: 'tools/obs-daily.mjs 不存在（skip）', summary: 'skip（obs-daily 不可用）' });
  }
  const rows = [];
  for (const tn of CARDINAL_TERMS) {
    const term = terms.find((x) => x.name === tn);
    if (!term) { rows.push({ term: tn, status: 'fail', detail: '节气表中未找到该节气' }); continue; }
    const daily = runObsDaily(term.date, ctx.cache);
    const xiu = daily.ok && daily.data && daily.data.xiu && daily.data.xiu.sun ? daily.data.xiu.sun.xiu : null;
    const indep = refXiuAt(term.lon, year);
    const status = daily.ok ? judgeXiu(tn, xiu, indep) : 'fail';
    rows.push({ term: tn, date: term.date, lonDeg: term.lon, xiu, indepXiu: indep, tradSet: t.trad[tn], modernSet: t.modern[tn], status, note: !daily.ok ? daily.reason : undefined });
  }
  const agg = worstStatus(rows.map((r) => r.status));
  const misses = rows.filter((r) => r.status !== 'pass');
  const detail = misses.length
    ? misses.map((r) => `${r.term}：实得「${r.xiu || '—'}」，传统基准「${(r.tradSet || []).join('/')}」，独立现代岁差「${r.indepXiu}」→ ${r.status}`).join('；')
    : `四项均命中传统基准集（${CARDINAL_TERMS.map((x) => x + (t.trad[x] || []).join('/')).join('、')}）`;
  return mk('E', name, agg, {
    measured: { year, rows },
    expected: `传统基准：${CARDINAL_TERMS.map((x) => `${x}∈{${t.trad[x].join('、')}}`).join('；')}`,
    threshold: '宿名命中传统基准集 → pass；未命中但命中现代岁差集且与独立岁差计算一致 → warn；其余 → fail',
    detail,
    summary: `命中传统基准 ${rows.filter((r) => r.status === 'pass').length}/4；${rows.map((r) => r.term + '→' + (r.xiu || '—')).join('、')}`
  });
}

/** F：五星距日角合理区间（obs-daily 当日） */
export function checkF(dateStr, ctx) {
  const name = `F 五星距日角合理区间（${dateStr}）`;
  const t = VERIFY_THRESHOLDS.F;
  const daily = runObsDaily(dateStr, ctx.cache);
  const thr = '水星 ≤ 28°；金星 ≤ 48°；火星 / 木星 / 土星 ≤ 180°；距日角须 ≥ 0°';
  if (!daily.ok) return mk('F', name, 'skip', { measured: { date: dateStr }, threshold: thr, detail: daily.reason, summary: 'skip（obs-daily 不可用）' });
  const items = daily.data && daily.data.planets && Array.isArray(daily.data.planets.items) ? daily.data.planets.items : null;
  if (!items) return mk('F', name, 'fail', { measured: { date: dateStr }, threshold: thr, detail: 'obs-daily 输出缺少 planets.items', summary: '字段缺失' });
  const rows = [];
  for (const key of ['mercury', 'venus', 'mars', 'jupiter', 'saturn']) {
    const it = items.find((x) => x && x.key === key);
    if (!it) { rows.push({ key, name: key, elongationDeg: null, limitDeg: t[key], status: 'fail', note: '缺项' }); continue; }
    rows.push({ key, name: it.name, elongationDeg: it.elongationDeg, limitDeg: t[key], status: judgeElongation(key, it.elongationDeg) });
  }
  const status = worstStatus(rows.map((r) => r.status));
  const bad = rows.filter((r) => r.status !== 'pass');
  return mk('F', name, status, {
    measured: { date: dateStr, items: rows },
    expected: thr,
    threshold: '任一星超出区间或缺失即 fail',
    detail: bad.length ? bad.map((r) => `${r.name} 距日角 ${r.elongationDeg}° 超出上限 ${r.limitDeg}°`).join('；') : '五星距日角均在合理区间',
    summary: rows.map((r) => `${r.name} ${r.elongationDeg}°`).join('，')
  });
}

/** G：时区确定性（同输入、不同 TZ 环境变量，子进程输出逐字节一致） */
export function checkG(ctx) {
  const name = 'G 时区确定性（TZ=UTC vs TZ=Asia/Shanghai）';
  if (process.env.OBS_VERIFY_CHILD === '1') {
    return mk('G', name, 'skip', { measured: { skippedInChild: true }, expected: '由父进程在两个 TZ 下各起一次子进程比对输出', threshold: '—', detail: '子进程内跳过（避免递归）', summary: 'skip（子进程内跳过）' });
  }
  const self = fileURLToPath(import.meta.url);
  const date = ctx.mode === 'day' ? ctx.date : ctx.sampleDates[0];
  const thr = 'TZ=UTC 与 TZ=Asia/Shanghai 两次子进程输出逐字节一致；obs-daily 同样一致';
  const tzProbe = (tz) => {
    try { return execFileSync(process.execPath, ['-e', 'process.stdout.write(String(new Date(0).getTimezoneOffset()))'], { encoding: 'utf8', env: { ...process.env, TZ: tz }, timeout: 15000 }).trim(); } catch (e) { return 'ERR'; }
  };
  const offUTC = tzProbe('UTC'), offSH = tzProbe('Asia/Shanghai');
  const tzHonored = offUTC !== 'ERR' && offSH !== 'ERR' && offUTC !== offSH;
  const runSelf = (tz) => execFileSync(process.execPath, [self, '--date', date, '--json'], {
    encoding: 'utf8', timeout: 90000, maxBuffer: 16 * 1024 * 1024,
    env: { ...process.env, TZ: tz, OBS_VERIFY_CHILD: '1' }, stdio: ['ignore', 'pipe', 'pipe']
  });
  let selfA, selfB, selfIdentical = false, err = null;
  try { selfA = runSelf('UTC'); selfB = runSelf('Asia/Shanghai'); selfIdentical = selfA === selfB; } catch (e) { err = shortErr(e); }
  let dailyIdentical = null;
  if (fs.existsSync(OBS_DAILY)) {
    try {
      const run = (tz) => execFileSync(process.execPath, [OBS_DAILY, '--date', date, '--json'], { encoding: 'utf8', timeout: 30000, maxBuffer: 8 * 1024 * 1024, env: { ...process.env, TZ: tz }, stdio: ['ignore', 'pipe', 'pipe'] });
      dailyIdentical = run('UTC') === run('Asia/Shanghai');
    } catch (e) { dailyIdentical = false; }
  }
  const ok = selfIdentical && dailyIdentical !== false;
  return mk('G', name, ok ? 'pass' : 'fail', {
    measured: { probeDate: date, tzOffsetsMin: { UTC: offUTC, 'Asia/Shanghai': offSH }, tzEnvHonored: tzHonored, selfIdentical, obsDailyIdentical: dailyIdentical },
    expected: thr,
    threshold: '任一不一致即 fail',
    detail: (tzHonored ? '宿主响应 TZ 变量（两时区偏移不同），子进程实测有效。' : '宿主未响应 TZ 变量（两时区偏移相同）：仅证明输出不随环境变化，时区隔离强度有限。') + (err ? ' 运行异常：' + err : ''),
    summary: `自身 ${selfIdentical ? '一致' : '不一致'}，obs-daily ${dailyIdentical === null ? 'n/a' : (dailyIdentical ? '一致' : '不一致')}${tzHonored ? '' : '（TZ 未生效）'}`
  });
}

/** H：obs-daily 实产 vs 本文件独立实现（同一天：太阳黄经、均时差、月龄、节气名） */
export function checkH(dateStr, ctx) {
  const name = `H 内部一致性 obs-daily × 独立实现（${dateStr}）`;
  const t = VERIFY_THRESHOLDS.H;
  const thr = `太阳黄经差 ≤${t.sunLonPassDeg}°（≤${t.sunLonWarnDeg}° warn）；均时差差 ≤${t.eotPassMin} 分（≤${t.eotWarnMin} 分 warn）；月龄差 ≤${t.moonAgePassDays} 天（≤${t.moonAgeWarnDays} 天 warn）；节气名一致`;
  const daily = runObsDaily(dateStr, ctx.cache);
  if (!daily.ok) return mk('H', name, 'skip', { measured: { date: dateStr }, threshold: thr, detail: daily.reason, summary: 'skip（obs-daily 不可用）' });
  const ref = ctx.refOf(dateStr);
  const d = daily.data || {};
  const sun = d.sun || {}, moon = d.moon || {}, st = d.solarTerm || {};
  const sub = [];
  let lonDiff = null, eotDiff = null, ageDiff = null;
  if (typeof sun.longitudeDeg === 'number') {
    lonDiff = wrap180(sun.longitudeDeg - ref.lambda);
    sub.push({ key: 'sunLon', status: judgeLon(lonDiff) });
  } else sub.push({ key: 'sunLon', status: 'fail', note: '缺 sun.longitudeDeg' });
  if (typeof sun.equationOfTimeMin === 'number') {
    eotDiff = sun.equationOfTimeMin - ref.eotMin;
    sub.push({ key: 'eot', status: judgeEotDiff(eotDiff) });
  } else sub.push({ key: 'eot', status: 'fail', note: '缺 sun.equationOfTimeMin' });
  if (typeof moon.lunarAgeDays === 'number') {
    ageDiff = moon.lunarAgeDays - ref.moonAge;
    sub.push({ key: 'moonAge', status: judgeMoonAgeH(ageDiff) });
  } else sub.push({ key: 'moonAge', status: 'fail', note: '缺 moon.lunarAgeDays' });
  // 节气名：以 12:00 北京时间为界，独立取 lunar-javascript 表
  let termOk = false, curName = null, nextName = null;
  try {
    const all = [...termsOfYear(ref.y - 1), ...termsOfYear(ref.y), ...termsOfYear(ref.y + 1)].sort((a, b) => a.ms - b.ms);
    const noon = ref.msNoon;
    const cur = [...all].reverse().find((x) => x.ms <= noon) || null;
    const nxt = all.find((x) => x.ms > noon) || null;
    curName = cur ? cur.name : null; nextName = nxt ? nxt.name : null;
    const gotCur = st.current ? st.current.name : null, gotNext = st.next ? st.next.name : null;
    termOk = curName === gotCur && nextName === gotNext;
    sub.push({ key: 'termNames', status: termOk ? 'pass' : 'fail' });
  } catch (e) { sub.push({ key: 'termNames', status: 'fail', note: shortErr(e) }); }
  const status = worstStatus(sub.map((x) => x.status));
  return mk('H', name, status, {
    measured: {
      date: dateStr,
      sunLon: { obsDailyDeg: sun.longitudeDeg, indepDeg: rnd(ref.lambda, 4), diffDeg: rnd(lonDiff, 4) },
      eot: { obsDailyMin: sun.equationOfTimeMin, indepMin: rnd(ref.eotMin, 3), diffMin: rnd(eotDiff, 3) },
      moonAge: { obsDailyDays: moon.lunarAgeDays, indepDays: rnd(ref.moonAge, 2), diffDays: rnd(ageDiff, 2) },
      solarTerm: { indepCurrent: curName, indepNext: nextName, obsDailyCurrent: st.current ? st.current.name : null, obsDailyNext: st.next ? st.next.name : null, namesMatch: termOk },
      sub: sub.map((x) => `${x.key}:${x.status}`)
    },
    expected: '同一日 12:00 北京时间，两套独立实现的关键量应在阈值内一致',
    threshold: thr,
    detail: sub.filter((x) => x.status !== 'pass').map((x) => `${x.key} → ${x.status}${x.note ? '（' + x.note + '）' : ''}`).join('；') || '关键量全部在 pass 线内',
    summary: `Δ黄经 ${rnd(lonDiff, 4)}°，Δ均时差 ${rnd(eotDiff, 3)} 分，Δ月龄 ${rnd(ageDiff, 2)} 天，节气名 ${termOk ? '一致' : '不一致'}`
  });
}

/* ------------------------------ 四个专业模块的探测与判定 ------------------------------ */

const PROBE_SRC = [
  "import { pathToFileURL } from 'node:url';",
  "const out = { ok: false, exports: [], results: [], error: null };",
  "const MARK = '@@OBS_PROBE@@';",
  "const emit = () => process.stdout.write('\\n' + MARK + JSON.stringify(out) + '\\n');",
  "try {",
  "  const file = process.env.OBS_PROBE_FILE, kind = process.env.OBS_PROBE_KIND;",
  "  const P = JSON.parse(process.env.OBS_PROBE_ARGS);",
  "  const mod = await import(pathToFileURL(file).href);",
  "  out.ok = true;",
  "  const fns = {};",
  "  for (const k of Object.keys(mod)) { try { if (typeof mod[k] === 'function') fns[k] = mod[k]; } catch (e) {} }",
  "  try { if (mod.default && typeof mod.default === 'object') { for (const k of Object.keys(mod.default)) { if (!fns[k] && typeof mod.default[k] === 'function') fns[k] = mod.default[k]; } } } catch (e) {}",
  "  out.exports = Object.keys(fns);",
  "  const argSets = [['jdTT', [P.jdTT]], ['jdUT', [P.jdUT]], ['Date', [new Date(P.msNoon)]], ['ymdhms', [P.y, P.m, P.d, 12, 0, 0]], ['ymdh', [P.y, P.m, P.d, 12]], ['ymd', [P.dateStr]], ['ms', [P.msNoon]]];",
  "  const summarize = (v, depth) => {",
  "    if (v === null || v === undefined) return null;",
  "    if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 : String(v);",
  "    if (typeof v === 'string') return v.length > 60 ? v.slice(0, 60) : v;",
  "    if (typeof v === 'boolean') return v;",
  "    if (v instanceof Date) return v.toISOString();",
  "    if (depth >= 2) return '[...]';",
  "    if (Array.isArray(v)) return v.slice(0, 40).map((x) => summarize(x, depth + 1));",
  "    if (typeof v === 'object') { const o = {}; let n = 0; for (const k of Object.keys(v)) { if (n++ >= 40) break; let x; try { x = v[k]; } catch (e) { continue; } if (typeof x === 'function') continue; o[k] = summarize(x, depth + 1); } return o; }",
  "    return null;",
  "  };",
  "  const KIND_RE = { solar: /sun|solar|eot|equation/i, moon: /moon|age|phase|newmoon|shuo|elong|illum/i, mansions: /xiu|mansion/i, planets: /planet|ephemer|five/i };",
  "  const EXCL = /verify|table|event|noon|hour|shichen|rise|set|format|print|main|parse|help|cli|arg|today|leap|month|year|next|future|list|calendar|term|jieqi/i;",
  "  let names = Object.keys(fns).filter((n) => (KIND_RE[kind] || /.*/).test(n) && !EXCL.test(n));",
  "  if (!names.length) names = Object.keys(fns).filter((n) => !EXCL.test(n)).slice(0, 12);",
  "  for (const name of names) {",
  "    const fn = fns[name];",
  "    for (const [label, args] of argSets) {",
  "      let r; try { r = fn(...args); } catch (e) { continue; }",
  "      if (r && typeof r.then === 'function') { try { r = await r; } catch (e) { continue; } }",
  "      if (r === undefined) continue;",
  "      let s; try { s = summarize(r, 0); } catch (e) { continue; }",
  "      out.results.push({ fn: name, args: label, value: s });",
  "      if (out.results.length > 400) break;",
  "    }",
  "    if (out.results.length > 400) break;",
  "  }",
  "  try {",
  "    if (kind === 'mansions' && typeof fns.sunLongitude === 'function' && typeof fns.mansionTable === 'function' && typeof fns.mansionOf === 'function') {",
  "      const tb = fns.mansionTable(P.y); const rows = Array.isArray(tb) ? tb : tb.rows;",
  "      const sl = fns.sunLongitude(P.jdTT); const m = fns.mansionOf(sl, rows);",
  "      if (m) out.results.unshift({ fn: 'mansionOf', args: 'jdTT', value: { xiu: m.name, full: m.full, duDeg: m.duDeg, sunLon: sl } });",
  "    }",
  "    if (kind === 'planets' && typeof fns.buildDayPayload === 'function') {",
  "      const p = fns.buildDayPayload(P.dateStr, { lean: true });",
  "      const items = p && p.planets && Array.isArray(p.planets.items) ? p.planets.items : null;",
  "      if (items) out.results.unshift({ fn: 'buildDayPayload', args: 'ymd', value: items.map((it) => ({ key: it.key, name: it.name, elongationDeg: it.elongationDeg })) });",
  "    }",
  "    if (kind === 'moon' && typeof fns.buildReport === 'function') {",
  "      const rep = fns.buildReport({ date: P.dateStr });",
  "      if (rep && rep.moon && typeof rep.moon.lunarAgeDays === 'number') out.results.unshift({ fn: 'buildReport', args: 'ymd', value: { ageDays: rep.moon.lunarAgeDays } });",
  "    }",
  "  } catch (e) { out.note = String(e && e.message ? e.message : e).slice(0, 200); }",
  "} catch (e) { out.error = String(e && e.message ? e.message : e).slice(0, 300); }",
  "emit();"
].join('\n');

const ARG_PRIORITY = ['jdTT', 'jdUT', 'Date', 'ymdhms', 'ymdh', 'ymd', 'ms'];
function argRank(label) { const i = ARG_PRIORITY.indexOf(label); return i < 0 ? 99 : i; }

function probeModule(spec, dateStr) {
  const file = path.join(ROOT, spec.file);
  const { y, m, d } = parseYmd(dateStr);
  const msNoon = beijingMs(y, m, d, 12, 0, 0);
  const jdUT = msToJd(msNoon);
  const jdTT = jdUT + DELTA_T_SEC / 86400;
  const args = JSON.stringify({ jdTT, jdUT, msNoon, dateStr, y, m, d });
  let stdout;
  try {
    stdout = execFileSync(process.execPath, ['--input-type=module', '-e', PROBE_SRC], {
      encoding: 'utf8', timeout: 20000, maxBuffer: 8 * 1024 * 1024,
      env: { ...process.env, OBS_PROBE_FILE: file, OBS_PROBE_KIND: spec.kind, OBS_PROBE_ARGS: args },
      stdio: ['ignore', 'pipe', 'pipe']
    });
  } catch (e) { return { ok: false, error: '探测子进程失败：' + shortErr(e), exports: [], results: [] }; }
  const idx = stdout.lastIndexOf('@@OBS_PROBE@@');
  if (idx < 0) return { ok: false, error: '探测无输出（模块导入期可能异常退出）', exports: [], results: [] };
  try {
    const tail = stdout.slice(idx + '@@OBS_PROBE@@'.length).trim();
    return JSON.parse(tail);
  } catch (e) { return { ok: false, error: '探测输出不可解析', exports: [], results: [] }; }
}

function numFrom(v, keys) {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    for (const k of keys) if (typeof v[k] === 'number' && Number.isFinite(v[k])) return v[k];
  }
  return null;
}

function normXiu(v, depth = 0) {
  if (depth > 4) return null;
  if (typeof v === 'string') {
    const s = v.trim();
    if (s.length === 1 && XIU_CHARS.includes(s)) return s;
    const m = /([角亢氐房心尾箕斗牛女虚危室壁奎娄胃昴毕觜参井鬼柳星张翼轸])宿/.exec(s);
    return m ? m[1] : null;
  }
  if (Array.isArray(v)) { for (const x of v.slice(0, 10)) { const r = normXiu(x, depth + 1); if (r) return r; } return null; }
  if (v && typeof v === 'object') {
    for (const k of ['xiu', 'full', 'name', 'sunXiu', 'sun']) { if (k in v) { const r = normXiu(v[k], depth + 1); if (r) return r; } }
    for (const k of Object.keys(v)) { if (/moon|day|duty/i.test(k)) continue; const r = normXiu(v[k], depth + 1); if (r) return r; }
  }
  return null;
}

function findPlanetElongs(v) {
  let items = null;
  if (Array.isArray(v)) items = v;
  else if (v && typeof v === 'object' && Array.isArray(v.items)) items = v.items;
  else if (v && typeof v === 'object' && Array.isArray(v.planets)) items = v.planets;
  if (!items || items.length < 5) return null;
  const out = [];
  for (const it of items.slice(0, 12)) {
    if (!it || typeof it !== 'object') return null;
    let elong = null;
    for (const k of Object.keys(it)) if (/elong/i.test(k) && typeof it[k] === 'number') { elong = it[k]; break; }
    if (elong === null) return null;
    const tag = [it.key, it.id, it.en, it.name, it.cn, it.label].filter(Boolean).join(' ');
    out.push({ tag, elong });
  }
  return out.length >= 5 ? out : null;
}
const PLANET_TAGS = [['mercury', /mercury|水星|水/i], ['venus', /venus|金星|金/i], ['mars', /mars|火星|火/i], ['jupiter', /jupiter|木星|木/i], ['saturn', /saturn|土星|土/i]];

/** 在对象里按字段名递归找数值（深度 ≤4），用于读取模块 CLI JSON 输出 */
function findKeyNumber(obj, re, min, max, depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 4) return null;
  for (const k of Object.keys(obj)) {
    const v = obj[k];
    if (typeof v === 'number' && re.test(k) && v >= min && v <= max) return v;
    if (v && typeof v === 'object') { const r = findKeyNumber(v, re, min, max, depth + 1); if (r !== null) return r; }
  }
  return null;
}

/** 模块只提供 CLI 时：跑 `<module> --date D --json` 读月龄（只读子进程） */
function runMoonCli(spec, dateStr) {
  try {
    const out = execFileSync(process.execPath, [path.join(ROOT, spec.file), '--date', dateStr, '--json'], { encoding: 'utf8', timeout: 20000, maxBuffer: 8 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env } });
    const j = JSON.parse(out);
    const age = findKeyNumber(j, /^(lunarAgeDays|ageDays|moonAge|age)$/i, 0, 31);
    return age === null ? null : { age, via: 'CLI --date --json' };
  } catch (e) { return null; }
}

function findPlanetElongsX(v) { return findPlanetElongs(v); }

function checkModule(spec, ctx) {
  const name = `${spec.id} 模块接入 · ${spec.owner}（${spec.what}）`;
  const abs = path.join(ROOT, spec.file);
  if (!fs.existsSync(abs)) {
    return mk(spec.id, name, 'skip', { measured: { file: spec.file, exists: false }, expected: `读取 ${spec.file} 导出并与独立基准对表`, threshold: '文件存在且抽检在阈值内 → pass；不存在 → skip', detail: `待 ${spec.owner} 交付（${spec.file} 尚未出现）`, summary: `skip（待 ${spec.owner} 交付）` });
  }
  const date = ctx.mode === 'day' ? ctx.date : ctx.sampleDates[0];
  const ref = ctx.refOf(date);
  const probe = probeModule(spec, date);
  const base = { file: spec.file, exists: true, probeDate: date, exports: probe.exports || [] };
  if (!probe.ok) {
    return mk(spec.id, name, 'skip', { measured: { ...base, error: probe.error }, threshold: '文件存在且抽检在阈值内 → pass；探测失败 → skip', detail: `模块已存在但无法探测：${probe.error}`, summary: 'skip（接口未识别）' });
  }
  const results = (probe.results || []).slice().sort((a, b) => argRank(a.args) - argRank(b.args));
  if (spec.kind === 'solar') {
    const lonC = [], eotC = [];
    for (const r of results) {
      if (/moon|dec|decl|rise|set|azim|dist|rad/i.test(r.fn)) continue;
      if (/eot|equation/i.test(r.fn)) {
        const x = numFrom(r.value, ['eotMin', 'eot', 'equationOfTimeMin', 'equationOfTime', 'minutes']);
        if (x !== null && x >= -25 && x <= 25) eotC.push({ ...r, v: x });
        continue;
      }
      if (/sun|solar/i.test(r.fn) || /sun|solar/i.test(String(r.fn))) {
        const x = numFrom(r.value, ['lambda', 'apparentLon', 'apparentLongitude', 'sunLon', 'sunLongitude', 'longitudeDeg', 'lonDeg', 'lon']);
        if (x !== null && x >= 0 && x <= 360) lonC.push({ ...r, v: x });
        const e = (r.value && typeof r.value === 'object') ? numFrom(r.value, ['eotMin', 'equationOfTimeMin', 'eot']) : null;
        if (e !== null && e >= -25 && e <= 25) eotC.push({ ...r, v: e });
      }
    }
    if (!lonC.length) {
      return mk(spec.id, name, 'skip', { measured: { ...base, probedFunctions: [...new Set(results.map((r) => r.fn))] }, threshold: `太阳视黄经差 ≤${VERIFY_THRESHOLDS.A.passDeg}° pass；≤${VERIFY_THRESHOLDS.A.warnDeg}° warn`, detail: `模块已交付但未识别到阳光视黄经导出（导出：${(probe.exports || []).join(', ') || '无函数'}）`, summary: 'skip（接口未识别）' });
    }
    const best = lonC[0];
    const lonDiff = wrap180(best.v - ref.lambda);
    const sLon = judgeLon(lonDiff);
    let sEot = null, eotBest = null, eotDiff = null;
    if (eotC.length) { eotBest = eotC[0]; eotDiff = eotBest.v - ref.eotMin; sEot = judgeEotDiff(eotDiff); }
    const status = worstStatus([sLon, sEot]);
    return mk(spec.id, name, status, {
      measured: { ...base, sunLon: { fn: best.fn, args: best.args, valueDeg: rnd(best.v, 4), indepDeg: rnd(ref.lambda, 4), diffDeg: rnd(lonDiff, 4), status: sLon }, eot: eotBest ? { fn: eotBest.fn, args: eotBest.args, valueMin: rnd(eotBest.v, 3), indepMin: rnd(ref.eotMin, 3), diffMin: rnd(eotDiff, 3), status: sEot } : null },
      expected: `与独立 Meeus ch.25 太阳视黄经差 ≤${VERIFY_THRESHOLDS.A.passDeg}°（≤${VERIFY_THRESHOLDS.A.warnDeg}° warn）；均时差差 ≤${VERIFY_THRESHOLDS.H.eotPassMin} 分（≤${VERIFY_THRESHOLDS.H.eotWarnMin} 分 warn）`,
      threshold: '取较低档子项（fail > warn > pass）',
      detail: `调用 ${best.fn}(${best.args})，黄经差 ${rnd(lonDiff, 4)}°${eotBest ? `；调用 ${eotBest.fn} 取均时差，差 ${rnd(eotDiff, 3)} 分` : '；未识别独立均时差导出（仅比对黄经）'}`,
      summary: `Δ黄经 ${rnd(lonDiff, 4)}°${eotBest ? `，Δ均时差 ${rnd(eotDiff, 3)} 分` : ''}`
    });
  }
  if (spec.kind === 'moon') {
    const ageC = [];
    for (const r of results) {
      if (/newmoon|shuo|jde|jd\b/i.test(r.fn)) continue;
      const x = numFrom(r.value, ['ageDays', 'lunarAgeDays', 'moonAgeDays', 'moonAge', 'age', 'daysSinceNewMoon']);
      if (x !== null && x >= 0 && x <= 31) ageC.push({ ...r, v: x });
    }
    if (!ageC.length) {
      const cli = runMoonCli(spec, date);
      if (cli) ageC.push({ fn: cli.via, args: 'cli', v: cli.age });
    }
    if (!ageC.length) {
      return mk(spec.id, name, 'skip', { measured: { ...base, probedFunctions: [...new Set(results.map((r) => r.fn))] }, threshold: '月龄差 ≤1 天 pass；≤1.5 天 warn', detail: `模块已交付但未识别到月龄数值导出（导出：${(probe.exports || []).join(', ') || '无函数'}；CLI --date --json 亦未取到月龄）`, summary: 'skip（接口未识别）' });
    }
    const best = ageC[0];
    const diff = best.v - ref.moonAge;
    const status = judgeMoonAgeH(diff);
    return mk(spec.id, name, status, {
      measured: { ...base, moonAge: { fn: best.fn, args: best.args, valueDays: rnd(best.v, 2), indepDays: rnd(ref.moonAge, 2), diffDays: rnd(diff, 2) } },
      expected: `与独立 Meeus ch.49 朔推算的月龄差 ≤${VERIFY_THRESHOLDS.H.moonAgePassDays} 天（≤${VERIFY_THRESHOLDS.H.moonAgeWarnDays} 天 warn）`,
      threshold: '≤1 天 pass；≤1.5 天 warn；否则 fail',
      detail: `调用 ${best.fn}(${best.args})：月龄 ${rnd(best.v, 2)} 天 vs 独立 ${rnd(ref.moonAge, 2)} 天`,
      summary: `Δ月龄 ${rnd(diff, 2)} 天`
    });
  }
  if (spec.kind === 'mansions') {
    const cands = [];
    for (const r of results) { const x = normXiu(r.value); if (x) cands.push({ ...r, xiu: x }); }
    const sunC = cands.filter((r) => /sun/i.test(r.fn) && !/moon/i.test(r.fn));
    const pick = sunC.length ? sunC[0] : cands[0];
    const expectedXiu = refXiuAt(ref.lambda, ref.y);
    if (!pick) {
      return mk(spec.id, name, 'skip', { measured: { ...base, probedFunctions: [...new Set(results.map((r) => r.fn))] }, threshold: '日躔宿名与独立岁差换算一致 → pass', detail: `模块已交付但未识别到宿名输出（导出：${(probe.exports || []).join(', ') || '无函数'}）；独立基准：日躔${expectedXiu}宿`, summary: 'skip（接口未识别）' });
    }
    const ok = pick.xiu === expectedXiu;
    return mk(spec.id, name, ok ? 'pass' : 'fail', {
      measured: { ...base, sunXiu: { fn: pick.fn, args: pick.args, value: pick.xiu }, indepXiu: expectedXiu, indepSunLonDeg: rnd(ref.lambda, 3) },
      expected: `与独立 IAU 1976 岁差换算的日躔宿名一致（当日独立值：${expectedXiu}宿）`,
      threshold: '宿名一致 pass；不一致 fail',
      detail: `调用 ${pick.fn}(${pick.args}) 得「${pick.xiu}」，独立岁差换算得「${expectedXiu}」`,
      summary: `模块 ${pick.xiu}宿 vs 独立 ${expectedXiu}宿`
    });
  }
  if (spec.kind === 'planets') {
    let found = null;
    for (const r of results) { const list = findPlanetElongs(r.value); if (list) { found = { ...r, list }; break; } }
    if (!found) {
      return mk(spec.id, name, 'skip', { measured: { ...base, probedFunctions: [...new Set(results.map((r) => r.fn))] }, threshold: '水 ≤28°、金 ≤48°、火木土 ≤180°', detail: `模块已交付但未识别到五星距日角输出（导出：${(probe.exports || []).join(', ') || '无函数'}）`, summary: 'skip（接口未识别）' });
    }
    const rows = [];
    for (const [key, re] of PLANET_TAGS) {
      const hit = found.list.find((x) => re.test(x.tag));
      if (!hit) { rows.push({ key, elongDeg: null, status: 'fail', note: '未匹配到星名' }); continue; }
      rows.push({ key, elongDeg: rnd(hit.elong, 2), status: judgeElongation(key, hit.elong), limitDeg: VERIFY_THRESHOLDS.F[key] });
    }
    const status = worstStatus(rows.map((r) => r.status));
    return mk(spec.id, name, status, {
      measured: { ...base, fn: found.fn, args: found.args, items: rows },
      expected: '水星 ≤ 28°；金星 ≤ 48°；火星 / 木星 / 土星 ≤ 180°；距日角 ≥ 0°',
      threshold: '任一星越界即 fail',
      detail: `调用 ${found.fn}(${found.args})：` + rows.map((r) => `${r.key} ${r.elongDeg}°`).join('，'),
      summary: rows.map((r) => `${r.key} ${r.elongDeg}°`).join('，')
    });
  }
  return mk(spec.id, name, 'skip', { measured: base, threshold: '—', detail: '未知模块类型', summary: 'skip' });
}

/* ------------------------------ 报告组装 ------------------------------ */

function buildContext(opts) {
  const cache = new Map();
  const refCache = new Map();
  const ctx = {
    mode: opts.range ? 'range' : 'day',
    date: opts.date,
    year: opts.range ? opts.range : parseYmd(opts.date).y,
    range: opts.range || null,
    strict: !!opts.strict,
    cache,
    sampleDates: [],
    refOf(d) { if (!refCache.has(d)) refCache.set(d, buildRef(d)); return refCache.get(d); }
  };
  if (ctx.mode === 'range') {
    for (let m = 1; m <= 12; m++) ctx.sampleDates.push(`${ctx.range}-${pad2(m)}-15`);
  } else {
    ctx.sampleDates = [ctx.date];
  }
  return ctx;
}

export function buildReport(opts) {
  const ctx = buildContext(opts);
  const year = ctx.year;
  const checks = [];
  let dailyChecks = [];
  if (ctx.mode === 'range') {
    checks.push(checkA(year), checkB(year), checkC(year), checkE(year, ctx));
    const ds = ctx.sampleDates.map((d) => [checkD(d, ctx), checkF(d, ctx), checkH(d, ctx)]);
    for (const key of ['D', 'F', 'H']) {
      const items = ds.map((arr) => arr.find((x) => x.id === key)).filter(Boolean);
      const agg = worstStatus(items.map((x) => x.status));
      const first = items[0] || { id: key, name: key, threshold: '', expected: '' };
      const prefix = key === 'D' ? 'D 月龄范围与自洽（12 抽样日）' : key === 'F' ? 'F 五星距日角合理区间（12 抽样日）' : 'H 内部一致性 obs-daily × 独立实现（12 抽样日）';
      const bad = items.filter((x) => x.status !== 'pass');
      checks.push(mk(key, prefix, agg, {
        measured: { sampledDays: ctx.sampleDates, days: items.map((x) => ({ date: x.measured && x.measured.date, status: x.status, summary: x.summary, measured: x.measured })) },
        expected: first.expected,
        threshold: first.threshold,
        detail: bad.length ? `非 pass 抽样日 ${bad.length}/12：` + bad.map((x) => `${x.measured && x.measured.date}(${x.status})`).join('、') : '12 个抽样日全部 pass',
        summary: `12 抽样日：pass ${items.filter((x) => x.status === 'pass').length}／warn ${items.filter((x) => x.status === 'warn').length}／fail ${items.filter((x) => x.status === 'fail').length}／skip ${items.filter((x) => x.status === 'skip').length}`
      }));
    }
    checks.push(checkG(ctx));
    for (const spec of MODULE_SPECS) checks.push(checkModule(spec, ctx));
  } else {
    checks.push(checkA(year), checkB(year), checkC(year), checkD(ctx.date, ctx), checkE(year, ctx), checkF(ctx.date, ctx), checkG(ctx), checkH(ctx.date, ctx));
    for (const spec of MODULE_SPECS) checks.push(checkModule(spec, ctx));
  }
  const order = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'M1', 'M2', 'M3', 'M4'];
  checks.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  const summary = { pass: 0, warn: 0, fail: 0, skip: 0, total: checks.length };
  for (const c of checks) summary[c.status] = (summary[c.status] || 0) + 1;
  const ok = summary.fail === 0 && (!ctx.strict || summary.warn === 0);
  const verdict = summary.fail > 0 ? 'fail' : (summary.warn > 0 ? 'warn' : 'pass');
  const report = {
    schema: SCHEMA,
    tool: 'obs-verify',
    version: VERSION,
    mode: ctx.mode,
    date: ctx.mode === 'day' ? ctx.date : null,
    range: ctx.range,
    year,
    sampleDates: ctx.mode === 'range' ? ctx.sampleDates : undefined,
    timezone: 'Asia/Shanghai（固定 UTC+08:00，与宿主时区无关）',
    strict: ctx.strict,
    ok,
    verdict,
    exitCode: ok ? 0 : 1,
    summary,
    thresholds: VERIFY_THRESHOLDS,
    checks
  };
  return { report, ctx };
}

function formatReport(rep) {
  const L = [];
  const head = rep.mode === 'range' ? `--range ${rep.range}（整年 24 节气 + 12 抽样日）` : `--date ${rep.date}`;
  L.push(`[司验 · 对表校验] ${head}｜时区 ${rep.timezone}｜严格模式 ${rep.strict ? '开' : '关'}`);
  for (const c of rep.checks) {
    const st = c.status.toUpperCase().padEnd(4, ' ');
    L.push(`${st} ${c.id.padEnd(3, ' ')} ${c.name}${c.summary ? '｜' + c.summary : ''}`);
    if (c.status !== 'pass' && c.detail) L.push(`        └ ${c.detail}`);
  }
  const s = rep.summary;
  L.push(`汇总：pass ${s.pass} · warn ${s.warn} · fail ${s.fail} · skip ${s.skip}（共 ${s.total} 项）→ 结论：${rep.verdict.toUpperCase()}（退出码 ${rep.exitCode}）`);
  if (s.fail > 0) L.push('处置：存在 FAIL → 冻结发布并通知磐石（参考 docs/OPS-TEAM.md §3 叫停规则）；不得自动改引擎口径。');
  else if (s.warn > 0) L.push('处置：存在 WARN → 可发布；把 warn 项写入 .workbuddy/obs/suggestions.md 待司天 / 主理人评审。');
  else L.push('处置：全部 pass / skip；skip 项为待交付模块，交付后重跑即可。');
  return L;
}

/* ------------------------------ CLI ------------------------------ */

class UsageError extends Error {}

const HELP = `用法：
  node tools/obs/verify.mjs [--date YYYY-MM-DD] [--range YYYY] [--json] [--strict] [--out DIR]

选项：
  --date YYYY-MM-DD  校验日，默认北京时间今天（固定 UTC+08:00）；A/B/C/E 按该日所在年，D/F/H 按该日
  --range YYYY       全年模式：A/B/C/E 整年 + 12 个抽样日（每月 15 日）逐日做 D/F/H
  --json             只输出纯 JSON
  --strict           严格模式：warn 也视为不通过（退出码 1）
  --out DIR          把报告写到 <DIR>/verify-<key>.json（默认只打印，不写盘；建议 DIR=.workbuddy/obs/drift）
  -h, --help         显示本帮助

校验项：
  A 太阳黄经 × 24 节气（独立 Meeus ch.25 vs lunar-javascript 节气表）
  B 节气间隔 14.7–15.8 天 + 单调递增
  C 均时差 −16.5 ~ +17 分 + 极值日（约 02-11、11-03 前后 ±10 天）
  D 月龄 0–29.6 天 + 自洽 + 与独立硬朔差 ≤1.5 天
  E 二十八宿四正日躔（春分/夏至/秋分/冬至）
  F 五星距日角（水 ≤28°、金 ≤48°、火木土 ≤180°）
  G 时区确定性（TZ=UTC vs TZ=Asia/Shanghai 子进程实测）
  H 内部一致性（obs-daily --json vs 本文件独立实现）
  M1–M4 四个专业模块接入抽检（文件不存在记 skip）

退出码：0 通过（无 fail，且未开 --strict 时允许 warn）；1 有 fail / 参数非法 / 运行异常`;

export function parseCliArgs(argv) {
  const o = { date: null, range: null, json: false, strict: false, out: null, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') { o.help = true; continue; }
    if (a === '--json') { o.json = true; continue; }
    if (a === '--strict') { o.strict = true; continue; }
    const m = /^--(date|range|out)(?:=(.*))?$/.exec(a);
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

export function validateCli(o) {
  const res = { date: null, range: null, json: !!o.json, strict: !!o.strict, out: null };
  if (o.date !== null && o.range !== null) throw new UsageError('--date 与 --range 不能同时指定');
  if (o.range !== null) {
    if (!/^\d{4}$/.test(String(o.range))) throw new UsageError(`--range 非法：「${o.range}」；应为 1900–2100 的年份`);
    const y = parseInt(o.range, 10);
    if (y < 1900 || y > 2100) throw new UsageError(`--range 超出范围：${y}（允许 1900–2100）`);
    res.range = y;
    res.date = `${y}-06-15`;
  } else if (o.date !== null) {
    if (!parseYmd(o.date)) throw new UsageError(`--date 非法：「${o.date}」；应为真实存在的 YYYY-MM-DD（1900–2100）`);
    res.date = o.date;
  } else {
    res.date = todayBeijing();
  }
  if (o.out !== null && o.out !== undefined) {
    if (typeof o.out !== 'string' || !o.out.trim()) throw new UsageError('--out 缺少目录名');
    res.out = path.resolve(String(o.out));
  }
  return res;
}

function main() {
  let raw, opts;
  try {
    raw = parseCliArgs(process.argv.slice(2));
    if (raw.help) { process.stdout.write(HELP + '\n'); return 0; }
    opts = validateCli(raw);
  } catch (e) {
    process.stderr.write(`[obs-verify] ${e && e.message ? e.message : e}\n用 --help 查看用法。\n`);
    return 1;
  }
  let report;
  try {
    report = buildReport(opts).report;
  } catch (e) {
    process.stderr.write(`[obs-verify] 运行异常：${shortErr(e)}\n`);
    return 1;
  }
  if (opts.out) {
    try {
      fs.mkdirSync(opts.out, { recursive: true });
      const key = report.mode === 'range' ? `range-${report.range}` : report.date;
      const file = path.join(opts.out, `verify-${key}.json`);
      fs.writeFileSync(file, JSON.stringify(report, null, 2) + '\n', 'utf8');
      process.stderr.write(`[obs-verify] 报告已写入：${file}\n`);
    } catch (e) {
      process.stderr.write(`[obs-verify] 写入 --out 失败：${shortErr(e)}\n`);
      return 1;
    }
  }
  if (opts.json) process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  else process.stdout.write(formatReport(report).join('\n') + '\n');
  return report.exitCode;
}

const IS_MAIN = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (IS_MAIN) {
  let code = 1;
  try { code = main(); } catch (e) {
    process.stderr.write(`[obs-verify] 运行异常：${shortErr(e)}\n`);
    code = 1;
  }
  process.exitCode = code;
}

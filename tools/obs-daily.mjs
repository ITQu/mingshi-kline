#!/usr/bin/env node
/**
 * tools/obs-daily.mjs — 「命势 K-LINE」运营六人组 · 司天（天象观测员）每日观测脚本
 *
 * 定位：纯读不写的「观象台」。只做天文计算 + 公开节气表整理，输出一份观测记录；
 *       不改任何产品文件（assets/、index.html、docs/、tools/ 既有文件），不联网，不调模型。
 *
 * 用法：
 *   node tools/obs-daily.mjs [--date YYYY-MM-DD] [--days N] [--json] [--verify] [--write] [--out DIR] [--lon DEG]
 *
 *   --date YYYY-MM-DD  观测日（默认：北京时间今天；时区固定按 UTC+08:00 计算，避免服务器 UTC 漂移）
 *   --days N           从观测日起连续观测 N 天（1–366，默认 1）
 *   --json             只输出纯 JSON（机器/agent 读）；默认输出人类可读中文日报（每天 ≤ 30 行）
 *   --verify           校验：用本脚本的太阳黄经公式，反算 lunar-javascript 节气表 24 个交节时刻的太阳黄经，
 *                      与 15° 整数倍比较；全部误差 ≤ 0.05° 且间隔/春分合理性通过 → 退出码 0，否则 1
 *   --write            把每日观测写入 <out>/<YYYY-MM-DD>.json 并追加 <out>/log.jsonl（不加 --write 只打印）
 *   --out DIR          观测输出目录（默认 <repo>/.workbuddy/obs；也可用环境变量 OBS_OUT_DIR）
 *   --lon DEG          观测点经度（东经为正，默认 120 = 东八区标准经线；允许 70–140）
 *   -h, --help         帮助
 *
 * 退出码：0 成功；1 参数非法 / 校验失败 / 运行异常（只打印原因，不抛未捕获栈）。
 *
 * 口径与诚实边界（详见 docs/OBSERVER.md）：
 *   - 太阳视黄经 / 赤纬 / 均时差：Meeus《Astronomical Algorithms》ch.25 低精度公式（黄经误差 ~0.01° 级）。
 *   - 月亮黄经 / 月龄 / 月相 / 照明：Schlyter 风格低精度根数 + 主要摄动项；月龄、月相为近似（±0.5 天级）。
 *   - 五星：Schlyter 风格经典轨道根数（J2000 线性推进）+ 木土主要摄动；精度 1–2° 级，标 approx。
 *   - 二十八宿：现代星表 J2000 赤经/赤纬 → 岁差到当日 → 黄道经度（estimated）；不是实时观测。
 *   - 节气 / 农历 / 干支 / 纳音 / 七十二候 / 建除十二神：取自 lunar-javascript（v1.8.3）自带表。
 *   - 一切内容仅作传统文化与天象记录，不进入推演、不影响任何分数、不做吉凶 / 涨跌类断言。
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const require = createRequire(import.meta.url);

/* ------------------------------ 常量 ------------------------------ */

const SCHEMA = 'obs-daily/v1';
const VERSION = '1.0.0';
const TZ_LABEL = 'Asia/Shanghai（固定 UTC+08:00）';
const BEIJING_OFFSET_MIN = 480;        // 北京时间 = UTC + 8h（固定偏移，不依赖服务器本地时区）
const DELTA_T_SEC = 69;                // 2026–2028 年 ΔT 约值；对太阳黄经影响 < 0.001°
const SYNODIC_MONTH = 29.530588853;    // 朔望月（天）
const MOON_ELONG_RATE = 360 / SYNODIC_MONTH; // 日月黄经差平均日速 ≈ 12.1907°/天
const DEFAULT_LON = 120;               // 东八区标准经线
const LON_MIN = 70, LON_MAX = 140;
const DAYS_MAX = 366;

// 观测参数阈值（「微调」只允许动这一组与报告阈值；不得借此改引擎权重 / 五档阈值 / 旺衰口径）
const THRESHOLDS = Object.freeze({
  driftSunLonPerDay: [0.88, 1.07],      // 太阳视黄经日进（度）：近日点 ~1.02，远日点 ~0.95
  driftMoonElongPerDay: [10.0, 15.0],   // 日月黄经差日进（度）：近地点 ~14.5，远地点 ~11.0
  driftEotPerDay: 0.8,                  // 均时差单日变化上限（分钟）
  driftCountdownSkewMin: 2,             // 节气倒计时与上一日相差 24h 的容差（分钟）
  verifyLonTolDeg: 0.05,                // 校验：太阳黄经与 15° 整数倍之差的容忍值（度）
  verifyGapDays: [14.7, 15.8],          // 校验：相邻节气间隔合理区间（天）
  verifyEquinoxWindow: ['03-19', '03-21'] // 校验：北半球春分必落在此日期窗口（月-日，北京时间）
});

const TERM_NAMES = ['小寒', '大寒', '立春', '雨水', '惊蛰', '春分', '清明', '谷雨', '立夏', '小满', '芒种', '夏至',
  '小暑', '大暑', '立秋', '处暑', '白露', '秋分', '寒露', '霜降', '立冬', '小雪', '大雪', '冬至'];
// 太阳视黄经 = 15° 整数倍：小寒 285°、大寒 300° …… 春分 0° …… 冬至 270°
const TERM_LON = Object.freeze(Object.fromEntries(TERM_NAMES.map((n, i) => [n, (285 + 15 * i) % 360])));
// 十二「节」定月界（月柱换月），十二「气」为中气
const JIE_NAMES = new Set(['立春', '惊蛰', '清明', '立夏', '芒种', '小暑', '立秋', '白露', '寒露', '立冬', '大雪', '小寒']);
// lunar-javascript 节气表里跨年邻项的拼音键名
const PY_KEY = { DA_XUE: '大雪', DONG_ZHI: '冬至', XIAO_HAN: '小寒', DA_HAN: '大寒', LI_CHUN: '立春', YU_SHUI: '雨水', JING_ZHE: '惊蛰' };

const PHASE_NAMES = [
  [11.25, '朔'], [78.75, '蛾眉月'], [101.25, '上弦月'], [168.75, '盈凸月'],
  [191.25, '望'], [258.75, '亏凸月'], [281.25, '下弦月'], [348.75, '残月'], [360.01, '朔']
];

/* ------------------------------ 数学小工具 ------------------------------ */

const RAD = Math.PI / 180;
const sinD = (d) => Math.sin(d * RAD);
const cosD = (d) => Math.cos(d * RAD);
const tanD = (d) => Math.tan(d * RAD);
const asinD = (x) => Math.asin(x) / RAD;
const atan2D = (y, x) => Math.atan2(y, x) / RAD;
const wrap360 = (d) => ((d % 360) + 360) % 360;
const wrap180 = (d) => { const v = wrap360(d); return v > 180 ? v - 360 : v; };
const round = (v, n = 2) => { const p = Math.pow(10, n); const x = Math.round(v * p) / p; return Object.is(x, -0) ? 0 : x; };
const pad2 = (n) => String(n).padStart(2, '0');

/* ------------------------------ 时间 ------------------------------ */

function todayBeijing() {
  return new Date(Date.now() + BEIJING_OFFSET_MIN * 60000).toISOString().slice(0, 10);
}

function parseYmd(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split('-').map(Number);
  if (y < 1900 || y > 2100) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return { y, m, d };
}

function addDays(ymd, n) {
  const { y, m, d } = parseYmd(ymd);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

/** 北京时间的墙上时刻 → UTC 毫秒（固定 +08:00，与运行机器时区无关） */
function beijingMs(y, m, d, hh = 0, mm = 0, ss = 0) {
  return Date.UTC(y, m - 1, d, hh, mm, ss) - BEIJING_OFFSET_MIN * 60000;
}

/** UTC 毫秒 → 儒略日（UT） */
function msToJd(ms) { return ms / 86400000 + 2440587.5; }
const jdTT = (jdUT) => jdUT + DELTA_T_SEC / 86400;

/** 儒略日（UT）→ 北京时间字符串 YYYY-MM-DD HH:mm:ss */
function jdToBeijingStr(jdUT) {
  const ms = Math.round((jdUT - 2440587.5) * 86400000);
  const dt = new Date(ms + BEIJING_OFFSET_MIN * 60000);
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())} ` +
    `${pad2(dt.getUTCHours())}:${pad2(dt.getUTCMinutes())}:${pad2(dt.getUTCSeconds())}`;
}
function msToBeijingStr(ms) {
  const dt = new Date(ms + BEIJING_OFFSET_MIN * 60000);
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())} ` +
    `${pad2(dt.getUTCHours())}:${pad2(dt.getUTCMinutes())}:${pad2(dt.getUTCSeconds())}`;
}

/* ------------------------------ 太阳（Meeus ch.25 低精度） ------------------------------ */

/**
 * @param {number} jdTT 力学时儒略日
 * @returns {{lambda:number, dec:number, ra:number, eotMin:number, eps:number, L0:number, M:number, C:number}}
 *   lambda 视黄经（度，当日平春分点）；dec 赤纬（度）；ra 视赤经（度）；eotMin 均时差（分钟）
 */
function sunApparent(jdTT) {
  const T = (jdTT - 2451545.0) / 36525;
  const L0 = wrap360(280.46646 + 36000.76983 * T + 0.0003032 * T * T);
  const M = 357.52911 + 35999.05029 * T - 0.0001537 * T * T;
  const Mr = M * RAD;
  const C = (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(Mr)
    + (0.019993 - 0.000101 * T) * Math.sin(2 * Mr)
    + 0.000289 * Math.sin(3 * Mr);
  const trueLon = L0 + C;
  const Om = 125.04 - 1934.136 * T;
  const dPsi = -0.00478 * Math.sin(Om * RAD);      // 黄经章动近似（度）
  const lambda = wrap360(trueLon - 0.00569 + dPsi); // 视黄经（含光行差 -0.00569° 与章动）
  const eps0 = 23 + 26 / 60 + 21.448 / 3600 - (46.8150 * T + 0.00059 * T * T - 0.001813 * T * T * T) / 3600;
  const eps = eps0 + 0.00256 * Math.cos(Om * RAD);  // 真黄赤交角
  const ra = wrap360(atan2D(cosD(eps) * sinD(lambda), cosD(lambda)));
  const dec = asinD(sinD(eps) * sinD(lambda));
  // 均时差（Meeus 28.3）：E = L0 − 0.0057183 − α + Δψ·cos ε（度）→ ×4 得分钟
  let E = L0 - 0.0057183 - ra + dPsi * cosD(eps);
  E = wrap180(E);
  return { lambda, dec, ra, eotMin: E * 4, eps, L0, M, C };
}

function sunAtJd(jdUT) { return sunApparent(jdTT(jdUT)); }

/* ------------------------------ 月亮（Schlyter 低精度 + 主要摄动） ------------------------------ */

function moonEcliptic(jdUT) {
  const d = jdUT - 2451543.5;
  const N = 125.1228 - 0.0529538083 * d;
  const i = 5.1454;
  const w = 318.0634 + 0.1643573223 * d;
  const a = 60.2666;   // 地球半径
  const e = 0.054900;
  const M = wrap360(115.3654 + 13.0649929509 * d);
  // 开普勒方程（角度制迭代）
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
  // 摄动（Schlyter 列出的主要项）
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

/** 日月黄经差（度，0–360；0=朔，180=望） */
function moonElongation(jdUT) {
  return wrap360(moonEcliptic(jdUT).lon - sunAtJd(jdUT).lambda);
}

/** 牛顿迭代求朔（黄经差=0）时刻；dir=+1 向后找下一次朔，dir=-1 向前找上一次朔 */
function findNewMoon(jdUT, dir) {
  const el = moonElongation(jdUT);
  const guess = dir > 0 ? (360 - el) : el;
  let t = jdUT + dir * (guess / 360) * SYNODIC_MONTH;
  for (let k = 0; k < 20; k++) {
    const e = wrap180(moonElongation(t));
    const dt = e / MOON_ELONG_RATE;
    t -= dt;
    if (Math.abs(dt) < 1e-7) break;
  }
  return t;
}

function phaseName(elong) {
  for (const [lim, name] of PHASE_NAMES) if (elong < lim) return name;
  return '朔';
}

/* ------------------------------ 五星（Schlyter 轨道根数） ------------------------------ */

// 每项 [J2000 值, 每日变化率]；d = 自 1999-12-31 0:00 UT 的天数
const PLANET_ELEMENTS = Object.freeze({
  mercury: { N: [48.3313, 3.24587e-5], i: [7.0047, 5.0e-8], w: [29.1241, 1.01444e-5], a: [0.387098, 0], e: [0.205635, 5.59e-10], M: [168.6562, 4.0923344368] },
  venus: { N: [76.6799, 2.46590e-5], i: [3.3946, 2.75e-8], w: [54.8910, 1.38374e-5], a: [0.723330, 0], e: [0.006773, -1.302e-9], M: [48.0052, 1.6021302244] },
  mars: { N: [49.5574, 2.11081e-5], i: [1.8497, -1.78e-8], w: [286.5016, 2.92961e-5], a: [1.523688, 0], e: [0.093405, 2.516e-9], M: [18.6021, 0.5240207766] },
  jupiter: { N: [100.4542, 2.76854e-5], i: [1.3030, -1.557e-7], w: [273.8777, 1.64505e-5], a: [5.20256, 0], e: [0.048498, 4.469e-9], M: [19.8950, 0.0830853001] },
  saturn: { N: [113.6634, 2.38980e-5], i: [2.4886, -1.081e-7], w: [339.3939, 2.97661e-5], a: [9.55475, 0], e: [0.055546, -9.499e-9], M: [316.9670, 0.0334442282] }
});
const PLANET_ORDER = [['mercury', '水星'], ['venus', '金星'], ['mars', '火星'], ['jupiter', '木星'], ['saturn', '土星']];

function sunSchlyter(jdUT) {
  const d = jdUT - 2451543.5;
  const w = 282.9404 + 4.70935e-5 * d;
  const e = 0.016709 - 1.151e-9 * d;
  const M = wrap360(356.0470 + 0.9856002585 * d);
  let E = M + (180 / Math.PI) * e * sinD(M) * (1 + e * cosD(M));
  for (let k = 0; k < 6; k++) {
    const dE = (E - (180 / Math.PI) * e * sinD(E) - M) / (1 - e * cosD(E));
    E -= dE;
    if (Math.abs(dE) < 1e-10) break;
  }
  const xv = Math.cos(E * RAD) - e;
  const yv = Math.sqrt(1 - e * e) * Math.sin(E * RAD);
  const v = atan2D(yv, xv);
  return { lon: wrap360(v + w), r: Math.hypot(xv, yv) };
}

function planetGeocentric(jdUT, key) {
  const el = PLANET_ELEMENTS[key];
  const d = jdUT - 2451543.5;
  const g = (k) => el[k][0] + el[k][1] * d;
  const N = g('N'), i = g('i'), w = g('w'), a = g('a'), e = g('e'), M = wrap360(g('M'));
  let E = M + (180 / Math.PI) * e * sinD(M) * (1 + e * cosD(M));
  for (let k = 0; k < 8; k++) {
    const dE = (E - (180 / Math.PI) * e * sinD(E) - M) / (1 - e * cosD(E));
    E -= dE;
    if (Math.abs(dE) < 1e-10) break;
  }
  const xv = Math.cos(E * RAD) - e;
  const yv = Math.sqrt(1 - e * e) * Math.sin(E * RAD);
  let v = atan2D(yv, xv);           // 真近点角（度）
  const r = a * Math.hypot(xv, yv);
  // 木星、土星的主要摄动（加在日心黄经 v+w 上）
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
  return { lon: wrap360(atan2D(yg, xg)), lat: atan2D(zg, Math.hypot(xg, yg)), dist: Math.hypot(xg, yg, zg), helioDist: r };
}

function planetReport(jdUT, sunLon) {
  const items = [];
  for (const [key, name] of PLANET_ORDER) {
    const p0 = planetGeocentric(jdUT - 0.5, key);
    const p1 = planetGeocentric(jdUT + 0.5, key);
    const motion = wrap180(p1.lon - p0.lon); // 每日地心黄经变化（度）
    let status;
    if (Math.abs(motion) < 0.05) status = '留（近留，原地转向前后）';
    else status = motion > 0 ? '顺行' : '逆行';
    const elongRaw = wrap360(p1.lon - sunLon);
    const elong = elongRaw > 180 ? 360 - elongRaw : elongRaw; // 距日角距 0–180
    let event = null;
    if (elong < 5) event = '接近合（与太阳同黄经方向）';
    else if (elong > 175) event = '接近冲（与太阳黄经相差约 180°）';
    items.push({
      key, name,
      longitudeDeg: round(p1.lon, 2),
      latitudeDeg: round(p1.lat, 2),
      dailyMotionDeg: round(motion, 3),
      motion: status,
      elongationDeg: round(elong, 1),
      event,
      approx: true
    });
  }
  return items;
}

/* ------------------------------ 二十八宿（距星表，J2000） ------------------------------ */

// 距星为现代整理本常用认星（J2000 赤经/赤纬，十进制度）；岁差由程序按 IAU 1976 角度推进到当日。
// 注：奎宿距星历代有变更（η And / β And 等说），本表取 η And；整表标 estimated:true，只作文化注记。
const XIU_STARS = Object.freeze([
  { name: '角', full: '角宿', star: '角宿一（室女座 α，Spica）', ra: 201.29825, dec: -11.16139 },
  { name: '亢', full: '亢宿', star: '亢宿一（室女座 κ）', ra: 213.22392, dec: -10.27369 },
  { name: '氐', full: '氐宿', star: '氐宿一（天秤座 α）', ra: 222.71963, dec: -16.04178 },
  { name: '房', full: '房宿', star: '房宿一（天蝎座 π）', ra: 239.71296, dec: -26.11411 },
  { name: '心', full: '心宿', star: '心宿二（天蝎座 σ，Antares）', ra: 247.35192, dec: -26.43200 },
  { name: '尾', full: '尾宿', star: '尾宿一（天蝎座 μ）', ra: 252.96767, dec: -38.04736 },
  { name: '箕', full: '箕宿', star: '箕宿一（人马座 γ）', ra: 271.45204, dec: -30.42414 },
  { name: '斗', full: '斗宿', star: '斗宿一（人马座 φ）', ra: 281.41413, dec: -26.99078 },
  { name: '牛', full: '牛宿', star: '牛宿一（摩羯座 β）', ra: 305.25283, dec: -14.78136 },
  { name: '女', full: '女宿', star: '女宿一（宝瓶座 ε）', ra: 311.91896, dec: -9.49567 },
  { name: '虚', full: '虚宿', star: '虚宿一（宝瓶座 β）', ra: 322.88971, dec: -5.57117 },
  { name: '危', full: '危宿', star: '危宿一（宝瓶座 α）', ra: 331.44600, dec: -0.31986 },
  { name: '室', full: '室宿', star: '室宿一（飞马座 α）', ra: 346.19021, dec: 15.20525 },
  { name: '壁', full: '壁宿', star: '壁宿一（飞马座 γ）', ra: 3.30900, dec: 15.18358 },
  { name: '奎', full: '奎宿', star: '奎宿（仙女座 η）', ra: 14.34688, dec: 23.42150 },
  { name: '娄', full: '娄宿', star: '娄宿一（白羊座 β）', ra: 28.66004, dec: 20.80803 },
  { name: '胃', full: '胃宿', star: '胃宿一（白羊座 35）', ra: 40.86296, dec: 27.70714 },
  { name: '昴', full: '昴宿', star: '昴宿一（金牛座 17，Electra）', ra: 56.21892, dec: 24.11333 },
  { name: '毕', full: '毕宿', star: '毕宿一（金牛座 ε，Ain）', ra: 67.15417, dec: 19.18042 },
  { name: '觜', full: '觜宿', star: '觜宿一（猎户座 λ，Meissa）', ra: 83.78450, dec: 9.93408 },
  { name: '参', full: '参宿', star: '参宿一（猎户座 ζ，Alnitak）', ra: 85.18971, dec: -1.94283 },
  { name: '井', full: '井宿', star: '井宿一（双子座 μ）', ra: 95.74013, dec: 22.51367 },
  { name: '鬼', full: '鬼宿', star: '鬼宿一（巨蟹座 θ）', ra: 127.89888, dec: 18.09442 },
  { name: '柳', full: '柳宿', star: '柳宿一（长蛇座 δ）', ra: 129.41404, dec: 5.70378 },
  { name: '星', full: '星宿', star: '星宿一（长蛇座 α，Alphard）', ra: 141.89683, dec: -8.65858 },
  { name: '张', full: '张宿', star: '张宿一（长蛇座 υ1）', ra: 147.86950, dec: -14.84664 },
  { name: '翼', full: '翼宿', star: '翼宿一（巨爵座 α）', ra: 164.94358, dec: -18.29878 },
  { name: '轸', full: '轸宿', star: '轸宿一（乌鸦座 γ）', ra: 183.95154, dec: -17.54192 }
]);

/** J2000 赤道坐标 → 当日黄道经度（IAU 1976 岁差 + 当日平黄赤交角） */
function precessToEclipticLon(raDeg, decDeg, T) {
  const zeta = (2306.2181 * T + 0.30188 * T * T + 0.017998 * T * T * T) / 3600;
  const z = (2306.2181 * T + 1.09468 * T * T + 0.018203 * T * T * T) / 3600;
  const theta = (2004.3109 * T - 0.42665 * T * T - 0.041833 * T * T * T) / 3600;
  const ra = raDeg + zeta;
  const A = cosD(decDeg) * sinD(ra);
  const B = cosD(theta) * cosD(decDeg) * cosD(ra) - sinD(theta) * sinD(decDeg);
  const C = sinD(theta) * cosD(decDeg) * cosD(ra) + cosD(theta) * sinD(decDeg);
  const ra2 = wrap360(atan2D(A, B) + z);
  const dec2 = asinD(C);
  const eps = 23 + 26 / 60 + 21.448 / 3600 - (46.8150 * T + 0.00059 * T * T - 0.001813 * T * T * T) / 3600;
  const lon = wrap360(atan2D(sinD(ra2) * cosD(eps) + tanD(dec2) * sinD(eps), cosD(ra2)));
  return lon;
}

function xiuTableAt(T) {
  return XIU_STARS.map((s) => ({ name: s.name, full: s.full, star: s.star, raJ2000: s.ra, decJ2000: s.dec, lonDeg: precessToEclipticLon(s.ra, s.dec, T) }));
}

/** 某黄经落入哪一宿、入宿度多少（度；古度 = 周天 365.25 度制） */
function xiuForLongitude(lonDeg, table) {
  const n = table.length;
  for (let i = 0; i < n; i++) {
    const a = table[i].lonDeg;
    const b = table[(i + 1) % n].lonDeg;
    const inSpan = b > a ? (lonDeg >= a && lonDeg < b) : (lonDeg >= a || lonDeg < b);
    if (inSpan) {
      const du = wrap360(lonDeg - a);
      const width = wrap360(b - a);
      return { xiu: table[i].name, full: table[i].full, duDeg: round(du, 2), duAncient: round(du * 365.25 / 360, 2), widthDeg: round(width, 2) };
    }
  }
  return null;
}

/* ------------------------------ 节气表（lunar-javascript） ------------------------------ */

let LJS = null;
function loadLunar() {
  if (LJS) return LJS;
  try {
    LJS = require('lunar-javascript');
  } catch (e) {
    throw new Error('无法加载 lunar-javascript（请先在仓库根目录执行 npm ci）：' + (e && e.message ? e.message : e));
  }
  if (!LJS.Solar || !LJS.LunarUtil) throw new Error('lunar-javascript 版本缺少 Solar / LunarUtil 接口');
  return LJS;
}

/** 某公历年的 24 个节气（按时刻升序）；时刻为北京时间（UTC+08:00） */
function jieQiOfYear(year) {
  const { Solar } = loadLunar();
  const lunar = Solar.fromYmdHms(year, 7, 1, 12, 0, 0).getLunar();
  const tbl = lunar.getJieQiTable();
  const out = [];
  for (const k of Object.keys(tbl)) {
    const v = tbl[k];
    if (!v || v.getYear() !== year) continue;
    const name = TERM_NAMES.includes(k) ? k : PY_KEY[k];
    if (!name) continue;
    const ms = beijingMs(v.getYear(), v.getMonth(), v.getDay(), v.getHour(), v.getMinute(), v.getSecond());
    out.push({
      name,
      ms,
      at: `${v.getYear()}-${pad2(v.getMonth())}-${pad2(v.getDay())} ${pad2(v.getHour())}:${pad2(v.getMinute())}:${pad2(v.getSecond())}`,
      date: `${v.getYear()}-${pad2(v.getMonth())}-${pad2(v.getDay())}`,
      isJie: JIE_NAMES.has(name),
      lon: TERM_LON[name]
    });
  }
  out.sort((a, b) => a.ms - b.ms);
  return out;
}

function jieQiAround(dateStr) {
  const { y } = parseYmd(dateStr);
  const list = [...jieQiOfYear(y - 1), ...jieQiOfYear(y), ...jieQiOfYear(y + 1)];
  list.sort((a, b) => a.ms - b.ms);
  return list;
}

/* ------------------------------ 单日观测 ------------------------------ */

function computeDay(dateStr, opts) {
  const { Solar } = loadLunar();
  const { y, m, d } = parseYmd(dateStr);
  const lon = opts.lon;
  const lonTermMin = (lon - DEFAULT_LON) * 4; // 经度项：每偏离标准经线 1° 差 4 分钟
  const asOfMs = beijingMs(y, m, d, 12, 0, 0); // 当日 12:00 北京时间（午时中点）
  const jd = msToJd(asOfMs);
  const T = (jdTT(jd) - 2451545.0) / 36525;

  /* a) 太阳 */
  const sun = sunAtJd(jd);

  /* 真太阳时校正：真太阳时 = 北京时间 + (经度 − 120°)×4 分 + 均时差 */
  const hourly = [];
  let maxAbs = -1, maxHour = 0, corrMin = Infinity, corrMax = -Infinity;
  for (let h = 0; h < 24; h++) {
    const eot = sunApparent(jdTT(msToJd(beijingMs(y, m, d, h, 0, 0)))).eotMin;
    const c = eot + lonTermMin;
    hourly.push({ hour: h, eotMin: round(eot, 2), corrMin: round(c, 2) });
    if (Math.abs(c) > maxAbs) { maxAbs = Math.abs(c); maxHour = h; }
    if (c < corrMin) corrMin = c;
    if (c > corrMax) corrMax = c;
  }
  const corrAtNoon = sun.eotMin + lonTermMin;
  let intradaySpan = 0;
  for (const p of hourly) intradaySpan = Math.max(intradaySpan, Math.abs(p.eotMin - hourly[0].eotMin));

  /* b) 二十四节气 */
  const terms = jieQiAround(dateStr);
  let cur = null, next = null, curJie = null, nextJie = null, curQi = null, nextQi = null;
  for (const t of terms) {
    if (t.ms <= asOfMs) {
      cur = t; if (t.isJie) curJie = t; else curQi = t;
    } else if (!next) {
      next = t;
      if (t.isJie) nextJie = t; else nextQi = t;
    }
  }
  // 下一「节」/ 下一「气」需在全表里找第一个满足者（上面循环只记了 next 那一个）
  if (!nextJie) nextJie = terms.find((t) => t.ms > asOfMs && t.isJie) || null;
  if (!nextQi) nextQi = terms.find((t) => t.ms > asOfMs && !t.isJie) || null;
  const todayTerms = terms.filter((t) => t.date === dateStr);
  const nextInHours = next ? round((next.ms - asOfMs) / 3600000, 2) : null;
  const solarTerm = {
    source: 'lunar-javascript v1.8.3 JieQiTable（公开节气表，非实时观测）',
    current: cur ? { name: cur.name, at: cur.at, isJie: cur.isJie, lonDeg: cur.lon } : null,
    next: next ? { name: next.name, at: next.at, isJie: next.isJie, lonDeg: next.lon, inHours: nextInHours, inDays: round(nextInHours / 24, 2) } : null,
    currentJie: curJie ? { name: curJie.name, at: curJie.at } : null,
    nextJie: nextJie ? { name: nextJie.name, at: nextJie.at, inHours: round((nextJie.ms - asOfMs) / 3600000, 2) } : null,
    currentQi: curQi ? { name: curQi.name, at: curQi.at } : null,
    nextQi: nextQi ? { name: nextQi.name, at: nextQi.at, inHours: round((nextQi.ms - asOfMs) / 3600000, 2) } : null,
    isJieQiDay: todayTerms.length > 0,
    jieQiToday: todayTerms.map((t) => ({ name: t.name, at: t.at, isJie: t.isJie })),
    note: '「节」定月柱月界（十二节），「气」为中气；交节时刻为北京时间（UTC+08:00）'
  };

  /* c) 月相（近似） */
  const moonPos = moonEcliptic(jd);
  const elong = wrap360(moonPos.lon - sun.lambda);
  const prevNew = findNewMoon(jd, -1);
  const nextNew = findNewMoon(jd, +1);
  const ageDays = jd - prevNew;
  const moon = {
    approx: true,
    method: 'Schlyter 低精度月球黄经 + 主要摄动项；朔时刻用牛顿迭代求日月黄经差=0',
    lunarAgeDays: round(ageDays, 2),
    phase: phaseName(elong),
    elongationDeg: round(elong, 2),
    illuminationPct: round((1 - cosD(elong)) / 2 * 100, 1),
    longitudeDeg: round(moonPos.lon, 2),
    latitudeDeg: round(moonPos.lat, 2),
    lastNewMoon: jdToBeijingStr(prevNew),
    nextNewMoon: jdToBeijingStr(nextNew),
    nextNewMoonInDays: round(nextNew - jd, 2),
    note: '近似：低精度公式，月龄 / 月相误差约 ±0.5 天级；仅作天象记录'
  };

  /* d) 二十八宿（估算） */
  const table = xiuTableAt(T);
  const sunXiu = xiuForLongitude(sun.lambda, table);
  const moonXiu = xiuForLongitude(moonPos.lon, table);
  const xiu = {
    estimated: true,
    source: '二十八宿距星 J2000 赤经/赤纬（现代星表整理值）→ IAU 1976 岁差到当日 → 黄道经度',
    note: '非实时观测；奎宿距星历代有变更，本表取仙女座 η；入宿度按 360° 制，另附古度（周天 365.25 度）换算',
    sun: sunXiu ? { xiu: sunXiu.xiu, full: sunXiu.full, duDeg: sunXiu.duDeg, duAncient: sunXiu.duAncient, text: `日躔${sunXiu.full} ${sunXiu.duDeg} 度` } : null,
    moon: moonXiu ? { xiu: moonXiu.xiu, full: moonXiu.full, duDeg: moonXiu.duDeg, duAncient: moonXiu.duAncient, text: `月躔${moonXiu.full} ${moonXiu.duDeg} 度` } : null,
    table: table.map((s) => ({ name: s.name, lonDeg: round(s.lonDeg, 3) }))
  };

  /* e) 五星 */
  const planets = {
    approx: true,
    method: 'Schlyter 经典轨道根数（J2000 线性推进）+ 木星/土星主要摄动项；地心黄经精度 1–2° 级',
    note: '纯文化注记，不进入推演、不影响分数、不做吉凶 / 涨跌类断言',
    items: planetReport(jd, sun.lambda)
  };

  /* f) 农历与干支（lunar-javascript） */
  const solar = Solar.fromYmdHms(y, m, d, 12, 0, 0);
  const lunar = solar.getLunar();
  const ec = lunar.getEightChar();
  try { if (ec && typeof ec.setSect === 'function') ec.setSect(1); } catch (e) { /* 旧版无此方法则保持默认 */ }
  const safe = (fn, dflt = null) => { try { const v = fn(); return v === undefined || v === '' ? dflt : v; } catch (e) { return dflt; } };
  const lm = lunar.getMonth();
  const almanac = {
    source: 'lunar-javascript v1.8.3（EightChar.setSect(1)，与引擎一致：晚子时算次日）',
    lunar: {
      text: safe(() => lunar.toString(), ''),
      year: lunar.getYear(), month: Math.abs(lm), day: lunar.getDay(), isLeapMonth: lm < 0
    },
    ganZhi: {
      year: ec.getYear(), month: ec.getMonth(), day: ec.getDay(), time: ec.getTime(),
      timeNote: '时柱取午时（11:00–12:59，取 12:00 排盘）'
    },
    naYin: { year: ec.getYearNaYin(), month: ec.getMonthNaYin(), day: ec.getDayNaYin(), time: ec.getTimeNaYin() },
    shengXiao: safe(() => lunar.getYearShengXiao(), null),
    shengXiaoBasis: '按农历年（lunar-javascript getYearShengXiao）',
    hou: { hou: safe(() => lunar.getHou(), null), wuHou: safe(() => lunar.getWuHou(), null) },
    zhiXing: safe(() => lunar.getZhiXing(), null),
    dutyXiu: {
      xiu: safe(() => lunar.getXiu(), null),
      luck: safe(() => lunar.getXiuLuck(), null),
      gong: safe(() => lunar.getGong(), null),
      shou: safe(() => lunar.getShou(), null)
    },
    dayTianShen: { name: safe(() => lunar.getDayTianShen(), null), type: safe(() => lunar.getDayTianShenType(), null) },
    note: '干支、纳音、七十二候、建除十二神、值日宿与天神均取自历法库的传统文化注记（含库自带「吉凶 / 黄黑道」标注，仅为历注原文），不进入推演、不影响分数、不作吉凶断言'
  };

  /* f2) 十二时辰干支表（含晚子时口径） */
  const SHI_CHEN = [
    [0, '早子', '00:00–00:59'], [1, '丑', '01:00–02:59'], [3, '寅', '03:00–04:59'], [5, '卯', '05:00–06:59'],
    [7, '辰', '07:00–08:59'], [9, '巳', '09:00–10:59'], [11, '午', '11:00–12:59'], [13, '未', '13:00–14:59'],
    [15, '申', '15:00–16:59'], [17, '酉', '17:00–18:59'], [19, '戌', '19:00–20:59'], [21, '亥', '21:00–22:59'],
    [23, '晚子', '23:00–23:59']
  ];
  const shiChenItems = SHI_CHEN.map(([h, name, range]) => {
    const e = Solar.fromYmdHms(y, m, d, h, 0, 0).getLunar().getEightChar();
    try { e.setSect(1); } catch (err) { /* ignore */ }
    return { name, range, startHour: h, dayGanZhi: e.getDay(), ganZhi: e.getTime(), lateZi: h === 23 };
  });

  /* g) 与引擎对表：时辰边界的真太阳时偏移（仅提示） */
  const boundaries = [];
  for (const h of [23, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21]) {
    const name = SHI_CHEN.find((x) => x[0] === h || (h === 23 && x[0] === 23) || (h === 0 && x[0] === 0));
    const c = sunApparent(jdTT(msToJd(beijingMs(y, m, d, h, 0, 0)))).eotMin + lonTermMin;
    // 真太阳时 h:00 对应北京时间 = h:00 − c；shiftMin>0 表示该边界在钟表上「推后」
    const bjMin = h * 60 - c;
    const hh = Math.floor(((bjMin % 1440) + 1440) % 1440 / 60), mm = (((bjMin % 60) + 60) % 60);
    boundaries.push({
      shiChen: name ? name[1] : String(h),
      tstBoundary: `${pad2(h)}:00`,
      beijingBoundary: `${pad2(hh)}:${pad2(Math.floor(mm))}`,
      shiftMin: round(-c, 2)
    });
  }
  let maxShiftB = boundaries[0];
  for (const b of boundaries) if (Math.abs(b.shiftMin) > Math.abs(maxShiftB.shiftMin)) maxShiftB = b;
  const align = {
    engineStatus: '引擎现状：assets/js/engine.js buildBazi 直接把用户输入的钟表时刻传给 Solar.fromYmdHms（按北京时间处理），未做真太阳时 / 经度校正；setSect(1) 晚子时算次日',
    note: '真太阳时校正 = (观测经度 − 120°)×4 分钟 + 均时差；若要在产品里引入，属于改排盘口径，须主理人决策（见 docs/OBSERVER.md）',
    longitudeDeg: lon,
    longitudeTermMin: round(lonTermMin, 2),
    hourBoundaries: boundaries,
    peakShift: maxShiftB,
    hint: `出生钟点在时辰交界（奇数整点）前后约 ${Math.abs(maxShiftB.shiftMin).toFixed(1)} 分钟内者，真太阳时与钟表时可能分属不同时辰；本站现行口径按钟表时排盘`
  };

  return {
    schema: SCHEMA,
    tool: 'obs-daily',
    version: VERSION,
    date: dateStr,
    timezone: TZ_LABEL,
    asOf: `${dateStr} 12:00:00 +08:00`,
    asOfNote: '当日天象量取北京时间 12:00（午时中点）；节气倒计时以此为起点',
    sun: {
      approx: true,
      method: 'Meeus《Astronomical Algorithms》ch.25 低精度视黄经 / 赤纬 / 均时差',
      longitudeDeg: round(sun.lambda, 3),
      declinationDeg: round(sun.dec, 3),
      rightAscensionDeg: round(sun.ra, 3),
      equationOfTimeMin: round(sun.eotMin, 2)
    },
    timeCorrection: {
      definition: '真太阳时 = 北京时间 + (观测经度 − 120°)×4 分钟 + 均时差',
      longitudeDeg: lon,
      longitudeTermMin: round(lonTermMin, 2),
      correctionAtNoonMin: round(corrAtNoon, 2),
      peakAbsMin: round(maxAbs, 2),
      peakAtHour: maxHour,
      minMin: round(corrMin, 2),
      maxMin: round(corrMax, 2),
      intradaySpanMin: round(intradaySpan, 3),
      hourly
    },
    solarTerm,
    moon,
    xiu,
    planets,
    almanac,
    shiChen: {
      rule: '与引擎一致：八字节气 setSect(1)（晚子时 23:00 起按次日日柱），时柱按五鼠遁由日干推得',
      items: shiChenItems
    },
    align,
    drift: null, // 由 computeDrift() 在读取上一日记录后填充
    notes: [
      '本记录为天文计算 + 公开节气表的整理，不是望远镜实时观测，也不构成任何预测',
      '全部内容仅作传统文化与天象记录：不进入推演引擎、不影响命盘分数、不做吉凶 / 涨跌类断言'
    ]
  };
}

/* ------------------------------ 漂移检查（与上一日记录对比） ------------------------------ */

function computeDrift(day, prevDate, outDir) {
  const p = path.join(outDir, `${prevDate}.json`);
  if (!fs.existsSync(p)) {
    return { available: false, comparedWith: prevDate, reason: '未找到上一日观测文件（先跑一次 --write 落盘后才有对比基线）' };
  }
  let prev;
  try { prev = JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) {
    return { available: false, comparedWith: prevDate, reason: '上一日观测文件无法解析：' + (e && e.message ? e.message : e) };
  }
  const items = [];
  const add = (key, label, prevV, curV, delta, ok, expected, display) => {
    const item = { key, label, prev: prevV, cur: curV, delta, ok, expected };
    if (display) item.display = display;
    items.push(item);
  };

  // 1) 太阳视黄经日进
  {
    const delta = round(wrap180(day.sun.longitudeDeg - prev.sun.longitudeDeg), 3);
    const [lo, hi] = THRESHOLDS.driftSunLonPerDay;
    add('sunLonAdvance', '太阳视黄经日进（度）', prev.sun.longitudeDeg, day.sun.longitudeDeg, delta, delta >= lo && delta <= hi, `${lo}–${hi}`);
  }
  // 2) 月相：日月黄经差日进
  {
    const delta = round(wrap360(day.moon.elongationDeg - prev.moon.elongationDeg), 2);
    const [lo, hi] = THRESHOLDS.driftMoonElongPerDay;
    add('moonElongAdvance', '日月黄经差日进（度）', prev.moon.elongationDeg, day.moon.elongationDeg, delta, delta >= lo && delta <= hi, `${lo}–${hi}`);
  }
  // 3) 均时差单日变化
  {
    const delta = round(day.sun.equationOfTimeMin - prev.sun.equationOfTimeMin, 2);
    const lim = THRESHOLDS.driftEotPerDay;
    add('eotChange', '均时差单日变化（分钟）', prev.sun.equationOfTimeMin, day.sun.equationOfTimeMin, delta, Math.abs(delta) <= lim, `|Δ| ≤ ${lim}`);
  }
  // 4) 节气倒计时连续性：若上一日的「下一节气」仍是今日的下一节气，倒计时应恰好少 24 小时
  {
    const pn = prev.solarTerm && prev.solarTerm.next;
    const cn = day.solarTerm && day.solarTerm.next;
    if (pn && cn && pn.at === cn.at) {
      const expectedIn = Number(pn.inHours) - 24;
      const diffH = round(cn.inHours - expectedIn, 2);
      add('termCountdown', '下一节气倒计时（小时）', pn.inHours, cn.inHours, round(cn.inHours - pn.inHours, 2), Math.abs(diffH) * 60 <= THRESHOLDS.driftCountdownSkewMin, '较上一日 −24h');
    } else if (pn && cn) {
      // 换节气了：应满足「上一日的下一节气」= 今日的当前节气
      const ok = prev.solarTerm.next.at === (day.solarTerm.current && day.solarTerm.current.at);
      add('termHandover', '节气交接', pn.name + ' ' + pn.at, cn.name + ' ' + cn.at, null, ok, '上一日下一节气 = 今日当前节气');
    }
  }
  // 5) 月龄：同一朔望月内应递增约 1 天；跨朔则重新从 0 起算
  {
    const a = prev.moon.lunarAgeDays, b = day.moon.lunarAgeDays;
    const delta = round(b - a, 2);
    const ok = delta > 0.5 ? (delta >= 0.6 && delta <= 1.35) : (b < 1.5 && prev.moon.nextNewMoon === day.moon.lastNewMoon);
    const reset = !(delta > 0.5);
    add('moonAge', '月龄（天）', a, b, delta, ok, '同一朔望月内 +0.6–1.35 天；跨朔重置', reset ? `跨朔重置（-${(a - b).toFixed(2)}）` : null);
  }
  return { available: true, comparedWith: prevDate, ok: items.every((i) => i.ok), items };
}

/* ------------------------------ 校验（--verify） ------------------------------ */

function verifyYear(year) {
  const terms = jieQiOfYear(year);
  if (terms.length !== 24) {
    return { ok: false, year, pass: 0, total: 24, error: `节气表条目异常：期望 24，实际 ${terms.length}`, rows: [] };
  }
  const rows = [];
  let pass = 0, maxErr = 0;
  for (const t of terms) {
    const jdUT = msToJd(t.ms);
    const lam = sunApparent(jdTT(jdUT)).lambda;
    const err = wrap180(lam - t.lon); // 与 15° 整数倍之差
    const ok = Math.abs(err) <= THRESHOLDS.verifyLonTolDeg;
    if (ok) pass++;
    if (Math.abs(err) > maxErr) maxErr = Math.abs(err);
    rows.push({ name: t.name, at: t.at, expectedLonDeg: t.lon, gotLonDeg: round(lam, 4), errDeg: round(err, 4), ok });
  }
  // 合理性问题 1：单调递增
  let monotonic = true;
  for (let i = 1; i < terms.length; i++) if (terms[i].ms <= terms[i - 1].ms) monotonic = false;
  // 合理性 2：相邻节气间隔
  const gaps = [];
  for (let i = 1; i < terms.length; i++) gaps.push((terms[i].ms - terms[i - 1].ms) / 86400000);
  const gapMin = Math.min(...gaps), gapMax = Math.max(...gaps);
  const gapOk = gapMin >= THRESHOLDS.verifyGapDays[0] && gapMax <= THRESHOLDS.verifyGapDays[1];
  // 合理性 3：春分日期窗口
  const chunfen = terms.find((t) => t.name === '春分');
  const md = chunfen ? chunfen.date.slice(5) : '';
  const equinoxOk = !!chunfen && md >= THRESHOLDS.verifyEquinoxWindow[0] && md <= THRESHOLDS.verifyEquinoxWindow[1];
  const ok = pass === 24 && monotonic && gapOk && equinoxOk;
  return {
    ok, year, pass, total: 24, maxErrDeg: round(maxErr, 4), tolDeg: THRESHOLDS.verifyLonTolDeg,
    monotonic, gapMinDays: round(gapMin, 3), gapMaxDays: round(gapMax, 3), gapOk,
    chunfenAt: chunfen ? chunfen.at : null, chunfenDate: chunfen ? chunfen.date : null, equinoxOk, rows
  };
}

function formatVerify(v) {
  const lines = [];
  if (v.error) { lines.push(`verify（${v.year}）: FAIL — ${v.error}`); return lines; }
  lines.push(`verify（${v.year} · 24 节气）: ${v.pass}/${v.total} ${v.pass === v.total ? 'ok' : 'FAIL'} (max dλ = ${v.maxErrDeg.toFixed(4)}°)`);
  lines.push(`  口径：取 lunar-javascript 每个节气的交节时刻（北京时间→UT→TT），用本脚本 Meeus 低精度公式算太阳视黄经，与 15° 整数倍比较；容忍 ≤ ${v.tolDeg}°`);
  lines.push(`  单调递增：${v.monotonic ? 'ok' : 'FAIL'}｜相邻节气间隔：${v.gapMinDays.toFixed(2)}–${v.gapMaxDays.toFixed(2)} 天（合理区间 ${THRESHOLDS.verifyGapDays[0]}–${THRESHOLDS.verifyGapDays[1]}）${v.gapOk ? 'ok' : 'FAIL'}`);
  lines.push(`  春分时刻：${v.chunfenAt}（应落 ${THRESHOLDS.verifyEquinoxWindow[0]} ~ ${THRESHOLDS.verifyEquinoxWindow[1]}）${v.equinoxOk ? 'ok' : 'FAIL'}`);
  if (!v.ok) {
    const bad = v.rows.filter((r) => !r.ok);
    for (const r of bad) lines.push(`  FAIL ${r.name} ${r.at}：期望 ${r.expectedLonDeg}°，实算 ${r.gotLonDeg}°，差 ${r.errDeg}°`);
  }
  lines.push(`  结论：${v.ok ? '观测公式与节气表一致' : '存在不一致，请检查公式 / 数据版本'}`);
  return lines;
}

/* ------------------------------ 人类可读日报（每天 ≤ 30 行） ------------------------------ */

function signed(v, n = 1) { const s = Number(v).toFixed(n); return (v > 0 ? '+' : '') + s; }

function formatDay(day) {
  const L = [];
  const s = day.sun, tc = day.timeCorrection, st = day.solarTerm, m = day.moon, x = day.xiu, al = day.almanac;
  L.push(`【司天 · 天象观测日报】${day.date}（${day.timezone}）`);
  L.push(`观测时刻：${day.date} 12:00 北京时间（午时中点）；经度取 ${tc.longitudeDeg}°E`);
  L.push(`一、太阳：视黄经 ${s.longitudeDeg.toFixed(2)}°｜赤纬 ${signed(s.declinationDeg, 2)}°｜均时差 ${signed(s.equationOfTimeMin, 2)} 分`);
  L.push(`    真太阳时校正：${signed(tc.correctionAtNoonMin, 1)} 分（峰值 |${tc.peakAbsMin.toFixed(1)}| 分，约 ${pad2(tc.peakAtHour)}:00；当日范围 ${signed(tc.minMin, 1)} ~ ${signed(tc.maxMin, 1)}，日内变化 ${tc.intradaySpanMin.toFixed(2)} 分）`);
  L.push(`    读法：${tc.correctionAtNoonMin >= 0 ? '真太阳时比钟表快' : '真太阳时比钟表慢'}约 ${Math.abs(tc.correctionAtNoonMin).toFixed(1)} 分钟（经度项 ${signed(tc.longitudeTermMin, 1)} 分 + 均时差 ${signed(s.equationOfTimeMin, 1)} 分）`);
  L.push(`二、二十四节气（来源：lunar-javascript 节气表）：当前 ${st.current.name} ${st.current.at}；下一节气 ${st.next.name} ${st.next.at}（约 ${st.next.inHours.toFixed(1)} 小时后）`);
  L.push(`    定月界之「节」：已过 ${st.currentJie.name}，下一节 ${st.nextJie.name} ${st.nextJie.at}（${st.nextJie.inHours.toFixed(1)} 小时后）｜中气：已过 ${st.currentQi.name}，下一气 ${st.nextQi.name}（${st.nextQi.inHours.toFixed(1)} 小时后）`);
  L.push(`    今日是否节气日：${st.isJieQiDay ? '是 · ' + st.jieQiToday.map((t) => `${t.name}（${t.at}）`).join('、') : '否'}`);
  L.push(`三、月相（近似，±0.5 天级）：月龄 ${m.lunarAgeDays.toFixed(2)} 天｜${m.phase}｜日月黄经差 ${m.elongationDeg.toFixed(1)}°｜照明 ${m.illuminationPct.toFixed(1)}%`);
  L.push(`    上次朔 ${m.lastNewMoon}｜下次朔 ${m.nextNewMoon}（${m.nextNewMoonInDays.toFixed(2)} 天后）`);
  L.push(`四、二十八宿（估算：距星黄经由 J2000 星表岁差换算，非实时观测）`);
  L.push(`    日躔 ${x.sun.full} ${x.sun.duDeg.toFixed(2)} 度（古度 ${x.sun.duAncient.toFixed(2)}）｜月躔 ${x.moon.full} ${x.moon.duDeg.toFixed(2)} 度（古度 ${x.moon.duAncient.toFixed(2)}）`);
  L.push(`五、五星（近似：经典轨道根数，黄经 1–2° 级；文化注记，不作吉凶 / 涨跌断言）`);
  for (const p of day.planets.items) {
    L.push(`    ${p.name} 黄经 ${p.longitudeDeg.toFixed(1)}°｜${p.motion}（${p.dailyMotionDeg >= 0 ? '+' : ''}${p.dailyMotionDeg.toFixed(2)}°/日）｜距日 ${p.elongationDeg.toFixed(1)}°${p.event ? '｜' + p.event : ''}`);
  }
  L.push(`六、农历与干支：${al.lunar.text}｜生肖 ${al.shengXiao}（按农历年）`);
  L.push(`    年 ${al.ganZhi.year}｜月 ${al.ganZhi.month}｜日 ${al.ganZhi.day}｜时 ${al.ganZhi.time}（午时，取 12:00）`);
  L.push(`    纳音：年 ${al.naYin.year} · 月 ${al.naYin.month} · 日 ${al.naYin.day} · 时 ${al.naYin.time}`);
  L.push(`    七十二候：${al.hou.hou}｜${al.hou.wuHou}｜建除十二神：${al.zhiXing}｜值日宿：${al.dutyXiu.xiu}（库注 ${al.dutyXiu.luck}）｜值日天神：${al.dayTianShen.name}（${al.dayTianShen.type}）`);
  L.push(`    （以上为传统历注，仅作文化参考，不进入推演、不影响分数、不作吉凶断言）`);
  L.push(`七、与引擎对表（仅提示，不改口径）：${day.align.engineStatus}`);
  L.push(`    若按真太阳时：子时初 23:00（真太阳时）≈ 北京 ${day.align.hourBoundaries[0].beijingBoundary}；峰值偏移 ${day.align.peakShift.shiChen}时 ${signed(day.align.peakShift.shiftMin, 1)} 分`);
  L.push(`    ${day.align.hint}`);
  if (day.drift && day.drift.available) {
    const d = day.drift;
    const parts = d.items.map((i) => `${i.label.replace(/（.*?）/g, '')} ${i.display || ((i.delta === null ? '' : (i.delta >= 0 ? '+' : '') + i.delta))}${i.ok ? '' : '（异常）'}`).join('；');
    L.push(`八、漂移（对比 ${d.comparedWith}）：${parts} → ${d.ok ? '正常' : '有异常，需人工复核'}`);
  } else {
    L.push(`八、漂移：暂无基线（${day.drift && day.drift.reason ? day.drift.reason : '无上一日记录'}）`);
  }
  L.push(`注：天文计算 + 公开节气表整理，非实时观测、不构成预测；纯读脚本，未改动任何产品文件。`);
  return L;
}

/* ------------------------------ CLI ------------------------------ */

class UsageError extends Error {}

const HELP = `用法：
  node tools/obs-daily.mjs [--date YYYY-MM-DD] [--days N] [--json] [--verify] [--write] [--out DIR] [--lon DEG]

选项：
  --date YYYY-MM-DD  观测日，默认北京时间今天（时区固定 UTC+08:00）
  --days N           连续观测天数 1–${DAYS_MAX}（默认 1）
  --json             输出纯 JSON
  --verify           校验太阳黄经公式与 lunar-javascript 节气表（当年 24 节气）
  --write            写入 <out>/<日期>.json 并追加 <out>/log.jsonl（缺省只打印）
  --out DIR          输出目录，默认 <repo>/.workbuddy/obs（或环境变量 OBS_OUT_DIR）
  --lon DEG          观测经度（东经为正，默认 ${DEFAULT_LON}，允许 ${LON_MIN}–${LON_MAX}）
  -h, --help         显示本帮助

退出码：0 成功；1 参数非法 / 校验失败 / 运行异常`;

function parseArgs(argv) {
  const o = { date: null, days: null, json: false, verify: false, write: false, out: null, lon: null, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') { o.help = true; continue; }
    if (a === '--json') { o.json = true; continue; }
    if (a === '--verify') { o.verify = true; continue; }
    if (a === '--write') { o.write = true; continue; }
    const m = /^--(date|days|out|lon)(?:=(.*))?$/.exec(a);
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
  const res = { date: null, days: 1, json: o.json, verify: o.verify, write: o.write, out: null, lon: DEFAULT_LON };
  if (o.date !== null) {
    const p = parseYmd(o.date);
    if (!p) throw new UsageError(`--date 非法：「${o.date}」；应为真实存在的 YYYY-MM-DD（1900–2100）`);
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
  if (o.lon !== null && o.lon !== undefined) {
    const v = Number(o.lon);
    if (!Number.isFinite(v) || v < LON_MIN || v > LON_MAX) throw new UsageError(`--lon 非法：「${o.lon}」；应为 ${LON_MIN}–${LON_MAX} 之间的东经度数`);
    res.lon = Math.round(v * 100) / 100;
  }
  const rawOut = o.out || process.env.OBS_OUT_DIR || path.join(ROOT, '.workbuddy', 'obs');
  res.out = path.resolve(String(rawOut));
  return res;
}

function writeDay(day, outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  const file = path.join(outDir, `${day.date}.json`);
  fs.writeFileSync(file, JSON.stringify(day, null, 2) + '\n', 'utf8');
  const logLine = {
    date: day.date,
    at: new Date().toISOString(),
    sunLonDeg: day.sun.longitudeDeg,
    eotMin: day.sun.equationOfTimeMin,
    term: day.solarTerm.current.name,
    nextTerm: day.solarTerm.next.name,
    nextTermAt: day.solarTerm.next.at,
    isJieQiDay: day.solarTerm.isJieQiDay,
    moonPhase: day.moon.phase,
    lunarAgeDays: day.moon.lunarAgeDays,
    sunXiu: day.xiu.sun ? day.xiu.sun.xiu : null,
    moonXiu: day.xiu.moon ? day.xiu.moon.xiu : null,
    driftOk: day.drift && day.drift.available ? day.drift.ok : null
  };
  // log.jsonl 按日期去重（同日重跑只替换当天的行，不重复追加）
  const logPath = path.join(outDir, 'log.jsonl');
  const prevLines = fs.existsSync(logPath) ? fs.readFileSync(logPath, 'utf8').split('\n').filter((l) => l.trim()) : [];
  const kept = prevLines.filter((l) => {
    try { return JSON.parse(l).date !== day.date; } catch (e) { return true; }
  });
  kept.push(JSON.stringify(logLine));
  fs.writeFileSync(logPath, kept.join('\n') + '\n', 'utf8');
  return file;
}

function main() {
  let raw;
  try { raw = parseArgs(process.argv.slice(2)); } catch (e) { fail(e.message, true); return 1; }
  if (raw.help) { process.stdout.write(HELP + '\n'); return 0; }
  let opts;
  try { opts = validateOptions(raw); } catch (e) { fail(e.message, true); return 1; }

  loadLunar();

  if (opts.verify) {
    const year = parseYmd(opts.date).y;
    const v = verifyYear(year);
    if (opts.json) process.stdout.write(JSON.stringify(v, null, 2) + '\n');
    else process.stdout.write(formatVerify(v).join('\n') + '\n');
    return v.ok ? 0 : 1;
  }

  const days = [];
  for (let i = 0; i < opts.days; i++) {
    const dateStr = addDays(opts.date, i);
    const day = computeDay(dateStr, opts);
    day.drift = computeDrift(day, addDays(dateStr, -1), opts.out);
    days.push(day);
  }

  if (opts.write) {
    for (const day of days) {
      day.writtenTo = writeDay(day, opts.out);
    }
  }

  if (opts.json) {
    const payload = opts.days === 1
      ? days[0]
      : { schema: SCHEMA, tool: 'obs-daily', version: VERSION, count: days.length, days };
    process.stdout.write(JSON.stringify(payload, null, 2) + '\n');
  } else {
    for (const day of days) {
      process.stdout.write(formatDay(day).join('\n') + '\n');
      if (day.writtenTo) process.stdout.write(`已写入：${day.writtenTo}（并追加 log.jsonl）\n`);
      if (opts.days > 1) process.stdout.write('\n');
    }
  }
  return 0;
}

function fail(msg, usage) {
  process.stderr.write(`[obs-daily] ${msg}\n`);
  if (usage) process.stderr.write('用 --help 查看用法。\n');
}

let code = 1;
try {
  code = main();
} catch (e) {
  if (e instanceof UsageError) { fail(e.message, true); code = 1; }
  else { fail('运行异常：' + (e && e.message ? e.message : e), false); code = 1; }
}
process.exitCode = code;

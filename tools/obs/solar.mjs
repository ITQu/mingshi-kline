#!/usr/bin/env node
/**
 * tools/obs/solar.mjs — 观测小组（司天组）· 司日：太阳 / 节气 / 真太阳时观测员
 *
 * 定位：纯读脚本（不写任何文件、不联网、不调模型）。做太阳位置、均时差、真太阳时换算、
 *       出生钟点所在时辰与边界距离、当日 24 小时偏移表、日出日落（NOAA 近似）、
 *       以及用本脚本公式反算 24 节气时刻并与 lunar-javascript 节气表对照。
 *       只做天文计算与文化注记，不改排盘口径、不做吉凶 / 涨跌类断言。
 *
 * 用法：
 *   node tools/obs/solar.mjs [--date YYYY-MM-DD] [--time HH:MM] [--lon DEG] [--lat DEG] [--json]
 *   node tools/obs/solar.mjs --verify [--date YYYY-MM-DD] [--json]
 *   node tools/obs/solar.mjs --verify-year YYYY [--json]
 *   node tools/obs/solar.mjs --help
 *
 *   --date YYYY-MM-DD  观测日（默认：北京时间今天；时区固定 UTC+08:00，不看服务器时区）
 *   --time HH:MM       钟表时刻（北京时间，默认 12:00）
 *   --lon DEG          观测经度，东经为正（默认 120 = 东八区标准经线，允许 70–140）
 *   --lat DEG          观测纬度，北纬为正（默认 39.9 = 北京，仅用于日出日落 / 太阳高度，允许 -90–90）
 *   --json             只输出纯 JSON（可被 JSON.parse 直接读取）
 *   --verify           校验：本脚本太阳视黄经公式反算当年 24 节气时刻，与 lunar-javascript 节气表对照
 *   --verify-year YYYY 指定年份做节气对照（隐含 --verify）
 *   -h, --help         帮助
 *
 * 退出码：0 成功；1 参数非法 / --verify 未通过 / 运行异常（只打印原因，不抛未捕获栈）。
 *
 * 公式与精度（详见 docs/obs/SOLAR.md）：
 *   - 太阳视黄经 / 赤纬 / 赤经 / 均时差 / 日地距离：Meeus《Astronomical Algorithms》ch.25 低精度
 *     （+ ch.28 均时差式 28.3）；黄经约 0.01° 级、均时差约 0.2 分钟级、距离约 1e-5 AU 级。
 *   - ΔT（TT − UT）取 69 秒固定近似（2026–2028 年量级）；对太阳黄经影响 < 0.001°。
 *   - 日出 / 日落 / 正午太阳高度：NOAA 近似公式（天顶距 90.8333° 含折射与视半径），约 ±1–2 分钟级，标 approx。
 *   - 节气对照基准：lunar-javascript v1.8.3 节气表（公开节气表，北京时间，非实时观测）。
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

/* ------------------------------ 常量 ------------------------------ */

const SCHEMA = 'obs-solar/v1';
const VERSION = '1.0.0';
const TZ_LABEL = 'Asia/Shanghai（固定 UTC+08:00）';
const BEIJING_OFFSET_MIN = 480;        // 北京时间 = UTC + 8h（固定偏移）
const DELTA_T_SEC = 69;                // 2026–2028 年 ΔT 约值（秒）
const DEFAULT_LON = 120;               // 东八区标准经线
const LON_MIN = 70, LON_MAX = 140;
const DEFAULT_LAT = 39.9;              // 北京（仅影响日出日落 / 太阳高度）
const LAT_MIN = -90, LAT_MAX = 90;
const DEFAULT_TIME = '12:00';
const SUN_ZENITH_DEG = 90.8333;        // 日出日落天顶距：90° + 折射 34′ + 视半径 16′
const DAILY_MEAN_DEG = 0.98564736;     // 太阳平黄经日速（度/日），仅作说明用

// 观测 / 校验阈值（只影响本脚本的判定，不涉及引擎）
const THRESHOLDS = Object.freeze({
  verifyLonTolDeg: 0.05,        // 与司天 obs-daily 同口径：节气表时刻处太阳视黄经与 15° 整数倍之差 ≤ 0.05°
  verifyTimeTolMin: 15,         // 自算节气时刻与节气表之差 ≤ 15 分钟（≈ 0.0103° 黄经）
  verifyGapDays: [14.7, 15.8],  // 自算相邻节气间隔合理区间（天）
  boundarySensitiveMin: [5, 15] // 时辰边界「敏感区」：距边界 ≤ 5 分钟 / ≤ 15 分钟
});

const TERM_NAMES = ['小寒', '大寒', '立春', '雨水', '惊蛰', '春分', '清明', '谷雨', '立夏', '小满', '芒种', '夏至',
  '小暑', '大暑', '立秋', '处暑', '白露', '秋分', '寒露', '霜降', '立冬', '小雪', '大雪', '冬至'];
// 太阳视黄经 = 15° 整数倍：小寒 285°、大寒 300° …… 春分 0° …… 冬至 270°
const TERM_LON = Object.freeze(Object.fromEntries(TERM_NAMES.map((n, i) => [n, (285 + 15 * i) % 360])));
// 十二「节」定月界（月柱换月），十二「气」为中气
const JIE_NAMES = new Set(['立春', '惊蛰', '清明', '立夏', '芒种', '小暑', '立秋', '白露', '寒露', '立冬', '大雪', '小寒']);
// lunar-javascript 节气表里跨年邻项的拼音键名
const PY_KEY = { DA_XUE: '大雪', DONG_ZHI: '冬至', XIAO_HAN: '小寒', DA_HAN: '大寒', LI_CHUN: '立春', YU_SHUI: '雨水', JING_ZHE: '惊蛰' };

const SHICHEN_NAMES = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];

/* ------------------------------ 数学小工具 ------------------------------ */

const RAD = Math.PI / 180;
const sinD = (d) => Math.sin(d * RAD);
const cosD = (d) => Math.cos(d * RAD);
const tanD = (d) => Math.tan(d * RAD);
const asinD = (x) => Math.asin(x) / RAD;
const acosD = (x) => Math.acos(x) / RAD;
const atan2D = (y, x) => Math.atan2(y, x) / RAD;
const wrap360 = (d) => ((d % 360) + 360) % 360;
const wrap180 = (d) => { const v = wrap360(d); return v > 180 ? v - 360 : v; };
const round = (v, n = 2) => { const p = Math.pow(10, n); const x = Math.round(v * p) / p; return Object.is(x, -0) ? 0 : x; };
const pad2 = (n) => String(n).padStart(2, '0');

/* ------------------------------ 时间小工具 ------------------------------ */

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

/** 解析 HH:MM（也接受 H:MM）；返回 { hh, mm, text } 或 null */
function parseHm(s) {
  if (typeof s !== 'string') return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const hh = Number(m[1]), mm = Number(m[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return { hh, mm, text: `${pad2(hh)}:${pad2(mm)}` };
}

/** 北京时间的墙上时刻 → UTC 毫秒（固定 +08:00，与运行机器时区无关） */
function beijingMs(y, m, d, hh = 0, mm = 0, ss = 0) {
  return Date.UTC(y, m - 1, d, hh, mm, ss) - BEIJING_OFFSET_MIN * 60000;
}
/** UTC 毫秒 → 儒略日（UT） */
const msToJd = (ms) => ms / 86400000 + 2440587.5;
/** 儒略日（UT）→ UTC 毫秒 */
const jdToMs = (jdUT) => (jdUT - 2440587.5) * 86400000;
const jdTT = (jdUT) => jdUT + DELTA_T_SEC / 86400;
const jdToBeijingStr = (jdUT) => msToBeijingStr(jdToMs(jdUT));
function msToBeijingStr(ms) {
  const dt = new Date(Math.round(ms) + BEIJING_OFFSET_MIN * 60000);
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())} ` +
    `${pad2(dt.getUTCHours())}:${pad2(dt.getUTCMinutes())}:${pad2(dt.getUTCSeconds())}`;
}

/**
 * 以「当日 00:00 起的分钟数」表示的钟表时刻（可为负或 ≥1440，表示跨日）→ 时钟字符串
 * @returns {{text:string, hm:string, dayOffset:number, hh:number, mm:number, ss:number}}
 */
function clockFromMinutes(min) {
  const totalSec = Math.round(min * 60);
  const dayOffset = Math.floor(totalSec / 86400);
  const s = totalSec - dayOffset * 86400;
  const hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
  return { text: `${pad2(hh)}:${pad2(mm)}:${pad2(ss)}`, hm: `${pad2(hh)}:${pad2(mm)}`, dayOffset, hh, mm, ss };
}
/** 分钟数 → HH:MM（按 1440 取模） */
function hhmmFromMin(min) {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;
}

/* ------------------------------ 太阳（Meeus ch.25 低精度 + ch.28 均时差） ------------------------------ */

/**
 * @param {number} jdTT 力学时儒略日
 * @returns {{lambda:number, dec:number, ra:number, eotMin:number, eps:number, R:number, L0:number, M:number, C:number, T:number}}
 *   lambda 视黄经（度，当日真春分点）｜dec 视赤纬（度）｜ra 视赤经（度）｜eotMin 均时差（分钟，真太阳时 − 平太阳时）
 *   eps 真黄赤交角（度）｜R 日地距离（AU）｜L0 几何平黄经｜M 平近点角｜C 中心差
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
  const dPsi = -0.00478 * Math.sin(Om * RAD);        // 黄经章动主要项（度）
  const lambda = wrap360(trueLon - 0.00569 + dPsi);  // 视黄经：−0.00569° 光行差 + 章动
  const eps0 = 23 + 26 / 60 + 21.448 / 3600 - (46.8150 * T + 0.00059 * T * T - 0.001813 * T * T * T) / 3600;
  const eps = eps0 + 0.00256 * Math.cos(Om * RAD);   // 真黄赤交角（含交角章动主项）
  const ra = wrap360(atan2D(cosD(eps) * sinD(lambda), cosD(lambda)));
  const dec = asinD(sinD(eps) * sinD(lambda));
  // 均时差（Meeus 28.3）：E = L0 − 0.0057183° − α + Δψ·cos ε，度 → ×4 得分钟
  const E = wrap180(L0 - 0.0057183 - ra + dPsi * cosD(eps));
  // 日地距离（Meeus 25.4 / 25.5）：R = 1.000001018·(1−e²)/(1+e·cos ν)，ν = M + C
  const e = 0.016708634 - 0.000042037 * T - 0.0000001267 * T * T;
  const R = 1.000001018 * (1 - e * e) / (1 + e * cosD(M + C));
  return { lambda, dec, ra, eotMin: E * 4, eps, R, L0, M, C, T };
}

function sunAtJd(jdUT) { return sunApparent(jdTT(jdUT)); }

/* ------------------------------ 时辰 ------------------------------ */

/**
 * 由真太阳时（当日 00:00 起分钟数，可为负 / 超 1440）判定时辰。
 * 规则：子时 23:00 起，每 2 小时一个时辰（23:00–00:59 子、01:00–02:59 丑 … 21:00–22:59 亥）。
 * @returns {{index:number, name:string, startHour:number, range:string, sinceStart:number, toNext:number, nearest:number}}
 */
function shichenAt(tstMinAbs) {
  const mm = (((tstMinAbs + 60) % 1440) + 1440) % 1440;
  const index = Math.min(11, Math.floor(mm / 120));
  const sinceStart = mm - index * 120;
  const toNext = 120 - sinceStart;
  const startHour = (2 * index - 1 + 24) % 24;
  const endHour = (startHour + 1) % 24;
  return {
    index, name: SHICHEN_NAMES[index], startHour,
    range: `${pad2(startHour)}:00–${pad2(endHour)}:59`,
    sinceStart, toNext, nearest: Math.min(sinceStart, toNext)
  };
}

/* ------------------------------ 日出日落（NOAA 近似） ------------------------------ */

/**
 * 当地太阳正午（北京时间分钟数）：TST = 北京时刻 + 经度项 + 均时差 = 12:00 → 北京时刻 = 720 − 经度项 − 均时差
 */
function solarNoonMin(y, m, d, lon) {
  const lonTerm = (lon - DEFAULT_LON) * 4;
  const eotAt12 = sunAtJd(msToJd(beijingMs(y, m, d, 12, 0, 0))).eotMin;
  const noon0 = 720 - lonTerm - eotAt12;
  // 以 noon0 处的均时差再迭代一次（收敛快，两轮足够）
  let noon = noon0;
  for (let k = 0; k < 3; k++) {
    const dayAdd = Math.floor(noon / 1440);
    const mm = noon - dayAdd * 1440;
    const eot = sunAtJd(msToJd(beijingMs(y, m, d, 0, 0, 0) + dayAdd * 86400000 + mm * 60000)).eotMin;
    noon = 720 - lonTerm - eot + dayAdd * 1440;
  }
  return noon;
}

/**
 * NOAA 近似：日出 / 日落 / 正午太阳高度 / 昼长（北京时间，当地日期）。
 * @returns {{approx:true, sunrise:string|null, solarNoon:string|null, sunset:string|null, dayLengthMin:number|null, noonAltitudeDeg:number|null, polar:string|null}}
 */
function dayEvents(y, m, d, lon, lat) {
  const noonMin = solarNoonMin(y, m, d, lon);
  const noonMs = beijingMs(y, m, d, 0, 0, 0) + noonMin * 60000;
  const sunNoon = sunApparent(jdTT(msToJd(noonMs)));
  const dec = sunNoon.dec;
  const noonAltitude = 90 - Math.abs(lat - dec);
  const cosLat = cosD(lat);
  let cosH;
  if (Math.abs(cosLat) < 1e-9) cosH = tanD(dec) > 0 ? -2 : 2; // 极点：按极昼 / 极夜处理
  else cosH = cosD(SUN_ZENITH_DEG) / (cosLat * cosD(dec)) - tanD(lat) * tanD(dec);
  const base = {
    approx: true,
    method: 'NOAA 近似公式（天顶距 90.8333° 含折射与视半径；均时差 / 赤纬取当地太阳正午附近值）',
    latitudeDeg: lat, longitudeDeg: lon,
    solarNoon: hhmmFromMin(noonMin),
    solarNoonMin: round(noonMin, 2),
    solarNoonAltitudeDeg: round(noonAltitude, 2),
    declinationAtNoonDeg: round(dec, 3)
  };
  if (!Number.isFinite(cosH) || cosH > 1) {
    return { ...base, polar: '极夜（太阳整日不升出地平线）', sunrise: null, sunset: null, dayLengthMin: 0, dayLengthHm: '0 时 0 分' };
  }
  if (cosH < -1) {
    return { ...base, polar: '极昼（太阳整日不落）', sunrise: null, sunset: null, dayLengthMin: 1440, dayLengthHm: '24 时 0 分' };
  }
  const H = acosD(cosH);                 // 时角（度）
  const half = 4 * H;                    // 半昼长（分钟）：1° 时角 = 4 分钟
  const rise = noonMin - half, set = noonMin + half;
  const lenMin = 2 * half;
  return {
    ...base,
    polar: null,
    sunrise: hhmmFromMin(rise),
    sunset: hhmmFromMin(set),
    dayLengthMin: round(lenMin, 1),
    dayLengthHm: `${Math.floor(lenMin / 60)} 时 ${Math.round(lenMin % 60)} 分`,
    hourAngleAtRiseSetDeg: round(H, 3)
  };
}

/* ------------------------------ 瞬时：太阳 + 真太阳时 + 时辰 ------------------------------ */

function computeInstant(opts) {
  const { date, time, lon, lat } = opts;
  const { y, m, d } = parseYmd(date);
  const hm = parseHm(time);
  const ms = beijingMs(y, m, d, hm.hh, hm.mm, 0);
  const jd = msToJd(ms);
  const sun = sunAtJd(jd);
  const lonTerm = (lon - DEFAULT_LON) * 4;          // 经度项：每偏离标准经线 1° 差 4 分钟
  const corr = lonTerm + sun.eotMin;                // 总校正（分钟）
  const tstMinAbs = hm.hh * 60 + hm.mm + corr;      // 真太阳时（当日 00:00 起分钟数，可为负）
  const clock = clockFromMinutes(tstMinAbs);
  const sc = shichenAt(tstMinAbs);
  const tstDate = addDays(date, clock.dayOffset);
  const isZi = sc.index === 0;
  const ziType = isZi ? (clock.hh === 23 ? '晚子' : '早子') : null;
  const sens5 = sc.nearest <= THRESHOLDS.boundarySensitiveMin[0];
  const sens15 = sc.nearest <= THRESHOLDS.boundarySensitiveMin[1];
  // 该时刻的太阳高度角（近似）：时角 H = (真太阳时 − 12:00) × 15°/小时
  const Ha = (tstMinAbs - 720) / 4;
  const alt = asinD(sinD(lat) * sinD(sun.dec) + cosD(lat) * cosD(sun.dec) * cosD(Ha));

  const { y: ty, m: tm, d: td } = parseYmd(tstDate);
  const events = dayEvents(ty, tm, td, lon, lat);
  const hourly = hourlyTable(y, m, d, lon);

  return {
    schema: SCHEMA,
    tool: 'obs-solar',
    version: VERSION,
    mode: 'instant',
    date, time: hm.text,
    timezone: TZ_LABEL,
    input: { date, time: hm.text, longitudeDeg: lon, latitudeDeg: lat },
    method: {
      sun: 'Meeus《Astronomical Algorithms》ch.25 低精度视黄经 / 赤纬 / 赤经 / 日地距离 + ch.28 式 28.3 均时差',
      deltaTSec: DELTA_T_SEC,
      trueSolarTime: '真太阳时 = 北京时间 + (经度 − 120°)×4 分钟 + 均时差；均时差 = 真太阳时 − 平太阳时',
      shichen: '子时 23:00 起（真太阳时），每 2 小时一个时辰；早子 00:00–00:59，晚子 23:00–23:59',
      approx: true
    },
    sun: {
      apparentLongitudeDeg: round(sun.lambda, 4),
      declinationDeg: round(sun.dec, 4),
      rightAscensionDeg: round(sun.ra, 4),
      equationOfTimeMin: round(sun.eotMin, 2),
      distanceAU: round(sun.R, 5),
      obliquityDeg: round(sun.eps, 4),
      meanLongitudeDeg: round(sun.L0, 4),
      meanAnomalyDeg: round(wrap360(sun.M), 4),
      equationOfCenterDeg: round(sun.C, 4)
    },
    trueSolarTime: {
      definition: '真太阳时 = 北京时间 + (经度 − 120°)×4 分钟 + 均时差',
      beijing: `${date} ${hm.text}`,
      longitudeDeg: lon,
      longitudeTermMin: round(lonTerm, 2),
      equationOfTimeMin: round(sun.eotMin, 2),
      correctionMin: round(corr, 2),
      tst: clock.text,
      tstHm: clock.hm,
      tstDate,
      dayOffset: clock.dayOffset,
      direction: corr >= 0 ? '真太阳时快于钟表（日晷领先）' : '真太阳时慢于钟表（日晷落后）',
      sunAltitudeDeg: round(alt, 2),
      hourAngleDeg: round(wrap180(Ha), 2),
      shichen: {
        rule: '子时 23:00 起，每 2 小时一个时辰（真太阳时）',
        index: sc.index,
        name: sc.name,
        range: sc.range,
        startHour: sc.startHour,
        minutesFromStart: round(sc.sinceStart, 2),
        minutesToNext: round(sc.toNext, 2),
        nearestBoundaryMin: round(sc.nearest, 2),
        sensitive5Min: sens5,
        sensitive15Min: sens15
      },
      zi: {
        isZi,
        type: ziType,
        note: isZi
          ? (ziType === '晚子'
            ? '晚子时（真太阳时 23:00–23:59）：引擎现行口径为晚子时按次日日柱（setSect(1)）；是否改用真太阳时定晚子、是否换日，属排盘口径，交主理人决策，本脚本不改'
            : '早子时（真太阳时 00:00–00:59）：日柱用当日')
          : '非子时，早子 / 晚子不适用'
      }
    },
    hourly,
    dayEvents: events,
    layers: {
      A: ['节气交节时刻（定年界 / 月界 / 起运）', '真太阳时与时辰边界（若主理人决定采用；当前引擎按北京时间排盘）'],
      B: ['日出 / 日落 / 正午太阳高度（NOAA 近似，只作注记）', '当日 24 小时偏移表（提示用）']
    },
    notes: [
      '本记录为解析公式计算 + 公开节气表整理，不是实时望远镜观测，不构成任何预测',
      '引擎现状：assets/js/engine.js buildBazi 按用户输入的钟表时刻（北京时间）直接排盘，未做真太阳时 / 经度校正',
      '把排盘改为真太阳时属改口径，须主理人决策；本脚本只给数字，不改口径'
    ]
  };
}

/* ------------------------------ 当日 24 小时偏移表 + 极值 ------------------------------ */

function hourlyTable(y, m, d, lon) {
  const lonTerm = (lon - DEFAULT_LON) * 4;
  const rows = [];
  for (let h = 0; h < 24; h++) {
    const eot = sunAtJd(msToJd(beijingMs(y, m, d, h, 0, 0))).eotMin;
    const corr = eot + lonTerm;
    const c = clockFromMinutes(h * 60 + corr);
    rows.push({
      hour: h,
      at: `${pad2(h)}:00`,
      eotMin: round(eot, 2),
      correctionMin: round(corr, 2),
      tst: c.hm,
      tstDayOffset: c.dayOffset
    });
  }
  // 分钟级细扫（0–1439 分）求当日极值
  let pk = null, tr = null;
  for (let k = 0; k < 1440; k++) {
    const eot = sunAtJd(msToJd(beijingMs(y, m, d, 0, k, 0))).eotMin;
    if (!pk || eot > pk.v) pk = { k, v: eot };
    if (!tr || eot < tr.v) tr = { k, v: eot };
  }
  const mk = (p) => {
    const c = clockFromMinutes(p.k + p.v + lonTerm);
    return { at: hhmmFromMin(p.k), correctionMin: round(p.v + lonTerm, 3), eotMin: round(p.v, 3), tst: c.hm, tstDayOffset: c.dayOffset };
  };
  const peak = mk(pk), trough = mk(tr);
  return {
    longitudeDeg: lon,
    longitudeTermMin: round(lonTerm, 2),
    resolution: '整点 24 格；极值按 1 分钟细扫取值',
    rows,
    peak,
    trough,
    intradaySpanMin: round(peak.correctionMin - trough.correctionMin, 3),
    note: '均时差日内变化通常在 0.5 分钟内（均时差极大 / 极小日附近不足 0.01 分，此时峰谷数值近乎相同）；峰值 / 谷值时刻只表示该日 1 分钟网格上的极值位置；经度项全日常数'
  };
}

/* ------------------------------ 节气（lunar-javascript） ------------------------------ */

let LJS = null;
function loadLunar() {
  if (LJS) return LJS;
  try {
    LJS = require('lunar-javascript');
  } catch (e) {
    throw new Error('无法加载 lunar-javascript（请先在仓库根目录执行 npm ci）：' + (e && e.message ? e.message : e));
  }
  if (!LJS.Solar) throw new Error('lunar-javascript 版本缺少 Solar 接口');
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
      name, ms,
      at: `${v.getYear()}-${pad2(v.getMonth())}-${pad2(v.getDay())} ${pad2(v.getHour())}:${pad2(v.getMinute())}:${pad2(v.getSecond())}`,
      date: `${v.getYear()}-${pad2(v.getMonth())}-${pad2(v.getDay())}`,
      isJie: JIE_NAMES.has(name),
      lon: TERM_LON[name]
    });
  }
  out.sort((a, b) => a.ms - b.ms);
  return out;
}

/* ------------------------------ 节气反算（本脚本自身公式，不依赖节气表） ------------------------------ */

/**
 * 牛顿迭代求「太阳视黄经 = targetLon」的时刻（UT 儒略日）。
 * 初值只按「1 月 1 日 + 小寒偏后 + 平均节气间隔 15.2184 天」粗估，不使用节气表数值。
 * @returns {{jdUT:number, iters:number, residualDeg:number}}
 */
function solveTerm(year, idx) {
  const target = TERM_LON[TERM_NAMES[idx]];
  const jd0 = msToJd(beijingMs(year, 1, 1, 0, 0, 0));
  let jd = jd0 + 5.0 + 15.2184 * idx;
  let iters = 0;
  for (let k = 0; k < 30; k++) {
    iters = k + 1;
    const f = wrap180(sunAtJd(jd).lambda - target);
    if (Math.abs(f) < 1e-9) break;
    const rate = wrap180(sunAtJd(jd + 0.5).lambda - sunAtJd(jd - 0.5).lambda); // 度/日（中心差分）
    jd -= f / rate;
  }
  return { jdUT: jd, iters, residualDeg: wrap180(sunAtJd(jd).lambda - target) };
}

/* ------------------------------ 节气对照（--verify） ------------------------------ */

function verifyYear(year) {
  const table = jieQiOfYear(year);
  const byName = new Map(table.map((t) => [t.name, t]));
  const rows = [];
  let okCount = 0, maxAbsDiff = 0, maxDiffRow = null, maxAbsErr = 0, maxErrRow = null, sumDiff = 0, n = 0;
  for (let i = 0; i < TERM_NAMES.length; i++) {
    const name = TERM_NAMES[i];
    const target = TERM_LON[name];
    const t = byName.get(name);
    if (!t) {
      rows.push({ name, targetLonDeg: target, ok: false, missing: true, note: 'lunar-javascript 节气表中未找到该节气' });
      continue;
    }
    const s = solveTerm(year, i);
    const ourMs = Math.round(jdToMs(s.jdUT));
    const diffMin = (ourMs - t.ms) / 60000;
    const lamAtTable = sunAtJd(msToJd(t.ms)).lambda;
    const errAtTable = wrap180(lamAtTable - target);        // 节气表时刻处，本脚本黄经与 15° 整数倍之差
    const errAtOwn = wrap180(sunAtJd(s.jdUT).lambda - target); // 自算时刻处残差
    const ok = Math.abs(errAtTable) <= THRESHOLDS.verifyLonTolDeg && Math.abs(diffMin) <= THRESHOLDS.verifyTimeTolMin;
    if (ok) okCount++;
    sumDiff += diffMin; n++;
    if (Math.abs(diffMin) > maxAbsDiff) { maxAbsDiff = Math.abs(diffMin); maxDiffRow = { name, diffMin }; }
    if (Math.abs(errAtTable) > maxAbsErr) { maxAbsErr = Math.abs(errAtTable); maxErrRow = { name, errDeg: errAtTable }; }
    rows.push({
      name, isJie: t.isJie, targetLonDeg: target,
      tableAt: t.at, ownAt: msToBeijingStr(ourMs), ownMs: ourMs, tableMs: t.ms,
      diffMin: round(diffMin, 2),
      errAtTableDeg: round(errAtTable, 5),
      errAtOwnDeg: round(errAtOwn, 6),
      iterations: s.iters,
      ok
    });
  }
  // 自算时刻的单调性与间隔
  const solved = rows.filter((r) => !r.missing);
  let monotonic = true;
  const gaps = [];
  for (let i = 1; i < solved.length; i++) {
    if (solved[i].ownMs <= solved[i - 1].ownMs) monotonic = false;
    gaps.push((solved[i].ownMs - solved[i - 1].ownMs) / 86400000);
  }
  const gapMin = gaps.length ? Math.min(...gaps) : 0, gapMax = gaps.length ? Math.max(...gaps) : 0;
  const gapOk = gapMin >= THRESHOLDS.verifyGapDays[0] && gapMax <= THRESHOLDS.verifyGapDays[1];
  const ok = solved.length === 24 && okCount === 24 && monotonic && gapOk;

  return {
    schema: SCHEMA, tool: 'obs-solar', version: VERSION, mode: 'verify',
    year, deltaTSec: DELTA_T_SEC,
    thresholds: {
      lonTolDeg: THRESHOLDS.verifyLonTolDeg,
      timeTolMin: THRESHOLDS.verifyTimeTolMin,
      gapDays: THRESHOLDS.verifyGapDays.slice()
    },
    ok, pass: okCount, total: TERM_NAMES.length,
    maxAbsDiffMin: round(maxAbsDiff, 2), maxDiffAt: maxDiffRow ? maxDiffRow.name : null,
    meanDiffMin: n ? round(sumDiff / n, 2) : null,
    maxAbsErrDeg: round(maxAbsErr, 5), maxErrAt: maxErrRow ? maxErrRow.name : null,
    monotonic, gapMinDays: round(gapMin, 3), gapMaxDays: round(gapMax, 3), gapOk,
    method: {
      own: '本脚本 Meeus ch.25 低精度太阳视黄经 + 牛顿迭代（初值：1 月 1 日 + 5.0 天 + 15.2184×序号，不使用节气表）',
      table: 'lunar-javascript v1.8.3 JieQiTable（公开节气表，北京时间）',
      deltaT: `ΔT 固定 ${DELTA_T_SEC} 秒（2026–2028 年量级）`
    },
    rows,
    notes: [
      'diffMin = 自算时刻 − 节气表时刻（正数表示本脚本算得偏晚）',
      'errAtTableDeg = 节气表时刻处，本脚本太阳视黄经与 15° 整数倍之差（与司天 obs-daily --verify 同口径）',
      '本对照只说明本脚本低精度公式与公开节气表彼此一致的程度，不证明节气表与权威历书逐秒一致'
    ]
  };
}

/* ------------------------------ 文本输出 ------------------------------ */

function signed(v, n = 1) { const s = Number(v).toFixed(n); return (v > 0 ? '+' : '') + s; }

function formatInstant(d) {
  const L = [];
  const s = d.sun, t = d.trueSolarTime, sc = t.shichen, h = d.hourly, ev = d.dayEvents;
  L.push(`【司日 · 太阳 / 真太阳时观测】${d.date} ${d.time}（北京时间，${d.timezone}）`);
  L.push(`观测点：经度 ${d.input.longitudeDeg.toFixed(2)}°E｜纬度 ${d.input.latitudeDeg.toFixed(2)}°N（纬度只用于日出日落 / 高度角）`);
  L.push(`一、太阳（Meeus ch.25 低精度，approx；ΔT 取 ${DELTA_T_SEC} 秒）`);
  L.push(`    视黄经 ${s.apparentLongitudeDeg.toFixed(3)}°｜视赤纬 ${signed(s.declinationDeg, 3)}°｜视赤经 ${s.rightAscensionDeg.toFixed(3)}°`);
  L.push(`    日地距离 ${s.distanceAU.toFixed(5)} AU｜黄赤交角 ${s.obliquityDeg.toFixed(4)}°｜均时差 ${signed(s.equationOfTimeMin, 2)} 分（真太阳时 − 平太阳时）`);
  L.push(`二、真太阳时换算：北京 ${t.beijing} → 真太阳时 ${t.tst}${t.dayOffset !== 0 ? `（${t.dayOffset > 0 ? '次日' : '前一日'}，${t.tstDate}）` : ''}`);
  L.push(`    总校正 ${signed(t.correctionMin, 2)} 分 = 经度项 ${signed(t.longitudeTermMin, 2)} 分（(经度−120°)×4）+ 均时差 ${signed(t.equationOfTimeMin, 2)} 分 → ${t.direction}`);
  L.push(`    所在时辰：${sc.name}时（真太阳时 ${sc.range}）｜距本时辰起始 ${sc.minutesFromStart.toFixed(1)} 分｜距下一时辰边界 ${sc.minutesToNext.toFixed(1)} 分｜距两侧边界之较近者 ${sc.nearestBoundaryMin.toFixed(1)} 分`);
  L.push(`    时辰边界敏感区：±5 分钟内 ${sc.sensitive5Min ? '是' : '否'}｜±15 分钟内 ${sc.sensitive15Min ? '是' : '否'}｜太阳高度 ${signed(t.sunAltitudeDeg, 1)}°（近似）`);
  L.push(`    早子 / 晚子：${t.zi.isZi ? `${t.zi.type}（真太阳时 ${t.zi.type === '晚子' ? '23:00–23:59' : '00:00–00:59'}；晚子是否换日交主理人决策，本脚本不改）` : '非子时（不适用）'}`);
  L.push(`三、当日 24 小时真太阳时偏移（北京整点 → 真太阳时；经度项 ${signed(h.longitudeTermMin, 1)} 分）`);
  for (let i = 0; i < h.rows.length; i += 2) {
    const a = h.rows[i], b = h.rows[i + 1];
    const cell = (r) => `${r.at} 均时差 ${signed(r.eotMin, 2)} 总偏移 ${signed(r.correctionMin, 1)} → ${r.tst}`;
    L.push(`    ${cell(a)}${b ? '    ｜    ' + cell(b) : ''}`);
  }
  L.push(`    日内峰值 ${signed(h.peak.correctionMin, 2)} 分（北京 ${h.peak.at} 附近）｜谷值 ${signed(h.trough.correctionMin, 2)} 分（北京 ${h.trough.at} 附近）｜日内摆动 ${h.intradaySpanMin.toFixed(3)} 分`);
  L.push(`四、日出 / 日落 / 正午太阳高度（NOAA 近似，approx，约 ±1–2 分钟；纬度 ${ev.latitudeDeg}°）`);
  if (ev.polar) {
    L.push(`    ${ev.polar}｜太阳正午 ${ev.solarNoon}｜正午高度 ${signed(ev.solarNoonAltitudeDeg, 1)}°`);
  } else {
    L.push(`    日出 ${ev.sunrise}｜太阳正午 ${ev.solarNoon}（高度 ${signed(ev.solarNoonAltitudeDeg, 1)}°）｜日落 ${ev.sunset}｜昼长 ${ev.dayLengthHm}（${ev.dayLengthMin.toFixed(1)} 分钟）`);
  }
  L.push(`五、口径与边界`);
  L.push(`    进入排盘对表：节气交节时刻（定年界 / 月界 / 起运）；真太阳时与时辰边界（若主理人决定采用）`);
  L.push(`    只作注记：日出日落 / 正午高度 / 24 小时偏移表（approx）`);
  L.push(`    引擎现状：buildBazi 按输入的北京时间直接排盘，未做经度与均时差校正；晚子时（23:00 起）按次日日柱`);
  L.push(`    声明：本输出为天文计算 + 文化注记，不是实时观测，不做吉凶 / 涨跌类断言`);
  return L;
}

function formatVerify(v) {
  const L = [];
  L.push(`【司日 · 节气反算对照】${v.year} 年（本脚本公式 vs lunar-javascript 节气表；ΔT ${v.deltaTSec} 秒）`);
  L.push(`结果：${v.pass}/${v.total} ${v.ok ? '通过' : '未通过'}｜自算时刻与节气表偏差：极大 |Δ| = ${v.maxAbsDiffMin.toFixed(2)} 分（${v.maxDiffAt}），平均 ${signed(v.meanDiffMin, 2)} 分`);
  L.push(`      节气表时刻处黄经误差：极大 |dλ| = ${v.maxAbsErrDeg.toFixed(5)}°（${v.maxErrAt}）；阈值 dλ ≤ ${v.thresholds.lonTolDeg}°、|Δ| ≤ ${v.thresholds.timeTolMin} 分`);
  L.push(`      自算时刻单调递增：${v.monotonic ? '是' : '否'}｜相邻节气间隔 ${v.gapMinDays.toFixed(3)}–${v.gapMaxDays.toFixed(3)} 天（合理区间 ${v.thresholds.gapDays[0]}–${v.thresholds.gapDays[1]}）${v.gapOk ? '' : ' 异常'}`);
  L.push(` 节气   目标黄经  节气表时刻            自算时刻              偏差(分)  表时刻处dλ(°)  迭代`);
  for (const r of v.rows) {
    if (r.missing) { L.push(` ${r.name}  ${r.targetLonDeg}°  （缺）`); continue; }
    L.push(` ${r.name}  ${String(r.targetLonDeg).padStart(5)}°  ${r.tableAt}  ${r.ownAt}  ${signed(r.diffMin, 2).padStart(7)}  ${signed(r.errAtTableDeg, 4).padStart(9)}  ${r.iterations}${r.ok ? '' : '  ← 超阈值'}`);
  }
  L.push(`口径：${v.method.own}`);
  L.push(`基准：${v.method.table}；${v.method.deltaT}`);
  L.push(`说明：偏差来自低精度公式（截断项 / 章动只取主项 / 光行差近似）与 ΔT 取值；只说明两套算法彼此一致的程度，不证明节气表与权威历书逐秒一致。`);
  return L;
}

/* ------------------------------ CLI ------------------------------ */

class UsageError extends Error {}

const HELP = `用法：
  node tools/obs/solar.mjs [--date YYYY-MM-DD] [--time HH:MM] [--lon DEG] [--lat DEG] [--json]
  node tools/obs/solar.mjs --verify [--date YYYY-MM-DD] [--json]
  node tools/obs/solar.mjs --verify-year YYYY [--json]

选项：
  --date YYYY-MM-DD   观测日，默认北京时间今天（时区固定 UTC+08:00）
  --time HH:MM        钟表时刻（北京时间），默认 ${DEFAULT_TIME}
  --lon DEG           观测经度，东经为正，默认 ${DEFAULT_LON}（允许 ${LON_MIN}–${LON_MAX}）
  --lat DEG           观测纬度，北纬为正，默认 ${DEFAULT_LAT}（仅用于日出日落 / 高度角，允许 ${LAT_MIN}–${LAT_MAX}）
  --json              输出纯 JSON
  --verify            对照：本脚本公式反算当年 24 节气时刻 vs lunar-javascript 节气表（年份取 --date 的年份）
  --verify-year YYYY  指定年份做节气对照（隐含 --verify）
  -h, --help          显示本帮助

退出码：0 成功；1 参数非法 / 校验未通过 / 运行异常`;

function parseArgs(argv) {
  const o = { date: null, time: null, lon: null, lat: null, json: false, verify: false, verifyYear: null, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') { o.help = true; continue; }
    if (a === '--json') { o.json = true; continue; }
    if (a === '--verify') { o.verify = true; continue; }
    const m = /^--(date|time|lon|lat|verify-year)(?:=(.*))?$/.exec(a);
    if (!m) throw new UsageError(`未知参数：${a}`);
    const key = m[1];
    let val = m[2];
    if (val === undefined) {
      val = argv[i + 1];
      if (val === undefined || val.startsWith('--')) throw new UsageError(`参数 --${key} 缺少取值`);
      i++;
    }
    if (key === 'verify-year') o.verifyYear = val; else o[key] = val;
  }
  return o;
}

function validateOptions(o) {
  const res = {
    date: null, time: DEFAULT_TIME, lon: DEFAULT_LON, lat: DEFAULT_LAT,
    json: o.json, verify: o.verify || o.verifyYear !== null, verifyYear: null
  };
  if (o.date !== null) {
    if (!parseYmd(o.date)) throw new UsageError(`--date 非法：「${o.date}」；应为真实存在的 YYYY-MM-DD（1900–2100）`);
    res.date = o.date;
  } else {
    res.date = todayBeijing();
  }
  if (o.time !== null) {
    const hm = parseHm(o.time);
    if (!hm) throw new UsageError(`--time 非法：「${o.time}」；应为 HH:MM（00:00–23:59）`);
    res.time = hm.text;
  }
  if (o.lon !== null) {
    const v = Number(o.lon);
    if (!Number.isFinite(v) || v < LON_MIN || v > LON_MAX) throw new UsageError(`--lon 非法：「${o.lon}」；应为 ${LON_MIN}–${LON_MAX} 之间的东经度数`);
    res.lon = Math.round(v * 100) / 100;
  }
  if (o.lat !== null) {
    const v = Number(o.lat);
    if (!Number.isFinite(v) || v < LAT_MIN || v > LAT_MAX) throw new UsageError(`--lat 非法：「${o.lat}」；应为 ${LAT_MIN}–${LAT_MAX} 之间的纬度（北纬为正）`);
    res.lat = Math.round(v * 100) / 100;
  }
  if (o.verifyYear !== null) {
    if (!/^\d{4}$/.test(String(o.verifyYear))) throw new UsageError(`--verify-year 非法：「${o.verifyYear}」；应为 1900–2100 的年份`);
    const y = parseInt(o.verifyYear, 10);
    if (y < 1900 || y > 2100) throw new UsageError(`--verify-year 超出范围：${y}（允许 1900–2100）`);
    res.verifyYear = y;
  }
  return res;
}

function fail(msg, usage) {
  process.stderr.write(`[obs-solar] ${msg}\n`);
  if (usage) process.stderr.write('用 --help 查看用法。\n');
}

function main() {
  let raw;
  try { raw = parseArgs(process.argv.slice(2)); } catch (e) { fail(e.message, true); return 1; }
  if (raw.help) { process.stdout.write(HELP + '\n'); return 0; }
  let opts;
  try { opts = validateOptions(raw); } catch (e) { fail(e.message, true); return 1; }

  if (opts.verify) {
    const year = opts.verifyYear !== null ? opts.verifyYear : parseYmd(opts.date).y;
    const v = verifyYear(year);
    if (opts.json) process.stdout.write(JSON.stringify(v, null, 2) + '\n');
    else process.stdout.write(formatVerify(v).join('\n') + '\n');
    return v.ok ? 0 : 1;
  }

  const d = computeInstant({ date: opts.date, time: opts.time, lon: opts.lon, lat: opts.lat });
  if (opts.json) process.stdout.write(JSON.stringify(d, null, 2) + '\n');
  else process.stdout.write(formatInstant(d).join('\n') + '\n');
  return 0;
}

const IS_MAIN = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (IS_MAIN) {
  let code = 1;
  try {
    code = main();
  } catch (e) {
    if (e instanceof UsageError) { fail(e.message, true); code = 1; }
    else { fail('运行异常：' + (e && e.message ? e.message : e), false); code = 1; }
  }
  process.exitCode = code;
}

export {
  SCHEMA, VERSION, DELTA_T_SEC, DEFAULT_LON, DEFAULT_LAT, DEFAULT_TIME, SUN_ZENITH_DEG, THRESHOLDS,
  TERM_NAMES, TERM_LON, SHICHEN_NAMES,
  sunApparent, sunAtJd, shichenAt, clockFromMinutes, hhmmFromMin, solarNoonMin, dayEvents, hourlyTable,
  computeInstant, solveTerm, jieQiOfYear, verifyYear, formatInstant, formatVerify,
  parseYmd, parseHm, beijingMs, msToJd, jdTT, DAILY_MEAN_DEG
};

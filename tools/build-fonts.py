#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
命势 K-LINE · 本地字体构建脚本
=================================

用法（在项目根目录执行）:
    python tools/build-fonts.py              # 增量：源码字体命中系统临时目录缓存时直接复用
    python tools/build-fonts.py --refresh    # 强制重新下载 Noto Serif SC / Noto Sans SC / DM Mono 源字体
    python tools/build-fonts.py --check      # 只做校验（不下载、不重建），检查已有产物与当前文案覆盖情况
                                              # 产物过期（缺字但源字体其实有）会判为 [问题] 并退出码 1；
                                              # 仅「源字体本身不含」的字形才降级为 [提示]（浏览器逐字回退）

它做什么:
  1. 扫描当前项目里的全部文案（index.html、assets/js/*.js、assets/css/*.css，跳过 vendor 与 fonts.css 本身），
     收集所有非 ASCII 字符，再并入 ASCII 可见字符 (0x20-0x7E)、一份常用中文标点/符号安全集、
     一份高频汉字备用集（用于覆盖后续文案微调里可能出现的新字）。
  2. 源字体缓存在系统临时目录 <temp>/kl-fonts-cache/（不进入项目仓库，不占项目体积）:
       - NotoSerifSC-VF.ttf   ← google/fonts  ofl/notoserifsc/NotoSerifSC[wght].ttf   (SIL OFL 1.1)
       - NotoSansSC-VF.ttf    ← google/fonts  ofl/notosanssc/NotoSansSC[wght].ttf      (SIL OFL 1.1)
       - DMMono-{Light,Regular,Medium}.ttf ← google/fonts ofl/dmmono/                  (SIL OFL 1.1)
  3. 用 fontTools 对中文字体先按字符集做子集化，再用 varLib.instancer 把可变字体钉到目标字重
     (500/700/900 与 400/500/700)，输出静态 woff2 到 assets/fonts/。
     DM Mono 3 个字重直接子集化为 woff2（拉丁/数字/标点）。
  4. 幂等生成 assets/css/fonts.css（整文件覆盖，不会重复追加），并写出 assets/fonts/glyphs.txt。
  5. 自检: 每个 woff2 必须是 wOF2 魔数、非空；用 fontTools 重新加载每个中文字体，核对 cmap 是否覆盖
     全部“必需字符”（扫描所得 + 安全集）；fonts.css 中不允许出现 http(s) 外链，url() 指向的文件必须存在。

依赖:
    python -m pip install --user fonttools brotli

退出码: 0 成功（含“仅剩源字体本身不含的装饰符号”的提示）；1 硬错误（下载失败/构建失败/产物缺失/校验不通过）。
"""
from __future__ import annotations

import argparse
import glob
import io
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONTS_DIR = os.path.join(ROOT, "assets", "fonts")
CSS_DIR = os.path.join(ROOT, "assets", "css")
CSS_PATH = os.path.join(CSS_DIR, "fonts.css")
GLYPHS_PATH = os.path.join(FONTS_DIR, "glyphs.txt")
LICENSE_DIR = os.path.join(FONTS_DIR, "licenses")

CACHE_DIR = os.path.join(tempfile.gettempdir(), "kl-fonts-cache")

GH = "https://raw.githubusercontent.com/google/fonts/main/ofl"
SOURCES = {
    "NotoSerifSC-VF.ttf": (f"{GH}/notoserifsc/NotoSerifSC%5Bwght%5D.ttf", 5_000_000),
    "NotoSansSC-VF.ttf": (f"{GH}/notosanssc/NotoSansSC%5Bwght%5D.ttf", 5_000_000),
    "DMMono-Light.ttf": (f"{GH}/dmmono/DMMono-Light.ttf", 10_000),
    "DMMono-Regular.ttf": (f"{GH}/dmmono/DMMono-Regular.ttf", 10_000),
    "DMMono-Medium.ttf": (f"{GH}/dmmono/DMMono-Medium.ttf", 10_000),
}
LICENSES = {
    "OFL-NotoSerifSC.txt": f"{GH}/notoserifsc/OFL.txt",
    "OFL-NotoSansSC.txt": f"{GH}/notosanssc/OFL.txt",
    "OFL-DMMono.txt": f"{GH}/dmmono/OFL.txt",
}

# ---------------------------------------------------------------- 字符集定义

ASCII_PRINTABLE = "".join(chr(c) for c in range(0x20, 0x7F))

# 常用中文标点、全角符号与界面常见符号（安全集：模型/图表/按钮文案里可能新出现的符号）
SAFE_PUNCT = (
    "，。、；：？！“”‘’（）《》〈〉【】〔〕「」『』〖〗"
    "…—–·～〜﹏　"
    "％＋－×÷＝＜＞＆＠＃＊／＼｜＾＿｀￥＄"
    "°±≥≤≠≈∞√∝∠⊥∥△▽▲▼◇◆○●◎★☆✓"
    "→←↑↓↔↗↘↖↙⇒⇧⇩※§¶†‡•‰′″©®™№"
    "①②③④⑤⑥⑦⑧⑨⑩"
    "ΔδΘθΛλΠπΣσΦφΨψΩωαβγδεζηικμνξορστυχψω"
    "０１２３４５６７８９"
)

# 高频汉字备用集（≈500 字，含命理/行情/交互文案常见字），用于兜底后续文案改动；
# 实际写入子集时会与源字体 cmap 求交集，重复字自动去重。
SPARE_HANZI = (
    "的一是不了在人有我他这个们中来上大为和国地到以说时要就出会可也你对生能而子那得于着下自之年过发后作"
    "里用道行所然家种事成方多经么去法学如都同现当没动面起看定天分还进好小部其些主样理心她本前开但因只从"
    "想实日军者意无力它与长把机十民第公此已工使情明性知全三又关点正业外将两高间由问很最重并物手应战向头"
    "文体政美相见被利什二等产或新己制身果加西斯月话合回特代内信表化老给世位次度门任常先海通教儿原东声提"
    "立及比员解水名真论处走义各入几口认条平系气题活尔更别打女变四神总何电数安少报才结反受目太量再感建务"
    "做接必场件计管期市直德资山金指克许统区保至队形社便空决治展马科司五基眼书非则听白却界达光放强即像难"
    "且权思王象完设式色路记南品住告类求据程北边死张该交规万取拉格望觉术领共确传师观清今切院让识候带导争"
    "运笑飞风步改收根干造言联持组每济车亲极林服快办议往元英士证近失转夫令准布始怎呢存未远叫台单影具罗字"
    "爱击流备兵连调深商算质团集百需价花党华城石级整府离况亚请技际约示复病息究线似官火断精满支视消越器容"
    "照须九增研写称企八功吗包片史委乎查轻容易早曾除农找装广显吧阿李标谈吃图念六引历首医局突专费号尽另周"
    "较注语仅考落青随选列武红响虽推势参希古众构优缺虑触输赢赚赔仓买卖涨跌盘趋缩扩盈损险稳健康寿婚恋配偶"
    "财官印食伤劫禄刃煞冲刑害破旺衰墓绝胎养沐冠临帝贵桃花驿华盖将魁罡孤寡宿亡伏吟退杂纯化调燥湿寒暖焦战"
    "虚七杀肩偏主通透藏势令误重试加载成功保存删除取消确定否返步析处直简洁清晰优雅沉稳"
    "乾坤震巽坎离艮兑爻卦纳音"
    # 2027-01 文案改版（“差很多/差一些/差不多/好一些/好很多”“这步大运走到现在”“命盘给假设、经历给证据”
    # “一株先扎根再抽枝的植物”等）里出现过或擦肩而过的字，提前并入备用集，减少后续微调时的重构建：
    "差些乎好很多步运假设证据株扎根抽枝薪岗签职携押窄稳措履"
    # 运行时由 assets/vendor/lunar.js 动态返回、源码里不一定出现的字符：
    # 生肖(12)、农历月/日名(正冬腊闰初十廿卅)、二十四节气
    "鼠牛虎兔龙蛇马羊猴鸡狗猪正冬腊闰初廿卅"
    "立春雨水惊蛰春分清明谷雨立夏小满芒种夏至小暑大暑立秋处暑白露秋分寒露霜降立冬小雪大雪冬至小寒大寒"
)

# ---------------------------------------------------------------- 字体规格

CHINESE_FAMILIES = [
    # CSS family, 源文件, 轴, 输出字重列表
    ("Noto Serif SC", "NotoSerifSC-VF.ttf", [500, 700, 900]),
    ("Noto Sans SC", "NotoSansSC-VF.ttf", [400, 500, 700]),
]
MONO_FAMILY = ("DM Mono", [("DMMono-Light.ttf", 300), ("DMMono-Regular.ttf", 400), ("DMMono-Medium.ttf", 500)])

WEIGHT_SLUG = {300: "300", 400: "400", 500: "500", 700: "700", 900: "900"}
MAX_CN_BYTES = 350 * 1024  # 单个中文字重目标上限
FAMILY_SOURCE = {fam: src for fam, src, _ in CHINESE_FAMILIES}  # 校验时按家族定位缓存源字体


def log(msg: str) -> None:
    print(msg, flush=True)


# ---------------------------------------------------------------- 文案扫描

def scan_files() -> list[str]:
    files = ["index.html"]
    for pat in ("assets/js/*.js", "assets/css/*.css"):
        files += sorted(glob.glob(os.path.join(ROOT, pat)))
    out = []
    seen = set()
    for f in files:
        if not os.path.isabs(f):
            f = os.path.join(ROOT, f)
        f = os.path.normpath(f)
        low = f.replace("\\", "/").lower()
        if "/vendor/" in low or low.endswith("assets/css/fonts.css") or "/node_modules/" in low or "/tools/" in low:
            continue
        if f in seen:
            continue
        seen.add(f)
        out.append(f)
    return out


def collect_charset():
    """返回 (必需字符集, 备用字符集, 扫描到的文件列表)。"""
    files = scan_files()
    required = set(ASCII_PRINTABLE) | set(SAFE_PUNCT)
    scanned = set()
    present = []
    for f in files:
        if not os.path.exists(f):
            log(f"  [跳过] 尚未生成: {os.path.relpath(f, ROOT)}")
            continue
        with open(f, "r", encoding="utf-8", errors="replace") as fh:
            text = fh.read()
        present.append(f)
        for ch in text:
            o = ord(ch)
            if o > 0x7E and ch not in "\r\n\t":
                scanned.add(ch)
        log(f"  [扫描] {os.path.relpath(f, ROOT)}  {len(text):,} 字符")
    required |= scanned
    spare = set(SPARE_HANZI) - required
    return required, spare, scanned, present


# ---------------------------------------------------------------- 下载与缓存

def http_get(url: str, timeout: int = 60) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "kl-fonts-builder/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def ensure_source(name: str, refresh: bool = False) -> str:
    url, min_size = SOURCES[name]
    path = os.path.join(CACHE_DIR, name)
    if not refresh and os.path.exists(path) and os.path.getsize(path) >= min_size:
        return path
    os.makedirs(CACHE_DIR, exist_ok=True)
    tmp = path + ".part"
    last_err = None
    for attempt, delay in enumerate((0, 2, 6)):
        if delay:
            time.sleep(delay)
        try:
            log(f"  [下载] {name} ({attempt + 1}/3) …")
            req = urllib.request.Request(url, headers={"User-Agent": "kl-fonts-builder/1.0"})
            with urllib.request.urlopen(req, timeout=180) as resp, open(tmp, "wb") as fh:
                shutil.copyfileobj(resp, fh, length=1 << 20)
            if os.path.getsize(tmp) < min_size:
                raise IOError(f"下载不完整: {os.path.getsize(tmp)} bytes < {min_size}")
            os.replace(tmp, path)
            log(f"          → {os.path.getsize(path):,} bytes (缓存于 {CACHE_DIR})")
            return path
        except Exception as exc:  # noqa: BLE001
            last_err = exc
            try:
                if os.path.exists(tmp):
                    os.remove(tmp)
            except OSError:
                pass
    # urllib 失败时再尝试系统 curl（可复用系统代理配置）
    curl = shutil.which("curl")
    if curl:
        log(f"  [重试] urllib 失败（{last_err}），改用 curl 下载 {name} …")
        r = subprocess.run([curl, "-sS", "-L", "--retry", "3", "-m", "300", "-o", tmp, url])
        if r.returncode == 0 and os.path.exists(tmp) and os.path.getsize(tmp) >= min_size:
            os.replace(tmp, path)
            return path
    raise RuntimeError(
        f"无法获取源字体 {name}（{url}）：{last_err}。请检查网络后重试；"
        f"也可手动把文件放到 {CACHE_DIR}\\{name}。"
    )


def fetch_licenses() -> None:
    os.makedirs(LICENSE_DIR, exist_ok=True)
    for name, url in LICENSES.items():
        dst = os.path.join(LICENSE_DIR, name)
        if os.path.exists(dst) and os.path.getsize(dst) > 500:
            continue
        try:
            data = http_get(url, timeout=30)
            with open(dst, "wb") as fh:
                fh.write(data)
        except Exception as exc:  # noqa: BLE001
            log(f"  [警告] 未能下载 {name}: {exc}（不影响字体构建）")


# ---------------------------------------------------------------- 子集化与输出

def _subset_options(flavor: str, keep_variations: bool = False):
    from fontTools import subset

    opts = subset.Options()
    opts.flavor = flavor
    opts.with_zopfli = False
    opts.hinting = False          # 屏幕渲染由浏览器完成，去掉 hinting 显著减小体积
    opts.desubroutinize = False
    opts.name_IDs = ["*"]
    opts.name_languages = ["*"]
    opts.name_legacy = True
    opts.notdef_outline = True
    opts.recommended_glyphs = True
    opts.layout_features = ["kern", "liga", "locl", "ccmp", "mark", "mkmk", "vert", "vrt2"]
    opts.drop_tables += ["DSIG", "BASE", "VORG", "vhea", "vmtx", "meta"]
    if not keep_variations:
        opts.drop_tables += ["STAT", "MVAR", "HVAR", "VVAR", "avar", "fvar", "gvar", "cvar"]
    opts.glyph_names = False
    return opts


def _strip_and_normalize(font, weight: int, family: str):
    """实例化为静态字体后的收尾：更新字重、名称表，去掉无用表。"""
    for tag in ("STAT", "MVAR", "HVAR", "VVAR", "avar", "fvar", "gvar", "cvar", "VORG"):
        if tag in font:
            del font[tag]
    os2 = font["OS/2"]
    os2.usWeightClass = weight
    # 重新命名，避免与系统已安装字体混淆（@font-face 只认描述符，名称仅影响开发者工具里的显示）
    sub = {300: "Light", 400: "Regular", 500: "Medium", 700: "Bold", 900: "Black"}.get(weight, str(weight))
    ps_sub = sub.replace(" ", "")
    name = font["name"]
    for rec in list(name.names):
        if rec.nameID in (16, 21, 25):
            name.removeNames(nameID=rec.nameID)
    for rec in list(name.names):
        if rec.nameID in (1, 4, 6, 2, 17, 20):
            try:
                s = rec.toUnicode()
            except Exception:  # noqa: BLE001
                continue
            if rec.nameID == 1:
                s = f"{family} {sub}"
            elif rec.nameID == 2:
                s = "Regular" if sub in ("Regular", "Bold") else sub
            elif rec.nameID == 4:
                s = f"{family} {sub}"
            elif rec.nameID == 6:
                s = f"{family.replace(' ', '')}-{ps_sub}"
            elif rec.nameID == 17:
                s = sub
            name.setName(s, rec.nameID, rec.platformID, rec.platEncID, rec.langID)
    return font


def build_chinese_family(family: str, src_name: str, weights: list[int], required: set[str], spare: set[str]) -> list[dict]:
    from fontTools.ttLib import TTFont
    from fontTools import subset
    from fontTools.varLib import instancer

    src = ensure_source(src_name)
    log(f"\n[{family}] 源字体: {src} ({os.path.getsize(src) / 1048576:.1f} MB)")
    t0 = time.time()
    vf = TTFont(src, lazy=False)
    cmap_all = set(vf.getBestCmap().keys())
    unicode_required = sorted(ord(c) for c in required)
    unicode_spare = sorted(ord(c) for c in spare if ord(c) in cmap_all)
    unicode_all = sorted(set(unicode_required) | set(unicode_spare))
    dropped_spare = sorted(c for c in spare if ord(c) not in cmap_all)
    missing_in_required = sorted(c for c in required if ord(c) not in cmap_all)

    opts = _subset_options("woff2", keep_variations=True)  # 可变表在子集化阶段保留，实例化后再移除
    subsetter = subset.Subsetter(options=opts)
    subsetter.populate(unicodes=unicode_all)
    subsetter.subset(vf)
    log(f"  子集化完成: 请求 {len(unicode_all)} 码点（必需 {len(unicode_required)} + 备用 {len(unicode_spare)}），"
        f"保留 {vf['maxp'].numGlyphs} 字形，用时 {time.time() - t0:.1f}s")

    results = []
    for w in weights:
        fname = f"{src_name.split('-')[0].lower().replace('notoserifsc', 'noto-serif-sc').replace('notosanssc', 'noto-sans-sc')}-{WEIGHT_SLUG[w]}.woff2"
        out_path = os.path.join(FONTS_DIR, fname)
        inst = instancer.instantiateVariableFont(vf, {"wght": w}, inplace=False, updateFontNames=False)
        inst = _strip_and_normalize(inst, w, family)
        inst.flavor = "woff2"
        inst.recalcTimestamp = False  # 固定 head.modified：相同输入 → 字节级一致的产物
        buf = io.BytesIO()
        inst.save(buf)
        data = buf.getvalue()
        with open(out_path, "wb") as fh:
            fh.write(data)
        inst.close()
        log(f"  → {fname}: {len(data) / 1024:.1f} KB (wght={w}, fvar={'fvar' in inst and 'kept' or 'removed'})")
        results.append({"family": family, "weight": w, "file": fname, "kind": "cn",
                        "required": set(required), "spare": {c for c in spare if ord(c) in cmap_all}})
    vf.close()
    extra = {
        "family": family,
        "missing_required": missing_in_required,
        "dropped_spare": dropped_spare,
        "spare_used": len(unicode_spare),
        "required_total": len(required),
    }
    return results, extra


def build_mono_family(required: set[str]) -> list[dict]:
    from fontTools.ttLib import TTFont
    from fontTools import subset

    family, specs = MONO_FAMILY
    results = []
    log(f"\n[{family}]")
    for src_name, w in specs:
        src = ensure_source(src_name)
        font = TTFont(src, lazy=False)
        cmap = set(font.getBestCmap().keys())
        # DM Mono 只承担拉丁/数字/标点：ASCII 全部 + 必需集中字体本身拥有的符号（→ ↑ … — 等）
        want = [ord(c) for c in ASCII_PRINTABLE] + sorted(ord(c) for c in required if ord(c) > 0x7E and ord(c) in cmap)
        want = sorted(set(want))
        opts = _subset_options("woff2")
        opts.layout_features = ["kern", "liga", "ccmp", "mark", "mkmk"]
        subsetter = subset.Subsetter(options=opts)
        subsetter.populate(unicodes=want)
        subsetter.subset(font)
        os2 = font["OS/2"]
        os2.usWeightClass = w
        fname = f"dm-mono-{WEIGHT_SLUG[w]}.woff2"
        out_path = os.path.join(FONTS_DIR, fname)
        font.flavor = "woff2"
        font.recalcTimestamp = False
        buf = io.BytesIO()
        font.save(buf)
        data = buf.getvalue()
        with open(out_path, "wb") as fh:
            fh.write(data)
        glyphs = font["maxp"].numGlyphs
        font.close()
        log(f"  → {fname}: {len(data) / 1024:.1f} KB (wght={w}, {glyphs} 字形)")
        results.append({"family": family, "weight": w, "file": fname, "kind": "mono"})
    return results


# ---------------------------------------------------------------- CSS 生成

def write_css(entries: list[dict]) -> None:
    lines = [
        "/* ==========================================================================",
        "   命势 K-LINE · 本地字体（由 tools/build-fonts.py 自动生成，请勿手改）",
        "   重跑: python tools/build-fonts.py",
        "   所有字体文件均位于 assets/fonts/，运行时零外部请求。",
        "   字体许可: SIL Open Font License 1.1（见 assets/fonts/licenses/）",
        "     · Noto Serif SC / Noto Sans SC  © The Noto Project Authors",
        "     · DM Mono                      © The DM Mono Project Authors",
        "   ========================================================================== */",
        "",
    ]
    order = [("Noto Serif SC", 500), ("Noto Serif SC", 700), ("Noto Serif SC", 900),
             ("Noto Sans SC", 400), ("Noto Sans SC", 500), ("Noto Sans SC", 700),
             ("DM Mono", 300), ("DM Mono", 400), ("DM Mono", 500)]
    by_key = {(e["family"], e["weight"]): e for e in entries}
    for fam, w in order:
        e = by_key.get((fam, w))
        if not e:
            continue
        lines += [
            "/* %s %d */" % (fam, w),
            "@font-face {",
            f'  font-family: "{fam}";',
            "  font-style: normal;",
            f"  font-weight: {w};",
            "  font-display: swap;",
            f'  src: url("../fonts/{e["file"]}") format("woff2");',
            "}",
            "",
        ]
    # 清理未被引用的旧产物（只删除 assets/fonts 下本脚本命名规则内的 .woff2）
    keep = {e["file"] for e in entries}
    for f in os.listdir(FONTS_DIR):
        if f.endswith(".woff2") and f not in keep and re.match(r"^(noto-(serif|sans)-sc|dm-mono)-\d{3}\.woff2$", f):
            try:
                os.remove(os.path.join(FONTS_DIR, f))
                log(f"  [清理] 移除过期产物 {f}")
            except OSError:
                pass
    with open(CSS_PATH, "w", encoding="utf-8", newline="\n") as fh:
        fh.write("\n".join(lines))


def write_glyphs(required: set[str], spare_used: set[str], scanned: set[str]) -> None:
    req = "".join(sorted(required))
    lines = [
        "# 命势 K-LINE 字体子集字符清单（由 tools/build-fonts.py 生成）",
        f"# 必需字符: {len(required)} 个（ASCII 可见字符 + 常用标点符号 + 当前文案扫描所得 {len(scanned)} 个非 ASCII 字符）",
        f"# 备用高频汉字（已并入子集）: {len(spare_used)} 个",
        "# ---- 必需字符（单行连写）----",
        req,
        "# ---- 备用高频汉字 ----",
        "".join(sorted(spare_used)),
        "",
    ]
    with open(GLYPHS_PATH, "w", encoding="utf-8", newline="\n") as fh:
        fh.write("\n".join(lines))


# ---------------------------------------------------------------- 校验

_SRC_CMAP_CACHE: dict[str, set[int] | None] = {}


def load_source_cmap(src_name: str) -> set[int] | None:
    """读取缓存源字体的 cmap；用于区分「产物过期」与「源字体本身不含该字形」。"""
    if src_name in _SRC_CMAP_CACHE:
        return _SRC_CMAP_CACHE[src_name]
    result = None
    path = os.path.join(CACHE_DIR, src_name)
    if os.path.exists(path):
        try:
            from fontTools.ttLib import TTFont

            f = TTFont(path, lazy=True)
            result = set(f.getBestCmap().keys())
            f.close()
        except Exception:  # noqa: BLE001
            result = None
    _SRC_CMAP_CACHE[src_name] = result
    return result


def check_glyphs_manifest(required: set[str]) -> list[str]:
    """核对 glyphs.txt 是否与当前文案一致（防止清单停留在旧版本）。"""
    if not os.path.exists(GLYPHS_PATH):
        return ["缺少 assets/fonts/glyphs.txt"]
    lines = open(GLYPHS_PATH, encoding="utf-8").read().splitlines()
    body = None
    for i, line in enumerate(lines):
        if line.startswith("# ---- 必需字符"):
            body = lines[i + 1] if i + 1 < len(lines) else ""
            break
    if body is None:
        return ["glyphs.txt 缺少「必需字符」段"]
    listed = set(body)
    extra = sorted(listed - required)
    lost = sorted(required - listed)
    if extra or lost:
        return [f"glyphs.txt 与当前文案不一致（多 {len(extra)} / 少 {len(lost)} 个字符），产物已过期，"
                f"请重跑 python tools/build-fonts.py"]
    return []


def verify(entries: list[dict], required: set[str]):
    from fontTools.ttLib import TTFont

    problems: list[str] = []
    notes: list[str] = []
    log("\n=== 校验 ===")
    total = 0
    for e in entries:
        path = os.path.join(FONTS_DIR, e["file"])
        if not os.path.exists(path):
            problems.append(f"缺少文件 {e['file']}")
            continue
        size = os.path.getsize(path)
        total += size
        with open(path, "rb") as fh:
            magic = fh.read(4)
        if magic != b"wOF2":
            problems.append(f"{e['file']} 魔数不是 wOF2: {magic!r}")
        font = TTFont(path)
        if font.flavor != "woff2":
            problems.append(f"{e['file']} flavor != woff2")
        cmap = set(font.getBestCmap().keys())
        fvar = "fvar" in font
        if e["kind"] == "cn":
            miss = sorted(c for c in e["required"] if ord(c) not in cmap)
            src_name = FAMILY_SOURCE.get(e["family"], "")
            src_cmap = load_source_cmap(src_name)
            if src_cmap is None:
                # 源字体缓存不在本机时无法区分「产物过期」与「源字体不含」，只能按可能缺字提示
                stale, unsupported = [], miss
                caveat = "（本机无源字体缓存，未核对源字体 cmap）"
            else:
                stale = [c for c in miss if ord(c) in src_cmap]
                unsupported = [c for c in miss if ord(c) not in src_cmap]
                caveat = ""
            ns = font["name"].getDebugName(4)
            flag = ""
            if size > MAX_CN_BYTES:
                flag = "  ⚠ 超出 350KB 目标"
            log(f"  {e['file']:<24} {size / 1024:7.1f} KB  glyphs={font['maxp'].numGlyphs:<5} "
                f"wght={font['OS/2'].usWeightClass}  fvar={'yes' if fvar else 'no'}  name='{ns}'  "
                f"cmap={len(cmap)}  缺失={len(miss)}{flag}")
            if fvar:
                problems.append(f"{e['file']} 仍含 fvar（应为静态字重）")
            if font["OS/2"].usWeightClass != e["weight"]:
                problems.append(f"{e['file']} usWeightClass={font['OS/2'].usWeightClass} != {e['weight']}")
            if stale:
                problems.append(
                    f"{e['family']} {e['weight']}: 产物缺少 {len(stale)} 个字符（源字体其实包含 → 产物已过期，"
                    f"请重跑 python tools/build-fonts.py）→ {''.join(stale)}")
            if unsupported:
                notes.append(f"{e['family']} {e['weight']}: 源字体本身不含 {len(unsupported)} 个字符{caveat}（浏览器逐字回退）→ {''.join(unsupported)}")
        else:
            log(f"  {e['file']:<24} {size / 1024:7.1f} KB  glyphs={font['maxp'].numGlyphs:<5} "
                f"wght={font['OS/2'].usWeightClass}  cmap={len(cmap)}")
        font.close()

    # CSS 校验
    if not os.path.exists(CSS_PATH):
        problems.append("缺少 assets/css/fonts.css")
    else:
        css = open(CSS_PATH, encoding="utf-8").read()
        if re.search(r"https?://|//fonts\.(googleapis|gstatic)\.com", css):
            problems.append("fonts.css 中出现外部链接")
        urls = re.findall(r'url\(["\']?([^"\')]+)["\']?\)', css)
        faces = css.count("@font-face")
        for u in urls:
            if u.startswith("data:"):
                continue
            target = os.path.normpath(os.path.join(CSS_DIR, u))
            if not os.path.exists(target):
                problems.append(f"fonts.css 引用的文件不存在: {u} → {target}")
        log(f"  fonts.css: {faces} 个 @font-face, {len(urls)} 个本地 url(), 外链 0")
        if faces != len(entries):
            problems.append(f"fonts.css @font-face 数 {faces} != 产物数 {len(entries)}")
    # glyphs.txt 清单校验（与当前文案是否一致）
    for m in check_glyphs_manifest(required):
        problems.append(m)
    log(f"  产物合计: {len(entries)} 个文件, {total / 1024:.1f} KB")
    return problems, notes


# ---------------------------------------------------------------- 主流程

def main() -> int:
    ap = argparse.ArgumentParser(description="构建命势 K-LINE 本地字体子集")
    ap.add_argument("--refresh", action="store_true", help="强制重新下载源字体")
    ap.add_argument("--check", action="store_true", help="只校验现有产物，不重建")
    args = ap.parse_args()

    try:
        import fontTools  # noqa: F401
        import brotli  # noqa: F401
    except ImportError as exc:
        print(f"[错误] 缺少依赖 {exc.name}。请先执行: python -m pip install --user fonttools brotli", file=sys.stderr)
        return 1

    log("== 命势 K-LINE 字体构建 ==")
    log(f"项目根: {ROOT}")
    log("\n[1/4] 扫描文案字符集")
    required, spare, scanned, present = collect_charset()
    log(f"  当前文案: {len(present)} 个文件；扫描得非 ASCII 字符 {len(scanned)} 个；"
        f"必需字符合计 {len(required)} 个；备用高频字候选 {len(spare)} 个")

    if not args.check:
        os.makedirs(FONTS_DIR, exist_ok=True)
        os.makedirs(CSS_DIR, exist_ok=True)
        os.makedirs(CACHE_DIR, exist_ok=True)
        log("\n[2/4] 准备源字体")
        for name in SOURCES:
            ensure_source(name, refresh=args.refresh)
        fetch_licenses()

        log("\n[3/4] 子集化并生成 woff2")
        entries: list[dict] = []
        extras = []
        for family, src_name, weights in CHINESE_FAMILIES:
            res, extra = build_chinese_family(family, src_name, weights, required, spare)
            entries += res
            extras.append(extra)
        entries += build_mono_family(required)

        # 备用字实际被哪些字体接受（用于 glyphs.txt）
        spare_union = set()
        for e in entries:
            if e["kind"] == "cn":
                spare_union |= e.get("spare", set())
        log("\n[4/4] 写出 fonts.css / glyphs.txt")
        write_css(entries)
        write_glyphs(required, spare_union, scanned)
        log(f"  → {os.path.relpath(CSS_PATH, ROOT)}")
        log(f"  → {os.path.relpath(GLYPHS_PATH, ROOT)}")
    else:
        entries = []
        for family, src_name, weights in CHINESE_FAMILIES:
            prefix = "noto-serif-sc" if "Serif" in src_name else "noto-sans-sc"
            for w in weights:
                entries.append({"family": family, "weight": w, "kind": "cn",
                                "file": f"{prefix}-{w}.woff2", "required": required})
        for _, w in MONO_FAMILY[1]:
            entries.append({"family": MONO_FAMILY[0], "weight": w, "kind": "mono", "file": f"dm-mono-{w}.woff2"})

    problems, notes = verify(entries, required)
    for m in problems:
        log("  [问题] " + m)
    for m in notes:
        log("  [提示] " + m)
    if problems:
        log("\n[失败] 校验未通过，请查看上方 [问题]。")
        return 1
    if notes:
        log("\n[完成] 产物已生成并通过校验；仅有个别源字体本身不含的装饰符号（浏览器会逐字回退到系统字体）。")
        return 0
    log("\n[完成] 全部通过：woff2 魔数/字重/cmap 覆盖/fonts.css 本地引用均正常。")
    return 0


if __name__ == "__main__":
    sys.exit(main())

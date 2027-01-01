# 命势 K-LINE · 人生 K 线

把一生的起伏画成一张 K 线：八字排盘定底稿，八十年大运与流年走势呈现节奏；在换大运与关键流年写下真实经历，实时校准之后的斜率与结论。也可把古人的一生做成竖屏短片（`assets/data/figures.js` + `video-*.js`）。免费、无需注册，数据只存本机浏览器；仅供文化娱乐与自我反思，不构成任何决策建议。

## 在线访问

- **主入口（对外只发这一个）**：<https://itqu.github.io/mingshi-kline/> —— GitHub Pages 项目站，`pages.yml` 在 push `main` 时自动部署。中国大陆可直连，但走境外节点，首次打开约 2–4 秒、偶有波动。
- 海外镜像：`https://mingshi-kline.mingshikline.workers.dev/`（Cloudflare Worker，`wrangler deploy` 更新）。**大陆 DNS 被污染、直连打不开，不要对外发布**；canonical 已指向主入口。

## 快速开始

```bash
npm ci                      # 安装依赖（Node ≥ 18）
npm start                   # 本地预览 http://localhost:5173
node tools/qa.mjs           # 回归（66+ 项，Playwright + axe）
node tools/pack-dist.mjs    # 生成可部署的 dist/（只含白名单文件）
```

上线前需替换占位符（`__SITE_URL__` / `__OPERATOR__` / `__CONTACT_EMAIL__`）：`node tools/set-site-url.mjs <域名>` + 见 `docs/LEGAL.md` §1。部署与托管：`docs/DEPLOY-FREE.md`、`docs/HOSTING-FREE.md`。

## 目录

| 路径 | 内容 |
|---|---|
| `index.html`、`privacy.html`、`terms.html`、`licenses.html` | 站点页面（纯静态，无后端） |
| `assets/js/engine.js` `chart.js` `app.js` | 排盘口径、K 线绘制、交互与校准 |
| `assets/js/video-*.js`、`assets/data/figures.js`、`assets/css/video.css` | 人生短片：脚本、画面、配乐、导出、解锁码、分享 |
| `tools/` | 回归、打包、字体子集、授权码（`gen-license.mjs`）、账本（`treasury.mjs`）、无头值班（`agent-runner.mjs`）、天象观测（`obs-daily.mjs`）、灯塔导出（`beacon-export.mjs`） |
| `ops-worker/` | 可选 Cloudflare Worker：`/health` `/status` `/issue`（发码私钥只存 Worker Secret） |
| `.github/workflows/` | `pages.yml` 部署；`beacon.yml` 每日灯塔值班；`deploy-pages.yml` 备选部署（与 pages.yml 二选一启用） |
| `docs/` | 运行手册与决策记录：`OPS-TEAM.md`（六人运营组）、`PAY.md`、`PRICING.md`、`TREASURY.md`、`REVENUE-SHARE.md`（用户 1%）、`OBSERVER.md`（司天）、`ETERNITY.md`、`RUNWAY.md`、`RESTORE.md` |

## 许可与合规

代码与文案为专有许可（见 `LICENSE`，保留所有权利）；第三方组件见 `THIRD-PARTY-NOTICES.md` 与 `licenses.html`。发布前请运行 `node tools/copyright-check.mjs`（29 项）与 `python tools/build-fonts.py --check`。本站不提供证券投资咨询、不做收益承诺；「人生短片」为虚拟商品，条款见 `terms.html` 第 11 节。

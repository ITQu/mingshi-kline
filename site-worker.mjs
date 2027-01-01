// 主站 Worker：dist/ 静态资源 + 极薄的路径回退层（不生成任何动态内容）
// 作用：wrangler.toml 里 [assets] html_handling = "none" 后，Cloudflare 不再自动把
//   "/" 映射到 index.html，也不会把 /privacy.html 重定向到 /privacy。
// 这里只做两件事，保证站内链接、sitemap、canonical 写的 URL 全部直接 200：
//   1) "/"            -> 内部取 /index.html
//   2) "/privacy" 等  -> 内部尝试 /privacy.html（有就返回，没有就 404）
// 其余请求原样交给静态资源绑定 env.ASSETS。安全响应头来自 dist/_headers，由资源层附加。
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    const fetchAsset = (p) => {
      const target = new URL(url);
      target.pathname = p;
      return env.ASSETS.fetch(new Request(target.toString(), request));
    };

    if (path === '/') return fetchAsset('/index.html');

    // 无扩展名（且不以 / 结尾）→ 尝试同名 .html
    if (!/\.[a-zA-Z0-9]+$/.test(path) && !path.endsWith('/')) {
      const res = await fetchAsset(path + '.html');
      if (res.status !== 404) return res;
    }

    return env.ASSETS.fetch(request);
  },
};

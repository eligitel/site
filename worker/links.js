// ページがない住所に来たとき：短縮URLなら飛び先へ送り、そうでなければ 404 のページを出す
// 短縮URLの登録と回数は記事管理（eligitel-cms）が持つ。そこが止まっていても、サイトのページはふつうに出る
export async function missing(req, env, site) {
  const u = new URL(req.url), h = (k) => req.headers.get(k) || '';
  if (env.LINKS && (req.method === 'GET' || req.method === 'HEAD')) {
    try {
      const to = await env.LINKS.go(site, u.pathname, { ref: h('referer').slice(0, 500), ua: h('user-agent').slice(0, 300), count: req.method === 'GET' && !/prefetch|preview/i.test(h('purpose') + h('sec-purpose')) });
      if (to) return new Response(null, { status: 302, headers: { location: to, 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
    } catch (e) { console.error(e.message); }
  }
  const p = await env.ASSETS.fetch(new Request(new URL(/^\/en(\/|$)/.test(u.pathname) ? '/en/404' : '/404', u), { method: req.method === 'HEAD' ? 'HEAD' : 'GET' }));
  return new Response(p.body, { status: 404, headers: p.headers });
}

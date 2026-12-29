// 短縮URL。各サイトの「ページがない住所」だけがここに来る。登録があれば飛び先を返し、数を数える
// 使う人のIPアドレスやブラウザの情報は残さない。残すのは、日ごとの回数と、どのサイトから来たか（名前だけ）
import { SITES, isSite, mayUse, sitesFor } from '../public/shared/sites.js';
import { linkKey, linkName, linkBad } from '../public/shared/links.js';
import { Oops, random, jst } from './util.js';

const TABLES = [
  "CREATE TABLE IF NOT EXISTS links (id TEXT PRIMARY KEY, site TEXT NOT NULL, name TEXT NOT NULL, key TEXT NOT NULL, url TEXT NOT NULL, memo TEXT NOT NULL DEFAULT '', until TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1, rev INTEGER NOT NULL DEFAULT 1, by_name TEXT NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL, UNIQUE (site, key))",
  'CREATE TABLE IF NOT EXISTS link_hits (link TEXT NOT NULL, day TEXT NOT NULL, src TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (link, day, src)) WITHOUT ROWID',
];
let made = false;
export async function growLinks(env) { if (made) return; await env.DB.batch(TABLES.map((q) => env.DB.prepare(q))); made = true; }

/* ---------- 転送。各サイトの worker から呼ばれる ---------- */
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|embed|scan|monitor|lighthouse|headless|curl|wget|python|java\/|go-http|okhttp|axios|node|undici|libwww|httpclient|ia_archiver|mediapartners|hatena|google-|bingpreview|line-poker|skypeuri|whatsapp|telegram/i;
const DIRECT = 'メール、QR、直接など', OTHER = 'そのほか';
export function source(ref, site) { // どこから来たか。ページの住所は残さず、サイトの名前だけにする
  let h = ''; try { h = new URL(ref).hostname.replace(/^www\./, '').toLowerCase(); } catch { return DIRECT; }
  if (!h || h.length > 80) return OTHER; return h === new URL(SITES[site].url).hostname ? '同じサイトの中' : h;
}
export async function go(env, site, path, { ref = '', ua = '', count = true } = {}) {
  if (!isSite(site)) return null; const key = linkKey(path); if (!key || key.length > 300) return null;
  const now = Date.now(), l = await env.DB.prepare('SELECT id, url, until FROM links WHERE site = ? AND key = ? AND active = 1').bind(site, key).first();
  if (!l || (l.until && l.until < jst(now))) return null;
  const hit = count && ua && !BOT.test(ua) ? env.DB.prepare(`INSERT INTO link_hits (link, day, src, n) SELECT ?1, ?2, CASE WHEN EXISTS (SELECT 1 FROM link_hits WHERE link = ?1 AND day = ?2 AND src = ?3) OR (SELECT COUNT(*) FROM link_hits WHERE link = ?1 AND day = ?2) < 40 THEN ?3 ELSE '${OTHER}' END, 1 WHERE true ON CONFLICT (link, day, src) DO UPDATE SET n = n + 1`).bind(l.id, jst(now), source(ref, site)) : null;
  return { to: l.url.startsWith('/') ? SITES[site].url + encodeURI(decodeURI(l.url)) : l.url, hit };
}

/* ---------- 登録と変更 ---------- */
const note = (env, u, id, act, text = '') => env.DB.prepare('INSERT INTO log (article, at, email, name, act, note) VALUES (?, ?, ?, ?, ?, ?)').bind(`link:${id}`, Date.now(), u.email, u.name, act, text);
const get = async (env, u, id) => { const l = await env.DB.prepare('SELECT * FROM links WHERE id = ?').bind(id).first(); if (!l || !mayUse(u, l.site)) throw new Oops(404, 'この短縮URLは見つかりません'); return l; };
const clean = (o) => { const x = { url: String(o.url ?? '').trim(), memo: String(o.memo ?? '').trim(), until: String(o.until ?? '').trim() }, bad = linkBad.url(x.url) || linkBad.memo(x.memo) || linkBad.until(x.until); if (bad) throw new Oops(422, bad); return x; };
// 自分に戻ってくる転送は作らせない
async function loops(env, site, key, url) {
  for (let i = 0, at = url; i < 8; i++) {
    let s = site, p = at; if (!at.startsWith('/')) { const u = new URL(at), h = u.hostname.replace(/^www\./, ''); s = Object.keys(SITES).find((k) => new URL(SITES[k].url).hostname === h); if (!s) return false; p = u.pathname; }
    const k = linkKey(p); if (s === site && k === key) return true;
    const n = await env.DB.prepare('SELECT url, site FROM links WHERE site = ? AND key = ?').bind(s, k).first(); if (!n) return false; if (n.url.startsWith('/')) at = SITES[n.site].url + n.url; else at = n.url;
  }
  return true;
}
// いまサイトにあるページや、もともとの転送と同じ名前は断る（登録しても、ページのほうが先に出てしまうため）
async function taken(env, site, name) {
  const at = site === 'eligitel' ? env.SITE_ORIGIN : SITES[site].url;
  for (const n of new Set([name, linkKey(name)])) {
    let r; try { r = await fetch(`${at}/${n.split('/').map(encodeURIComponent).join('/')}`, { redirect: 'manual', headers: { 'User-Agent': 'eligitel-cms bot' } }); await r.body?.cancel(); } catch { r = { status: 0 }; }
    if (r.status === 404) continue; if (r.status >= 200 && r.status < 400) return true; throw new Oops(502, 'サイトに同じ名前のページがないかを、確かめられませんでした。少し待ってから、もう一度押してください');
  }
  return false;
}
export async function listLinks(env, u) {
  const now = Date.now(), r = await env.DB.prepare('SELECT l.id, l.site, l.name, l.url, l.memo, l.until, l.active, l.by_name, l.created, COALESCE(SUM(h.n), 0) AS total, COALESCE(SUM(CASE WHEN h.day = ?1 THEN h.n END), 0) AS today, COALESCE(SUM(CASE WHEN h.day > ?2 THEN h.n END), 0) AS month FROM links l LEFT JOIN link_hits h ON h.link = l.id WHERE l.site IN (SELECT value FROM json_each(?3)) GROUP BY l.id ORDER BY l.created DESC, l.name LIMIT 2000').bind(jst(now), jst(now - 30 * 864e5), JSON.stringify(sitesFor(u))).all();
  return { links: r.results, today: jst(now) };
}
export async function oneLink(env, u, id) {
  const l = await get(env, u, id), now = Date.now(), Q = (q, ...b) => env.DB.prepare(q).bind(id, ...b);
  const [d, m, s, t, g] = await env.DB.batch([Q('SELECT day, SUM(n) AS n FROM link_hits WHERE link = ? AND day > ? GROUP BY day ORDER BY day DESC', jst(now - 30 * 864e5)), Q('SELECT substr(day, 1, 7) AS month, SUM(n) AS n FROM link_hits WHERE link = ? GROUP BY month ORDER BY month DESC LIMIT 24'), Q('SELECT src, SUM(n) AS n FROM link_hits WHERE link = ? GROUP BY src ORDER BY n DESC LIMIT 15'), Q('SELECT COALESCE(SUM(n), 0) AS n FROM link_hits WHERE link = ?'), env.DB.prepare('SELECT l.at, COALESCE(u.name, l.name) AS name, l.act, l.note FROM log l LEFT JOIN users u ON u.email = l.email WHERE l.article = ? ORDER BY l.id DESC LIMIT 100').bind(`link:${id}`)]);
  const { key, ...link } = l; return { link, today: jst(now), days: d.results, months: m.results, from: s.results, total: t.results[0].n, log: g.results };
}
export async function addLink(env, u, o) {
  const { site } = o; if (!isSite(site)) throw new Oops(422, 'サイトを選んでください'); if (!mayUse(u, site)) throw new Oops(403, 'このサイトの短縮URLは作れません');
  const name = linkName(o.name), bad = linkBad.name(name); if (bad) throw new Oops(422, bad); const x = clean(o), key = linkKey(name), used = () => new Oops(409, `「${name}」は、もう短縮URLに使われています。一覧から開いて、飛び先を変えられます`);
  if (await env.DB.prepare('SELECT 1 FROM links WHERE site = ? AND key = ?').bind(site, key).first()) throw used();
  if (await loops(env, site, key, x.url)) throw new Oops(422, '飛び先が、この短縮URL自身に戻ってきます。別の飛び先にしてください');
  if (await taken(env, site, name)) throw new Oops(409, `「${name}」は、いま${SITES[site].name}のサイトにあるページの名前です。別の名前にしてください`);
  const id = random(9).replace(/[-_]/g, 'x').toLowerCase(), now = Date.now();
  try { await env.DB.batch([env.DB.prepare('INSERT INTO links (id, site, name, key, url, memo, until, by_name, created, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(id, site, name, key, x.url, x.memo, x.until, u.name, now, now), note(env, u, id, '作った', `${SITES[site].url}/${name} → ${x.url}`)]); } catch (e) { if (/UNIQUE/i.test(e.message)) throw used(); throw e; }
  return oneLink(env, u, id);
}
export async function setLink(env, u, id, o) {
  const l = await get(env, u, id), x = clean({ url: l.url, memo: l.memo, until: l.until, ...o }), active = o.active === undefined ? l.active : o.active ? 1 : 0;
  if (o.rev !== l.rev) throw new Oops(409, 'ほかの人が先に変えました。もう一度開いてください');
  if (x.url !== l.url && await loops(env, l.site, l.key, x.url)) throw new Oops(422, '飛び先が、この短縮URL自身に戻ってきます。別の飛び先にしてください');
  const did = [x.url !== l.url && ['飛び先を変えた', `${l.url} → ${x.url}`], x.memo !== l.memo && ['メモを変えた', `${l.memo || 'なし'} → ${x.memo || 'なし'}`], x.until !== l.until && ['期限を変えた', `${l.until || 'なし'} → ${x.until || 'なし'}`], active !== l.active && [active ? 'また使えるようにした' : '止めた', '']].filter(Boolean);
  if (did.length) {
    const r = await env.DB.prepare('UPDATE links SET url = ?, memo = ?, until = ?, active = ?, rev = rev + 1, updated = ? WHERE id = ? AND rev = ?').bind(x.url, x.memo, x.until, active, Date.now(), id, l.rev).run(); if (!r.meta.changes) throw new Oops(409, 'ほかの人が先に変えました。もう一度開いてください');
    await env.DB.batch(did.map(([a, t]) => note(env, u, id, a, t)));
  }
  return oneLink(env, u, id);
}
export async function dropLink(env, u, id) { // 止めてあるものだけを消す。記録（だれが何をしたか）は残す
  const l = await get(env, u, id), r = await env.DB.prepare('DELETE FROM links WHERE id = ? AND active = 0').bind(id).run(); if (!r.meta.changes) throw new Oops(409, '消せるのは、止めてある短縮URLだけです');
  await env.DB.batch([env.DB.prepare('DELETE FROM link_hits WHERE link = ?').bind(id), note(env, u, id, '消した', `${SITES[l.site].url}/${l.name} → ${l.url}`)]); return { gone: true };
}

// 記事管理のサーバー。画面が何を送ってきても、だれが何をしてよいかは、ここで最後に決める
import { RuleError, KINDS, can, turn, create, edit, addPhoto, act, missing } from '../public/shared/rules.js';
import { files, paths, key, mark, photoPath, approvalPath, approvalText } from '../public/shared/article.js';
import * as auth from './auth.js';
import { send } from './mail.js';
import { setup } from './setup.js';
import { keyed, github, made, again, refuse } from './keys.js';
import { blob, commit, picture } from './github.js';
import { Oops, random, jst, unb64, sign } from './util.js';

const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; font-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";
const HEAD = { 'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Strict-Transport-Security': 'max-age=31536000', 'X-Robots-Tag': 'noindex, nofollow', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()' };
const BUSY = 120e3;

/* ---------- 記事の出し入れ ---------- */
const open = (r) => { const a = JSON.parse(r.doc); return { ...a, id: r.id, kind: r.kind, state: r.state, owner: r.owner, rev: r.rev, meta: { ...a.meta, file: r.file, slug: r.slug } }; };
const cols = (a) => { const { id, kind, state, owner, rev, meta: { file, slug, ...meta }, ...rest } = a; return { state, owner, rev, date: a.date, title: a.ja.title, has_en: missing(a, 'en').length ? 0 : 1, is_live: a.live ? 1 : 0, back: a.back ? JSON.stringify(a.back) : null, doc: JSON.stringify({ ...rest, meta }), updated: Date.now() }; };
const row = async (env, id) => { const r = await env.DB.prepare('SELECT * FROM articles WHERE id = ?').bind(id).first(); if (!r) throw new Oops(404, 'この記事は見つかりません'); return r; };
// 読んだときの番号のままのときだけ書く。ほかの人が先に書いていたら 0件になる
const save = (env, a, was, more = {}) => { const c = { ...cols(a), ...more }, k = Object.keys(c); return env.DB.prepare(`UPDATE articles SET ${k.map((x, i) => `${x} = ?${i + 1}`).join(', ')} WHERE id = ?${k.length + 1} AND rev = ?${k.length + 2} AND busy < ?${k.length + 3}`).bind(...Object.values(c), a.id, was, 'busy' in more ? Number.MAX_SAFE_INTEGER : Date.now() - BUSY); };
const logged = (env, u, article, did, note = '') => env.DB.prepare('INSERT INTO log (article, at, email, name, act, note) VALUES (?, ?, ?, ?, ?, ?)').bind(article, Date.now(), u.email, u.name, did, note);
// 続きの命令は、記事を書けたとき（番号が進んだとき）だけ効くようにする
const onlyIf = (env, sql, a, at, ...b) => env.DB.prepare(`${sql} WHERE EXISTS (SELECT 1 FROM articles WHERE id = ? AND rev = ? AND updated = ?)`).bind(...b, a.id, a.rev, at);
const clash = () => new Oops(409, 'ほかの人が先に変えたか、公開の作業中です。もう一度見てください');

async function list(env) {
  const [a, p] = await env.DB.batch([env.DB.prepare("SELECT id, kind, state, owner, rev, date, title, has_en, is_live, back, seen, want_at, CASE WHEN kind = 'job' AND is_live = 1 AND json_extract(doc, '$.live.open') = 1 THEN json_extract(doc, '$.live.job.until') END AS until, kind = 'job' AND is_live = 1 AND json_extract(doc, '$.live.open') = 0 AS closed FROM articles ORDER BY CASE state WHEN 'draft' THEN 0 WHEN 'check' THEN 0 WHEN 'approve' THEN 0 ELSE 1 END, date DESC, updated DESC LIMIT 2000"), env.DB.prepare('SELECT name, role FROM users WHERE active = 1')]);
  return { items: a.results.map((r) => ({ ...r, back: r.back && JSON.parse(r.back) })), people: p.results };
}
async function one(env, u, id) {
  const [a, l, v] = await env.DB.batch([env.DB.prepare('SELECT * FROM articles WHERE id = ?').bind(id), env.DB.prepare('SELECT l.at, COALESCE(u.name, l.name) AS name, l.act, l.note FROM log l LEFT JOIN users u ON u.email = l.email WHERE l.article = ? ORDER BY l.id DESC LIMIT 200').bind(id), env.DB.prepare('SELECT id, at, doc FROM versions WHERE article = ? ORDER BY id DESC LIMIT 10').bind(id)]);
  const r = a.results[0]; if (!r) throw new Oops(404, 'この記事は見つかりません');
  return { article: open(r), seen: r.seen, want_at: r.want_at, log: l.results, versions: u.role === 'approver' ? v.results.map((x) => ({ id: x.id, at: x.at, title: JSON.parse(x.doc).ja.title })) : [] };
}
async function add(env, u, { kind }) {
  const a = create(u, kind, random(9).replace(/[-_]/g, 'x').toLowerCase(), jst(Date.now())), c = cols(a), k = ['id', 'kind', ...Object.keys(c)];
  await env.DB.batch([env.DB.prepare(`INSERT INTO articles (${k.join(', ')}) VALUES (${k.map(() => '?').join(', ')})`).bind(a.id, a.kind, ...Object.values(c)), logged(env, u, a.id, '書き始めた')]);
  return { article: a };
}
async function change(env, u, id, { rev, change: c }) {
  const a0 = open(await row(env, id)); if (rev !== a0.rev) throw clash();
  const a = edit(a0, u, c && typeof c === 'object' ? c : {}); if (!(await save(env, a, a0.rev).run()).meta.changes) throw clash();
  return { rev: a.rev, enFor: a.enFor };
}

/* ---------- 写真。画面が縮めて描き直したJPEGだけを受け取る ---------- */
export function plainJpeg(s) { // 撮影場所などが入る場所（Exif、XMP、コメント）が残っていたら受け取らない
  if (!/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(s) || s.length % 4) return false;
  const b = unb64(s.slice(0, 131072)); let i = 2;
  while (i + 4 <= b.length) { if (b[i] !== 0xff) return false; const t = b[i + 1]; if (t === 0xda) return true; if (t === 0xe1 || t === 0xed || t === 0xfe || t < 0xc0 || (t >= 0xd0 && t <= 0xd9)) return false; i += 2 + b[i + 2] * 256 + b[i + 3]; }
  return false;
}
async function upload(req, env, u, id) {
  const data = await req.text(); if (data.length > 1.8e6) throw new Oops(413, '写真が大きすぎます'); if (!plainJpeg(data)) throw new Oops(422, 'この写真は受け取れません');
  const a0 = open(await row(env, id)), pid = random(9).replace(/[-_]/g, 'x').toLowerCase(), a = addPhoto(a0, u, pid);
  await env.DB.prepare('INSERT INTO photos (id, article, at, data) VALUES (?, ?, ?, ?)').bind(pid, id, Date.now(), data).run();
  if (!(await save(env, a, a0.rev).run()).meta.changes) { await env.DB.prepare('DELETE FROM photos WHERE id = ?').bind(pid).run(); throw clash(); }
  return { rev: a.rev, photo: a.photos.at(-1) };
}
async function photo(env, pid) {
  const p = await env.DB.prepare('SELECT data FROM photos WHERE id = ?').bind(pid).first(); if (!p) throw new Oops(404, '写真が見つかりません');
  return new Response(unb64(p.data), { headers: { ...HEAD, 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=86400' } });
}
const mine = (v) => v.photos.filter((p) => !p.path).map((p) => p.id);
async function shas(env, ids) { if (!ids.length) return {}; const r = await env.DB.prepare(`SELECT id, sha FROM photos WHERE id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all(); return Object.fromEntries(r.results.map((p) => [p.id, p.sha])); }

/* ---------- 段階を進める。公開だけは、サイトへ入れ終わってから「公開中」にする ---------- */
const nameFor = async (env, a) => { // 公開するときに、アドレスを決める。一度決めたら変えない
  if (a.meta.file) return [a.meta.file, a.meta.slug]; const base = (a.kind === 'job' ? 'job-' : '') + a.date.replace(/-/g, '');
  const r = await env.DB.prepare('SELECT file, slug FROM articles WHERE kind = ?1 AND (substr(file, 1, ?3) = ?2 OR substr(slug, 1, ?3) = ?2)').bind(a.kind, base, base.length).all(), has = new Set(r.results.flatMap((x) => [x.file, x.slug]));
  for (let i = 1; ; i++) { const n = i === 1 ? base : `${base}-${i}`; if (!has.has(n)) return [n, n]; }
};
async function step(env, u, id, { name, rev, note = '', version }) {
  const r = await row(env, id), a0 = open(r); let v = null;
  if (name === 'restore' && can(u, a0, 'restore')) v = await env.DB.prepare('SELECT id, doc FROM versions WHERE article = ? AND id = ?').bind(id, version ?? 0).first();
  if (name === 'discard' && !a0.live) v = await env.DB.prepare('SELECT id, doc FROM versions WHERE article = ? ORDER BY id DESC LIMIT 1').bind(id).first();
  const at = Date.now(), x = act(a0, u, name, { rev, note, at, version: v && JSON.parse(v.doc) }), a = x.a;
  if (!a) { // 一度も公開していない下書きか、取り下げた記事を消す
    if (name === 'erase' && !r.seen) throw new Oops(409, 'まだサイトから消えたことを確かめられていません。数分待ってから、もう一度押してください');
    const d = await env.DB.prepare('DELETE FROM articles WHERE id = ? AND rev = ? AND busy < ?').bind(id, rev, at - BUSY).run(); if (!d.meta.changes) throw clash();
    await env.DB.batch([env.DB.prepare('DELETE FROM photos WHERE article = ?').bind(id), env.DB.prepare('DELETE FROM versions WHERE article = ?').bind(id), logged(env, u, id, x.did, a0.ja.title)]); return { gone: true };
  }
  const more = {};
  if (x.site) {
    const [file, slug] = await nameFor(env, a0); a.meta.file = file; a.meta.slug = slug;
    // 公開の作業中の印。同時に2回押しても、1回だけ通る
    let got; try { got = await env.DB.prepare('UPDATE articles SET busy = ?, file = ?, slug = ? WHERE id = ? AND rev = ? AND busy < ?').bind(at, file, slug, id, rev, at - BUSY).run(); } catch { throw clash(); }
    if (!got.meta.changes) throw clash();
    try {
      const who = `${KINDS[a.kind]}「${a.live?.ja.title || x.archive?.ja.title}」`;
      // もう使わない写真は、だれでも見られるリポジトリにも置いたままにしない（もう一度公開するときは、また入る）
      const keep = a.live ? mine(a.live) : [], left = (x.archive ? mine(x.archive) : []).filter((p) => !keep.includes(p)).map((p) => `static/images/${photoPath(a, { id: p })}`);
      if (x.site === 'put') {
        const ids = mine(a.live), s = await shas(env, ids); if (ids.some((p) => !s[p])) throw new Oops(409, '写真の準備が終わっていません。もう一度押してください');
        const put = files(a, a.live); more.want = await mark(...Object.values(put));
        const pics = Object.fromEntries(ids.map((p) => [`static/images/${photoPath(a, { id: p })}`, s[p]])), o = { key: key(a), text: more.want, photos: pics, by: u.role, at: new Date(at).toISOString(), article: id, rev };
        put[approvalPath(o.key)] = `${JSON.stringify({ ...o, sig: await sign(env.APPROVE_KEY, approvalText(o)) }, null, 1)}\n`;
        await commit(env, { put, pics, drop: left, message: `公開: ${who}\n\n${x.did}\n記事: ${id} 番号: ${rev}` });
      } else { more.want = ''; await commit(env, { drop: [...paths(a), ...left], message: `取り下げ: ${who}\n\n${x.did}\n記事: ${id} 番号: ${rev}` }); }
    } catch (e) {
      await env.DB.prepare('UPDATE articles SET busy = 0 WHERE id = ? AND busy = ?').bind(id, at).run();
      if (e instanceof Oops) throw e; console.error(e.message);
      throw new Oops(502, 'サイトへ送れませんでした。記事は変わっていません。少し待ってから、もう一度押してください');
    }
    Object.assign(more, { busy: 0, seen: 0, want_at: at, file: a.meta.file, slug: a.meta.slug });
  }
  const res = await env.DB.batch([
    save(env, a, rev, { ...more, updated: at }),
    onlyIf(env, 'INSERT INTO log (article, at, email, name, act, note) SELECT ?, ?, ?, ?, ?, ?', a, at, id, at, u.email, u.name, x.did, x.note),
    ...(x.archive ? [onlyIf(env, 'INSERT INTO versions (article, at, doc) SELECT ?, ?, ?', a, at, id, at, JSON.stringify(x.archive))] : []),
    ...(name === 'restore' ? [env.DB.prepare('DELETE FROM versions WHERE id = ?1 AND EXISTS (SELECT 1 FROM articles WHERE id = ?2 AND rev = ?3 AND updated = ?4)').bind(v.id, id, a.rev, at)] : []),
  ]);
  if (!res[0].meta.changes) throw clash();
  return { rev: a.rev, state: a.state, mail: await tell(env, u, a, name, x.note) };
}
// 次の番の人へ知らせる。送れなくても流れは止めず、画面で「直接知らせて」と伝える
async function tell(env, u, a, name, note) {
  if (!['submit', 'ask', 'back'].includes(name)) return null;
  const T = a.ja.title, [subject, text] = { submit: [`確認のお願い：${T}`, `${u.name}さんが「${T}」の確認をお願いしています。`], ask: [`承認のお願い：${T}`, `${u.name}が「${T}」の承認をお願いしています。日本語と英語がそろっています。`], back: [`戻ってきました：${T}`, `${u.name}から「${T}」が戻りました。\n\n理由：${note}`] }[name];
  const to = await env.DB.prepare('SELECT email FROM users WHERE role = ? AND active = 1 AND email <> ?').bind(turn(a), u.email).all();
  const sent = await Promise.allSettled(to.results.slice(0, 20).map((p) => send(env, p.email, subject, `${text}\n\n${env.ORIGIN}/#a-${a.id}\n`)));
  sent.filter((s) => s.status === 'rejected').forEach((s) => console.error(s.reason.message)); return sent.length > 0 && sent.every((s) => s.status === 'fulfilled');
}
async function pushPhoto(env, u, pid) {
  if (u.role !== 'approver') throw new Oops(403, '公開できるのは、承認する人だけです');
  const p = await env.DB.prepare("SELECT p.data, p.sha FROM photos p JOIN articles a ON a.id = p.article WHERE p.id = ? AND a.state IN ('approve', 'live')").bind(pid).first(); if (!p) throw new Oops(404, '写真が見つかりません');
  if (!p.sha) { let s; try { s = await blob(env, p.data); } catch (e) { console.error(e.message); throw new Oops(502, '写真をサイトへ送れませんでした。もう一度押してください'); } await env.DB.prepare('UPDATE photos SET sha = ? WHERE id = ?').bind(s, pid).run(); }
  return { ok: true };
}
async function look(env) { // サイトに本当に出たかを、サイト側の印で確かめる
  const w = (await env.DB.prepare('SELECT id, kind, file, want FROM articles WHERE seen = 0 LIMIT 50').all()).results; if (!w.length) return { waiting: [] };
  const r = await fetch(`${env.SITE_ORIGIN}/version.json`, { headers: { 'Cache-Control': 'no-cache' } }); if (!r.ok) { console.error(`look ${r.status}`); return { waiting: w.map((x) => x.id), unsure: true }; }
  const now = await r.json(), ok = w.filter((x) => (now[key({ kind: x.kind, meta: { file: x.file } })] || '') === x.want);
  if (ok.length) await env.DB.batch(ok.map((x) => env.DB.prepare('UPDATE articles SET seen = 1 WHERE id = ? AND want = ?').bind(x.id, x.want)));
  return { waiting: w.filter((x) => !ok.includes(x)).map((x) => x.id) };
}

/* ---------- 使う人。承認する人だけが足したり止めたりできる。承認する人は、この画面からは増やせない ---------- */
const boss = (u) => { if (u.role !== 'approver') throw new Oops(403, '承認する人だけが使えます'); };
async function people(env, u) { boss(u); return { users: (await env.DB.prepare('SELECT email, name, role, active FROM users ORDER BY active DESC, role, name').all()).results }; }
async function person(env, u, { email, name, role, active, keep, gone }) {
  boss(u); email = String(email || '').trim().toLowerCase(); name = String(name || '').trim();
  if (!/^[^\s<>,;:"@]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(email) || email.length > 200) throw new Oops(422, 'メールアドレスの形が違います');
  if (!name || name.length > 40) throw new Oops(422, '名前を入れてください'); if (!['writer', 'checker'].includes(role)) throw new Oops(422, '役割を選んでください');
  if (gone === true) { // 止めてある人だけを、名簿から消す。記事の記録は、書いたときの名前のまま残る
    const o = await env.DB.prepare("DELETE FROM users WHERE email = ? AND active = 0 AND role <> 'approver' RETURNING name, role").bind(email).first(); if (!o) throw new Oops(409, '消せるのは、止めてある人だけです');
    await env.DB.batch([logged(env, u, null, '使う人から消した', `${o.name} ${email} ${o.role}`), ...['sessions', 'challenges', 'sends'].map((t) => env.DB.prepare(`DELETE FROM ${t} WHERE email = ?`).bind(email))]); return people(env, u);
  }
  if (keep) { // もう登録してある人は、名前だけを直す。役割もログインもそのまま（承認する人の名前も、ここで直せる）
    const o = await env.DB.prepare('SELECT name FROM users WHERE email = ? AND active = 1').bind(email).first();
    if (o) { if (o.name !== name) await env.DB.batch([env.DB.prepare('UPDATE users SET name = ? WHERE email = ? AND active = 1').bind(name, email), logged(env, u, null, '名前を直した', `${o.name}→${name} ${email}`)]); return people(env, u); }
  }
  const on = active === false ? 0 : 1, r = await env.DB.prepare("INSERT INTO users (email, name, role, active, added_at, added_by) VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT (email) DO UPDATE SET name = ?2, role = ?3, active = ?4, sub = NULL WHERE role <> 'approver'").bind(email, name, role, on, Date.now(), u.email).run();
  if (!r.meta.changes) throw new Oops(403, '承認する人は、ここでは変えられません');
  await env.DB.batch([logged(env, u, null, on ? '使う人にした' : '使えなくした', `${name} ${email} ${role}`), ...(on ? [] : [env.DB.prepare('DELETE FROM sessions WHERE email = ?').bind(email), env.DB.prepare('DELETE FROM challenges WHERE email = ?').bind(email)])]);
  return people(env, u);
}

/* ---------- 入口 ---------- */
async function api(req, env, path) {
  if (req.method !== 'GET') { // ほかのサイトからの操作を断る
    if (req.headers.get('Origin') !== env.ORIGIN || req.headers.get('X-CMS') !== '1') throw new Oops(403, 'この操作は受け取れません');
    if (+(req.headers.get('Content-Length') || 0) > 2e6) throw new Oops(413, '大きすぎます');
  }
  const body = async () => { const t = await req.text(); if (t.length > 3e5) throw new Oops(413, '大きすぎます'); let j; try { j = JSON.parse(t || '{}'); } catch { throw new Oops(400, '送られた内容の形が違います'); } if (!j || typeof j !== 'object') throw new Oops(400, '送られた内容の形が違います'); return j; };
  const p = `${req.method} ${path}`; let m;
  if (p === 'POST /api/code') return auth.code(req, env, await body());
  if (p === 'POST /api/resend') return auth.resend(req, env);
  if (p === 'POST /api/logout') return auth.logout(req, env);
  const u = await auth.who(req, env); if (!u) throw new Oops(401, 'ログインしてください', { login: true }); env = await keyed(env);
  const ok = async (x) => ({ json: await x });
  if (p === 'GET /api/me') return { json: { me: u, site: env.SITE_ORIGIN, unlinked: u.role === 'approver' && !(env.GH_APP_ID && env.GH_INSTALLATION_ID && env.APPROVE_KEY) } };
  if (p === 'GET /api/articles') return ok(list(env));
  if (p === 'POST /api/articles') return ok(add(env, u, await body()));
  if (p === 'POST /api/look') return ok(look(env));
  if (p === 'GET /api/users') return ok(people(env, u));
  if (p === 'POST /api/users') return ok(person(env, u, await body()));
  if ((m = /^(GET|PUT) \/api\/articles\/([a-z0-9]{1,40})$/.exec(p))) return ok(m[1] === 'GET' ? one(env, u, m[2]) : change(env, u, m[2], await body()));
  if ((m = /^POST \/api\/articles\/([a-z0-9]{1,40})\/step$/.exec(p))) return ok(step(env, u, m[1], await body()));
  if ((m = /^POST \/api\/articles\/([a-z0-9]{1,40})\/photos$/.exec(p))) return ok(upload(req, env, u, m[1]));
  if ((m = /^POST \/api\/photos\/([a-z0-9]{1,40})\/push$/.exec(p))) return ok(pushPhoto(env, u, m[1]));
  if ((m = /^GET \/api\/photos\/([a-z0-9]{1,40})$/.exec(p))) return photo(env, m[1]);
  if ((m = /^GET \/api\/moved\/([a-z]+\/[A-Za-z0-9_-]+\.(jpg|png))$/.exec(p))) return new Response(await picture(env, m[1]), { headers: { ...HEAD, 'Content-Type': m[2] === 'png' ? 'image/png' : 'image/jpeg', 'Cache-Control': 'private, max-age=86400' } });
  throw new Oops(404, '見つかりません');
}
export default {
  async fetch(req, env) {
    const { pathname, origin } = new URL(req.url);
    try {
      if (origin !== env.ORIGIN) return new Response(null, { status: 404 });
      if (pathname === '/auth/start' && req.method === 'GET') return await auth.start(req, env);
      if (pathname === '/auth/mail' && req.method === 'GET') return await auth.start(req, env, true);
      if (pathname === '/auth/callback' && req.method === 'GET') return await auth.callback(req, env);
      if (pathname === '/setup' && req.method === 'GET') { const s = await setup(env); return new Response(s, { headers: { ...HEAD, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...(/^\d+$/.test(s) ? { Refresh: '1' } : {}) } }); }
      if (pathname === '/setup/github' && req.method === 'GET') { const u = await auth.who(req, env); if (!u) return new URL(req.url).searchParams.has('go') ? new Response(null, { status: 302, headers: { Location: `${env.ORIGIN}/` } }) : again(); if (u.role !== 'approver') return refuse(u.name); return await github(env); }
      if (pathname === '/setup/github/done' && req.method === 'GET') return await made(req, env);
      if (pathname.startsWith('/api/')) {
        const r = await api(req, env, pathname); if (r instanceof Response) return r;
        const h = new Headers({ ...HEAD, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); for (const c of r.cookies || []) h.append('Set-Cookie', c);
        return new Response(JSON.stringify(r.json), { headers: h });
      }
      const r = await env.ASSETS.fetch(req), h = new Headers(r.headers); for (const [k, v] of Object.entries(HEAD)) h.set(k, v); return new Response(r.body, { status: r.status, headers: h });
    } catch (e) {
      const known = e instanceof Oops || e instanceof RuleError; if (!known) console.error(e.stack || e);
      return new Response(JSON.stringify({ error: known ? e.message : 'うまくいきませんでした。もう一度試してください', list: e.list || [], ...(e.extra || {}) }), { status: known ? e.status : 500, headers: { ...HEAD, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
    }
  },
};

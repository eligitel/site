// 記事管理のサーバー。画面が何を送ってきても、だれが何をしてよいかは、ここで最後に決める
import { RuleError, KINDS, can, turn, create, edit, addPhoto, act, missing, planMs, planText, SITES, HOME, JOB, siteId, siteOf, sitesFor, mayUse, isSite } from '../public/shared/rules.js';
import { files, paths, key, mark, photoFile, bodyMd, approvalPath, approvalText } from '../public/shared/article.js';
import * as auth from './auth.js';
import { send } from './mail.js';
import { setup } from './setup.js';
import { keyed, github, made, again, refuse } from './keys.js';
import { at as repo, blob, commit, picture, gitSha } from './github.js';
import { sync } from './sync.js';
import { growLinks, listLinks, oneLink, addLink, setLink, dropLink } from './links.js';
import { intake } from './intake.js';
import { BOOKINGS, book, unbook, due } from './book.js';
import { Oops, random, jst, unb64, sign } from './util.js';

const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; font-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";
const HEAD = { 'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Strict-Transport-Security': 'max-age=31536000', 'X-Robots-Tag': 'noindex, nofollow', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()' };
export const BUSY = 120e3;
const SUBMIT = '確認をお願いした'; // SUBMIT は rules.js の submit の記録の言葉

/* ---------- 記事の出し入れ ---------- */
// eligitel のほかの記事は、ファイル名の列に「jusa:20261224」のようにサイトの名前を付けて入れる（同じ日付でも重ならない。前の版の表のまま使える）
const pre = (site) => (site === HOME ? '' : `${site}:`), bare = (s) => (s ? s.replace(/^[a-z]+:/, '') : s);
export const open = (r) => { const a = JSON.parse(r.doc); return { ...a, id: r.id, kind: r.kind, state: r.state, owner: r.owner, rev: r.rev, ...(r.site === HOME ? {} : { site: r.site }), meta: { ...a.meta, file: bare(r.file), slug: bare(r.slug) } }; };
export const cols = (a) => { const { id, kind, site, state, owner, rev, meta: { file, slug, ...meta }, ...rest } = a; return { state, owner, rev, date: a.date, title: a.ja.title, has_en: missing(a, 'en').length ? 0 : 1, is_live: a.live ? 1 : 0, back: a.back ? JSON.stringify(a.back) : null, doc: JSON.stringify({ ...rest, meta }), updated: Date.now() }; };
export const row = async (env, id) => { const r = await env.DB.prepare('SELECT * FROM articles WHERE id = ?').bind(id).first(); if (!r) throw new Oops(404, 'この記事は見つかりません'); return r; };
// 読んだときの番号のままのときだけ書く。ほかの人が先に書いていたら 0件になる
export const save = (env, a, was, more = {}) => { const c = { ...cols(a), ...more }, k = Object.keys(c); return env.DB.prepare(`UPDATE articles SET ${k.map((x, i) => `${x} = ?${i + 1}`).join(', ')} WHERE id = ?${k.length + 1} AND rev = ?${k.length + 2} AND busy < ?${k.length + 3}`).bind(...Object.values(c), a.id, was, 'busy' in more ? Number.MAX_SAFE_INTEGER : Date.now() - BUSY); };
export const logged = (env, u, article, did, note = '') => env.DB.prepare('INSERT INTO log (article, at, email, name, act, note) VALUES (?, ?, ?, ?, ?, ?)').bind(article, Date.now(), u.email, u.name, did, note);
// 続きの命令は、記事を書けたとき（番号が進んだとき）だけ効くようにする
const onlyIf = (env, sql, a, at, ...b) => env.DB.prepare(`${sql} WHERE EXISTS (SELECT 1 FROM articles WHERE id = ? AND rev = ? AND updated = ?)`).bind(...b, a.id, a.rev, at);
export const clash = () => new Oops(409, 'ほかの人が先に変えたか、公開の作業中です。もう一度見てください');

async function list(env, u) {
  const mine = sitesFor(u), [a, p] = await env.DB.batch([env.DB.prepare("SELECT id, site, json_extract(doc, '$.cat') AS cat, kind, state, owner, rev, date, title, has_en, is_live, back, seen, want_at, json_extract(doc, '$.plan') AS plan, (SELECT json_object('at', b.at, 'error', CASE WHEN b.error <> '' THEN b.error WHEN b.rev <> articles.rev THEN '予約のあとに内容が変わりました' ELSE '' END) FROM bookings b WHERE b.article = articles.id AND b.done = 0) AS book, CASE WHEN kind = 'job' AND is_live = 1 AND json_extract(doc, '$.live.open') = 1 THEN json_extract(doc, '$.live.job.until') END AS until, kind = 'job' AND is_live = 1 AND json_extract(doc, '$.live.open') = 0 AS closed FROM articles WHERE site IN (SELECT value FROM json_each(?)) ORDER BY CASE state WHEN 'draft' THEN 0 WHEN 'check' THEN 0 WHEN 'approve' THEN 0 ELSE 1 END, date DESC, updated DESC LIMIT 3000").bind(JSON.stringify(mine)), env.DB.prepare('SELECT name, role, sites FROM users WHERE active = 1')]);
  return { items: a.results.map((r) => ({ ...r, back: r.back && JSON.parse(r.back), book: r.book && JSON.parse(r.book) })), people: p.results };
}
async function one(env, u, id) {
  const [a, l, v, k] = await env.DB.batch([env.DB.prepare('SELECT * FROM articles WHERE id = ?').bind(id), env.DB.prepare('SELECT l.at, COALESCE(u.name, l.name) AS name, l.act, l.note FROM log l LEFT JOIN users u ON u.email = l.email WHERE l.article = ? ORDER BY l.id DESC LIMIT 200').bind(id), env.DB.prepare('SELECT id, at, doc FROM versions WHERE article = ? ORDER BY id DESC LIMIT 10').bind(id), env.DB.prepare('SELECT at, rev, error FROM bookings WHERE article = ? AND done = 0').bind(id)]);
  const r = a.results[0], b = k.results[0]; if (!r || !mayUse(u, r.site)) throw new Oops(404, 'この記事は見つかりません');
  return { article: open(r), book: b ? { at: b.at, error: b.error || (b.rev !== r.rev ? '予約のあとに内容が変わりました' : '') } : null, seen: r.seen, want_at: r.want_at, log: l.results, versions: u.role === 'approver' ? v.results.map((x) => ({ id: x.id, at: x.at, title: JSON.parse(x.doc).ja.title })) : [] };
}
async function add(env, u, { kind, site = HOME }) {
  const a = create(u, kind, random(9).replace(/[-_]/g, 'x').toLowerCase(), jst(Date.now()), site), c = cols(a), k = ['id', 'kind', 'site', ...Object.keys(c)];
  await env.DB.batch([env.DB.prepare(`INSERT INTO articles (${k.join(', ')}) VALUES (${k.map(() => '?').join(', ')})`).bind(a.id, a.kind, siteId(a), ...Object.values(c)), logged(env, u, a.id, '書き始めた')]);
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
async function photo(env, u, pid) {
  const p = await env.DB.prepare('SELECT p.data, a.site FROM photos p JOIN articles a ON a.id = p.article WHERE p.id = ?').bind(pid).first(); if (!p || !mayUse(u, p.site)) throw new Oops(404, '写真が見つかりません');
  return new Response(unb64(p.data), { headers: { ...HEAD, 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=86400' } });
}
export const mine = (v) => v.photos.filter((p) => !p.path).map((p) => p.id);
export async function shas(env, ids) { if (!ids.length) return {}; const r = await env.DB.prepare(`SELECT id, sha FROM photos WHERE id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all(); return Object.fromEntries(r.results.map((p) => [p.id, p.sha])); }

/* ---------- 段階を進める。公開だけは、サイトへ入れ終わってから「公開中」にする ---------- */
const nameFor = async (env, a) => { // 公開するときに、アドレスを決める。一度決めたら変えない
  if (a.meta.file) return [a.meta.file, a.meta.slug]; const base = (a.kind === 'job' ? 'job-' : '') + a.date.replace(/-/g, '');
  const full = pre(siteId(a)) + base, r = await env.DB.prepare('SELECT file, slug FROM articles WHERE kind = ?1 AND (substr(file, 1, ?3) = ?2 OR substr(slug, 1, ?3) = ?2)').bind(a.kind, full, full.length).all(), has = new Set(r.results.flatMap((x) => [bare(x.file), bare(x.slug)]));
  for (let i = 1; ; i++) { const n = i === 1 ? base : `${base}-${i}`; if (!has.has(n)) return [n, n]; }
};
// 前に見たときの、日英のファイルの番号
const seenAs = (a, L) => { const [ja = '', en = ''] = (a.meta.blob || '').split('.'); return { [L[0]]: ja, [L[1]]: en }; };
// by は、予約の時刻が来てサーバーが自分で公開するときの予約（book.js の due だけが渡す）。画面から来た内容では作れない
export async function step(env, u, id, { name, rev, note = '', version }, by = null) {
  const r = await row(env, id), a0 = open(r); let v = null;
  if (name === 'restore' && can(u, a0, 'restore')) v = await env.DB.prepare('SELECT id, doc FROM versions WHERE article = ? AND id = ?').bind(id, version ?? 0).first();
  if (name === 'discard' && !a0.live) v = await env.DB.prepare('SELECT id, doc FROM versions WHERE article = ? ORDER BY id DESC LIMIT 1').bind(id).first();
  const at = Date.now(), to = repo(env, r.site), other = r.site !== HOME, x = act(a0, u, name, { rev, note, at, version: v && JSON.parse(v.doc) }), a = x.a; if (by) x.did = '予約どおり公開した';
  if (!a) { // 一度も公開していない下書きか、取り下げた記事を消す
    if (name === 'erase' && !r.seen) throw new Oops(409, 'まだサイトから消えたことを確かめられていません。数分待ってから、もう一度押してください');
    const d = await env.DB.prepare('DELETE FROM articles WHERE id = ? AND rev = ? AND busy < ?').bind(id, rev, at - BUSY).run(); if (!d.meta.changes) throw clash();
    await env.DB.batch([env.DB.prepare('DELETE FROM photos WHERE article = ?').bind(id), env.DB.prepare('DELETE FROM versions WHERE article = ?').bind(id), logged(env, u, id, x.did, a0.ja.title)]); return { gone: true };
  }
  const more = {};
  if (x.site) {
    const [file, slug] = await nameFor(env, a0); a.meta.file = file; a.meta.slug = slug;
    // 公開の作業中の印。同時に2回押しても、1回だけ通る
    let got; try { got = await env.DB.prepare(`UPDATE articles SET busy = ?, file = ?, slug = ? WHERE id = ? AND rev = ? AND busy < ?${by ? ' AND EXISTS (SELECT 1 FROM bookings WHERE article = ? AND at = ? AND rev = ? AND done = 0)' : ''}`).bind(at, pre(r.site) + file, pre(r.site) + slug, id, rev, at - BUSY, ...(by ? [id, by.at, rev] : [])).run(); } catch { throw clash(); }
    if (!got.meta.changes) throw clash();
    try {
      const who = `${KINDS[a.kind]}「${a.live?.ja.title || x.archive?.ja.title}」`;
      // もう使わない写真は、だれでも見られるリポジトリにも置いたままにしない（もう一度公開するときは、また入る）
      const keep = a.live ? mine(a.live) : [], left = (x.archive ? mine(x.archive) : []).filter((p) => !keep.includes(p)).map((p) => photoFile(a, { id: p }));
      if (x.site === 'put') {
        const ids = mine(a.live), s = await shas(env, ids); if (ids.some((p) => !s[p])) throw new Oops(409, '写真の準備が終わっていません。もう一度押してください');
        const put = files(a, a.live); more.want = await mark(...Object.values(put));
        const pics = Object.fromEntries(ids.map((p) => [photoFile(a, { id: p }), s[p]])), o = { key: key(a), text: more.want, photos: pics, by: u.role, at: new Date(at).toISOString(), article: id, rev };
        put[approvalPath(o.key)] = `${JSON.stringify({ ...o, sig: await sign(env.APPROVE_KEY, approvalText(o)) }, null, 1)}\n`;
        const was = other ? seenAs(a, Object.keys(put)) : {}; if (other) a.meta.blob = (await Promise.all(Object.values(put).slice(0, 2).map(gitSha))).join('.');
        await commit(to, { put, pics, drop: left, was, message: `公開: ${who}\n\n${x.did}\n記事: ${id} 番号: ${rev}` });
      } else { more.want = ''; const was = other ? seenAs(a, paths(a).slice(0, 2)) : {}; if (other) delete a.meta.blob; await commit(to, { drop: [...paths(a), ...left], was, message: `取り下げ: ${who}\n\n${x.did}\n記事: ${id} 番号: ${rev}` }); }
    } catch (e) {
      await env.DB.prepare('UPDATE articles SET busy = 0 WHERE id = ? AND busy = ?').bind(id, at).run();
      if (e instanceof Oops) throw e; console.error(e.message);
      throw new Oops(502, 'サイトへ送れませんでした。記事は変わっていません。少し待ってから、もう一度押してください');
    }
    Object.assign(more, { busy: 0, seen: 0, want_at: at, file: pre(r.site) + a.meta.file, slug: pre(r.site) + a.meta.slug });
  }
  const res = await env.DB.batch([
    save(env, a, rev, { ...more, updated: at }),
    onlyIf(env, 'INSERT INTO log (article, at, email, name, act, note) SELECT ?, ?, ?, ?, ?, ?', a, at, id, at, u.email, u.name, x.did, x.note),
    ...(x.archive ? [onlyIf(env, 'INSERT INTO versions (article, at, doc) SELECT ?, ?, ?', a, at, id, at, JSON.stringify(x.archive))] : []),
    env.DB.prepare('DELETE FROM bookings WHERE article = ?1 AND EXISTS (SELECT 1 FROM articles WHERE id = ?1 AND rev = ?2 AND updated = ?3)').bind(id, a.rev, at), // 差し戻し、すぐの公開、予約どおりの公開のどれでも、予約は終わる
    ...(name === 'restore' ? [env.DB.prepare('DELETE FROM versions WHERE id = ?1 AND EXISTS (SELECT 1 FROM articles WHERE id = ?2 AND rev = ?3 AND updated = ?4)').bind(v.id, id, a.rev, at)] : []),
  ]);
  if (!res[0].meta.changes) throw clash();
  return { rev: a.rev, state: a.state, mail: await tell(env, u, a, name, x.note) };
}
// 次の番の人へ知らせる。送れなくても流れは止めず、画面で「直接知らせて」と伝える
export async function tell(env, u, a, name, note) {
  if (!['submit', 'ask', 'back'].includes(name)) return null;
  const site = siteOf(a).name, T = a.ja.title, S = { submit: '確認のお願い', ask: '承認のお願い', back: '戻ってきました' }[name], link = `${env.ORIGIN}/#a-${a.id}`;
  let text = name === 'back' ? `${u.name}から「${T}」が戻りました。\n\n理由：${note}\n\n${link}` : '';
  if (!text) { // 記事管理を開かなくても読めるように、記事の中身も入れる
    const by = name === 'submit' ? u.name : (await env.DB.prepare('SELECT name FROM log WHERE article = ? AND act = ? ORDER BY at DESC, id DESC LIMIT 1').bind(a.id, SUBMIT).first())?.name || (a.owner === 'checker' ? u.name : '');
    const kind = siteOf(a).cats?.[a.cat] || KINDS[a.kind], part = (l, h) => `■ ${h}\n${a[l].title}${a.kind === 'job' ? JOB.map(([k, n]) => a[l][k] && `\n${n}：${a[l][k]}`).filter(Boolean).join('') : ''}\n\n${bodyMd(a, l, () => '写真').replace(/!\[([^\]]*)\]\(写真\)/g, (_, t) => `［写真${t ? `：${t}` : ''}］`)}`;
    text = `${name === 'submit' ? `${u.name}さんが、記事の確認をお願いしています。` : `${u.name}が、記事の承認をお願いしています。日本語と英語がそろっています。`}\n\n${link}\n\nサイト：${site}\n題名：${T}\n${by ? `書いた人：${by}\n` : ''}日付：${a.date}\n${a.plan ? `公開の予約：${planText(planMs(a.plan))}（承認すると、この時刻に自動で公開します）\n` : ''}分類：${kind}\n写真：${a.photos.length}枚\n\n${part('ja', '日本語')}${name === 'ask' ? `\n\n${part('en', '英語')}` : ''}`;
  }
  const to = await env.DB.prepare('SELECT email, role, sites FROM users WHERE role = ? AND active = 1 AND email <> ?').bind(turn(a), u.email).all();
  const sent = await Promise.allSettled(to.results.filter((p) => mayUse(p, siteId(a))).slice(0, 20).map((p) => send(env, p.email, `[${site}] ${S}：${T}`, `${text}\n`)));
  sent.filter((s) => s.status === 'rejected').forEach((s) => console.error(s.reason.message)); return sent.length > 0 && sent.every((s) => s.status === 'fulfilled');
}
async function pushPhoto(env, u, pid) {
  if (u.role !== 'approver') throw new Oops(403, '公開できるのは、承認する人だけです');
  const p = await env.DB.prepare("SELECT p.data, p.sha, a.site FROM photos p JOIN articles a ON a.id = p.article WHERE p.id = ? AND a.state IN ('approve', 'live')").bind(pid).first(); if (!p) throw new Oops(404, '写真が見つかりません');
  if (!p.sha) { let s; try { s = await blob(repo(env, p.site), p.data); } catch (e) { if (e instanceof Oops) throw e; console.error(e.message); throw new Oops(502, '写真をサイトへ送れませんでした。もう一度押してください'); } await env.DB.prepare('UPDATE photos SET sha = ? WHERE id = ?').bind(s, pid).run(); }
  return { ok: true };
}
export async function look(env) { // サイトに本当に出たかを、サイト側の印で確かめる
  const w = (await env.DB.prepare('SELECT id, site, kind, file, want FROM articles WHERE seen = 0 LIMIT 50').all()).results; if (!w.length) return { waiting: [] };
  let unsure = false; const ok = [];
  await Promise.all([...new Set(w.map((x) => x.site))].map(async (site) => {
    const r = await fetch(`${site === HOME ? env.SITE_ORIGIN : SITES[site].url}/version.json`, { headers: { 'Cache-Control': 'no-cache' } }), now = r.ok ? await r.json().catch(() => null) : null; if (!now) { console.error(`look ${site} ${r.status}`); unsure = true; return; }
    ok.push(...w.filter((x) => x.site === site && (now[key({ kind: x.kind, meta: { file: bare(x.file) } })] || '') === x.want));
  }));
  if (ok.length) await env.DB.batch(ok.map((x) => env.DB.prepare('UPDATE articles SET seen = 1 WHERE id = ? AND want = ?').bind(x.id, x.want)));
  return { waiting: w.filter((x) => !ok.includes(x)).map((x) => x.id), ...(unsure ? { unsure } : {}) };
}
// サイトから移した写真は、公開中のサイトから読む（名前の終わりは、サイトに置くときに webp などへ変わっている）
async function oldPhoto(site, name) {
  const b = name.replace('~mv2', '-mv2').replace(/\.\w+$/, '');
  for (const e of ['webp', 'jpg', 'png', 'jpeg']) { const r = await fetch(`${SITES[site].url}/photos/${b}.${e}`), t = r.headers.get('Content-Type') || ''; if (r.ok && /^image\/(webp|jpeg|png)/.test(t)) return new Response(r.body, { headers: { ...HEAD, 'Content-Type': t, 'Cache-Control': 'private, max-age=86400' } }); await r.body?.cancel(); }
  throw new Oops(404, '写真が見つかりません');
}

/* ---------- 使う人。承認する人だけが足したり止めたりできる。承認する人は、この画面からは増やせない ---------- */
const boss = (u) => { if (u.role !== 'approver') throw new Oops(403, '承認する人だけが使えます'); };
async function people(env, u) { boss(u); return { users: (await env.DB.prepare('SELECT email, name, role, active, sites FROM users ORDER BY active DESC, role, name').all()).results }; }
const some = (v) => { const L = Array.isArray(v) ? Object.keys(SITES).filter((s) => v.includes(s)) : []; if (!L.length) throw new Oops(422, '書けるサイトを選んでください'); return L.join(','); };
async function person(env, u, { email, name, role, active, keep, gone, sites, only }) {
  boss(u); email = String(email || '').trim().toLowerCase(); name = String(name || '').trim(); const S = sites === undefined ? null : some(sites);
  if (only === 'sites') { // 書けるサイトだけを変える。役割もログインもそのまま
    const o = await env.DB.prepare("UPDATE users SET sites = ?1 WHERE email = ?2 AND role = 'writer' RETURNING name").bind(some(sites), email).first(); if (!o) throw new Oops(409, 'この人は、サイトを選ばなくても全部のサイトを扱えます');
    await logged(env, u, null, '書けるサイトを変えた', `${o.name} ${email} ${S}`).run(); return people(env, u);
  }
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
  const on = active === false ? 0 : 1, r = await env.DB.prepare("INSERT INTO users (email, name, role, active, added_at, added_by, sites) VALUES (?1, ?2, ?3, ?4, ?5, ?6, COALESCE(?7, 'eligitel')) ON CONFLICT (email) DO UPDATE SET name = ?2, role = ?3, active = ?4, sub = NULL, sites = COALESCE(?7, sites) WHERE role <> 'approver'").bind(email, name, role, on, Date.now(), u.email, S).run();
  if (!r.meta.changes) throw new Oops(403, '承認する人は、ここでは変えられません');
  await env.DB.batch([logged(env, u, null, on ? '使う人にした' : '使えなくした', `${name} ${email} ${role}`), ...(on ? [] : [env.DB.prepare('DELETE FROM sessions WHERE email = ?').bind(email), env.DB.prepare('DELETE FROM challenges WHERE email = ?').bind(email)])]);
  return people(env, u);
}

// 前の版の表に、サイトの列を足す。はじめの1回だけ。足したあとも、前の版のプログラムはそのまま動く（戻せる）
let grown = false;
async function grow(env) {
  if (grown) return; const has = async (t) => (await env.DB.prepare(`SELECT name FROM pragma_table_info('${t}')`).all()).results.map((c) => c.name), a = await has('articles'), p = await has('users'); if (!a.length || !p.length) return; // まだ表がない
  const add = [...(a.includes('site') ? [] : ["ALTER TABLE articles ADD COLUMN site TEXT NOT NULL DEFAULT 'eligitel'"]), ...(p.includes('sites') ? [] : ["ALTER TABLE users ADD COLUMN sites TEXT NOT NULL DEFAULT 'eligitel'"])];
  add.push(BOOKINGS); for (const q of add) await env.DB.prepare(q).run().catch((e) => { if (!/duplicate column/i.test(e.message)) throw e; }); // 同時に来たもう1つが先に足していた
  grown = true;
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
  if (p === 'GET /api/articles') return ok(list(env, u));
  if (p === 'POST /api/sync') { if (u.role === 'writer') throw new Oops(403, 'サイトの内容を読み直せるのは、確認する人と承認する人です'); const { site } = await body(); if (!isSite(site) || site === HOME) throw new Oops(422, 'サイトを選んでください'); return ok(sync(repo({ ...env, WHO: 'そうた' }, site), u, site)); }
  if (p === 'POST /api/articles') return ok(add(env, u, await body()));
  if (p === 'POST /api/look') return ok(look(env));
  if (path === '/api/links' || path.startsWith('/api/links/')) {
    await growLinks(env); if (p === 'GET /api/links') return ok(listLinks(env, u)); if (p === 'POST /api/links') return ok(addLink(env, u, await body()));
    if ((m = /^(GET|PUT) \/api\/links\/([a-z0-9]{1,40})$/.exec(p))) return ok(m[1] === 'GET' ? oneLink(env, u, m[2]) : setLink(env, u, m[2], await body()));
    if ((m = /^POST \/api\/links\/([a-z0-9]{1,40})\/gone$/.exec(p))) return ok(dropLink(env, u, m[1]));
  }
  if (p === 'GET /api/users') return ok(people(env, u));
  if (p === 'POST /api/users') return ok(person(env, u, await body()));
  if ((m = /^(GET|PUT) \/api\/articles\/([a-z0-9]{1,40})$/.exec(p))) return ok(m[1] === 'GET' ? one(env, u, m[2]) : change(env, u, m[2], await body()));
  if ((m = /^POST \/api\/articles\/([a-z0-9]{1,40})\/step$/.exec(p))) return ok(step(env, u, m[1], await body()));
  if ((m = /^POST \/api\/articles\/([a-z0-9]{1,40})\/(book|unbook)$/.exec(p))) return ok((m[2] === 'book' ? book : unbook)(env, u, m[1], await body()));
  if ((m = /^POST \/api\/articles\/([a-z0-9]{1,40})\/photos$/.exec(p))) return ok(upload(req, env, u, m[1]));
  if ((m = /^POST \/api\/photos\/([a-z0-9]{1,40})\/push$/.exec(p))) return ok(pushPhoto(env, u, m[1]));
  if ((m = /^GET \/api\/photos\/([a-z0-9]{1,40})$/.exec(p))) return photo(env, u, m[1]);
  if ((m = /^GET \/api\/moved\/(jusa|etoc|denwan)\/(?:news\/)?([\w.~-]{1,120})$/.exec(p))) { if (!mayUse(u, m[1])) throw new Oops(404, '写真が見つかりません'); return oldPhoto(m[1], m[2]); }
  if ((m = /^GET \/api\/moved\/([a-z]+\/[A-Za-z0-9_-]+\.(jpg|png))$/.exec(p))) return new Response(await picture(env, m[1]), { headers: { ...HEAD, 'Content-Type': m[2] === 'png' ? 'image/png' : 'image/jpeg', 'Cache-Control': 'private, max-age=86400' } });
  throw new Oops(404, '見つかりません');
}
export default {
  // 1分おきに呼ばれる（wrangler.jsonc の triggers）。時刻が来た予約だけを公開する
  async scheduled(ev, env) { try { await grow(env); if (grown) await due(env, ev.scheduledTime); } catch (e) { console.error(e.stack || e); } },
  async fetch(req, env) {
    const { pathname, origin } = new URL(req.url);
    try {
      if (origin !== env.ORIGIN) return new Response(null, { status: 404 });
      if (/^\/((api|auth)\/|intake$)/.test(pathname)) await grow(env);
      if (pathname === '/intake') return new Response(JSON.stringify(await intake(req, env)), { headers: { ...HEAD, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } }); // 見回りの記事。ログインの代わりに、Googleの札で確かめる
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

// 毎日の見回りが書いた「でんわんセンターの紹介」の案を受け取り、承認待ちに入れる。ここでできるのは、それだけ
//   公開、直し、取り下げ、ほかのサイト、ほかの分類の道はない。どれも、いつもの画面で人が行う
//   入れてよいのは、そうたのアカウントで動く決めた1つの Apps Script だけ。Google が署名した札で確かめるので、合い言葉はどこにも置かない
//   env.INTAKE_AUD（その Apps Script の番号。秘密ではない）が空のあいだは、入口ごと閉じている
import { create, edit, act, realDate, today, SITES } from '../public/shared/rules.js';
import { cols, tell } from './index.js';
import { send } from './mail.js';
import { unb64, utf8, Oops } from './util.js';
const SITE = 'denwan', CAT = 'news', PER_DAY = 5, DID = '見回りから自動で入れた', KEYS = 'https://www.googleapis.com/oauth2/v3/certs';

/* ---------- だれが送ってきたか ---------- */
let certs = { at: 0, keys: [] };
export const _reset = () => { certs = { at: 0, keys: [] }; };
async function cert(kid) {
  const has = () => certs.keys.find((k) => k.kid === kid && k.kty === 'RSA'), age = Date.now() - certs.at;
  if (age > 36e5 || (!has() && age > 6e4)) { const r = await fetch(KEYS); if (!r.ok) throw new Oops(503, 'Googleの鍵を読めませんでした。あとでもう一度'); certs = { at: Date.now(), keys: (await r.json()).keys || [] }; }
  return has();
}
async function sender(req, env) {
  const no = () => new Oops(403, 'この入口は使えません'), m = /^Bearer ([\w-]+)\.([\w-]+)\.([\w-]+)$/.exec(req.headers.get('Authorization') || ''); if (!m || m[0].length > 4000) throw no();
  let h, c; try { [h, c] = [m[1], m[2]].map((x) => JSON.parse(new TextDecoder().decode(unb64(x)))); } catch { throw no(); }
  const now = Date.now() / 1000, mail = String(env.MAIL_ACCOUNT || '').toLowerCase();
  if (h?.alg !== 'RS256' || !['https://accounts.google.com', 'accounts.google.com'].includes(c?.iss) || c.aud !== env.INTAKE_AUD || !(c.exp > now) || !(c.iat < now + 300) || c.email_verified !== true || !mail || String(c.email).toLowerCase() !== mail) throw no();
  const k = await cert(String(h.kid)); if (!k) throw no();
  const key = await crypto.subtle.importKey('jwk', { kty: k.kty, n: k.n, e: k.e }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  if (!(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, unb64(m[3]), utf8(`${m[1]}.${m[2]}`)))) throw no();
  const u = await env.DB.prepare('SELECT email, name, role, sub, sites FROM users WHERE email = ? AND active = 1').bind(mail).first();
  if (!u || u.role !== 'checker' || (u.sub && u.sub !== c.sub)) throw no(); // 承認する人の札では動かない
  return { email: u.email, name: u.name, role: 'checker', sites: u.sites };
}

/* ---------- 中身の点検。決まった形だけを通す ---------- */
const bad = (t) => new Oops(422, t);
// 同じページかを見くらべるための形。http と https、www、最後の / 、# から後ろの違いは同じとみなす
export function same(url) { try { const u = new URL(url); let p = u.pathname; try { p = decodeURI(p); } catch { /* そのまま */ } return u.hostname.replace(/^www\./, '') + p.replace(/\/+$/, '') + u.search; } catch { return ''; } }
function link(v) {
  let u; try { u = new URL(String(v || '')); } catch { throw bad('参照先（ref）のURLの形が違います'); }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.port || !/\.[a-z]{2,}$/.test(u.hostname)) throw bad('参照先（ref）のURLの形が違います');
  if (Object.values(SITES).some((s) => `.${u.hostname}`.endsWith(`.${new URL(s.url).hostname}`))) throw bad('参照先（ref）が、自分たちのサイトです');
  const s = u.href.replace(/[()[\]<>"\\|]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`); if (s.length > 600) throw bad('参照先（ref）のURLが長すぎます'); return s;
}
function words(v, what, max, en) {
  const s = typeof v === 'string' ? v.trim() : ''; if (!s) throw bad(`${what}がありません`); if (s.length > max) throw bad(`${what}が長すぎます（${max}文字まで）`);
  if (/[\r\n\t]/.test(s)) throw bad(`${what}は1行で書いてください`);
  if (/https?:|www\.|[<>[\]{}|`*_#\\]|!\[|［写真|\S@\S/i.test(s)) throw bad(`${what}に、リンク、アドレス、記号（< > [ ] # * など）は書けません`);
  if (en ? /[\u3000-\u30ff\u3400-\u9fff\uf900-\ufaff\uff00-\uffef]/.test(s) : !/[\u3040-\u30ff]/.test(s)) throw bad(en ? `${what}に日本語が入っています` : `${what}が日本語ではありません`);
  if (!(en ? /Denwan Center/ : /でんわんセンター/).test(s)) throw bad(`${what}に「${en ? 'Denwan Center' : 'でんわんセンター'}」がありません`);
  return s;
}
export function article(j, u, id, now = Date.now()) {
  if (!j || typeof j !== 'object' || Array.isArray(j)) throw bad('ファイルの形が違います');
  const extra = Object.keys(j).filter((k) => !['date', 'ref', 'found', 'ja', 'en'].includes(k)); if (extra.length) throw bad(`知らない項目があります：${extra.join('、').slice(0, 80)}`);
  const ref = link(j.ref), d = String(j.date || ''), day = today(now);
  if (!realDate(d)) throw bad('日付（date）は 2026-12-30 の形で書いてください'); if (d > day) throw bad('日付（date）が先の日です'); if (d < today(now - 400 * 864e5)) throw bad('日付（date）が1年より前です');
  const found = typeof j.found === 'string' ? j.found.replace(/\s+/g, ' ').trim().slice(0, 200) : ''; if (!/でんわん|denwan/i.test(found)) throw bad('ページに書いてあった言葉（found）に「でんわん」がありません');
  const ja = { title: words(j.ja?.title, '題名', 120), body: `${words(j.ja?.text, '本文', 400)}\n\n掲載箇所は下記よりご覧いただけます。\n\n参照：[${ref}](${ref})` };
  const en = { title: words(j.en?.title, '英語の題名', 200, true), body: `${words(j.en?.text, '英語の本文', 700, true)}\n\nYou can see the page at the link below.\n\nReference: [${ref}](${ref})` };
  const a = edit(create(u, 'news', id, day, SITE), u, { date: d, cat: CAT, ja, en, enOk: true });
  return { ref, found, a: act(a, u, 'ask', { rev: a.rev, at: now }).a };
}
// 記事の番号は参照先から作る。同じページの記事は、同時に2つ来ても1つしか入らない
const idOf = async (ref) => `n${[...new Uint8Array(await crypto.subtle.digest('SHA-256', utf8(same(ref))))].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('')}`;
async function twice(env, ref, a) {
  const host = new URL(ref).hostname.replace(/^www\./, ''), r = await env.DB.prepare("SELECT title, date, doc FROM articles WHERE site = ?1 AND kind = 'news' AND (instr(lower(doc), ?2) > 0 OR (title = ?3 AND date = ?4))").bind(SITE, host, a.ja.title, a.date).all(), me = same(ref);
  return r.results.find((x) => (x.title === a.ja.title && x.date === a.date) || (x.doc.match(/https?:\/\/[^\s()[\]"\\<>（）「」、。]+/g) || []).some((l) => same(l) === me));
}

/* ---------- 入口 ---------- */
// ?check=1 は点検だけ。何も書かず、メールも出さない
export async function intake(req, env) {
  if (!env.INTAKE_AUD || req.method !== 'POST') throw new Oops(404, '見つかりません');
  const u = await sender(req, env), q = new URL(req.url).searchParams, only = q.get('check') === '1', name = (q.get('name') || '').replace(/[\r\n]/g, ' ').slice(0, 100);
  const t = await req.text();
  try {
    if (t.length > 2e4) throw bad('ファイルが大きすぎます'); let j; try { j = JSON.parse(t.replace(/^\ufeff/, '')); } catch { throw bad('ファイルの形（JSON）がこわれています'); }
    const now = Date.now(), id = await idOf(link(j?.ref)), { ref, found, a } = article(j, u, id, now), dup = await twice(env, ref, a); if (dup) throw new Oops(409, `もう記事があります：${dup.date}「${dup.title}」`);
    const day = Date.parse(`${today(now)}T00:00:00+09:00`), n = (await env.DB.prepare('SELECT COUNT(*) AS n FROM log WHERE act = ? AND at >= ?').bind(DID, day).first()).n; if (n >= PER_DAY) throw new Oops(429, `1日に入れられるのは${PER_DAY}本までです。残りは次の日に入ります`);
    if (only) return { ok: true, check: true, id, title: a.ja.title };
    const c = cols(a), k = ['id', 'kind', 'site', ...Object.keys(c)], v = [a.id, a.kind, SITE, ...Object.values(c)], b = k.map((_, i) => `?${i + 1}`).join(', '), x = k.length;
    const rec = (did, note) => env.DB.prepare('INSERT INTO log (article, at, email, name, act, note) SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE EXISTS (SELECT 1 FROM articles WHERE id = ?1 AND updated = ?7)').bind(id, now, u.email, u.name, did, note, c.updated);
    const r = await env.DB.batch([env.DB.prepare(`INSERT INTO articles (${k.join(', ')}) SELECT ${b} WHERE (SELECT COUNT(*) FROM log WHERE act = ?${x + 1} AND at >= ?${x + 2}) < ${PER_DAY} ON CONFLICT (id) DO NOTHING`).bind(...v, DID, day), rec(DID, `ページの記載：${found}`), rec('承認をお願いした', '')]);
    if (!r[0].meta.changes) throw new Oops(409, 'もう記事があります（同時に来ました）');
    return { ok: true, id, state: a.state, title: a.ja.title, mail: await tell(env, u, a, 'ask', '') };
  } catch (e) {
    // 断ったことが、だれにも気づかれないままにならないように、そうたへ知らせる
    if (!only && (e.status === 422 || e.status === 409)) await send(env, u.email, `[でんわん] 自動の申請を断りました：${name || 'ファイル'}`, `見回りが置いた記事の案を、承認待ちに入れませんでした。\n\nファイル：${name || '（名前なし）'}\n理由：${e.message}\n`).catch((x) => console.error(x.message));
    throw e;
  }
}

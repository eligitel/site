// ログイン: Google で本人を確かめる → 登録した人だけ、メールの6桁のコード → 12時間使える
import { b64url, unb64, utf8, random, sha, hmac, same, lock, cookie, setCookie, Oops } from './util.js';
import { send, forget } from './mail.js';
const CODE_LIFE = 10 * 60e3, SESSION = 12 * 3600e3, TRIES = 5, PER_HOUR = 5;
const HOLD = '__Host-cms-google', STEP = '__Host-cms-step', SID = '__Host-cms';

const SEND = 'https://www.googleapis.com/auth/gmail.send';
// mail: true は、コードを送るメールのアカウントが「送信だけ」を許すとき
// 人のログインとメールの送信で、Googleの登録を分けられる。LOGIN_CLIENT_ID がなければ、1つの登録を両方に使う
const client = (env, mail) => (!mail && env.LOGIN_CLIENT_ID ? { id: env.LOGIN_CLIENT_ID, secret: env.LOGIN_CLIENT_SECRET } : { id: env.GOOGLE_CLIENT_ID, secret: env.GOOGLE_CLIENT_SECRET });
export async function start(req, env, mail = false) {
  const o = { m: mail, s: random(), n: random(), v: random(48), t: Date.now() }, body = b64url(utf8(JSON.stringify(o)));
  const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  for (const [k, v] of Object.entries({ client_id: client(env, mail).id, redirect_uri: `${env.ORIGIN}/auth/callback`, response_type: 'code', scope: mail ? `openid email ${SEND}` : 'openid email', state: o.s, nonce: o.n, code_challenge: await sha(o.v), code_challenge_method: 'S256', ...(mail ? { prompt: 'consent', access_type: 'offline', login_hint: env.MAIL_ACCOUNT } : { prompt: 'select_account' }) })) u.searchParams.set(k, v);
  return new Response(null, { status: 302, headers: { Location: u.href, 'Set-Cookie': setCookie(HOLD, `${body}.${await hmac(env.SECRET, body)}`, 600, 'Lax') } });
}
const back = (env, why) => new Response(null, { status: 302, headers: [['Location', `${env.ORIGIN}/#${why}`], ['Set-Cookie', setCookie(HOLD, '', 0, 'Lax')]] });
export async function callback(req, env) {
  const q = new URL(req.url).searchParams, [body, sig = ''] = cookie(req, HOLD).split('.');
  if (!body || !same(sig, await hmac(env.SECRET, body))) return back(env, 'login-again');
  const o = JSON.parse(new TextDecoder().decode(unb64(body)));
  if (Date.now() - o.t > 6e5 || !same(q.get('state') || '', o.s) || !q.get('code')) return back(env, 'login-again');
  const g = client(env, o.m);
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ client_id: g.id, client_secret: g.secret, code: q.get('code'), code_verifier: o.v, grant_type: 'authorization_code', redirect_uri: `${env.ORIGIN}/auth/callback` }) });
  if (!r.ok) return back(env, 'login-again');
  // Google から https で直接受け取った札なので、署名の代わりに中身を確かめる（OpenID Connect Core 3.1.3.7）
  const t = await r.json(), c = JSON.parse(new TextDecoder().decode(unb64(t.id_token.split('.')[1]))), now = Date.now() / 1000;
  if (!['https://accounts.google.com', 'accounts.google.com'].includes(c.iss) || c.aud !== g.id || !(c.exp > now) || !same(String(c.nonce || ''), o.n) || c.email_verified !== true || !c.email) return back(env, 'login-again');
  const email = c.email.toLowerCase();
  if (o.m) { // だれでも開けるが、決めたアカウント本人の許可だけを受け取る
    if (email !== env.MAIL_ACCOUNT.toLowerCase() || !t.refresh_token || !(t.scope || '').split(' ').includes(SEND)) return back(env, 'mail-no');
    await env.DB.prepare("INSERT INTO settings (k, v, at) VALUES ('mail', ?1, ?2) ON CONFLICT (k) DO UPDATE SET v = ?1, at = ?2").bind(await lock(env.SECRET, t.refresh_token), Date.now()).run(); forget(); return back(env, 'mail-ok');
  }
  const u = await env.DB.prepare('SELECT sub FROM users WHERE email = ? AND active = 1').bind(email).first();
  if (!u || !c.sub || (u.sub && u.sub !== c.sub)) return back(env, 'login-unknown');
  let why = 'code', id = '';
  try { id = await challenge(env, email, c.sub); } catch (e) { if (!(e instanceof Oops)) throw e; why = e.status === 429 ? 'login-wait' : 'login-mail'; }
  const res = back(env, why); if (id) res.headers.append('Set-Cookie', setCookie(STEP, id, 3600)); return res;
}
async function challenge(env, email, sub) {
  const now = Date.now(), id = random(), key = await sha(id), code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e6).padStart(6, '0');
  // 1時間に送るのは1人5通まで。数えることと書くことを1つの命令にして、同時に来ても超えないようにする
  const ok = await env.DB.prepare('INSERT INTO sends (email, at) SELECT ?1, ?2 WHERE (SELECT COUNT(*) FROM sends WHERE email = ?1 AND at > ?3) < ?4').bind(email, now, now - 36e5, PER_HOUR).run();
  if (!ok.meta.changes) throw new Oops(429, 'コードを何度も送ったので、1時間ほど待ってからやり直してください');
  await env.DB.batch([
    env.DB.prepare('DELETE FROM challenges WHERE email = ? OR expires < ?').bind(email, now - 36e5),
    env.DB.prepare('DELETE FROM sends WHERE at < ?').bind(now - 864e5),
    env.DB.prepare('DELETE FROM sessions WHERE expires < ?').bind(now),
    env.DB.prepare('INSERT INTO challenges (id, email, sub, code, expires, created) VALUES (?, ?, ?, ?, ?, ?)').bind(key, email, sub, await hmac(env.SECRET, `${key} ${code}`), now + CODE_LIFE, now),
  ]);
  try { await send(env, email, 'Eligitel 記事管理の認証コード', `認証コード：${code}\n\n記事管理の画面に、この6桁を入れてください。10分たつと使えなくなります。\n\n心当たりがないときは、だれにも教えず、サイトの担当者に知らせてください。Eligitelがこのコードを電話やメールで尋ねることはありません。\n`); }
  catch (e) { console.error(e.message); throw new Oops(502, 'メールを送れませんでした。少し待ってからやり直してください'); }
  return id;
}
export async function code(req, env, body) {
  const id = cookie(req, STEP), key = id && await sha(id), typed = String(body.code ?? '').normalize('NFKC').replace(/\s/g, '');
  if (!id) throw new Oops(401, 'はじめからログインし直してください', { again: true });
  // 先に回数を足してから比べる。同時に何度も試しても5回を超えない
  const c = await env.DB.prepare('UPDATE challenges SET tries = tries + 1 WHERE id = ? AND tries < ? AND expires > ? RETURNING email, sub, code, tries').bind(key, TRIES, Date.now()).first();
  if (!c) throw new Oops(410, 'このコードはもう使えません。送り直してください');
  if (!/^\d{6}$/.test(typed) || !same(await hmac(env.SECRET, `${key} ${typed}`), c.code)) throw new Oops(422, c.tries >= TRIES ? '5回まちがえたので、このコードは使えなくなりました。送り直してください' : `コードが違います。あと${TRIES - c.tries}回入れられます`);
  const gone = await env.DB.prepare('DELETE FROM challenges WHERE id = ?').bind(key).run(); if (!gone.meta.changes) throw new Oops(410, 'このコードはもう使えません。送り直してください');
  const u = await env.DB.prepare('UPDATE users SET sub = ?1 WHERE email = ?2 AND active = 1 AND (sub IS NULL OR sub = ?1) RETURNING email, name').bind(c.sub, c.email).first(); if (!u) throw new Oops(403, 'このアドレスでは入れません');
  const sid = random(), now = Date.now();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO sessions (id, email, created, expires) VALUES (?, ?, ?, ?)').bind(await sha(sid), u.email, now, now + SESSION),
    env.DB.prepare("INSERT INTO log (at, email, name, act) VALUES (?, ?, ?, 'ログインした')").bind(now, u.email, u.name),
  ]);
  return { json: { ok: true }, cookies: [setCookie(SID, sid, SESSION / 1000), setCookie(STEP, '', 0)] };
}
export async function resend(req, env) {
  const id = cookie(req, STEP), c = id && await env.DB.prepare('SELECT email, sub FROM challenges WHERE id = ? AND created > ?').bind(await sha(id), Date.now() - 36e5).first();
  if (!c) throw new Oops(401, 'はじめからログインし直してください', { again: true });
  return { json: { ok: true }, cookies: [setCookie(STEP, await challenge(env, c.email, c.sub), 3600)] };
}
export async function who(req, env) { // 止めた人は、ログイン中でもすぐ入れなくなる
  const sid = cookie(req, SID); if (!sid) return null;
  return env.DB.prepare('SELECT u.email, u.name, u.role, u.sites FROM sessions s JOIN users u ON u.email = s.email WHERE s.id = ? AND s.expires > ? AND u.active = 1').bind(await sha(sid), Date.now()).first();
}
export async function logout(req, env) {
  const sid = cookie(req, SID); if (sid) await env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(await sha(sid)).run();
  return { json: { ok: true }, cookies: [setCookie(SID, '', 0)] };
}

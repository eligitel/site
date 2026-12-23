// GitHub へ入れる鍵と、承認の記録に付ける署名の鍵。どちらもサーバーの中で受け取るか作り、暗号にしてデータベースに置く。画面、記録、リポジトリには出さない
import { b64, b64url, utf8, hmac, same, lock, unlock, Oops } from './util.js';
import { jwt, commit } from './github.js';
const api = 'https://api.github.com', H = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'eligitel-cms' };
const get = async (env, k) => { const r = await env.DB.prepare('SELECT v FROM settings WHERE k = ?').bind(k).first(); return r && JSON.parse(await unlock(env.SECRET, r.v)); };
const put = async (env, k, o, sql = 'DO UPDATE SET v = ?2, at = ?3') => env.DB.prepare(`INSERT INTO settings (k, v, at) VALUES (?1, ?2, ?3) ON CONFLICT (k) ${sql}`).bind(k, await lock(env.SECRET, JSON.stringify(o)), Date.now()).run();
let cached = null;
// 鍵を足した env を返す。秘密の値として直接入れてあるときは、そちらを使う
export async function keyed(env) {
  if (env.GH_APP_ID && env.APPROVE_KEY) return env; if (cached) return { ...env, ...cached };
  const g = await get(env, 'github'), a = await get(env, 'approve'), k = { GH_APP_ID: g && String(g.id), GH_PRIVATE_KEY: g?.pem, GH_INSTALLATION_ID: g?.installation, APPROVE_KEY: a?.key };
  if (g?.installation && a?.done) cached = k; return { ...env, ...k };
}
const state = async (env, t = Date.now() + 6e5) => `${t}.${await hmac(env.SECRET, `github ${t}`)}`;
const ok = async (env, s) => { const t = +(s || '').split('.')[0]; return t > Date.now() && same(s, await state(env, t)); };
const page = (body, form = '') => new Response(`<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>GitHubとつなぐ</title><body>${body}</body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': `default-src 'none'; form-action ${form || "'none'"}; frame-ancestors 'none'; base-uri 'none'`, 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow' } });
const esc = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

// 1. 承認する人が開くと、このリポジトリに記事を書き込むだけのアプリを GitHub に作るボタンが出る
// 2. 作ったアプリを、GitHub の画面でリポジトリ1つに入れる
// 3. もう一度開くと、範囲を確かめ、署名の鍵を作って、確かめるための鍵（見えてよい）をリポジトリに置く
export async function github(env) {
  const g = await get(env, 'github');
  if (!g) {
    const m = { name: `eligitel-cms-${b64url(crypto.getRandomValues(new Uint8Array(4))).replace(/[-_]/g, 'x').toLowerCase()}`, url: env.ORIGIN, redirect_url: `${env.ORIGIN}/setup/github/done`, public: false, hook_attributes: { url: `${env.ORIGIN}/none`, active: false }, default_permissions: { contents: 'write' }, default_events: [] };
    return page(`<h1>GitHubとつなぐ</h1><p>承認した記事を ${esc(env.GH_REPO)} に書き込むためのアプリを、GitHubに作ります。</p><form method="post" action="https://github.com/settings/apps/new?state=${encodeURIComponent(await state(env))}"><input type="hidden" name="manifest" value="${esc(JSON.stringify(m))}"><button>アプリを作る</button></form>`, 'https://github.com');
  }
  const r = await fetch(`${api}/repos/${env.GH_REPO}/installation`, { headers: { ...H, Authorization: `Bearer ${await jwt({ GH_APP_ID: String(g.id), GH_PRIVATE_KEY: g.pem })}` } });
  if (r.status === 404) return page(`<h1>あと1つ</h1><p>作ったアプリを、${esc(env.GH_REPO)} だけに入れてください。入れたら、この画面を開き直します。</p><p><a href="https://github.com/apps/${encodeURIComponent(g.slug)}/installations/new">GitHubでアプリを入れる</a></p>`);
  if (!r.ok) throw new Error(`github installation ${r.status}`);
  const i = await r.json(), wide = Object.entries(i.permissions).filter(([k, v]) => !(k === 'contents' && v === 'write') && !(k === 'metadata' && v === 'read'));
  if (wide.length || i.repository_selection !== 'selected') throw new Oops(409, 'アプリの範囲が広すぎます。リポジトリを1つだけ選び直してください');
  await put(env, 'github', { ...g, installation: i.id }); cached = null;
  const k = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']), out = async (f, x) => b64(new Uint8Array(await crypto.subtle.exportKey(f, x)));
  await put(env, 'approve', { key: await out('pkcs8', k.privateKey), pub: await out('spki', k.publicKey), done: false }, 'DO NOTHING'); // 前に作った鍵があれば、それを使い続ける
  const a = await get(env, 'approve');
  if (!a.done) { await commit(await keyed(env), { put: { 'approvals/key.pub': `-----BEGIN PUBLIC KEY-----\n${a.pub}\n-----END PUBLIC KEY-----\n` }, message: '承認の記録を確かめる鍵を足す' }); await put(env, 'approve', { ...a, done: true }); }
  return page('<h1>つながりました</h1><p>承認した記事を、サイトへ送れます。</p>');
}
// GitHub がアプリを作ったあと、1回だけ使える番号を持って戻ってくる。鍵はサーバーが直接受け取る
export async function made(req, env) {
  const q = new URL(req.url).searchParams, c = q.get('code') || ''; if (!(await ok(env, q.get('state'))) || !/^[\w-]{1,100}$/.test(c)) throw new Oops(403, 'はじめからやり直してください');
  const r = await fetch(`${api}/app-manifests/${c}/conversions`, { method: 'POST', headers: H }); if (!r.ok) throw new Oops(502, 'GitHubから受け取れませんでした。はじめからやり直してください');
  const j = await r.json(), x = await put(env, 'github', { id: j.id, slug: j.slug, pem: j.pem }, 'DO NOTHING'); if (!x.meta.changes) throw new Oops(409, 'もうつながっています');
  return page(`<h1>あと1つ</h1><p>作ったアプリを、${esc(env.GH_REPO)} だけに入れてください。「Only select repositories」を選びます。</p><p><a href="https://github.com/apps/${encodeURIComponent(j.slug)}/installations/new">GitHubでアプリを入れる</a></p>`);
}

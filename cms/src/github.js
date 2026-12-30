// 承認された記事だけを、サイトのリポジトリへ1つの変更として入れる。GitHub App の、この1か所だけに効く短い鍵を使う
import { b64, b64url, unb64, utf8, Oops } from './util.js';
import { SITES, HOME } from '../public/shared/sites.js';
let cached = {}; // リポジトリごとの短い鍵
// サイトを選ぶ。eligitel だけは、これまでどおり設定（GH_REPO）の場所を使う
export const at = (env, site) => (site === HOME ? env : { ...env, GH_REPO: SITES[site].repo, OTHER: SITES[site].name });
const api = 'https://api.github.com', head = (t) => ({ Authorization: `Bearer ${t}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'eligitel-cms' });

// GitHub が渡す鍵は PKCS#1。Web の標準の形（PKCS#8）に包み直す
export function pkcs8(pem) {
  const der = unb64(pem.replace(/\\n/g, '\n').replace(/-----[^-]+-----|\s/g, '')); if (/BEGIN PRIVATE KEY/.test(pem)) return der;
  const len = (n) => (n < 128 ? [n] : n < 256 ? [0x81, n] : [0x82, n >> 8, n & 255]), wrap = (t, b) => [t, ...len(b.length), ...b];
  return new Uint8Array(wrap(0x30, [2, 1, 0, 0x30, 13, 6, 9, 42, 134, 72, 134, 247, 13, 1, 1, 1, 5, 0, ...wrap(4, [...der])]));
}
export async function jwt(env, now = Date.now()) {
  const t = Math.floor(now / 1000), part = (o) => b64url(utf8(JSON.stringify(o))), s = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({ iat: t - 60, exp: t + 540, iss: env.GH_APP_ID })}`;
  const k = await crypto.subtle.importKey('pkcs8', pkcs8(env.GH_PRIVATE_KEY), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  return `${s}.${b64url(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', k, utf8(s))))}`;
}
async function token(env) {
  const c = cached[env.GH_REPO]; if (c?.until > Date.now()) return c.token;
  const r = await fetch(`${api}/app/installations/${env.GH_INSTALLATION_ID}/access_tokens`, { method: 'POST', headers: head(await jwt(env)), body: JSON.stringify({ repositories: [env.GH_REPO.split('/')[1]], permissions: { contents: 'write' } }) });
  if (env.OTHER && (r.status === 422 || r.status === 404)) throw new Oops(409, `${env.OTHER}のサイトとは、まだつながっていません。そうたに知らせてください`);
  if (!r.ok) throw new Error(`github token ${r.status}`);
  const j = await r.json(); cached[env.GH_REPO] = { token: j.token, until: Date.parse(j.expires_at) - 12e4 };
  return j.token;
}
async function call(env, method, path, body, accept) {
  const r = await fetch(`${api}/repos/${env.GH_REPO}/${path}`, { method, headers: { ...head(await token(env)), ...(accept ? { Accept: accept } : {}) }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
  if (r.status === 401) delete cached[env.GH_REPO];
  return r;
}
const json = async (p, what) => { const r = await p; if (!r.ok) throw Object.assign(new Error(`github ${what} ${r.status}`), { status: r.status }); return r.json(); };

// 写真を1枚ずつ先に送る（1回の処理に使える時間が短いので、分けて送る）。まだどのページにも出ない
export const blob = async (env, base64) => (await json(call(env, 'POST', 'git/blobs', `{"encoding":"base64","content":"${base64}"}`), 'blob')).sha;

// put: { 場所: 文章 }、pics: { 場所: 写真の番号 }、drop: [場所]、was: { 場所: 前に見たときの番号（なかったら空） }。was と違っていたら、ほかで直されているので止める（前の送りが、返事だけ届かずに入っていたときは、同じ内容なので進む）
export async function commit(env, { put = {}, pics = {}, drop = [], was = {}, message }) {
  const branch = env.GH_BRANCH || 'main';
  for (let i = 0; i < 4; i++) {
    const at = (await json(call(env, 'GET', `git/ref/heads/${branch}`), 'ref')).object.sha, base = (await json(call(env, 'GET', `git/commits/${at}`), 'commit')).tree.sha;
    for (const [p, sha] of Object.entries(was)) { const r = await call(env, 'GET', `contents/${encodeURI(p)}?ref=${at}`, undefined, 'application/vnd.github.object+json'); if (!r.ok && r.status !== 404) throw new Error(`github contents ${r.status}`); const now = r.ok ? (await r.json()).sha : ''; if (now !== sha && !(p in put && now === await gitSha(put[p]))) throw new Oops(409, `サイトのほうで、この記事が先に直されています。${env.OTHER || ''}の一覧の「サイトの内容を読み直す」を${env.WHO || 'そうた'}が押してから、もう一度進めてください`); }
    const gone = []; for (const p of drop) { const r = await call(env, 'GET', `contents/${encodeURI(p)}?ref=${at}`, undefined, 'application/vnd.github.object+json'); if (r.ok) gone.push(p); else if (r.status !== 404) throw new Error(`github contents ${r.status}`); await r.body?.cancel(); }
    const f = (path, o) => ({ path, mode: '100644', type: 'blob', ...o });
    const tree = [...Object.entries(put).map(([p, content]) => f(p, { content })), ...Object.entries(pics).map(([p, sha]) => f(p, { sha })), ...gone.map((p) => f(p, { sha: null }))];
    if (!tree.length) return at;
    const t = await json(call(env, 'POST', 'git/trees', { base_tree: base, tree }), 'tree'); if (t.sha === base) return at; // もう入っている
    const c = await json(call(env, 'POST', 'git/commits', { message, tree: t.sha, parents: [at] }), 'commit');
    const r = await call(env, 'PATCH', `git/refs/heads/${branch}`, { sha: c.sha, force: false }); if (r.ok) return c.sha;
    if (r.status !== 409 && r.status !== 422) throw new Error(`github update ${r.status}`); // 同時に別の変更が入ったときだけ、やり直す
  }
  throw new Error('github busy');
}
// お知らせのファイルの一覧。{ 名前: ファイルの番号 } を日英で返す
export async function newsTree(env) {
  const ref = (await json(call(env, 'GET', `git/ref/heads/${env.GH_BRANCH || 'main'}`), 'ref')).object.sha, root = (await json(call(env, 'GET', `git/commits/${ref}`), 'commit')).tree.sha;
  const open = async (sha) => Object.fromEntries((await json(call(env, 'GET', `git/trees/${sha}`), 'tree')).tree.map((t) => [t.path, t.sha])), c = await open((await open(root)).content), md = (o) => Object.fromEntries(Object.entries(o).filter(([k]) => k.endsWith('.md')).map(([k, v]) => [k.slice(0, -3), v]));
  return { ja: md(await open(c.news)), en: md(await open((await open(c.en)).news)) };
}
export const readBlob = async (env, sha) => { const r = await call(env, 'GET', `git/blobs/${sha}`, undefined, 'application/vnd.github.raw+json'); if (!r.ok) throw new Error(`github blob ${r.status}`); return r.text(); };
// GitHub が付けるファイルの番号と同じもの
export async function gitSha(s) { const b = utf8(s), h = utf8(`blob ${b.length}\0`), x = new Uint8Array(h.length + b.length); x.set(h); x.set(b, h.length); return [...new Uint8Array(await crypto.subtle.digest('SHA-1', x))].map((v) => v.toString(16).padStart(2, '0')).join(''); }
// 今のサイトから移した写真は、リポジトリから読む
export async function picture(env, path) {
  const r = await call(env, 'GET', `contents/static/images/${path}?ref=${env.GH_BRANCH || 'main'}`, undefined, 'application/vnd.github.raw+json'); if (!r.ok) throw new Oops(404, '写真が見つかりません'); return r.body;
}
export const _reset = () => { cached = {}; };
export { b64 };

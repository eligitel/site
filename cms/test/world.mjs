// 手元だけの試験の世界。サーバーは本物と同じ実行環境（workerd）で動かし、Google・メール・GitHub・公開先は見せかけにする
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto'; import { execFileSync } from 'node:child_process';
import { build } from 'esbuild'; import { Miniflare, Response, convertV4MiniflareOptions } from 'miniflare';
import { sql, base, seed as pieces } from '../tools/import.mjs';
const HERE = path.dirname(new URL(import.meta.url).pathname), CMS = path.join(HERE, '..'), SITE = path.join(CMS, '..');
export const ORIGIN = 'https://cms.test', WWW = 'https://www.test';
const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs1', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const ed = crypto.generateKeyPairSync('ed25519'), APPROVE_KEY = ed.privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'), APPROVE_PUB = ed.publicKey.export({ type: 'spki', format: 'pem' });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' };
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

export async function world({ seed = false, mail = true, blank = false, env = {}, others = {}, users = [['writer@example.com', '窓口一', 'writer'], ['writer2@example.com', '窓口二', 'writer'], ['checker@example.com', '確認担当', 'checker'], ['approver@example.com', '承認担当', 'approver']] } = {}) {
  const w = { mails: [], google: { email: '' }, fail: {}, www: {}, grant: {}, calls: [], version: {}, claims: {} };
  /* 見せかけのGitHub */
  const sha = (s) => crypto.createHash('sha1').update(s).digest('hex'), repos = w.repos = {};
  const makeGit = (dir, dirs, extra) => {
    const git = { blobs: new Map(), trees: new Map(), commits: new Map(), dirs: new Map(), ref: '', log: [], dir };
    const tree = git.tree = (m) => { const id = sha(JSON.stringify([...m].sort())); git.trees.set(id, m); return id; }, blob = git.blob = (b) => { const id = sha(Buffer.concat([Buffer.from(`blob ${b.length}\0`), b])); git.blobs.set(id, b); return id; };
    git.commit = (m, message, parents) => { const id = sha(m + message + parents); git.commits.set(id, { tree: m, message, parents }); return id; };
    git.files = () => git.trees.get(git.commits.get(git.ref).tree); git.read = (p) => { const s = git.files().get(p); return s && git.blobs.get(s); };
    git.push = (p, text, message) => { const m = new Map(git.files()); if (text === null) m.delete(p); else m.set(p, blob(Buffer.from(text))); git.ref = git.commit(tree(m), message, [git.ref]); };
    // フォルダーの一覧。番号は「どの木の、どのフォルダーか」から作る
    git.list = (id) => { const [t, at] = git.trees.has(id) ? [id, ''] : git.dirs.get(id) || []; if (!t) return null; const out = new Map(); for (const [p, s] of git.trees.get(t)) if (p.startsWith(at)) { const [h, ...rest] = p.slice(at.length).split('/'); if (!rest.length) out.set(h, { path: h, type: 'blob', sha: s }); else { const d = sha(`${t} ${at}${h}/`); git.dirs.set(d, [t, `${at}${h}/`]); out.set(h, { path: h, type: 'tree', sha: d }); } } return [...out.values()]; };
    const first = new Map(); for (const d of dirs) for (const f of fs.readdirSync(path.join(dir, d), { recursive: true })) { const p = path.join(dir, d, f); if (fs.statSync(p).isFile()) first.set(`${d}/${f}`, blob(fs.readFileSync(p))); }
    for (const [p, t] of Object.entries(extra)) first.set(p, blob(Buffer.from(t))); git.ref = git.commit(tree(first), 'はじめ', []); return git;
  };
  const git = w.git = repos['eligitel/site'] = makeGit(SITE, seed ? ['content', 'static/images'] : [], { 'approvals/key.pub': APPROVE_PUB, ...(seed ? { 'approvals/base.json': JSON.stringify(base()) } : {}) });
  for (const [s, dir] of Object.entries(others)) repos[`eligitel/${s}-site`] = makeGit(dir, ['content/news', 'content/en/news'], {});
  const github = async (req, u) => {
    const auth = (req.headers.get('Authorization') || '').replace('Bearer ', ''), p = u.pathname; if (w.fail.github) return json({ message: 'down' }, 503); if (!req.headers.get('User-Agent')) return json({}, 403);
    if (p === '/app/installations/77/access_tokens') { const [h, b, s] = auth.split('.'); if (!crypto.verify('RSA-SHA256', Buffer.from(`${h}.${b}`), publicKey, Buffer.from(s, 'base64url'))) return json({ message: 'bad jwt' }, 401); const c = JSON.parse(Buffer.from(b, 'base64url')); if (c.iss !== '123' || c.exp - c.iat > 660) return json({}, 401); w.scope = await req.json(); if (w.scope.repositories.some((r) => !repos[`eligitel/${r}`] || w.apart?.includes(r))) return json({}, 422); return json({ token: `ghs_${w.scope.repositories[0]}`, expires_at: new Date(Date.now() + 36e5).toISOString() }, 201); }
    const signed = () => { const [h, b, g] = auth.split('.'); return g && crypto.verify('RSA-SHA256', Buffer.from(`${h}.${b}`), publicKey, Buffer.from(g, 'base64url')) && JSON.parse(Buffer.from(b, 'base64url')).iss === '123'; };
    if (p === '/app-manifests/abc123/conversions' && !w.used) { w.used = true; return json({ id: 123, slug: 'eligitel-cms-x', pem: privateKey }, 201); }
    if (p === '/repos/eligitel/site/installation') return !signed() ? json({}, 401) : w.installed ? json({ id: 77, repository_selection: 'selected', permissions: { contents: 'write', metadata: 'read' }, ...w.installed }) : json({}, 404);
    const rp = /^\/repos\/(eligitel\/([\w-]+))\/(.*)$/.exec(p); if (!rp || auth !== `ghs_${rp[2]}` || !repos[rp[1]]) return json({}, 401); const git = repos[rp[1]], { tree, blob } = git, q = rp[3], body = req.method === 'GET' ? null : await req.json(); w.calls.push(`${req.method} ${q}`);
    if (q === 'git/ref/heads/main') return json({ object: { sha: git.ref } });
    if (q.startsWith('git/commits/')) return json({ tree: { sha: git.commits.get(q.slice(12)).tree } });
    if (q.startsWith('git/trees/')) { const L = git.list(q.slice(10)); return L ? json({ tree: L }) : json({}, 404); }
    if (q.startsWith('git/blobs/')) { const b = git.blobs.get(q.slice(10)); return b ? new Response(b) : json({}, 404); }
    if (q === 'git/blobs') return json({ sha: blob(Buffer.from(body.content, 'base64')) }, 201);
    if (q === 'git/trees') { const m = new Map(git.trees.get(body.base_tree)); for (const t of body.tree) { if (t.sha === null) { if (!m.has(t.path)) return json({ message: 'no path' }, 422); m.delete(t.path); } else { const s = t.sha || blob(Buffer.from(t.content)); if (!git.blobs.has(s)) return json({ message: 'no blob' }, 422); m.set(t.path, s); } } return json({ sha: tree(m) }, 201); }
    if (q === 'git/commits') return json({ sha: git.commit(body.tree, body.message, body.parents) }, 201);
    if (q === 'git/refs/heads/main') { if (w.race) { const r = w.race; w.race = null; r(); } if (git.commits.get(body.sha).parents[0] !== git.ref) return json({ message: 'not fast forward' }, 422); git.ref = body.sha; git.log.push(git.commits.get(body.sha).message); if (w.fail.lost) { w.fail.lost = false; return json({}, 502); } return json({}); }
    if (q.startsWith('contents/')) { const b = git.read(decodeURIComponent(q.slice(9))); return !b ? json({}, 404) : /raw/.test(req.headers.get('Accept')) ? new Response(b) : json({ type: 'file', sha: git.files().get(decodeURIComponent(q.slice(9))) }); }
    return json({}, 404);
  };
  const out = async (req) => {
    const u = new URL(req.url);
    if (u.host === 'oauth2.googleapis.com') { const f = new URLSearchParams(await req.text()); if (f.get('grant_type') === 'refresh_token') return f.get('refresh_token') === 'rt' && f.get('client_id') === 'google-id' ? json({ access_token: 'mt', expires_in: 3600 }) : json({}, 400);
      if (f.get('code') !== 'good' || crypto.createHash('sha256').update(f.get('code_verifier')).digest('base64url') !== w.google.challenge || f.get('client_secret') !== (f.get('client_id') === 'login-id' ? 'ls' : 'gs')) return json({}, 400);
      const b = (o) => Buffer.from(JSON.stringify(o)).toString('base64url'); return json({ ...w.grant, id_token: `${b({})}.${b({ iss: 'https://accounts.google.com', aud: f.get('client_id'), exp: Date.now() / 1000 + 600, nonce: w.google.nonce, sub: 'g-' + w.google.email, email: w.google.email, email_verified: true, ...w.claims })}.x` }); }
    if (u.host === 'gmail.googleapis.com') { if (w.fail.mail) return json({}, 500); if (req.headers.get('Authorization') !== 'Bearer mt') return json({}, 401); const raw = Buffer.from((await req.json()).raw, 'base64url').toString(), [h, b] = raw.split('\r\n\r\n'); w.mails.push({ head: h, to: /^To: <(.*)>$/m.exec(h)[1], subject: h.match(/^Subject: ([\s\S]*?)\r\n(?! )/m)[1].split(/\r\n /).map((x) => Buffer.from(/B\?(.*)\?=/.exec(x)[1], 'base64').toString()).join(''), text: Buffer.from(b, 'base64').toString() }); return json({ id: '1' }); }
    if (u.host === 'api.github.com') return github(req, u);
    if (u.host === 'www.googleapis.com' && u.pathname === '/oauth2/v3/certs') { w.certReads = (w.certReads || 0) + 1; return w.fail.certs ? json({}, 500) : json({ keys: w.certs || [] }); }
    if (u.origin === WWW && u.pathname === '/version.json') return json(w.version);
    if (w.www[u.origin]) { const f = path.join(w.www[u.origin], u.pathname); return fs.existsSync(f) && fs.statSync(f).isFile() ? new Response(fs.readFileSync(f), { headers: { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' } }) : new Response('なし', { status: 404 }); }
    return json({ unexpected: req.url }, 599);
  };
  const seeds = blank ? await pieces() : [];
  const js = (await build({ entryPoints: [path.join(CMS, 'src/main.js')], bundle: true, format: 'esm', write: false, external: ['cloudflare:workers'] })).outputFiles[0].text;
  const mf = w.mf = new Miniflare(convertV4MiniflareOptions({ modules: true, script: js, compatibilityDate: '2026-12-01', d1Databases: ['DB'], outboundService: out,
    bindings: { ORIGIN, SITE_ORIGIN: WWW, SECRET: 'secret-for-test', GOOGLE_CLIENT_ID: 'google-id', GOOGLE_CLIENT_SECRET: 'gs', MAIL_ACCOUNT: 'Sender@example.com', MAIL_FROM: 'from@example.com', GH_APP_ID: '123', GH_INSTALLATION_ID: '77', GH_PRIVATE_KEY: privateKey, GH_REPO: 'eligitel/site', GH_BRANCH: 'main', APPROVE_KEY, ...env },
    serviceBindings: { ASSETS: (req) => { let p = new URL(req.url).pathname; if (p === '/') p = '/index.html'; const n = /^\/seed\/(\d+)\.json$/.exec(p); if (n) return seeds[n[1]] ? json(seeds[n[1]]) : new Response('なし', { status: 404 }); const f = path.join(CMS, 'public', path.normalize(p)); return fs.existsSync(f) && fs.statSync(f).isFile() ? new Response(fs.readFileSync(f), { headers: { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' } }) : new Response('なし', { status: 404 }); } } }));
  const db = w.db = await mf.getD1Database('DB'), run = async (s) => { const L = s.replace(/^\s*--.*$/gm, '').replace(/--[^\n']*$/gm, '').split(/;\s*\n/).map((x) => x.trim()).filter(Boolean); for (let i = 0; i < L.length; i += 40) await db.batch(L.slice(i, i + 40).map((x) => db.prepare(x))); };
  if (blank) users = []; else await run(fs.readFileSync(path.join(CMS, 'schema.sql'), 'utf8')); if (seed && !blank) { const s = (await sql()).split(/;\n(?=INSERT|UPDATE|$)/).filter((x) => x.trim()); for (let i = 0; i < s.length; i += 30) await db.batch(s.slice(i, i + 30).map((x) => db.prepare(x))); }
  for (const u of users) await db.prepare("INSERT INTO users (email, name, role, active, added_at, added_by) VALUES (?, ?, ?, 1, 0, '')").bind(...u).run();
  /* 1人分のブラウザ */
  w.browser = () => { const jar = new Map(), b = { jar,
    async fetch(p, o = {}) { const r = await mf.dispatchFetch(p.startsWith('http') ? p : ORIGIN + p, { redirect: 'manual', ...o, headers: { ...(o.method && o.method !== 'GET' ? { Origin: ORIGIN, 'X-CMS': '1' } : {}), Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '), ...o.headers } }); for (const c of r.headers.getSetCookie()) { const [kv, ...a] = c.split('; '), i = kv.indexOf('='); if (!a.includes('Secure') || !a.includes('HttpOnly') || !a.includes('Path=/')) throw new Error('クッキーの守りが足りない ' + c); if (a.includes('Max-Age=0')) jar.delete(kv.slice(0, i)); else jar.set(kv.slice(0, i), kv.slice(i + 1)); } return r; },
    async api(m, p, body) { const r = await b.fetch('/api/' + p, { method: m, ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }) }); return { status: r.status, ...(await r.json()) }; },
    async google(email, tweak = {}) { const u = new URL((await b.fetch(tweak.at || '/auth/start')).headers.get('Location')); w.google = { email, nonce: u.searchParams.get('nonce'), challenge: u.searchParams.get('code_challenge') }; w.authUrl = u; return (await b.fetch(`/auth/callback?code=${tweak.code || 'good'}&state=${tweak.state || u.searchParams.get('state')}`)).headers.get('Location'); },
    async login(email) { const l = await b.google(email); if (l !== `${ORIGIN}/#code`) throw new Error(l); const r = await b.api('POST', 'code', { code: w.code() }); if (r.status !== 200) throw new Error(JSON.stringify(r)); return b; } }; return b; };
  w.connect = async (email = 'sender@example.com', grant = { refresh_token: 'rt', scope: 'openid https://www.googleapis.com/auth/gmail.send email' }) => { w.grant = grant; const l = await w.browser().google(email, { at: '/auth/mail' }); w.grant = {}; return l; };
  w.code = () => /認証コード：(\d{6})/.exec(w.mails.at(-1).text)[1];
  w.as = (email) => w.browser().login(email);
  if (mail && !blank) await w.connect();
  // リポジトリの今の中身からサイトを組み立て、公開先に置く
  w.deploy = () => { const t = w.site ||= fs.mkdtempSync(path.join(os.tmpdir(), 'site-')); for (const d of ['src', 'cms/public/shared', 'static/fonts', 'static/logo.svg', 'build.mjs']) fs.cpSync(path.join(SITE, d), path.join(t, d), { recursive: true }); for (const d of ['content', 'approvals', 'dist']) fs.rmSync(path.join(t, d), { recursive: true, force: true }); fs.rmSync(path.join(t, 'static/images'), { recursive: true, force: true }); for (const [p, s] of git.files()) { fs.mkdirSync(path.dirname(path.join(t, p)), { recursive: true }); fs.writeFileSync(path.join(t, p), git.blobs.get(s)); } execFileSync('node', ['build.mjs'], { cwd: t, stdio: 'pipe', env: { ...process.env, CF_PAGES: '1' } }); w.version = JSON.parse(fs.readFileSync(path.join(t, 'dist/version.json'))); return path.join(t, 'dist'); };
  // ほかのサイトの GitHub の中身で、そのサイトを本当に組み立てて公開先に置く
  w.deployTo = (site, url, env = {}) => { const g = repos[`eligitel/${site}-site`], t = w.temps[site] ||= fs.mkdtempSync(path.join(os.tmpdir(), `${site}-`)); fs.cpSync(fs.realpathSync(g.dir), t, { recursive: true, filter: (f) => !/[/\\](dist|\.git|node_modules)$/.test(f) }); for (const d of ['content/news', 'content/en/news']) fs.rmSync(path.join(t, d), { recursive: true, force: true }); for (const [p, s] of g.files()) { fs.mkdirSync(path.dirname(path.join(t, p)), { recursive: true }); fs.writeFileSync(path.join(t, p), g.blobs.get(s)); } execFileSync('node', ['build.mjs'], { cwd: t, stdio: 'pipe', env: { ...process.env, ...env } }); return (w.www[url] = path.join(t, 'dist')); };
  w.temps = {}; w.end = async () => { for (const t of Object.values(w.temps)) fs.rmSync(t, { recursive: true, force: true }); await mf.dispose(); if (w.site) fs.rmSync(w.site, { recursive: true, force: true }); };
  return w;
}
// 小さなJPEG。exif: true なら撮影場所などが入る部分を付ける
export function jpeg(exif = false) { const h = Buffer.from('ffd8ffe000104a46494600010100000100010000', 'hex'), e = Buffer.from('ffe1000a45786966000041' + '42', 'hex'), sof = Buffer.from('ffc0000b080010002001011100', 'hex'), sos = Buffer.from('ffda0008010100003f00d2cf20ffd9', 'hex'); const b = Buffer.concat([h, ...(exif ? [e] : []), sof, sos]); return Buffer.concat([b, Buffer.alloc((3 - (b.length % 3)) % 3)]).toString('base64'); }

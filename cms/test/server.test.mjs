import test, { after, before } from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path';
import { world, ORIGIN, jpeg } from './world.mjs';
const W = 'writer@example.com', C = 'checker@example.com', A = 'approver@example.com'; let w, desk, chk, boss;
before(async () => { w = await world({ seed: true }); desk = await w.as(W); chk = await w.as(C); boss = await w.as(A); }); after(() => w.end());
const get = async (b, id) => (await b.api('GET', `articles/${id}`)), rev = async (b, id) => (await get(b, id)).article.rev;
const put = async (b, id, change) => { const r = await b.api('PUT', `articles/${id}`, { rev: await rev(b, id), change }); assert.equal(r.status, 200, JSON.stringify(r)); return r; };
const step = async (b, id, name, o = {}) => b.api('POST', `articles/${id}/step`, { name, rev: await rev(b, id), ...o });
const good = async (...a) => { const r = await step(...a); assert.equal(r.status, 200, `${a[2]} ${JSON.stringify(r)}`); return r; };
const draft = async (kind = 'news', T = '題名') => { const { article: { id } } = await desk.api('POST', 'articles', { kind }); await put(desk, id, { date: '2026-12-24', ja: { title: T, body: '本文です。' } }); return id; };
const ready = async (kind, T) => { const id = await draft(kind, T); await good(desk, id, 'submit'); await put(chk, id, { en: { title: 'Title', body: 'Body.' }, enOk: true }); await good(chk, id, 'ask'); return id; };

test('ログイン：登録した人だけ。Googleのあと、メールのコードが要る', async () => {
  const b = w.browser(); assert.equal((await b.api('GET', 'me')).status, 401);
  assert.equal(await b.google('stranger@example.com'), `${ORIGIN}/#login-unknown`); const n = w.mails.length;
  assert.equal(await b.google(W), `${ORIGIN}/#code`); assert.equal(w.mails.length, n + 1); assert.equal(w.mails.at(-1).to, W); assert.equal(w.mails.at(-1).subject, 'Eligitel 記事管理の認証コード');
  assert.equal((await b.api('GET', 'me')).status, 401, 'コードの前は入れない'); assert.equal(w.authUrl.searchParams.get('scope'), 'openid email');
  const c = w.code(), full = c.replace(/\d/g, (d) => String.fromCharCode(0xff10 + +d)); assert.equal((await b.api('POST', 'code', { code: full })).status, 200, '全角でも入れる'); assert.equal((await b.api('GET', 'me')).me.role, 'writer');
  assert.equal((await w.browser().api('POST', 'code', { code: c })).status, 401);
});
test('ログイン：すり替えた state、別の札、期限切れ、未確認のメールは通らない', async () => {
  assert.equal(await w.browser().google(W, { state: 'x' }), `${ORIGIN}/#login-again`); assert.equal(await w.browser().google(W, { code: 'bad' }), `${ORIGIN}/#login-again`);
  for (const c of [{ aud: 'other' }, { iss: 'https://evil.example' }, { exp: 1 }, { nonce: 'x' }, { email_verified: false }]) { w.claims = c; assert.equal(await w.browser().google(W), `${ORIGIN}/#login-again`, JSON.stringify(c)); } w.claims = {};
  const b = w.browser(); await b.fetch('/auth/start'); b.jar.set('__Host-cms-google', b.jar.get('__Host-cms-google').replace(/^./, 'x')); assert.equal((await b.fetch('/auth/callback?code=good&state=y')).headers.get('Location'), `${ORIGIN}/#login-again`);
});
test('ログイン用とメール送信用でGoogleの登録を分けても、どちらも動き、別の札は通らない', async () => {
  const x = await world({ mail: false, env: { LOGIN_CLIENT_ID: 'login-id', LOGIN_CLIENT_SECRET: 'ls' } }); try {
    assert.equal(await x.connect(), `${ORIGIN}/#mail-ok`); assert.equal(x.authUrl.searchParams.get('client_id'), 'google-id');
    assert.equal(await x.browser().google(W), `${ORIGIN}/#code`); assert.equal(x.authUrl.searchParams.get('client_id'), 'login-id'); assert.equal(x.authUrl.searchParams.get('scope'), 'openid email'); assert.equal(x.mails.at(-1).to, W);
    x.claims = { aud: 'google-id' }; assert.equal(await x.browser().google(W), `${ORIGIN}/#login-again`); x.claims = {};
  } finally { await x.end(); }
});
test('メールの送信は、決めたアカウント本人が許したときだけつながる。鍵はそのまま残さない', async () => {
  const x = await world({ mail: false }); try {
    assert.equal(await x.browser().google(W), `${ORIGIN}/#login-mail`, 'つなぐ前'); assert.equal(await x.connect(W), `${ORIGIN}/#mail-no`); assert.equal(await x.connect('sender@example.com', { refresh_token: 'rt', scope: 'openid email' }), `${ORIGIN}/#mail-no`); assert.equal((await x.db.prepare('SELECT COUNT(*) n FROM settings').first()).n, 0);
    assert.equal(await x.connect(), `${ORIGIN}/#mail-ok`); assert.equal(x.authUrl.searchParams.get('access_type'), 'offline'); assert.match((await x.db.prepare('SELECT v FROM settings').first()).v, /^[\w-]{16}\.[\w-]{24}$/); assert.equal(await x.browser().google(W), `${ORIGIN}/#code`); assert.equal(x.mails.at(-1).to, W);
  } finally { await x.end(); }
});
test('同じアドレスでも、はじめに入った人と別のGoogleアカウントなら断る', async () => { w.claims = { sub: 'someone-else' }; assert.equal(await w.browser().google(W), `${ORIGIN}/#login-unknown`); w.claims = {}; assert.equal(await w.browser().google(W), `${ORIGIN}/#code`); });
test('コード：同時に試しても5回まで。正しいコードも使えなくなる。1時間に5通まで', async () => {
  const b = w.browser(), m = 'writer2@example.com'; await b.google(m); const c = w.code(), no = c === '000000' ? '111111' : '000000';
  const r = await Promise.all(Array.from({ length: 12 }, () => b.api('POST', 'code', { code: no }))); assert.equal(r.filter((x) => x.status === 422).length, 5); assert.equal((await b.api('POST', 'code', { code: c })).status, 410);
  const s = []; for (let i = 0; i < 6; i++) s.push((await b.api('POST', 'resend')).status); assert.deepEqual(s, [200, 200, 200, 200, 429, 429]); assert.equal(await b.google(m), `${ORIGIN}/#login-wait`);
  await w.db.prepare('UPDATE challenges SET expires = 1').run(); assert.equal((await b.api('POST', 'code', { code: w.code() })).status, 410, '10分すぎ');
  const keep = await w.db.prepare('SELECT * FROM challenges').first(); assert.ok(!JSON.stringify(keep).includes(w.code()), 'コードをそのまま残さない');
});
test('ほかのサイトからの操作と、ログインなしの操作を断る', async () => {
  for (const h of [{ Origin: 'https://evil.example' }, { 'X-CMS': '' }]) assert.equal((await desk.fetch('/api/articles', { method: 'POST', body: '{"kind":"news"}', headers: h })).status, 403);
  for (const [m, p] of [['GET', 'articles'], ['POST', 'articles'], ['GET', 'users'], ['GET', 'photos/abc'], ['GET', 'moved/news/20261105-1.jpg'], ['POST', 'look']]) assert.equal((await w.browser().fetch('/api/' + p, { method: m, ...(m === 'POST' ? { body: '{}' } : {}) })).status, 401, p);
  const r = await w.browser().fetch('/'); assert.match(r.headers.get('Content-Security-Policy'), /default-src 'none'/); assert.equal(r.headers.get('X-Frame-Options'), 'DENY'); assert.equal((await w.browser().fetch('https://other.test/')).status, 404);
});
test('下書きから公開まで。承認で日英のファイルが1つの変更として入り、サイトに出たことまで確かめる', async () => {
  const id = await draft('news', '通しの記事'); let n = w.mails.length; assert.equal((await good(desk, id, 'submit')).mail, true); assert.equal(w.mails.length, n + 1); assert.equal(w.mails.at(-1).to, C); assert.ok(w.mails.at(-1).text.includes(`${ORIGIN}/#a-${id}`));
  const lack = await step(chk, id, 'ask'); assert.equal(lack.status, 422); assert.deepEqual(lack.list.map((x) => x[0]), ['en-title', 'en-body']);
  await put(chk, id, { en: { title: 'Through', body: 'Body.\nSecond line' } }); assert.deepEqual((await step(chk, id, 'ask')).list.map((x) => x[0]), ['en-ok']); await put(chk, id, { enOk: true });
  const up = await chk.api('POST', `articles/${id}/photos`, jpeg()); assert.equal(up.status, 200, JSON.stringify(up)); const pid = up.photo.id; await put(chk, id, { photos: [{ id: pid, ja: '写真の説明', en: 'Photo' }], ja: { body: '前\n［写真1］\n後' }, enOk: true });
  assert.equal((await good(chk, id, 'ask')).mail, true); assert.equal(w.mails.at(-1).to, A);
  for (const b of [desk, chk]) { assert.equal((await step(b, id, 'publish')).status, 403); assert.equal((await b.api('POST', `photos/${pid}/push`)).status, 403); }
  assert.equal((await step(boss, id, 'publish')).status, 409, '写真を送る前'); assert.equal((await boss.api('POST', `photos/${pid}/push`)).status, 200);
  const before = w.git.log.length; await good(boss, id, 'publish'); assert.equal(w.git.log.length, before + 1); assert.deepEqual(w.scope, { repositories: ['site'], permissions: { contents: 'write' } });
  const ja = w.git.read('content/news/20261224.md').toString(), en = w.git.read('content/en/news/20261224.md').toString(); assert.ok(ja.includes(`前\n\n![写真の説明](news/20261224-${pid}.jpg)\n\n後`), ja); assert.ok(en.includes(`![Photo](news/20261224-${pid}.jpg)`)); assert.equal(w.git.read(`static/images/news/20261224-${pid}.jpg`).toString('base64'), jpeg());
  assert.ok((await boss.api('POST', 'look')).waiting.includes(id), 'まだサイトに出ていない'); const out = w.deploy(); assert.deepEqual((await boss.api('POST', 'look')).waiting, []);
  const h = fs.readFileSync(path.join(out, 'news/20261224/index.html'), 'utf8'), e = fs.readFileSync(path.join(out, 'en/news/20261224/index.html'), 'utf8'); assert.ok(h.includes('通しの記事') && h.includes('写真の説明')); assert.ok(e.includes('Body.<br>') && e.includes('hreflang="ja"')); assert.ok(fs.existsSync(path.join(out, `images/news/20261224-${pid}.jpg`)));
  assert.ok(fs.readFileSync(path.join(out, 'news/index.html'), 'utf8').includes('通しの記事'));
  // 取り下げると、文も写真もサイトから消える
  await good(boss, id, 'remove'); assert.equal(w.git.read(`static/images/news/20261224-${pid}.jpg`), undefined, '写真もリポジトリに残さない'); const o2 = w.deploy(); assert.ok(!fs.existsSync(path.join(o2, 'news/20261224'))); assert.ok(!fs.existsSync(path.join(o2, `images/news/20261224-${pid}.jpg`))); assert.deepEqual((await boss.api('POST', 'look')).waiting, []);
  // もう一度公開すると写真も戻り、写真を替えると前の写真は残らない
  const P = (x) => w.git.read(`static/images/news/20261224-${x}.jpg`); await good(chk, id, 'revise'); await good(chk, id, 'ask'); await good(boss, id, 'publish'); assert.ok(P(pid)); w.deploy();
  await good(chk, id, 'revise'); const p2 = (await chk.api('POST', `articles/${id}/photos`, jpeg())).photo.id; await put(chk, id, { photos: [{ id: p2, ja: '別の写真', en: 'Other' }], enOk: true }); await good(chk, id, 'ask'); assert.ok(P(pid), '承認までは今の写真のまま'); await boss.api('POST', `photos/${p2}/push`); await good(boss, id, 'publish'); assert.ok(P(p2)); assert.equal(P(pid), undefined); w.deploy();
});
test('承認する人も書ける。確認と英訳を通らないと、自分の記事でも承認できない', async () => {
  const { article: { id } } = await boss.api('POST', 'articles', { kind: 'post' }); await put(boss, id, { date: '2026-12-25', ja: { title: '社長の記事', body: '本文です。' }, en: { title: 'X' }, enOk: true }); assert.equal((await get(boss, id)).article.en.title, '');
  assert.equal((await desk.api('PUT', `articles/${id}`, { rev: await rev(desk, id), change: { ja: { title: 'y' } } })).status, 403); for (const n of ['publish', 'ask']) assert.equal((await step(boss, id, n)).status, 403, n);
  await good(boss, id, 'submit'); assert.equal(w.mails.at(-1).to, C); for (const n of ['publish', 'ask']) assert.equal((await step(boss, id, n)).status, 403, n); await good(chk, id, 'back', { note: '日付を' }); assert.equal(w.mails.at(-1).to, A); assert.equal((await get(boss, id)).article.state, 'draft'); await good(boss, id, 'submit'); await good(boss, id, 'recall'); await good(boss, id, 'submit');
  await put(chk, id, { en: { title: 'By the president', body: 'Body.' }, enOk: true }); await good(chk, id, 'ask'); await good(boss, id, 'publish'); w.deploy(); await good(boss, id, 'revise'); assert.equal((await step(boss, id, 'publish')).status, 403, '直したときも確認を通る'); await good(boss, id, 'discard');
});
test('承認の記録がない記事、承認のあとに書き換えた記事や写真があると、サイトの組み立てが止まる', async () => {
  const keep = w.git.ref, no = (m) => assert.throws(() => w.deploy(), (e) => String(e.stderr).includes(m), m), ref = () => { w.git.ref = keep; };
  w.deploy(); w.git.push('content/news/20261230.md', '---\ntitle: 勝手な記事\ndate: 2026-12-30\nslug: 20261230\n---\n本文\n', '直接'); no('news/20261230: 承認の記録がありません'); ref();
  w.git.push('content/news/20261001.md', w.git.read('content/news/20261001.md').toString().replace('title: ', 'title: 変えた'), '直接'); no('news/20261001'); ref(); w.git.push('content/en/news/20261001.md', w.git.read('content/en/news/20261001.md').toString() + 'x', '直接'); no('news/20261001'); ref();
  const id = await ready('news', '承認の記録'), up = await (async () => { await good(boss, id, 'back', { note: '写真を' }); const p = await chk.api('POST', `articles/${id}/photos`, jpeg()); await put(chk, id, { photos: [{ id: p.photo.id, ja: 'あ', en: 'a' }], enOk: true }); await good(chk, id, 'ask'); await boss.api('POST', `photos/${p.photo.id}/push`); return p.photo.id; })(); await good(boss, id, 'publish'); w.deploy();
  const f = (await get(boss, id)).article.meta.file, now = w.git.ref, P = `approvals/news/${f}.json`, o = JSON.parse(w.git.read(P)); assert.ok(o.by === 'approver' && !/@|承認担当/.test(w.git.read(P).toString())); assert.equal(Object.keys(o.photos).length, 1);
  const again = (m, ...x) => { w.git.push(...x, '直接'); no(m); w.git.ref = now; }; again('写真', `static/images/news/${f}-${up}.jpg`, 'べつの写真'); again('承認のあとに', `content/news/${f}.md`, w.git.read(`content/news/${f}.md`).toString() + 'x'); again('承認のあとに', P, JSON.stringify({ ...o, at: '2026-01-01T00:00:00.000Z' }));
  w.git.push('content/news/20261231.md', w.git.read(`content/news/${f}.md`).toString(), '直接'); w.git.push('approvals/news/20261231.json', JSON.stringify({ ...o, key: 'news/20261231' }), '直接'); no('news/20261231'); w.git.ref = now; w.deploy();
});
test('同時に押しても、公開は1回だけ', async () => { const id = await ready('post', '同時'), r0 = await rev(boss, id), n = w.git.log.length; const r = await Promise.all(Array.from({ length: 4 }, () => boss.api('POST', `articles/${id}/step`, { name: 'publish', rev: r0 }))); assert.equal(r.filter((x) => x.status === 200).length, 1, JSON.stringify(r)); assert.equal(w.git.log.length, n + 1); assert.equal((await get(boss, id)).log.filter((l) => l.act === '承認して公開した').length, 1); });
test('GitHubが止まっていたら承認待ちのまま。直ったらもう一度押せる', async () => { const id = await ready('news', '失敗'); w.fail.github = true; const r = await step(boss, id, 'publish'); assert.equal(r.status, 502); assert.equal((await get(boss, id)).article.state, 'approve'); w.fail.github = false; await good(boss, id, 'publish'); assert.equal((await get(boss, id)).article.state, 'live'); });
test('公開と同時に別の変更が入っても、どちらも残る', async () => { const id = await ready('news', '競争'); w.race = () => w.git.push('content/other.txt', 'x', '別の変更'); await good(boss, id, 'publish'); assert.equal(w.git.read('content/other.txt').toString(), 'x'); assert.ok(w.git.read(`content/news/${(await get(boss, id)).article.meta.file}.md`)); });
test('同じ日の記事は、別のアドレスになる', async () => { const f = []; for (const t of ['一', '二']) { const id = await ready('news', t); await good(boss, id, 'publish'); f.push((await get(boss, id)).article.meta.file); } assert.notEqual(f[0], f[1]); assert.match(f[1], /^20261224-\d+$/); });
test('前のサイトから移した記事を直して公開できる。アドレスは変わらず、前の内容に戻せる', async () => {
  const id = 'news20261001', a0 = (await get(desk, id)).article; await good(desk, id, 'revise'); await put(desk, id, { ja: { title: '直した題名' } }); assert.equal((await get(desk, id)).article.live.ja.title, a0.ja.title);
  await good(desk, id, 'submit'); assert.deepEqual((await step(chk, id, 'ask')).list.map((x) => x[0]), ['en-ok']); await put(chk, id, { enOk: true }); await good(chk, id, 'ask'); await good(boss, id, 'publish'); assert.ok(w.git.read('content/news/20261001.md').toString().includes('title: 直した題名'));
  const v = (await get(boss, id)).versions; assert.equal(v.length, 1); assert.deepEqual((await get(desk, id)).versions, []); assert.equal((await step(chk, id, 'restore', { version: v[0].id })).status, 403); await good(boss, id, 'restore', { version: v[0].id });
  const x = await get(boss, id); assert.equal(x.article.ja.title, a0.ja.title); assert.equal(x.versions[0].title, '直した題名'); const out = w.deploy(); assert.ok(fs.readFileSync(path.join(out, 'news/20261001/index.html'), 'utf8').includes('〒')); assert.deepEqual((await boss.api('POST', 'look')).waiting, []);
});
test('前のサイトから移した写真は、直して公開しても、取り下げても、そのまま残る', async () => {
  const id = 'news20240408', P = [1, 2, 3].map((n) => `static/images/news/20240408-${n}.jpg`); assert.ok(P.every((p) => w.git.read(p))); await good(desk, id, 'revise'); await put(desk, id, { ja: { title: '直した題名' } }); await good(desk, id, 'submit'); await put(chk, id, { enOk: true }); await good(chk, id, 'ask'); await good(boss, id, 'publish');
  const h = fs.readFileSync(path.join(w.deploy(), 'news/20240408/index.html'), 'utf8'); for (const p of P) { assert.ok(w.git.read(p)); assert.ok(h.includes(p.replace('static/', ''))); } await good(boss, id, 'remove'); assert.ok(P.every((p) => w.git.read(p))); w.deploy();
});
test('日常は、題名と写真だけでも公開できる。日本語に本文があれば、英語にも要る', async () => {
  const id = await draft('post', '写真だけ'); await put(desk, id, { ja: { body: '' } }); assert.deepEqual((await step(desk, id, 'submit')).list.map((x) => x[0]), ['ja-body'], '写真もないとき');
  const pid = (await desk.api('POST', `articles/${id}/photos`, jpeg())).photo.id; await put(desk, id, { photos: [{ id: pid, ja: '説明' }] }); await good(desk, id, 'submit');
  await put(chk, id, { en: { title: 'Photo only' }, photos: [{ id: pid, en: 'Photo' }], ja: { body: '本文' }, enOk: true }); assert.deepEqual((await step(chk, id, 'ask')).list.map((x) => x[0]), ['en-body']);
  await put(chk, id, { ja: { body: '' }, enOk: true }); await good(chk, id, 'ask'); assert.equal((await boss.api('POST', `photos/${pid}/push`)).status, 200); await good(boss, id, 'publish');
  const f = (await get(boss, id)).article.meta, out = w.deploy(); for (const l of ['', 'en/']) assert.ok(fs.readFileSync(path.join(out, `${l}post/${f.slug}/index.html`), 'utf8').includes(`${f.file}-${pid}.jpg`)); assert.deepEqual((await boss.api('POST', 'look')).waiting, []);
});
test('直している途中の取り下げと、直すのをやめたとき', async () => { const id = 'news20260903'; await good(desk, id, 'revise'); await good(boss, id, 'remove'); assert.equal(w.git.read('content/news/20260903.md'), undefined); assert.equal((await get(desk, id)).article.state, 'draft'); await good(desk, id, 'discard'); assert.equal((await get(desk, id)).article.state, 'off'); });
test('窓口は英語、ほかの段階を変えられない', async () => {
  const id = await draft(); await put(desk, id, { en: { title: 'X' }, enOk: true, meta: { slug: 'x' }, state: 'live' }); const a = (await get(desk, id)).article; assert.equal(a.en.title, ''); assert.equal(a.state, 'draft'); assert.equal(a.meta.slug, null);
  assert.equal((await desk.api('POST', 'articles', { kind: 'x' })).status, 403); await good(desk, id, 'submit'); assert.equal((await desk.api('PUT', `articles/${id}`, { rev: await rev(desk, id), change: { ja: { title: 'y' } } })).status, 403); assert.equal((await boss.api('PUT', `articles/${id}`, { rev: await rev(boss, id), change: { ja: { title: 'y' } } })).status, 403);
});
test('2人が同時に書いたら、あとの人は止まる。大きすぎるもの、形の違うものは受け取らない', async () => {
  const id = await draft(), r = await rev(desk, id); const x = await Promise.all(['a', 'b', 'c'].map((t) => desk.api('PUT', `articles/${id}`, { rev: r, change: { ja: { title: t } } }))); assert.equal(x.filter((y) => y.status === 200).length, 1); assert.equal(x.filter((y) => y.status === 409).length, 2);
  for (const c of [{ ja: { title: 'あ'.repeat(201) } }, { ja: { title: 5 } }, { photos: [{ id: 'nope' }] }, { photos: 'x' }]) assert.equal((await desk.api('PUT', `articles/${id}`, { rev: await rev(desk, id), change: c })).status, 400, JSON.stringify(c).slice(0, 40)); assert.equal((await desk.api('PUT', `articles/${id}`, '{')).status, 400);
});
test('写真：撮影場所が残るもの、写真でないものは受け取らない。下書きを消すと写真も消える', async () => {
  const id = await draft(); for (const s of [jpeg(true), Buffer.from('<svg onload=1>').toString('base64'), '/9j/%%%%', '']) assert.equal((await desk.api('POST', `articles/${id}/photos`, s)).status, 422); const p = await desk.api('POST', `articles/${id}/photos`, jpeg()); const r = await desk.fetch(`/api/photos/${p.photo.id}`); assert.equal(r.headers.get('Content-Type'), 'image/jpeg'); assert.equal(Buffer.from(await r.arrayBuffer()).toString('base64'), jpeg());
  assert.equal((await good(desk, id, 'discard')).gone, true); assert.equal((await get(desk, id)).status, 404); assert.equal((await desk.fetch(`/api/photos/${p.photo.id}`)).status, 404); const m = await desk.fetch('/api/moved/news/20261105-1.jpg'); assert.equal(m.status, 200); assert.ok((await m.arrayBuffer()).byteLength > 1000);
});
test('差し戻しは理由が要り、書いた窓口へメールが届く。題名でメールの行を足せない', async () => {
  const id = await draft('news', 'a\r\nBcc: x@example.com'); await good(desk, id, 'submit'); assert.ok(!/^Bcc/m.test(w.mails.at(-1).head)); assert.equal((await step(chk, id, 'back', { note: ' ' })).status, 422); const n = w.mails.length; await good(chk, id, 'back', { note: '日付を直してください' }); const m = w.mails.slice(n); assert.deepEqual(m.map((x) => x.to).sort(), [W, 'writer2@example.com'].sort()); assert.ok(m[0].text.includes('日付を直してください')); assert.equal((await get(desk, id)).article.back.note, '日付を直してください');
  w.fail.mail = true; assert.equal((await good(desk, id, 'submit')).mail, false, 'メールが止まっても流れは進む'); w.fail.mail = false;
});
test('採用：窓口が条件を選んで下書きし、承認されると、日英のページと求人データができる', async () => {
  const { article: { id } } = await desk.api('POST', 'articles', { kind: 'job' }); await put(desk, id, { date: '2026-12-24', ja: { title: '新しい職種', body: '仕事' }, job: { employ: 'FULL_TIME', pref: '東京都', city: '港区海岸1-7-1', unit: 'MONTH', min: '300000', mail: 'hr@eligitel.com' } }); assert.deepEqual((await step(desk, id, 'submit')).list.map((x) => x[0]), ['job-city']);
  await put(desk, id, { job: { city: '港区' } }); await good(desk, id, 'submit'); await put(chk, id, { en: { title: 'New role', body: 'Work', place: 'Tokyo' }, enOk: true }); await good(chk, id, 'ask'); assert.equal((await step(desk, id, 'publish')).status, 403); await good(boss, id, 'publish'); assert.match(w.git.read('content/jobs/job-20261224.md').toString(), /\nposted: \d{4}-\d\d-\d\d\n/); const o = w.deploy(), h = fs.readFileSync(path.join(o, 'en/jobs/job-20261224/index.html'), 'utf8'); assert.ok(h.includes('Apply by email') && h.includes('300,000 yen per month')); assert.ok(fs.readFileSync(path.join(o, 'jobs/index.html'), 'utf8').includes('新しい職種')); assert.match(fs.readFileSync(path.join(o, 'jobs/job-20261224/index.html'), 'utf8'), /"@type":"JobPosting"/); assert.ok(!fs.readFileSync(path.join(o, '_redirects'), 'utf8').includes('/en/jobs/job-20261224'));
});
test('使う人：承認する人だけが足し引きでき、止めた人はすぐ入れなくなる。承認する人は増やせない', async () => {
  for (const b of [desk, chk]) { assert.equal((await b.api('GET', 'users')).status, 403); assert.equal((await b.api('POST', 'users', { email: 'x@example.com', name: 'x', role: 'writer' })).status, 403); }
  assert.equal((await boss.api('POST', 'users', { email: 'x@example.com', name: 'x', role: 'approver' })).status, 422); assert.equal((await boss.api('POST', 'users', { email: A, name: 'x', role: 'writer' })).status, 403); assert.equal((await boss.api('POST', 'users', { email: 'だめ', name: 'x', role: 'writer' })).status, 422);
  assert.equal((await boss.api('POST', 'users', { email: 'New@Example.com', name: '新人', role: 'writer' })).status, 200); const n = await w.as('new@example.com'); assert.equal((await n.api('GET', 'me')).me.name, '新人'); await boss.api('POST', 'users', { email: 'new@example.com', name: '新人', role: 'writer', active: false }); assert.equal((await n.api('GET', 'me')).status, 401); assert.equal(await w.browser().google('new@example.com'), `${ORIGIN}/#login-unknown`);
});
test('名前だけを直す：役割も、ログインもそのまま。承認する人の名前も直せる', async () => {
  const x = await world(); const w1 = await x.as(W), b = await x.as(A), id = (await w1.api('POST', 'articles', { kind: 'news' })).article.id;
  for (const [email, name] of [[W, 'あいか'], [C, 'そうた'], [A, 'こうじ']]) assert.equal((await b.api('POST', 'users', { email, name, role: 'writer', keep: true })).status, 200);
  assert.deepEqual((await x.db.prepare('SELECT name, role FROM users WHERE email IN (?, ?, ?) ORDER BY role').bind(W, C, A).all()).results, [{ name: 'こうじ', role: 'approver' }, { name: 'そうた', role: 'checker' }, { name: 'あいか', role: 'writer' }]);
  assert.equal((await w1.api('GET', 'me')).me.name, 'あいか'); const lg = (await w1.api('GET', 'articles/' + id)).log; assert.ok(lg.length && lg.every((l) => l.name === 'あいか'));
  assert.equal((await w1.api('POST', 'users', { email: W, name: 'x', role: 'writer', keep: true })).status, 403); await x.end();
});
test('止めてある人を消す：使えている人と承認する人は消せない。記事の記録は残る', async () => {
  const x = await world(); const w1 = await x.as(W), b = await x.as(A), id = (await w1.api('POST', 'articles', { kind: 'news' })).article.id, go = (u, email) => u.api('POST', 'users', { email, name: 'x', role: 'writer', gone: true });
  assert.equal((await go(b, W)).status, 409); assert.equal((await go(b, A)).status, 409); await b.api('POST', 'users', { email: W, name: '書く人', role: 'writer', active: false }); assert.equal((await go(await x.as(C), W)).status, 403);
  const r = await go(b, W); assert.equal(r.status, 200); assert.ok(!r.users.some((u) => u.email === W)); assert.equal(await x.browser().google(W), `${ORIGIN}/#login-unknown`); assert.ok((await b.api('GET', `articles/${id}`)).log[0].name); await x.end();
});
test('取り下げた記事を消す：承認する人だけ。公開中や、サイトから消えたのを確かめる前は消せない', async () => {
  const id = await ready('post', '消す記事'); await good(boss, id, 'publish'); assert.equal((await step(boss, id, 'erase')).status, 403); await good(boss, id, 'remove');
  assert.equal((await step(chk, id, 'erase')).status, 403); assert.equal((await step(desk, id, 'erase')).status, 403); assert.equal((await step(boss, id, 'erase')).status, 409);
  await w.db.prepare('UPDATE articles SET seen = 1 WHERE id = ?').bind(id).run(); assert.equal((await good(boss, id, 'erase')).gone, true); assert.equal((await get(boss, id)).status, 404);
  for (const t of ['photos', 'versions']) assert.equal((await w.db.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE article = ?`).bind(id).first()).n, 0, t);
});
test('データベースで止めただけでも、すぐ入れなくなる', async () => { const b = await w.as(A); await w.db.prepare('UPDATE users SET active = 0 WHERE email = ?').bind(A).run(); assert.equal((await b.api('GET', 'me')).status, 401); await w.db.prepare('UPDATE users SET active = 1 WHERE email = ?').bind(A).run(); });
test('ログアウトと12時間の期限', async () => { const b = await w.as(A); const k = b.jar.get('__Host-cms'); await b.api('POST', 'logout'); b.jar.set('__Host-cms', k); assert.equal((await b.api('GET', 'me')).status, 401); await w.db.prepare('UPDATE sessions SET expires = 1').run(); assert.equal((await boss.api('GET', 'me')).status, 401); });
test('空のデータベースに、表、今の記事、使う人が入る。入れ終わったあとは何も変わらない', async () => {
  const x = await world({ blank: true, env: { FIRST_USERS: 'Approver@example.com, 承認担当, approver\nchecker@example.com,確認担当,checker' } }); try {
    const b = x.browser(), go = async () => (await b.fetch('/setup')).text(); let s, n = 0; while ((s = await go()) !== 'done') assert.ok(++n < 20, s);
    const all = () => x.db.prepare('SELECT * FROM articles ORDER BY id').all().then((r) => r.results), a = await all(), want = await w.db.prepare("SELECT COUNT(*) n FROM articles WHERE rev = 1 AND updated = 0").first(); assert.ok(a.length >= want.n && a.length > 70);
    const y = await world({ seed: true, mail: false }); try { assert.deepEqual(a, (await y.db.prepare('SELECT * FROM articles ORDER BY id').all()).results, '命令で入れたときと同じ'); } finally { await y.end(); }
    assert.deepEqual((await x.db.prepare('SELECT email, role FROM users ORDER BY email').all()).results, [{ email: 'approver@example.com', role: 'approver' }, { email: 'checker@example.com', role: 'checker' }]);
    await x.db.prepare("DELETE FROM users WHERE role = 'checker'").run(); await x.db.prepare('DELETE FROM articles WHERE id = ?').bind(a[0].id).run(); assert.equal(await go(), 'done'); assert.equal((await all()).length, a.length - 1); assert.equal((await x.db.prepare('SELECT COUNT(*) n FROM users').first()).n, 1);
  } finally { await x.end(); }
  const z = await world({ blank: true }); try { const b = z.browser(); let s; do s = await (await b.fetch('/setup')).text(); while (/^\d+$/.test(s)); assert.equal(s, 'FIRST_USERS', '承認する人がいないうちは終わらない'); } finally { await z.end(); }
});
test('GitHubとつなぐ：承認する人だけが始められ、鍵は暗号で残り、範囲が広いアプリは断る。つないだあとは公開でき、サイトの組み立ても通る', async () => {
  const x = await world({ seed: true, env: { GH_APP_ID: '', GH_PRIVATE_KEY: '', GH_INSTALLATION_ID: '', APPROVE_KEY: '' } }); try {
    const start = '/setup/github'; assert.ok((await (await x.browser().fetch(start)).text()).includes('続ける')); assert.equal((await x.browser().fetch(`${start}?go=1`)).status, 302); assert.equal((await (await x.as(C)).fetch(start)).status, 403); assert.equal((await (await x.as(C)).api('GET', 'me')).unlinked, false); assert.equal((await (await x.as(A)).api('GET', 'me')).unlinked, true);
    const b = await x.as(A), r = await b.fetch(start), h = await r.text(); assert.match(r.headers.get('Content-Security-Policy'), /form-action https:\/\/github\.com;/);
    const un = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n)), m = JSON.parse(un(/name="manifest" value="([^"]*)"/.exec(h)[1])), st = decodeURIComponent(/state=([^"]+)"/.exec(h)[1]); assert.deepEqual(m.default_permissions, { contents: 'write' }); assert.equal(m.public, false); assert.ok(m.setup_url.endsWith('/setup/github')); assert.equal(m.hook_attributes.active, false);
    for (const q of ['code=abc123', 'code=abc123&state=x', `code=abc123&state=1.${st.split('.')[1]}`, `code=../x&state=${st}`]) assert.equal((await x.browser().fetch(`/setup/github/done?${q}`)).status, 403, q);
    const d = await x.browser().fetch(`/setup/github/done?code=abc123&state=${st}`); assert.equal(d.status, 200); assert.ok((await d.text()).includes('eligitel-cms-x')); assert.notEqual((await x.browser().fetch(`/setup/github/done?code=abc123&state=${st}`)).status, 200);
    assert.ok((await (await b.fetch(start)).text()).includes('installations/new')); for (const i of [{ repository_selection: 'all' }, { permissions: { contents: 'write', metadata: 'read', issues: 'write' } }]) { x.installed = i; assert.equal((await b.fetch(start)).status, 409); }
    x.installed = {}; const n = x.git.log.length; assert.ok((await (await b.fetch(start)).text()).includes('つながりました')); assert.equal((await b.api('GET', 'me')).unlinked, false); await b.fetch(start); assert.equal(x.git.log.length, n + 1, '鍵を置くのは1回だけ'); assert.match(x.git.read('approvals/key.pub').toString(), /^-----BEGIN PUBLIC KEY-----\n[A-Za-z0-9+/=]+\n-----END PUBLIC KEY-----\n$/);
    const s = JSON.stringify((await x.db.prepare('SELECT * FROM settings').all()).results); assert.ok(!/PRIVATE|MII|eligitel-cms-x/.test(s), '鍵をそのまま残さない');
    const W1 = await x.as(W), K = await x.as(C), go = async (u, id, name) => { const rev = (await u.api('GET', `articles/${id}`)).article.rev, z = await u.api('POST', `articles/${id}/step`, { name, rev }); assert.equal(z.status, 200, JSON.stringify(z)); }, w2 = async (u, id, change) => u.api('PUT', `articles/${id}`, { rev: (await u.api('GET', `articles/${id}`)).article.rev, change });
    const { article: { id } } = await W1.api('POST', 'articles', { kind: 'news' }); await w2(W1, id, { date: '2026-12-25', ja: { title: '鍵の試し', body: '本文です。' } }); await go(W1, id, 'submit'); await w2(K, id, { en: { title: 'Key', body: 'Body.' }, enOk: true }); await go(K, id, 'ask'); await go(b, id, 'publish');
    assert.ok(fs.existsSync(path.join(x.deploy(), 'news/20261225/index.html')));
  } finally { await x.end(); }
});

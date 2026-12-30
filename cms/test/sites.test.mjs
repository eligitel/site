// eligitel のほかのサイト（JUSA、ETOC、でんわん）の記事を、同じ記事管理で扱う試験。サイトの組み立ては本物を使う
// 元の場所は SITES_DIR（jusa-site、etoc-site、denwan-site が並ぶフォルダー）。なければ、その試験は飛ばす
import test, { after, before } from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path';
import { world, jpeg } from './world.mjs';
import { SITES } from '../public/shared/sites.js';
const DIR = process.env.SITES_DIR || '', dirs = Object.fromEntries(['jusa', 'etoc', 'denwan'].map((s) => [s, path.join(DIR, `${s}-site`)]).filter(([, d]) => DIR && fs.existsSync(d)));
const D = 'desk@example.com', J = 'jusa@example.com', N = 'denwan@example.com', C = 'checker@example.com', A = 'approver@example.com', skip = !dirs.jusa;
let w, desk, jw, nw, chk, boss;
before(async () => { if (skip) return; w = await world({ others: dirs, users: [[D, '窓口', 'writer'], [J, 'かおる', 'writer'], [N, 'かな', 'writer'], [C, 'そうた', 'checker'], [A, 'こうじ', 'approver']] }); boss = await w.as(A);
  for (const [e, s] of [[J, ['jusa', 'etoc']], [N, ['denwan']]]) assert.equal((await boss.api('POST', 'users', { email: e, sites: s, only: 'sites' })).status, 200);
  desk = await w.as(D); jw = await w.as(J); nw = await w.as(N); chk = await w.as(C); }); after(() => w?.end());
const get = (b, id) => b.api('GET', `articles/${id}`), rev = async (b, id) => (await get(b, id)).article.rev;
const put = async (b, id, change) => { const r = await b.api('PUT', `articles/${id}`, { rev: await rev(b, id), change }); assert.equal(r.status, 200, JSON.stringify(r)); return r; };
const step = async (b, id, name, o = {}) => b.api('POST', `articles/${id}/step`, { name, rev: await rev(b, id), ...o });
const good = async (...a) => { const r = await step(...a); assert.equal(r.status, 200, `${a[2]} ${JSON.stringify(r)}`); return r; };
const syncAll = async (b, site) => { const t = { added: 0, changed: 0, gone: 0 }; for (let i = 0; i < 60; i++) { const r = await b.api('POST', 'sync', { site }); assert.equal(r.status, 200, JSON.stringify(r)); for (const k in t) t[k] += r[k]; if (!r.left) return t; } throw new Error('終わらない'); };
const html = (d, p) => { const f = path.join(d, p, 'index.html'); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : ''; };
const ENV = { jusa: {}, etoc: { DRAFT: '1', NOFILES: '1' }, denwan: { DRAFT: '1' } };

test('書く人は、決めたサイトの記事だけを見て、書ける', { skip }, async () => {
  assert.equal((await jw.api('POST', 'articles', { kind: 'news' })).status, 403); assert.equal((await jw.api('POST', 'articles', { kind: 'news', site: 'denwan' })).status, 403); assert.equal((await desk.api('POST', 'articles', { kind: 'news', site: 'jusa' })).status, 403);
  assert.equal((await jw.api('POST', 'articles', { kind: 'post', site: 'jusa' })).status, 403); for (const s of ['x', '__proto__', 'constructor']) assert.equal((await chk.api('POST', 'articles', { kind: 'news', site: s })).status, 403);
  const r = await jw.api('POST', 'articles', { kind: 'news', site: 'jusa' }); assert.equal(r.status, 200); const id = r.article.id;
  assert.equal((await get(nw, id)).status, 404); assert.equal((await get(desk, id)).status, 404); assert.equal((await desk.api('GET', 'articles')).items.length, 0); assert.equal((await jw.api('GET', 'articles')).items.length, 1); assert.equal((await chk.api('GET', 'articles')).items.length, 1);
  assert.equal((await nw.api('PUT', `articles/${id}`, { rev: 1, change: {} })).status, 403); assert.equal((await jw.api('POST', 'sync', { site: 'jusa' })).status, 403);
  const p = await jw.api('POST', `articles/${id}/photos`, jpeg()); assert.equal(p.status, 200); assert.equal((await nw.fetch(`/api/photos/${p.photo.id}`)).status, 404); assert.equal((await jw.fetch(`/api/photos/${p.photo.id}`)).status, 200);
  await good(jw, id, 'discard'); assert.equal((await jw.api('POST', 'users', { email: J, sites: ['denwan'], only: 'sites' })).status, 403); assert.equal((await boss.api('POST', 'users', { email: C, sites: ['jusa'], only: 'sites' })).status, 409); assert.equal((await boss.api('POST', 'users', { email: J, sites: ['x'], only: 'sites' })).status, 422);
});
for (const site of Object.keys(dirs)) {
  const S = SITES[site], b = () => (site === 'denwan' ? nw : jw), git = () => w.repos[`eligitel/${site}-site`], cat = Object.keys(S.cats)[0];
  test(`${S.name}：今の記事を取り込み、作成、写真、英語、承認、公開、直し、取り下げまで`, async () => {
    const n = fs.readdirSync(path.join(dirs[site], 'content/news')).length, before = w.deployTo(site, S.url, ENV[site]), first = new Map(); for (const f of fs.readdirSync(before, { recursive: true })) if (/\.html$/.test(f)) first.set(f, fs.readFileSync(path.join(before, f), 'utf8'));
    const files0 = new Map(git().files()); assert.deepEqual(await syncAll(chk, site), { added: n, changed: 0, gone: 0 }); assert.deepEqual(await syncAll(chk, site), { added: 0, changed: 0, gone: 0 }); assert.deepEqual([...git().files()], [...files0], '取り込むだけでは、サイトは変わらない');
    const L = (await b().api('GET', 'articles')).items.filter((a) => a.site === site); assert.equal(L.length, n); assert.ok(L.every((a) => a.state === 'live' && a.seen && a.has_en), '英語がない'); assert.deepEqual(L.filter((a) => !S.cats[a.cat]).map((a) => a.cat), site === 'denwan' ? ['', ''] : []);
    // 書く
    const { article: { id } } = await b().api('POST', 'articles', { kind: 'news', site }); let r = await step(b(), id, 'submit'); assert.equal(r.status, 422); assert.ok(r.list.some((x) => x[0] === 'cat'));
    const pic = (await b().api('POST', `articles/${id}/photos`, jpeg())).photo.id;
    if (site === 'denwan') { await put(b(), id, { cat, ja: { title: 'あ', body: '[申込](https://www.denwan.jp/cc)' } }); r = await step(b(), id, 'submit'); assert.equal(r.status, 422); assert.match(JSON.stringify(r.list), /wwwは付けない/); }
    await put(b(), id, { date: '2026-12-27', cat, ja: { title: `${S.name}の試し記事`, body: '1行目\n2行目\n\n## 見出し\n［写真1］\n\n- ひとつ\n- ふたつ\n\n[リンク](https://example.com/a)と**太字**' }, photos: [{ id: pic, ja: '会場の様子' }] });
    const m = w.mails.length; await good(b(), id, 'submit'); assert.deepEqual(w.mails.slice(m).map((x) => [x.to, x.subject]), [[C, `[${S.name}] 確認のお願い：${S.name}の試し記事`]]);
    for (const x of [`サイト：${S.name}\n`, `題名：${S.name}の試し記事\n`, '書いた人：', '日付：2026-12-27\n', `分類：${S.cats[cat]}\n`, '写真：1枚\n', '1行目\n2行目', '［写真：会場の様子］', '- ひとつ\n- ふたつ']) assert.ok(w.mails.at(-1).text.includes(x), `${x}\n${w.mails.at(-1).text}`); if (process.env.SHOW) console.log(w.mails.at(-1).text);
    r = await step(chk, id, 'ask'); assert.equal(r.status, 422, '英語がないと進めない'); await put(chk, id, { en: { title: `Test article for ${site}`, body: 'Line 1\nLine 2\n\n## Heading\n［写真1］\n\n- One\n- Two\n\n[link](https://example.com/a) and **bold**' }, photos: [{ id: pic, en: 'The venue' }], enOk: true }); await good(chk, id, 'ask');
    { const t = w.mails.at(-1); assert.deepEqual([t.to, t.subject], [A, `[${S.name}] 承認のお願い：${S.name}の試し記事`]); for (const x of ['書いた人：', '■ 日本語\n', '■ 英語\n', '1行目', 'Line 1\nLine 2', '［写真：The venue］']) assert.ok(t.text.includes(x), `${x}\n${t.text}`); if (process.env.SHOW) console.log(t.text); }
    assert.equal((await step(chk, id, 'publish')).status, 403); assert.equal((await boss.api('POST', `photos/${pic}/push`)).status, 200); await good(boss, id, 'publish');
    assert.deepEqual(w.scope, { repositories: [`${site}-site`], permissions: { contents: 'write' } }); assert.equal(w.repos['eligitel/site'].log.length, 0, 'ほかのサイトには書かない');
    const now = git().files(), added = [...now.keys()].filter((f) => !files0.has(f)).sort(); assert.deepEqual(added, ['approvals/news/20261227.json', 'content/en/news/20261227.md', 'content/news/20261227.md', `static/photos/20261227-${pic}.jpg`]); for (const [f, s] of files0) assert.equal(now.get(f), s, `ほかの記事は変わらない ${f}`);
    let d = w.deployTo(site, S.url, ENV[site]); const at = S.page('news', '20261227'), h = html(d, at), e = html(d, `en/${at}`);
    for (const x of [`${S.name}の試し記事`, '1行目<br>', '会場の様子', '<li>ひとつ</li>', 'href="https://example.com/a"', `/photos/20261227-${pic}.jpg`]) assert.ok(h.includes(x), `${x}\n${h.match(/<article[\s\S]*<\/article>/)?.[0]}`); for (const x of [`Test article for ${site}`, 'Line 1<br>', 'The venue']) assert.ok(e.includes(x), x);
    assert.deepEqual((await chk.api('POST', 'look')).waiting, []); assert.deepEqual(await syncAll(chk, site), { added: 0, changed: 0, gone: 0 }, '自分で公開したものは、読み直しても変わらない');
    // 古い記事を直す。直さずに出し直しても、ページの中身は同じ
    const old = L.find((a) => a.id !== id && !a.back && a.cat); await good(b(), old.id, 'revise'); await good(b(), old.id, 'submit'); await good(chk, old.id, 'ask'); await good(boss, old.id, 'publish'); d = w.deployTo(site, S.url, ENV[site]);
    const art = (x) => x.match(/<article[\s\S]*?<\/article>/)[0].replace(/\s+/g, ' ').replace(/> </g, '><').replace(/<(\/?)strong>/g, '<$1b>'), file = (await get(boss, old.id)).article.meta.file; for (const l of ['', 'en/']) assert.equal(art(html(d, l + S.page('news', file))), art(first.get(path.join(l + S.page('news', file), 'index.html'))), file);
    // 記事管理の外で直されたとき
    const raw = git().read(`content/news/${file}.md`).toString(); await good(b(), old.id, 'revise'); await put(b(), old.id, { ja: { title: '記事管理で直した題' } }); await good(b(), old.id, 'submit'); await put(chk, old.id, { enOk: true }); await good(chk, old.id, 'ask');
    git().push(`content/news/${file}.md`, `${raw}\n外で足した行\n`, '外で直した'); r = await step(boss, old.id, 'publish'); assert.equal(r.status, 409); assert.match(r.error, /先に直されています/); assert.deepEqual(await syncAll(chk, site), { added: 0, changed: 1, gone: 0 });
    const o = (await get(boss, old.id)).article; assert.equal(o.state, 'approve'); assert.equal(o.ja.title, '記事管理で直した題'); assert.ok(o.live.ja.body.includes('外で足した行')); await good(boss, old.id, 'publish'); assert.ok(git().read(`content/news/${file}.md`).toString().includes('記事管理で直した題'));
    // 取り下げと、前の内容
    await good(boss, id, 'remove'); assert.ok(![...git().files().keys()].some((f) => f.includes('20261227'))); d = w.deployTo(site, S.url, ENV[site]); assert.equal(html(d, at), ''); assert.deepEqual((await chk.api('POST', 'look')).waiting, []);
    // 外で消された記事、外で足された記事
    git().push(`content/news/${file}.md`, null, '外で消した'); git().push(`content/en/news/${file}.md`, null, '外で消した'); git().push('content/news/20270101.md', raw, '外で足した'); git().push('content/en/news/20270101.md', raw, '外で足した'); assert.deepEqual(await syncAll(chk, site), { added: 1, changed: 0, gone: 1 }); assert.equal((await get(boss, old.id)).article.state, 'off');
  });
}
test('予約：JUSAのお知らせが、決めた時刻に日英で1本だけ出る。返事が届かなくても、2本にならず、失敗とも言わない', { skip }, async () => {
  const W = await w.mf.getWorker(), tick = (t) => W.scheduled({ scheduledTime: new Date(t), cron: '* * * * *' }), at = new Date(Date.now() + 5 * 864e5 + 9 * 36e5).toISOString().slice(0, 11) + '10:00', T = Date.parse(`${at}+09:00`), day = at.slice(0, 10), git = w.repos['eligitel/jusa-site'], other = Object.entries(w.repos).filter(([k]) => k !== 'eligitel/jusa-site').map(([k, g]) => [k, g.ref]);
  const { article: { id } } = await chk.api('POST', 'articles', { kind: 'news', site: 'jusa' }); await put(chk, id, { date: day, cat: 'act', plan: at, ja: { title: '年頭挨拶の試し', body: 'あ' }, en: { title: 'New Year', body: 'a' }, enOk: true }); await good(chk, id, 'ask');
  const r = await boss.api('POST', `articles/${id}/book`, { rev: await rev(boss, id), at }); assert.equal(r.status, 200, JSON.stringify(r)); const had = new Set(git.files().keys()), c = git.log.length, m = w.mails.length; await tick(T - 6e4); assert.equal(git.log.length, c);
  w.fail.lost = true; await tick(T); assert.equal((await get(boss, id)).article.state, 'approve'); await tick(T + 6e4); assert.equal((await get(boss, id)).article.state, 'live'); await tick(T + 12e4); assert.equal(w.mails.length, m);
  const f = day.replace(/-/g, ''); assert.deepEqual([...git.files().keys()].filter((x) => !had.has(x)).sort(), [`approvals/news/${f}.json`, `content/en/news/${f}.md`, `content/news/${f}.md`]); for (const [k, ref] of other) assert.equal(w.repos[k].ref, ref, k);
  w.deployTo('jusa', SITES.jusa.url, {}); await tick(T + 21 * 6e4); assert.equal(w.mails.length, m, 'サイトに出ていれば、何も知らせない');
});
test('同じ日付の記事が別のサイトにあっても重ならず、まだつながっていないサイトは、そう言って止まる', { skip }, async () => {
  const made = []; for (const [b, site] of [[jw, 'jusa'], [jw, 'etoc']]) { const { article: { id } } = await b.api('POST', 'articles', { kind: 'news', site }); await put(b, id, { date: '2026-12-30', cat: Object.keys(SITES[site].cats)[0], ja: { title: '同じ日', body: 'あ' } }); await good(b, id, 'submit'); await put(chk, id, { en: { title: 'Same day', body: 'a' }, enOk: true }); await good(chk, id, 'ask'); made.push(id); }
  await good(boss, made[0], 'publish');
  if (dirs.etoc) { await good(boss, made[1], 'publish'); assert.equal((await get(boss, made[0])).article.meta.file, (await get(boss, made[1])).article.meta.file); }
  w.apart = ['denwan-site']; if (!dirs.denwan) { const r = await chk.api('POST', 'sync', { site: 'denwan' }); assert.equal(r.status, 409); assert.match(r.error, /でんわんのサイトとは、まだつながっていません/); }
});

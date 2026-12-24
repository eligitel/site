// 画面の通し試験。3人がそれぞれの画面で、ログインから公開まで進める。サーバーは本物と同じ実行環境で動く
import test, { after, before } from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path'; import { build } from 'esbuild'; import { JSDOM } from 'jsdom';
import { world, ORIGIN, jpeg } from './world.mjs';
const PUB = path.join(path.dirname(new URL(import.meta.url).pathname), '../public'); let w, code; const errs = [], SHOT = process.env.SHOT;
before(async () => { w = await world({ seed: true }); code = (await build({ entryPoints: [path.join(PUB, 'app.js')], bundle: true, format: 'iife', write: false })).outputFiles[0].text; }); after(() => w.end());
const sleep = (n) => new Promise((r) => setTimeout(r, n));
async function screen(b, hash = '') {
  const d = new JSDOM(fs.readFileSync(path.join(PUB, 'index.html'), 'utf8').replace(/<script.*<\/script>/, ''), { url: `${ORIGIN}/${hash}`, pretendToBeVisual: true, runScripts: 'outside-only' }), v = d.window, D = v.document, s = { v, D, down: false, n: 0 };
  Object.assign(v.HTMLDialogElement.prototype, { showModal() { this.setAttribute('open', ''); }, close() { this.removeAttribute('open'); this.onclose?.(); } }); v.Element.prototype.scrollIntoView = () => {}; v.scrollTo = () => {};
  v.fetch = async (p, o) => { s.n++; try { if (s.down) throw new Error('圏外'); return await b.fetch(p, o); } finally { s.n--; } }; v.addEventListener('error', (e) => errs.push(e.message)); v.addEventListener('unhandledrejection', (e) => errs.push(e.reason));
  v.URL.createObjectURL = () => 'blob:x'; v.URL.revokeObjectURL = () => {}; v.Image = class { naturalWidth = 3000; naturalHeight = 2000; async decode() {} }; v.HTMLCanvasElement.prototype.getContext = () => ({ fillRect() {}, drawImage() {} }); v.HTMLCanvasElement.prototype.toBlob = function (f) { s.size = [this.width, this.height]; const x = Buffer.from(jpeg(true), 'base64'); f({ arrayBuffer: async () => x.buffer.slice(x.byteOffset, x.byteOffset + x.length) }); };
  v.eval(code);
  s.q = (x) => D.querySelector(x); s.txt = () => s.q('#main').textContent.replace(/\s+/g, ' '); s.idle = async () => { for (let i = 0, q = 0; i < 400 && q < 3; i++) { await sleep(5); q = s.n ? 0 : q + 1; } };
  s.until = async (f, m) => { for (let i = 0; i < 900; i++) { if (f()) return; await sleep(10); } assert.fail(`${m} | ${s.txt().slice(0, 300)}`); };
  s.click = async (x, has) => { const e = [...D.querySelectorAll(x)].find((y) => !has || y.textContent.includes(has)); assert.ok(e, `なし ${x} ${has || ''} | ${s.txt().slice(0, 200)}`); e.click(); await s.idle(); };
  s.type = (id, t) => { const e = s.q('#' + id); assert.ok(e, id); e.focus(); if (e.type === 'checkbox') e.checked = t; else e.value = t; e.dispatchEvent(new v.Event('input', { bubbles: true })); };
  s.saved = () => s.until(() => /^保存しました/.test(s.q('#state').textContent), '保存されない');
  s.ok = async (note) => { if (note !== undefined) s.q('#why').value = note; const e = new v.Event('submit', { cancelable: true, bubbles: true }); s.q('#dlg form').dispatchEvent(e); if (!e.defaultPrevented) s.q('#dlg').close(); await s.idle(); return !e.defaultPrevented; };
  s.shot = (n) => { if (SHOT) fs.writeFileSync(`${SHOT}/cms-${n}.html`, D.documentElement.outerHTML.replace('href="app.css"', `href="${PUB}/app.css"`).replace('src="logo.svg"', `src="${PUB}/logo.svg"`).replace(/\/api\/(moved)\/([\w/.-]+)/g, `${path.join(PUB, '../../static/images')}/$2`)); };
  await s.idle(); return s;
}
test('3人の画面で、ログインから公開、取り下げまで', async () => {
  const b0 = w.browser(); let s = await screen(b0); assert.ok(s.txt().includes('Googleでログイン')); assert.equal(s.q('a.btn').getAttribute('href'), '/auth/start'); s.shot('login');
  assert.ok((await screen(w.browser(), '#login-unknown')).txt().includes('登録されていません'));
  s = await screen(b0, new URL(await b0.google('writer@example.com')).hash); assert.ok(s.txt().includes('メールのコード')); s.shot('code'); s.q('#code').value = 'x'; await s.click('#cf .btn'); assert.ok(s.txt().includes('あと4回')); s.q('#code').value = w.code(); await s.click('#cf .btn'); assert.ok(s.txt().includes('あなたの番の記事はありません'), s.txt()); assert.ok(!s.q('#users')); s.shot('home');
  // 窓口：書く
  await s.click('#new'); await s.ok(); await s.until(() => s.q('#ja-title'), '書く画面'); assert.ok(!s.q('#en-title')); s.type('ja-title', '<img src=x onerror=1>新しいお知らせ'); s.type('ja-body', '## 見出し\n\n一行目\n二行目\n\n- あ\n- い\n\n[悪い](javascript:alert(1)) [良い](https://example.com/a)'); await s.saved();
  Object.defineProperty(s.q('#file'), 'files', { value: [{}, {}] }); s.q('#file').dispatchEvent(new s.v.Event('change', { bubbles: true })); await s.until(() => s.D.querySelectorAll('.ph li').length === 2, '写真'); assert.deepEqual(s.size, [1600, 1067]); await s.click('[data-put="2"]'); assert.ok(s.q('#ja-body').value.includes('\n［写真2］\n'));
  await s.click('#see'); const P = s.q('#dlg .prose'); assert.ok(P.querySelector('h2') && P.querySelector('ul') && P.innerHTML.includes('一行目<br>')); assert.equal(P.querySelectorAll('a').length, 1); assert.equal(P.querySelectorAll('img').length, 2); assert.ok(!s.q('#dlg h2 img')); s.q('#dlg-no').click();
  await s.click('[data-do=submit]'); assert.equal(s.D.querySelectorAll('.need li').length, 2); s.shot('edit'); const ids = [...s.D.querySelectorAll('.ph input')].map((x) => x.id); s.type(ids[0], '入口'); await s.click('[data-unphoto="0"]'); assert.ok(s.q('#ja-body').value.includes('［写真1］') && !s.q('#ja-body').value.includes('［写真2］')); s.type(ids[1], '会場'); await s.click('[data-do=submit]'); await s.until(() => s.txt().includes('確認担当にお願いしました。メールで知らせました'), 'お願い');
  const id = /#a-([a-z0-9]+)/.exec(w.mails.at(-1).text)[1];
  // 確認担当：メールのリンクから開いて英語にする
  const c = await screen(await w.as('checker@example.com'), `#a-${id}`); await c.until(() => c.q('#en-title'), '英語の欄'); await c.click('[data-do=ask]'); assert.ok(c.q('.need').textContent.includes('英語の題名')); c.type('en-title', 'News'); c.type('en-body', 'Body'); c.type(ids[1].replace('ja', 'en'), 'Venue'); c.type('en-ok', true); c.type('ja-title', '新しいお知らせ'); assert.equal(c.q('#en-ok').checked, false, '日本語を変えたら見直しに戻る'); c.type('en-ok', true); await c.saved(); c.shot('en'); await c.click('[data-do=ask]'); await c.until(() => c.txt().includes('承認担当にお願いしました'), '承認のお願い');
  // 承認担当：差し戻し、承認
  const k = await screen(await w.as('approver@example.com')); assert.ok(k.txt().includes('あなたの番の記事：1件')); await k.click('.row', '新しいお知らせ'); assert.ok(k.q('[data-do=publish]')); k.shot('approve'); await k.click('[data-do=back]'); assert.equal(await k.ok(' '), false); await k.ok('題名を短く'); await k.until(() => k.txt().includes('確認担当へ戻しました'), '差し戻し');
  c.D.dispatchEvent(new c.v.Event('visibilitychange')); await c.idle(); await c.click('.row', '新しいお知らせ'); assert.ok(c.q('.alert').textContent.includes('題名を短く')); c.type('ja-title', 'お知らせ'); c.type('en-ok', true); await c.click('[data-do=ask]'); await c.until(() => c.txt().includes('お願いしました'), '再度'); k.D.dispatchEvent(new k.v.Event('visibilitychange')); await k.idle(); assert.ok(k.txt().includes('1件')); await k.click('.row', 'お知らせ'); await k.click('[data-do=publish]'); await k.ok(); await k.until(() => k.txt().includes('承認しました。数分でサイトに出ます'), '公開'); assert.ok(k.txt().includes('サイトに反映しています')); assert.ok([...w.git.files().keys()].some((p) => p.startsWith('static/images/news/2')));
  w.deploy(); await k.click('.row', 'お知らせ'); await k.v.fetch('/api/look', { method: 'POST' }); await k.click('[data-home]'); assert.ok(!k.txt().includes('サイトに反映しています')); await k.click('.row', 'お知らせ'); await k.click('[data-do=remove]'); await k.ok(); await k.until(() => k.txt().includes('公開をやめました'), '取り下げ');
  await k.click('#users'); assert.ok(k.txt().includes('writer2@example.com')); k.shot('users'); await k.click('[data-user*="writer2"]'); await k.ok(); assert.ok(k.txt().includes('止めています')); k.q('#pn').value = '新人'; k.q('#pm').value = 'n@example.com'; await k.click('#pf .btn'); assert.ok(k.txt().includes('新人'));
  const sent = w.mails.length, bulk = async (t) => { k.q('#pl').value = t; await k.click('#pb .btn'); }; await bulk('山田 花子 a@example.com\n名前だけ'); assert.ok(k.q('#pbe').textContent.includes('2人目')); assert.ok(!k.q('.people').textContent.includes('a@example.com')); await bulk('山田 花子　a@example.com\n\n佐藤 b@example.com '); assert.ok(/山田 花子a@example.com・窓口チーム/.test(k.q('.people').textContent) && k.q('.people').textContent.includes('佐藤b@example.com')); assert.equal(w.mails.length, sent, '登録では本人にメールを送らない');
});
test('承認する人が自分で書く画面', async () => {
  const k = await screen(await w.as('approver@example.com')); await k.click('#new'); assert.ok(!k.q('#dlg').textContent.includes('採用')); await k.ok(); await k.until(() => k.q('#ja-title'), '書く画面'); assert.ok(!k.q('#en-title')); k.type('ja-title', '社長のお知らせ'); k.type('ja-body', '本文'); await k.saved(); await k.click('[data-do=submit]'); await k.until(() => k.txt().includes('確認担当にお願いしました'), 'お願い');
  const c = await screen(await w.as('checker@example.com')); await c.click('.row', '社長のお知らせ'); assert.ok(c.q('[data-do=back]').textContent.includes('承認担当へ戻す')); await c.click('[data-do=back]'); assert.ok(c.q('#dlg-t').textContent.includes('承認担当へ戻す理由')); await c.ok('直して'); await c.until(() => c.txt().includes('承認担当へ戻しました'), '戻し'); k.D.dispatchEvent(new k.v.Event('visibilitychange')); await k.idle(); await k.click('.row', '社長のお知らせ'); await k.click('[data-do=discard]'); await k.ok(); await k.until(() => k.txt().includes('下書きを消しました'), '消す');
});
test('電波が切れても、書いた文はなくならず、つながったら保存される。ほかの人が先に変えたら知らせる', async () => {
  const s = await screen(await w.as('checker@example.com')); await s.click('#new'); await s.ok(); await s.until(() => s.q('#ja-title'), '書く画面'); s.down = true; s.type('ja-title', '地下鉄で書いた題名'); await s.until(() => s.q('#state').textContent.includes('まだ保存できていません'), '知らせ'); assert.equal(s.q('#ja-title').value, '地下鉄で書いた題名'); await s.click('[data-home]'); assert.ok(s.q('#ja-title'), '保存前は離れない'); s.down = false; await s.saved(); const id = s.v.location.hash.slice(3); assert.equal((await w.db.prepare('SELECT title FROM articles WHERE id = ?').bind(id).first()).title, '地下鉄で書いた題名');
  await w.db.prepare('UPDATE articles SET rev = rev + 5 WHERE id = ?').bind(id).run(); s.type('ja-title', 'あとの題名'); await s.until(() => s.q('#reload'), '先に変えた知らせ'); assert.equal(s.q('#ja-title').value, 'あとの題名'); await s.click('#reload'); assert.equal(s.q('#ja-title').value, '地下鉄で書いた題名');
  await w.db.prepare('UPDATE sessions SET expires = 1').run(); s.type('ja-title', '期限のあと'); await s.until(() => s.q('#state a'), 'ログインし直す'); s.v.close();
});
test('前のサイトから移した記事を直すと、変わったところが出る', async () => {
  const s = await screen(await w.as('checker@example.com')); assert.ok(s.q('#more')); await s.click('[data-filter=live]'); await s.click('.row', '本社移転'); assert.ok(s.txt().includes('前のサイトから移した記事')); await s.click('[data-do=revise]'); await s.until(() => s.q('#ja-title'), '直す画面'); s.type('ja-title', '本社を移しました'); s.type('en-ok', true); await s.click('[data-do=ask]'); await s.until(() => s.txt().includes('お願いしました'), '承認');
  const k = await screen(await w.as('approver@example.com')); await k.click('.row', '本社を移しました'); assert.ok(k.q('.diff .d') && k.q('.diff .a').textContent.includes('本社を移しました')); k.shot('diff'); const p = await screen(await w.as('approver@example.com')); await p.click('[data-filter=live]'); await p.click('.row', 'スプーフィング'); assert.ok(p.q('.view img')); p.shot('read');
  await sleep(50); assert.deepEqual(errs, []);
});

test('前の日に取り下げた記事：開いた直後に「まだ」と言わず、サイトを確かめてから言う', async () => {
  const id = (await w.db.prepare("SELECT id FROM articles WHERE kind = 'post' ORDER BY date LIMIT 1").first()).id, b = await w.as('approver@example.com');
  const set = (want) => w.db.prepare("UPDATE articles SET state = 'off', is_live = 0, seen = 0, want = ?, want_at = ?, date = '2099-01-01' WHERE id = ?").bind(want, Date.now() - 36e6, id).run();
  const open = async (r) => { const f = b.fetch; b.fetch = async (p, o) => { if (p === '/api/look' && r) return new Response(JSON.stringify(r)); return f.call(b, p, o); }; try { const x = await screen(b); await sleep(300); await x.idle(); return x; } finally { b.fetch = f; } };
  const top = (s) => s.q(`.row[data-open="${id}"]`).textContent;
  // サイトにもうない：確かめると、警告を出さずに終わる
  const kind = await w.db.prepare('SELECT file FROM articles WHERE id = ?').bind(id).first(); w.version = Object.fromEntries(Object.entries(w.version || {}).filter(([k]) => k !== `post/${kind.file}`)); await set('');
  let s = await open(); assert.ok(top(s).includes('取り下げました'), top(s)); assert.equal((await w.db.prepare('SELECT seen FROM articles WHERE id = ?').bind(id).first()).seen, 1);
  // 確かめたうえで、まだある
  await set('x'); s = await open(); assert.ok(top(s).includes('サイトからまだ消えていません'), top(s)); assert.ok(s.q(`.row[data-open="${id}"] em`));
  // サイトを読めないときは「消えていない」と言わない
  s = await open({ waiting: [id], unsure: true }); assert.ok(top(s).includes('サイトを確かめられません') && !top(s).includes('消えていません'), top(s));
  // 返事が来るまでは、確かめている途中と出す
  let go; const f = b.fetch; b.fetch = async (p, o) => { if (p === '/api/look') await new Promise((r) => { go = r; }); return f.call(b, p, o); }; const d = screen(b); await sleep(1500); assert.ok(go, '開いてすぐ確かめる'); b.fetch = f; go(); s = await d; assert.deepEqual(errs, []);
});

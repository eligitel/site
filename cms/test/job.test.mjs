// 求人の条件から、ページとGoogleしごと検索向けのデータができるまで。追加のライブラリなしで動く
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
import { create, edit, act, missing, blockers, lacking, unsaid, today, jobText, can, EMPLOY } from '../public/shared/rules.js'; import { files } from '../public/shared/article.js'; import { articles } from '../tools/import.mjs';
const SITE = path.join(path.dirname(new URL(import.meta.url).pathname), '../..'), W = { email: 'w', name: '窓口', role: 'writer' }, C = { email: 'c', name: '確認', role: 'checker' }, B = { email: 'b', name: '承認', role: 'approver' };
const T0 = Date.parse('2026-12-25T01:00:00Z'), step = (a, u, n, o = {}) => act(a, u, n, { rev: a.rev, at: T0, ...o }).a;
const JOB = { employ: 'PART_TIME', pref: '福島県', city: 'いわき市', street: '常磐下湯長谷町2-18', zip: '〒972-8317', unit: 'HOUR', min: '1,300円', max: '', until: '', mail: 'hr@eligitel.com' }, JA = { title: '相談員', body: '## 勤務地\n福島県いわき市常磐下湯長谷町2-18\n\n## 給与\n試用期間は時給1,200円' };
const draft = (job = JOB, ja = JA) => edit(create(W, 'job', 'x1', '2026-12-25'), W, { ja, job }), ready = (a) => { let b = step(a, W, 'submit'); b = edit(b, C, { en: { title: 'Consultant', place: 'Iwaki, Fukushima', body: 'Work' } }); return step(edit(b, C, { enOk: true }), C, 'ask'); };
function build(f) { // 承認の署名は別の試験で見るので、ここでは印の確認だけを外して組み立てる
  const t = fs.mkdtempSync(path.join(os.tmpdir(), 'job-')); for (const d of ['src', 'cms/public/shared', 'static', 'content', 'build.mjs']) fs.cpSync(path.join(SITE, d), path.join(t, d), { recursive: true });
  for (const [p, s] of Object.entries(f)) { fs.mkdirSync(path.dirname(path.join(t, p)), { recursive: true }); fs.writeFileSync(path.join(t, p), s); }
  const log = execFileSync('sh', ['-c', 'node build.mjs 2>&1'], { cwd: t, env: { PATH: process.env.PATH } }).toString(), read = (p) => { const q = path.join(t, 'dist', p); return fs.existsSync(q) ? fs.readFileSync(q, 'utf8') : ''; };
  return { log, read, ld: (p) => [...read(p).matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map((m) => JSON.parse(m[1])), end: () => fs.rmSync(t, { recursive: true, force: true }) };
}
const pub = (a) => { const b = { ...a, meta: { ...a.meta, file: 'job-20261225', slug: 'job-20261225' } }; return files(b, b.live); };

test('窓口が条件を選ぶだけで、ページと求人データができ、募集を止めると同時に外れる', () => {
  let a = draft(); assert.deepEqual(a.job, { ...JOB, zip: '972-8317', min: '1300' }); assert.deepEqual(missing(a, 'ja'), []);
  a = ready(a); assert.ok(!can(W, a, 'publish') && !can(C, a, 'publish')); a = step(a, B, 'publish'); assert.equal(a.meta.posted, '2026-12-25');
  let s = build(pub(a)), [d, ...more] = s.ld('jobs/job-20261225/index.html'); assert.equal(more.length, 0);
  assert.deepEqual([d.title, d.employmentType, d.datePosted, d.baseSalary.value, d.jobLocation.address, d.directApply, d.validThrough], ['相談員', 'PART_TIME', '2026-12-25', { '@type': 'QuantitativeValue', value: 1300, unitText: 'HOUR' }, { '@type': 'PostalAddress', streetAddress: '常磐下湯長谷町2-18', addressLocality: 'いわき市', addressRegion: '福島県', postalCode: '972-8317', addressCountry: 'JP' }, true, undefined]);
  const h = s.read('jobs/job-20261225/index.html'); assert.ok(h.includes('日本、福島県いわき市　Part Time　時給1,300円')); assert.ok(h.includes('mailto:hr@eligitel.com')); assert.equal(s.ld('en/jobs/job-20261225/index.html').length, 0); assert.ok(s.read('en/jobs/job-20261225/index.html').includes('1,300 yen per hour'));
  assert.ok(s.read('sitemap.xml').includes('/jobs/job-20261225<') && s.read('jobs/index.html').includes('job-20261225')); s.end();
  // 直しても掲載日は変わらない
  a = step(a, W, 'revise'); a = edit(a, W, { job: { max: '1400', until: '2027-02-28' } }); assert.deepEqual(blockers(a), []); a = step(step(step(a, W, 'submit'), C, 'ask'), B, 'publish', { at: T0 + 5 * 864e5 }); assert.equal(a.meta.posted, '2026-12-25');
  s = build(pub(a)); [d] = s.ld('jobs/job-20261225/index.html'); assert.deepEqual([d.baseSalary.value.minValue, d.baseSalary.value.maxValue, d.validThrough], [1300, 1400, '2027-02-28']); s.end();
  // 募集を止める：一覧、sitemap、求人データ、応募ボタンが同時に外れる
  a = step(a, W, 'revise'); a = edit(a, W, { open: false }); a = step(step(step(a, W, 'submit'), C, 'ask'), B, 'publish');
  s = build(pub(a)); for (const [p, w] of [['jobs/job-20261225/index.html', '募集は終了しました'], ['en/jobs/job-20261225/index.html', 'now closed']]) { const x = s.read(p); assert.ok(x.includes(w) && x.includes('noindex') && !x.includes('class="btn"') && !x.includes('ld+json'), p); }
  assert.ok(!s.read('sitemap.xml').includes('job-20261225') && !s.read('jobs/index.html').includes('job-20261225') && !s.read('en/jobs/index.html').includes('job-20261225')); s.end();
  // もう一度募集を始めた日が、新しい掲載日になる
  a = step(a, W, 'revise'); a = edit(a, W, { open: true }); a = step(step(step(a, W, 'submit'), C, 'ask'), B, 'publish', { at: T0 + 40 * 864e5 }); assert.equal(a.meta.posted, '2027-02-03');
});
test('足りないもの、まちがいやすいものは、確認へ進む前に分かる', () => {
  const bad = (job, ja) => lacking(draft({ ...JOB, ...job }, { ...JA, ...ja }), '2026-12-25').map((x) => x[0]);
  assert.deepEqual(bad({}), []); assert.deepEqual(lacking(create(W, 'job', 'x', '2026-12-25')).map((x) => x[0]), ['job-employ', 'job-pref', 'job-city', 'job-unit', 'job-min']);
  assert.deepEqual(bad({ unit: 'MONTH' }), ['job-min']); assert.deepEqual(bad({ unit: 'MONTH', min: '30' }), ['job-min']); assert.deepEqual(bad({ min: '1300', max: '1200' }), ['job-max']); assert.deepEqual(bad({ min: '千円' }), ['job-min']);
  assert.deepEqual(bad({ city: 'いわき市常磐2-18' }), ['job-city']); assert.deepEqual(bad({}, { body: '番地なし' }), ['job-street']); assert.deepEqual(bad({ street: '', zip: '' }, { body: '番地なし' }), []); assert.deepEqual(bad({ zip: '9728317' }), ['job-zip']);
  assert.deepEqual(bad({ until: '2026-12-24' }), ['job-until']); assert.deepEqual(bad({ until: '2026-12-25' }), []); assert.deepEqual(bad({ mail: 'hr' }), ['job-mail']); assert.deepEqual(bad({ employ: 'BOSS' }), ['job-employ']);
  const un = (min, max, body) => unsaid({ ja: { body }, job: { min, max } }); assert.deepEqual(un('1300', '1400', '時給1,300円'), ['1,400円']); assert.deepEqual(un('6000000', '8000000', '年俸600万円〜800万円'), []); assert.deepEqual(un('300000', '', '月給 １,300,000円'), ['300,000円']); assert.deepEqual(un('1300', '', ''), []);
  assert.throws(() => step(draft({ ...JOB, min: '' }), W, 'submit'), /足りない/); assert.equal(today(Date.parse('2026-12-24T15:00:00Z')), '2026-12-25');
  assert.equal(jobText({ ja: {}, job: { ...JOB, unit: 'MONTH', min: '300000', max: '370000' } }, 'ja').pay, '月給300,000円〜370,000円'); assert.ok(Object.values(EMPLOY).every((x) => x.length === 2));
});
test('データに食い違いがあると、そのデータだけを出さず、理由が記録に残る', () => {
  const f = pub(step(ready(draft()), B, 'publish')), k = 'content/jobs/job-20261225.md';
  for (const [a, b, w] of [['salary: 1300 HOUR', 'salary: 1500 HOUR', '給与 1500円 がページに見えていません'], ['posted: 2026-12-25\n', '', '掲載日（posted）がありません'], ['常磐下湯長谷町2-18\n---', '別の町9-9\n---', '番地がページに見えていません']]) { const g = { ...f, [k]: f[k].replace(a, b) }; assert.notEqual(g[k], f[k], a); const s = build(g); assert.equal(s.ld('jobs/job-20261225/index.html').length, 0); assert.ok(s.log.includes(w), s.log); assert.equal(s.ld('jobs/iwaki/consultant-part-time/index.html').length, 1); s.end(); }
});
test('いまサイトにある求人を取り込むと、条件も同じになる', () => {
  const j = [...articles()].filter((x) => x.a.kind === 'job').map((x) => x.a), g = (s) => j.find((a) => a.meta.slug === s); const p = g('iwaki/consultant-part-time'), m = g('iwaki/business-operations-manager');
  assert.deepEqual(lacking(p, '2026-12-25'), []); assert.deepEqual(lacking(m, '2026-12-25'), []); assert.deepEqual([p.job.min, p.job.max, m.job.min, m.job.max, m.meta.posted, m.meta.ident], ['1300', '', '300000', '370000', '2026-12-24', 'iwaki-manager-2026']);
  for (const a of [p, m]) { const s = build(files(a, a.live)), was = build({}); assert.deepEqual(s.ld(`jobs/${a.meta.slug}/index.html`), was.ld(`jobs/${a.meta.slug}/index.html`)); s.end(); was.end(); }
  assert.deepEqual(lacking(j.find((a) => !a.job.employ), '2026-12-25').map((x) => x[0]), ['job-employ', 'job-pref', 'job-city', 'job-unit', 'job-min']);
});

// 今あるサイトの記事（content/）を、記事管理のデータベースへ入れる命令にする。はじめの1回だけ使う
//   node tools/import.mjs seed   →   public/seed/ に、表の作り方と記事を分けて書く。置いたあと /setup を開くと入る（src/setup.js）
//   node tools/import.mjs > seed.sql   →   wrangler d1 execute eligitel-cms --remote --file seed.sql でも入る
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { token, stamp, missing, blankJob } from '../public/shared/rules.js';
import { mark, key } from '../public/shared/article.js';
export const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '../..');

const parse = (raw) => { const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/), h = {}; for (const l of m[1].split('\n')) { const i = l.indexOf(':'); if (i > 0) h[l.slice(0, i).trim()] = l.slice(i + 1).trim(); } return { h, body: m[2].trim(), raw }; };
const IMG = /^!\[([^\]]*)\]\(([^)]+)\)\s*$/, BLOCK = /^(#{1,4}\s|\s*([-*]|\d+\.)\s|!\[)/;
// 行の終わりの空白2つで改行していた書き方を、見たままの改行に直す
function plain(body) {
  const out = [], L = body.split('\n'); let list = false;
  L.forEach((l, i) => { const prev = L[i - 1] ?? ''; if (!l.trim()) list = false; else if (/^\s*([-*]|\d+\.)\s/.test(l)) list = true; else if (BLOCK.test(l)) list = false;
    const cont = l.trim() && prev.trim() && !BLOCK.test(l) && !BLOCK.test(prev) && !list && !/ {2}$/.test(prev);
    if (cont) out[out.length - 1] += ' ' + l.trim(); else out.push(l.replace(/\s+$/, '')); });
  return out.join('\n');
}
export function convert(kind, file, ja, en) {
  const photos = []; const pull = (d, l) => d.split('\n').map((x) => { const m = IMG.exec(x); if (!m) return x; let i = photos.findIndex((p) => p.path === m[2]); if (i < 0) i = photos.push({ id: `m${photos.length + 1}`, path: m[2], ja: '', en: '' }) - 1; photos[i][l] ||= m[1]; return token(i + 1); }).join('\n');
  const T = (d, l) => ({ title: d?.h.title || '', sub: d?.h.subtitle || '', place: d?.h.place || '', type: d?.h.jobtype || '', pay: d?.h.pay || '', body: d ? pull(plain(d.body), l) : '' });
  const a = { id: `${kind}${file.replace(/[^a-z0-9]/gi, '')}`.toLowerCase(), kind, state: 'live', rev: 1, owner: 'writer', date: ja.h.date || ja.h.updated, ja: T(ja, 'ja'), en: T(en, 'en'), photos, open: true, back: null };
  // 写真がすべて本文の下に順に並んでいるだけなら、［写真1］を書かない形にする
  const tail = photos.map((_, i) => token(i + 1)), end = (b) => { const L = b.split('\n').filter((x) => x.trim()); return L.slice(L.length - tail.length).join() === tail.join() && !L.slice(0, L.length - tail.length).some((x) => tail.includes(x)); };
  if (tail.length && end(a.ja.body) && (!en || end(a.en.body))) for (const l of ['ja', 'en']) a[l].body = a[l].body.split('\n').filter((x) => !tail.includes(x)).join('\n').trim();
  // 求人データの元がある求人は、条件を選ぶ欄に入れる
  if (kind === 'job') { a.job = blankJob(); const h = ja.h; if (h.employment) { const [amount, unit] = h.salary.split(' '), [min, max = ''] = amount.split('-'), [zip, pref, city, street = ''] = h.address.split(','); Object.assign(a.job, { employ: h.employment, unit, min, max, zip, pref, city, street, until: h.until || '' }); } if (h.apply) a.job.mail = h.apply.replace(/^mailto:/, '').split('?')[0]; }
  a.enFor = en ? stamp(a) : '';
  a.meta = { slug: ja.h.slug || file, file, ...Object.fromEntries(['id', 'source', 'updated', 'location', 'apply', 'posted', 'ident', 'datatitle'].filter((k) => ja.h[k]).map((k) => [k, ja.h[k]])) };
  a.live = { kind, date: a.date, ja: a.ja, en: a.en, photos: a.photos, open: true, ...(a.job ? { job: a.job } : {}), by: '', at: 0 };
  return a;
}
export function* articles() {
  for (const [kind, d] of [['news', 'news'], ['post', 'post'], ['job', 'jobs']]) for (const f of fs.readdirSync(path.join(ROOT, 'content', d)).filter((x) => x.endsWith('.md')).sort()) {
    const read = (p) => (fs.existsSync(p) ? parse(fs.readFileSync(p, 'utf8')) : null), ja = read(path.join(ROOT, 'content', d, f)), en = read(path.join(ROOT, 'content/en', d, f));
    yield { a: convert(kind, f.slice(0, -3), ja, en), ja, en };
  }
}
// 移行したときの記事と写真の一覧。これにあるものは、そのままなら承認済みとして扱う
export function base() {
  const text = {}, photos = {}, h = (t, ...b) => { const x = createHash(t); b.forEach((y) => x.update(y)); return x.digest('hex'); };
  for (const { a, ja, en } of articles()) { text[key(a)] = h('sha256', ja.raw + (en ? '\0' + en.raw : '')).slice(0, 16); for (const p of a.photos) { if (!fs.existsSync(path.join(ROOT, 'static/images', p.path))) continue; const f = fs.readFileSync(path.join(ROOT, 'static/images', p.path)); photos[`static/images/${p.path}`] = h('sha1', `blob ${f.length}\0`, f); } }
  return { text, photos };
}
async function* rows() {
  for (const { a, ja, en } of articles()) {
    const { id, kind, state, owner, rev, meta: { file, slug, ...meta }, ...rest } = a;
    yield { id, kind, state, owner, rev, date: a.date, title: a.ja.title, has_en: missing(a, 'en').length ? 0 : 1, is_live: 1, back: null, file, slug, doc: JSON.stringify({ ...rest, meta }), updated: 0, want: await mark(...[ja.raw, en?.raw].filter(Boolean)) };
  }
}
// 1つ目は表の作り方、2つ目からは記事を15本ずつ
export async function seed() {
  const all = []; for await (const r of rows()) all.push(r);
  const sql = fs.readFileSync(path.join(ROOT, 'cms/schema.sql'), 'utf8').replace(/--[^\n']*$/gm, '').split(/;\s*\n/).map((x) => x.trim()).filter(Boolean), out = [{ sql }];
  for (let i = 0; i < all.length; i += 15) out.push({ rows: all.slice(i, i + 15) }); return out;
}
export async function sql() {
  const q = (v) => (v === null ? 'NULL' : typeof v === 'number' ? v : `'${v.replace(/'/g, "''")}'`), out = [];
  for await (const r of rows()) {
    // D1 は1つの命令が100KBまで。長い記事は分けて入れる
    const parts = r.doc.match(/[\s\S]{1,20000}/gu); r.doc = parts.shift();
    out.push(`INSERT INTO articles (${Object.keys(r).join(', ')}) VALUES (${Object.values(r).map(q).join(', ')});`, ...parts.map((p) => `UPDATE articles SET doc = doc || ${q(p)} WHERE id = ${q(r.id)};`));
  }
  return out.join('\n') + '\n';
}
if (process.argv[1] === new URL(import.meta.url).pathname) {
  if (process.argv[2] === 'seed') { const d = path.join(ROOT, 'cms/public/seed'); fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d); (await seed()).forEach((x, i) => fs.writeFileSync(path.join(d, `${i}.json`), JSON.stringify(x))); }
  else process.stdout.write(process.argv[2] === 'base' ? JSON.stringify(base(), null, 1) + '\n' : await sql());
}

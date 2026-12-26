// 今あるサイトの記事（content/）を、記事管理のデータベースへ入れる命令にする。はじめの1回だけ使う
//   node tools/import.mjs seed   →   public/seed/ に、表の作り方と記事を分けて書く。置いたあと /setup を開くと入る（src/setup.js）
//   node tools/import.mjs > seed.sql   →   wrangler d1 execute eligitel-cms --remote --file seed.sql でも入る
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { missing } from '../public/shared/rules.js';
import { mark, key } from '../public/shared/article.js';
export const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '../..');

import { parse, convert } from '../src/convert.js';
export { convert };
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

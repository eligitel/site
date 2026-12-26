import test from 'node:test'; import assert from 'node:assert/strict';
import { articles, sql } from '../tools/import.mjs'; import { makeMd } from '../public/shared/md.js'; import { files, DIR } from '../public/shared/article.js';
const md = makeMd({ image: (r, alt) => `<img ${r}|${alt}>` }), flat = (h) => h.replace(/\s+/g, ' ').replace(/> </g, '><');
test('移した記事は、管理画面から出し直しても同じ見た目になる', () => {
  let n = 0;
  for (const { a, ja, en } of articles()) {
    const f = files(a, a.live), body = (s) => s.replace(/^---\n[\s\S]*?\n---\n/, ''), d = DIR[a.kind];
    for (const [src, out, l] of [[ja, f[`content/${d}/${a.meta.file}.md`], 'ja'], ...(en ? [[en, f[`content/en/${d}/${a.meta.file}.md`], 'en']] : [])]) {
      // 説明が片方の写真にしか無いときは、同じ写真の説明をそろえる
      const strip = (h) => h.replace(/\|[^>]*>/g, '>');
      assert.equal(strip(flat(md(body(out), { breaks: true }))), strip(flat(md(src.body))), `${a.id} ${l}`);
      for (const [k, v] of Object.entries(src.h)) if (v && !['images'].includes(k) && (l === 'ja' || k === 'title' || k === 'subtitle')) assert.ok(out.includes(`\n${k}: ${v}\n`), `${a.id} ${l} ${k}`);
      n++;
    }
  }
  assert.ok(n >= 150);
});
test('取り込む命令は、番号が重ならず、1つが100KBを超えない', async () => {
  const s = await sql(), L = s.split(/;\n(?=INSERT|UPDATE|$)/); assert.ok(L.every((x) => Buffer.byteLength(x) < 95000), String(Math.max(...L.map((x) => Buffer.byteLength(x)))));
  const ids = [...s.matchAll(/^INSERT INTO articles .*? VALUES \('([^']+)'/gm)].map((m) => m[1]); assert.ok(ids.length >= 77); assert.equal(new Set(ids).size, ids.length); assert.ok(ids.every((i) => /^[a-z0-9]{1,40}$/.test(i)), ids.join());
});

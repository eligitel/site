// サイトのファイル（Markdown）を、記事管理の記事に直す。はじめの取り込み（tools/import.mjs）と、ほかのサイトの読み込み（sync.js）が使う
import { token, stamp, blankJob, HOME } from '../public/shared/rules.js';
// 住所に日本語が入る古い記事もあるので、英数字でないものは番号に直す。長いときは後ろを残す
const idFor = (site, file) => `${site}n${[...file].map((c) => (/[a-z0-9]/i.test(c) ? c : c === '-' ? 'x' : c.codePointAt(0).toString(36))).join('')}`.toLowerCase().replace(/^(.{12}).*(.{27})$/, '$1$2');
export const parse = (raw) => { const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/), h = {}; for (const l of m[1].split('\n')) { const i = l.indexOf(':'); if (i > 0) h[l.slice(0, i).trim()] = l.slice(i + 1).trim(); } return { h, body: m[2].trim(), raw }; };
const IMG = /^!\[([^\]]*)\]\(([^)]+)\)\s*$/, BLOCK = /^(#{1,4}\s|\s*([-*]|\d+\.)\s|!\[|\|)/;
// 行の終わりの空白2つで改行していた書き方を、見たままの改行に直す
function plain(body) {
  const out = [], L = body.split('\n'); let list = false;
  L.forEach((l, i) => { const prev = L[i - 1] ?? ''; if (!l.trim()) list = false; else if (/^\s*([-*]|\d+\.)\s/.test(l)) list = true; else if (BLOCK.test(l)) list = false;
    const cont = l.trim() && prev.trim() && !BLOCK.test(l) && !BLOCK.test(prev) && !list && !/ {2}$/.test(prev);
    if (cont) out[out.length - 1] += ' ' + l.trim(); else out.push(l.replace(/\s+$/, '')); });
  return out.join('\n');
}
export function convert(kind, file, ja, en, site = HOME) {
  const photos = []; const pull = (d, l) => d.split('\n').map((x) => { const m = IMG.exec(x); if (!m) return x; let i = photos.findIndex((p) => p.path === m[2]); if (i < 0) i = photos.push({ id: `m${photos.length + 1}`, path: m[2], ja: '', en: '' }) - 1; photos[i][l] ||= m[1]; return token(i + 1); }).join('\n');
  const T = (d, l) => ({ title: d?.h.title || '', sub: d?.h.subtitle || '', place: d?.h.place || '', type: d?.h.jobtype || '', pay: d?.h.pay || '', body: d ? pull(plain(d.body), l) : '' });
  const a = { id: site === HOME ? `${kind}${file.replace(/[^a-z0-9]/gi, '')}`.toLowerCase() : idFor(site, file), kind, state: 'live', rev: 1, owner: 'writer', date: (ja.h.date || ja.h.updated).slice(0, 10), ja: T(ja, 'ja'), en: T(en, 'en'), photos, open: true, back: null };
  // 写真がすべて本文の下に順に並んでいるだけなら、［写真1］を書かない形にする
  const tail = photos.map((_, i) => token(i + 1)), end = (b) => { const L = b.split('\n').filter((x) => x.trim()); return L.slice(L.length - tail.length).join() === tail.join() && !L.slice(0, L.length - tail.length).some((x) => tail.includes(x)); };
  if (tail.length && end(a.ja.body) && (!en || end(a.en.body))) for (const l of ['ja', 'en']) a[l].body = a[l].body.split('\n').filter((x) => !tail.includes(x)).join('\n').trim();
  // 求人データの元がある求人は、条件を選ぶ欄に入れる
  if (kind === 'job') { a.job = blankJob(); const h = ja.h; if (h.employment) { const [amount, unit] = h.salary.split(' '), [min, max = ''] = amount.split('-'), [zip, pref, city, street = ''] = h.address.split(','); Object.assign(a.job, { employ: h.employment, unit, min, max, zip, pref, city, street, until: h.until || '' }); } if (h.apply) a.job.mail = h.apply.replace(/^mailto:/, '').split('?')[0]; }
  if (site !== HOME) Object.assign(a, { site, cat: ja.h.cat || '' });
  a.enFor = en ? stamp(a) : '';
  a.meta = { slug: ja.h.slug || file, file, ...Object.fromEntries(['id', 'source', 'updated', 'location', 'apply', 'posted', 'ident', 'datatitle', 'at'].filter((k) => ja.h[k]).map((k) => [k, ja.h[k]])) };
  a.live = { kind, date: a.date, ja: a.ja, en: a.en, photos: a.photos, open: true, ...(a.job ? { job: a.job } : {}), ...(a.cat === undefined ? {} : { cat: a.cat }), by: '', at: 0 };
  return a;
}

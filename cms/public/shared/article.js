// 記事を、サイトの元になるファイル（Markdown）にする
import { photoAt, jobText, siteId, HOME } from './rules.js';
export const DIR = { news: 'news', post: 'post', job: 'jobs' };
const one = (s) => String(s ?? '').replace(/\s*[\r\n]+\s*/g, ' ').trim();
// 写真のファイルの場所（static/images/ から見たもの）
export const photoPath = (a, p) => p.path || `${DIR[a.kind]}/${a.meta.file}-${p.id}.jpg`;
// 新しい写真を置く場所（リポジトリの中）。eligitel のほかは static/photos/ に並べて置く
export const photoFile = (a, p) => (siteId(a) === HOME ? `static/images/${photoPath(a, p)}` : `static/photos/${photoPath(a, p).split('/').pop()}`);
const alt = (s) => one(s).replace(/\]/g, '］').replace(/\[/g, '［');

// ［写真1］を写真に替え、本文に出てこない写真は下に並べる
export function bodyMd(v, lang, path) {
  const used = new Set(), pic = (i) => { used.add(i); const p = v.photos[i]; return `![${alt(p[lang])}](${path(p)})`; };
  const body = v[lang].body.split('\n').map((l) => { const n = photoAt(l); return n && v.photos[n - 1] ? `\n${pic(n - 1)}\n` : n ? '' : l.replace(/\s+$/, ''); }).join('\n');
  const rest = v.photos.map((_, i) => i).filter((i) => !used.has(i)).map(pic);
  return [body, ...rest].join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
}
// 見たままの改行を、行の終わりの空白2つで表す（eligitel のほかのサイトの書き方。組み立てのほうは変えなくてよい）
export const BLOCK = /^(#{1,4}\s|\s*([-*]|\d+\.)\s|!\[|\|)/;
export const breaks = (s) => { const L = s.split('\n'); return L.map((l, i) => (l.trim() && L[i + 1]?.trim() && !BLOCK.test(l) && !BLOCK.test(L[i + 1]) ? `${l}  ` : l)).join('\n'); };
const PASS = ['id', 'source', 'updated'];
export function files(a, v) {
  if (siteId(a) !== HOME) { // 1本1ファイル。英語にも日付と分類を書く（読む人が見くらべやすいように）
    const m = a.meta, make = (l) => `---\n${[['title', v[l].title], ['date', v.date], ['cat', v.cat], ['at', m.at]].filter(([, t]) => one(t)).map(([k, t]) => `${k}: ${one(t)}`).join('\n')}\n---\n${breaks(bodyMd(v, l, (p) => photoPath(a, p)))}\n`;
    return { [`content/news/${m.file}.md`]: make('ja'), [`content/en/news/${m.file}.md`]: make('en') };
  }
  const d = DIR[a.kind], m = a.meta, job = a.kind === 'job', path = (p) => photoPath(a, p);
  const make = (l) => {
    const x = v[l], h = [['title', x.title], ['subtitle', job ? '' : x.sub], ['date', v.date], ['slug', m.slug], ['breaks', 'yes'], ...PASS.map((k) => [k, m[k]])];
    if (job) {
      const t = jobText(v, l), j = v.job?.employ ? v.job : null;
      h.push(['place', t.place], ['jobtype', t.type], ['pay', t.pay], ['location', m.location || v.en.place], ['apply', j ? `mailto:${j.mail}?subject=Job%20Apply` : m.apply || 'mailto:hr+web@eligitel.com?subject=Job%20Apply'], ['open', v.open ? 'yes' : 'no']);
      // 求人データの元。サイトの組み立て（build.mjs の posting）が読む
      if (j && l === 'ja') h.push(['employment', j.employ], ['posted', m.posted], ['until', j.until], ['ident', m.ident || m.slug], ['salary', `${j.min}${j.max && j.max !== j.min ? `-${j.max}` : ''} ${j.unit}`], ['address', [j.zip, j.pref, j.city, j.street.replace(/,/g, '、')].join(',')], ['datatitle', m.datatitle]);
    }
    return `---\n${h.filter(([, t]) => one(t)).map(([k, t]) => `${k}: ${one(t)}`).join('\n')}\n---\n${bodyMd(v, l, path)}\n`;
  };
  return { [`content/${d}/${m.file}.md`]: make('ja'), [`content/en/${d}/${m.file}.md`]: make('en') };
}
export const paths = (a) => [`content/${DIR[a.kind]}/${a.meta.file}.md`, `content/en/${DIR[a.kind]}/${a.meta.file}.md`, `approvals/${DIR[a.kind]}/${a.meta.file}.json`];
export const key = (a) => `${DIR[a.kind]}/${a.meta.file}`;
// 承認の記録。いつ、どの文章と写真が承認されたかを、公開するファイルと一緒に残す。
// リポジトリはだれでも見られるので、人の名前、アドレス、差し戻しの理由は入れない（データベースの記録だけに残る）
export const approvalPath = (k) => `approvals/${k}.json`;
export const approvalText = (o) => JSON.stringify([o.key, o.text, Object.entries(o.photos).sort(([a], [b]) => (a < b ? -1 : 1)), o.by, o.at, o.article, o.rev]);
// サイトに出ている内容と見くらべるための印
export async function mark(...texts) {
  const b = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texts.join('\0'))));
  return [...b.slice(0, 8)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

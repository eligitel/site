// サイトのリポジトリにあるお知らせを、記事管理に読み込む。はじめの取り込みと、記事管理の外で直されたときの読み直しに使う
// 無料の範囲に収まるよう、1回に8本まで。画面は、残りがなくなるまで続けて呼ぶ
import { open, cols, save } from './index.js';
import { newsTree, readBlob } from './github.js';
import { parse, convert } from './convert.js';
import { mark } from '../public/shared/article.js';
import { Oops } from './util.js';
const ONCE = 8;
export async function sync(env, u, site) {
  // 記事管理の表を先に読む。読んでいる間にだれかが公開しても、古い内容へ戻さないため
  const have = new Map((await env.DB.prepare('SELECT * FROM articles WHERE site = ? AND file IS NOT NULL').bind(site).all()).results.map((r) => [r.file.replace(/^[a-z]+:/, ''), r]));
  const t = await newsTree(env), names = Object.keys(t.ja).filter((f) => t.en[f]); if (!names.length) throw new Oops(409, 'サイトの記事を読めませんでした。少し待ってから、もう一度押してください');
  const blob = (f) => `${t.ja[f]}.${t.en[f]}`;
  const todo = names.filter((f) => { const r = have.get(f); return !r || (JSON.parse(r.doc).meta.blob !== blob(f)); }), now = Date.now(), out = { added: 0, changed: 0, gone: 0, left: Math.max(0, todo.length - ONCE) }, q = [];
  for (const [f, ja, en] of await Promise.all(todo.slice(0, ONCE).map(async (f) => [f, await readBlob(env, t.ja[f]), await readBlob(env, t.en[f])]))) {
    const n = convert('news', f, parse(ja), parse(en), site), r = have.get(f), want = await mark(ja, en); n.meta.blob = blob(f);
    if (!r) { const c = { id: n.id, kind: 'news', site, ...cols(n), file: `${site}:${f}`, slug: `${site}:${f}`, want, updated: 0 }; q.push(env.DB.prepare(`INSERT OR IGNORE INTO articles (${Object.keys(c).join(', ')}) VALUES (${Object.keys(c).map(() => '?').join(', ')})`).bind(...Object.values(c))); out.added++; continue; }
    const a = open(r), old = a.live, a2 = a.state === 'live' || a.state === 'off' ? { ...a, ...n, id: a.id, owner: a.owner, state: 'live' } : { ...a, live: n.live }; // 直している途中の文はそのまま残し、公開中の内容だけを合わせる
    a2.rev = a.rev + 1; a2.meta = { ...a.meta, ...n.meta }; q.push(save(env, a2, a.rev, { want, updated: now }));
    if (old) q.push(env.DB.prepare('INSERT INTO versions (article, at, doc) VALUES (?, ?, ?)').bind(a.id, now, JSON.stringify(old)));
    q.push(env.DB.prepare('INSERT INTO log (article, at, email, name, act) VALUES (?, ?, ?, ?, ?)').bind(a.id, now, u.email, u.name, 'サイトの内容を読み直した')); out.changed++;
  }
  // 記事管理の外で消された記事。読み違いで全部を下ろさないよう、半分を超えたら止める
  const gone = [...have].filter(([f, r]) => r.is_live && !t.ja[f]).map(([, r]) => r); if (gone.length > 3 && gone.length * 2 > have.size) throw new Oops(409, 'サイトの記事が半分より多く見つかりません。何も変えていません');
  for (const r of gone.slice(0, 20)) { const a = open(r); a.live = null; a.rev++; delete a.meta.blob; if (a.state === 'live') a.state = 'off'; q.push(save(env, a, r.rev, { want: '', updated: now }), env.DB.prepare('INSERT INTO log (article, at, email, name, act) VALUES (?, ?, ?, ?, ?)').bind(a.id, now, u.email, u.name, 'サイトから消えていたので、取り下げにした')); out.gone++; }
  if (q.length) await env.DB.batch(q); return out;
}

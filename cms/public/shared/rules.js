// 記事の流れの決まり。画面は表示のために、サーバーは最後の判断のために、同じものを使う
// 下書き(draft) → 確認待ち(check) → 承認待ち(approve) → 公開中(live)。取り下げ(off)
// 人は { email, name, role }。役割は writer（窓口チーム）、checker（確認と英訳）、approver（承認）
// 承認する人も自分で書ける。そのときも、確認と英訳を通ってから承認になる
export const KINDS = { news: 'お知らせ', post: 'Eligitelの日常', job: '採用' };
export const STATES = { draft: '下書き', check: '確認待ち', approve: '承認待ち', live: '公開中', off: '取り下げ' };
export const ROLES = { writer: '下書きを書く', checker: '確認と英訳', approver: '承認して公開' };
export const JOB = [['place', '勤務地（市区町村まで）'], ['type', '雇用形態'], ['pay', '給与']];
export const MAX = { title: 200, sub: 200, place: 100, type: 100, pay: 200, body: 30000, photo: 300, note: 1000, photos: 20 };
const TEXT = ['title', 'sub', 'place', 'type', 'pay', 'body'];
const clean = (s) => String(s ?? '').trim();
const fields = (a) => (a.kind === 'job' ? ['title', ...JOB.map((f) => f[0]), 'body'] : ['title', 'body']);
const copy = (x) => JSON.parse(JSON.stringify(x));

export class RuleError extends Error { constructor(m, list = [], status = 422) { super(m); this.list = list; this.status = status; } }
const fail = (m, list, status) => { throw new RuleError(m, list, status); };

/* ---------- 写真の置き場所。本文の1行に［写真1］と書くと、そこに入る。書かなければ本文の下に並ぶ ---------- */
const TOKEN = /^\s*［写真\s*([\d０-９]+)］\s*$/;
export const photoAt = (line) => { const m = TOKEN.exec(line); return m ? Number(m[1].normalize('NFKC')) : 0; };
export const token = (n) => `［写真${n}］`;
// 写真を外したとき、本文の番号を詰める
export const dropToken = (body, n) => body.split('\n').filter((l) => photoAt(l) !== n).map((l) => (photoAt(l) > n ? token(photoAt(l) - 1) : l)).join('\n');

// 英語を見直したときの日本語の目印。日本語があとから変わると食い違うので、英語が古いと分かる
export function stamp(a) {
  const s = JSON.stringify([...fields(a), 'sub'].map((f) => clean(a.ja[f])).concat(a.photos.map((p) => `${p.id} ${clean(p.ja)}`)));
  let h = 0xdeadbeef, g = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h = Math.imul(h ^ c, 2654435761); g = Math.imul(g ^ c, 1597334677); }
  return `${s.length}-${(h >>> 0).toString(36)}${(g >>> 0).toString(36)}`;
}
export const enOk = (a) => !!a.enFor && a.enFor === stamp(a);

export const realDate = (d) => { if (!/^\d{4}-\d\d-\d\d$/.test(d || '')) return false; const t = new Date(d + 'T00:00:00Z'); return !Number.isNaN(+t) && t.toISOString().slice(0, 10) === d; };
const ADDRESS = /[\d０-９]+\s*[-－−‐ー–]\s*[\d０-９]+|丁目|番地|[\d０-９]+\s*(階|[FＦ])/i;
export function missing(a, lang) {
  const L = lang === 'en' ? '英語の' : '', names = { title: a.kind === 'job' ? '職種' : '題名', body: '本文', ...Object.fromEntries(JOB) }, out = [];
  // 日常は、題名と写真だけでもよい。日本語に本文があれば、英語にも要る
  const pics = a.kind === 'post' && a.photos.length > 0 && !clean(a.ja.body);
  for (const f of fields(a)) if (!clean(a[lang][f]) && !(f === 'body' && pics)) out.push([`${lang}-${f}`, L + names[f]]);
  // 今のサイトから移した写真は、説明が無いまま載っていたものもあるので求めない
  a.photos.forEach((p, i) => { if (!p.path && !clean(p[lang])) out.push([`${lang}-photo-${p.id}`, `${i + 1}枚目の写真の${L}説明`]); });
  for (const n of new Set(a[lang].body.split('\n').map(photoAt))) if (n > a.photos.length) out.push([`${lang}-body`, `${L}本文の${token(n)}に合う写真`]);
  if (/\]\((https?:\/\/)?\)/.test(a[lang].body)) out.push([`${lang}-body`, `${L}本文のリンクの行き先`]);
  if (lang === 'ja' && !realDate(a.date)) out.push(['date', '日付']);
  if (a.kind === 'job' && lang === 'ja' && ADDRESS.test(a.ja.place)) out.push(['ja-place', '勤務地は市区町村まで（番地を消す）']);
  return out;
}
export function blockers(a) { // 承認へ進めない理由
  const m = [...missing(a, 'ja'), ...missing(a, 'en')];
  if (!missing(a, 'en').length && !enOk(a)) m.push(['en-ok', '英語の見直し']);
  return m;
}

// 窓口チームの下書きは、チームのだれでも続きを書ける（owner は人ではなく役割）
export function can(u, a, act) {
  const r = u?.role, mine = a.owner === r, s = a.state, writes = r === 'writer' || r === 'approver';
  switch (act) {
    case 'edit': return (s === 'draft' && (mine || r === 'checker')) || (s === 'check' && r === 'checker');
    case 'submit': return s === 'draft' && writes && mine;
    case 'recall': return s === 'check' && writes && mine;
    case 'ask': return r === 'checker' && (s === 'check' || (s === 'draft' && mine));
    case 'back': return (s === 'check' && r === 'checker' && !mine) || (s === 'approve' && r === 'approver');
    case 'publish': return s === 'approve' && r === 'approver';
    case 'revise': return (s === 'live' || s === 'off') && (r === 'checker' || (writes && a.kind !== 'job'));
    case 'remove': return !!a.live && r === 'approver'; // 直している途中でも、出ている記事はすぐ止められる
    case 'restore': return s === 'live' && r === 'approver';
    case 'discard': return s === 'draft' && mine;
    case 'erase': return s === 'off' && !a.live && r === 'approver'; // 取り下げた記事だけを、一覧からも消す
    default: return false;
  }
}
export const kindsFor = (u) => ({ writer: ['news', 'post'], checker: ['news', 'post', 'job'], approver: ['news', 'post'] }[u?.role] || []);
// いま動く番の役割
export const turn = (a) => ({ draft: a.owner, check: 'checker', approve: 'approver' }[a.state] || null);

const CONTENT = ['date', 'ja', 'en', 'photos', 'open'];
const shot = (a, by, at) => copy({ kind: a.kind, ...Object.fromEntries(CONTENT.map((k) => [k, a[k]])), by, at });
const refill = (a, v) => { for (const k of CONTENT) a[k] = copy(v[k]); a.enFor = stamp(a); a.back = null; };

const blank = () => Object.fromEntries(TEXT.map((k) => [k, '']));
export function create(u, kind, id, today) {
  if (!kindsFor(u).includes(kind)) fail('この種類の記事は作れません', [], 403);
  return { id, kind, state: 'draft', rev: 1, owner: u.role, date: today, ja: blank(), en: blank(), photos: [], open: true, enFor: '', back: null, live: null, meta: {} };
}

// change は画面から届くので、知っている項目と長さだけを受け取る
const text = (v, max) => { if (typeof v !== 'string') fail('送られた内容の形が違います', [], 400); if (v.length > max) fail(`長すぎます（${max}文字まで）`, [], 400); return v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f\u2028\u2029]/g, ''); };
export function edit(a0, u, change) {
  if (!can(u, a0, 'edit')) fail('いまは直せません', [], 403);
  const a = copy(a0), en = u.role === 'checker', langs = en ? ['ja', 'en'] : ['ja'];
  if ('date' in change) a.date = text(change.date, 10);
  if ('open' in change) a.open = change.open === true;
  for (const l of langs) if (change[l]) for (const k of TEXT) if (k in change[l]) a[l][k] = k === 'body' ? text(change[l][k], MAX.body) : text(change[l][k], MAX[k]).replace(/\n/g, ' ');
  if ('photos' in change) {
    if (!Array.isArray(change.photos)) fail('送られた内容の形が違います', [], 400);
    const seen = new Set();
    a.photos = change.photos.map((p) => { const o = a0.photos.find((q) => q.id === p?.id); if (!o || seen.has(o.id)) fail('知らない写真です', [], 400); seen.add(o.id); const n = { ...o }; for (const l of langs) if (l in p) n[l] = text(p[l], MAX.photo).replace(/\n/g, ' '); return n; });
  }
  if (en && 'enOk' in change) a.enFor = change.enOk === true ? stamp(a) : '';
  a.rev = a0.rev + 1;
  return a;
}
export function addPhoto(a0, u, id) {
  if (!can(u, a0, 'edit')) fail('いまは直せません', [], 403);
  if (a0.photos.length >= MAX.photos) fail(`写真は${MAX.photos}枚までです`);
  const a = copy(a0); a.photos.push({ id, ja: '', en: '' }); a.rev = a0.rev + 1; return a;
}

// rev は「見ていた内容」の番号。見たあとに変わっていたら進めない
// 戻り値: a 進めたあとの記事（null なら下書きを消す）、did 記録に残す言葉、archive 前の内容としてしまうもの、site サイトの変更（put / drop）
export function act(a0, u, name, { rev, note = '', at, version } = {}) {
  if (!can(u, a0, name)) fail(name === 'publish' ? '公開できるのは、承認する人だけです' : 'いまはこの操作ができません', [], 403);
  if (rev !== a0.rev) fail('見ているあいだに内容が変わりました。もう一度見てください', [], 409);
  const a = copy(a0), who = u.email, why = text(note, MAX.note).trim(); let archive = null, site = null, did = '';
  a.rev = a0.rev + 1;
  switch (name) {
    case 'submit': { const m = missing(a, 'ja'); if (m.length) fail('まだ足りないものがあります', m); a.state = 'check'; a.back = null; did = '確認をお願いした'; break; }
    case 'recall': a.state = 'draft'; did = '下書きに戻した'; break;
    case 'ask': { const m = blockers(a); if (m.length) fail('日本語と英語がそろうと、承認に進めます', m); a.state = 'approve'; a.back = null; did = '承認をお願いした'; break; }
    case 'back': if (!why) fail('理由を書いてください'); a.back = { by: u.name, role: u.role, note: why, at }; a.state = a0.state === 'approve' ? (a.owner === 'checker' ? 'draft' : 'check') : 'draft'; did = '差し戻した'; break;
    case 'publish': { const m = blockers(a); if (m.length) fail('日本語と英語がそろっていません', m); archive = a.live; a.live = shot(a, who, at); a.state = 'live'; a.back = null; site = 'put'; did = '承認して公開した'; break; }
    case 'revise': a.state = 'draft'; a.owner = u.role; a.back = null; did = '直し始めた'; break;
    case 'remove': archive = a.live; a.live = null; if (a.state === 'live') a.state = 'off'; site = 'drop'; did = '取り下げた'; break;
    case 'restore': if (!version) fail('前の内容が見つかりません', [], 404); archive = a.live; a.live = { ...copy(version), by: who, at }; refill(a, version); site = 'put'; did = '前の内容に戻した'; break;
    case 'erase': return { a: null, did: '取り下げた記事を消した' };
    case 'discard': { const v = a.live || version; if (!v) return { a: null, did: '下書きを消した' }; refill(a, v); a.state = a.live ? 'live' : 'off'; did = '直すのをやめた'; break; }
  }
  return { a, did, note: why, archive, site };
}

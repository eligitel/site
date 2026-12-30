// 記事の流れの決まり。画面は表示のために、サーバーは最後の判断のために、同じものを使う
// 下書き(draft) → 確認待ち(check) → 承認待ち(approve) → 公開中(live)。取り下げ(off)
// 人は { email, name, role }。役割は writer（窓口チーム）、checker（確認と英訳）、approver（承認）
// 承認する人も自分で書ける。そのときも、確認と英訳を通ってから承認になる
import { siteOf, siteId, mayUse, SITES, HOME } from './sites.js';
export { SITES, HOME, siteOf, siteId, mayUse, sitesFor, isSite } from './sites.js';
export const KINDS = { news: 'お知らせ', post: 'Eligitelの日常', job: '採用' };
export const STATES = { draft: '下書き', check: '確認待ち', approve: '承認待ち', live: '公開中', off: '取り下げ' };
export const ROLES = { writer: '下書きを書く', checker: '確認と英訳', approver: '承認して公開' };
// 求人の条件。ここから、ページに出る文と、Googleしごと検索向けの求人データの両方を作る（同じものから作るので、食い違わない）
export const JOB = [['place', '勤務地'], ['type', '雇用形態'], ['pay', '給与']];
export const EMPLOY = { FULL_TIME: ['正社員', 'Full Time'], PART_TIME: ['パート・アルバイト', 'Part Time'], TEMPORARY: ['契約社員（期間の定めあり）', 'Fixed-term'], CONTRACTOR: ['業務委託', 'Contractor'], INTERN: ['インターン', 'Internship'] };
export const UNIT = { HOUR: ['時給', 'per hour', 500, 20000], DAY: ['日給', 'per day', 3000, 200000], MONTH: ['月給', 'per month', 50000, 3000000], YEAR: ['年俸', 'per year', 1000000, 50000000] };
export const PREF = '北海道 青森県 岩手県 宮城県 秋田県 山形県 福島県 茨城県 栃木県 群馬県 埼玉県 千葉県 東京都 神奈川県 新潟県 富山県 石川県 福井県 山梨県 長野県 岐阜県 静岡県 愛知県 三重県 滋賀県 京都府 大阪府 兵庫県 奈良県 和歌山県 鳥取県 島根県 岡山県 広島県 山口県 徳島県 香川県 愛媛県 高知県 福岡県 佐賀県 長崎県 熊本県 大分県 宮崎県 鹿児島県 沖縄県'.split(' ');
export const blankJob = () => ({ employ: '', pref: '', city: '', street: '', zip: '', unit: '', min: '', max: '', until: '', mail: 'hr@eligitel.com' });
const yen = (n) => Number(n).toLocaleString('en-US');
// 条件から、ページに出す言葉を作る。前のサイトから移した求人（job がないもの）は、書いてあった言葉のまま
export function jobText(a, l) {
  const j = a.job, x = a[l], E = l === 'en'; if (!j?.employ) return { place: x.place, type: x.type, pay: x.pay };
  const u = UNIT[j.unit], two = j.max && j.max !== j.min, pay = !u || !j.min ? '' : E ? `${yen(j.min)}${two ? `–${yen(j.max)}` : ''} yen ${u[1]}` : `${u[0]}${yen(j.min)}円${two ? `〜${yen(j.max)}円` : ''}`;
  return { place: E ? x.place : `日本、${j.pref}${j.city}`, type: EMPLOY[j.employ]?.[1] || '', pay };
}
export const MAX = { title: 200, sub: 200, place: 100, type: 100, pay: 200, city: 40, street: 80, zip: 12, mail: 100, body: 30000, photo: 300, note: 1000, photos: 20 };
const TEXT = ['title', 'sub', 'place', 'type', 'pay', 'body'];
const clean = (s) => String(s ?? '').trim();
const fields = (a, l) => (a.kind === 'job' ? ['title', ...(l === 'en' ? ['place'] : []), 'body'] : ['title', 'body']);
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
// 公開の予約。画面でもデータでも「2027-01-04T10:00」の形で、いつも日本時間として読む
export const planMs = (s) => { const m = /^(\d{4}-\d\d-\d\d)T([01]\d|2[0-3]):[0-5]\d$/.exec(s || ''); return m && realDate(m[1]) ? Date.parse(`${s}:00+09:00`) : 0; };
export const planText = (t) => { const d = new Date(t + 9 * 36e5), p = (n) => String(n).padStart(2, '0'); return `${d.getUTCFullYear()}年${d.getUTCMonth() + 1}月${d.getUTCDate()}日（${'日月火水木金土'[d.getUTCDay()]}）${d.getUTCHours()}:${p(d.getUTCMinutes())}`; };
export const planBad = (s, now = Date.now()) => { const t = planMs(s); return !t ? '公開する日時を入れてください' : t < now + 6e4 ? 'もう過ぎた時刻か、近すぎる時刻です。いま出すときは「すぐに公開する」を使います' : t > now + 180 * 864e5 ? '予約できるのは、180日先までです' : ''; };
export const planLate = (a, now = Date.now()) => (a.plan && planMs(a.plan) <= now ? [['plan', '公開の予約の時刻が過ぎています。直すか、空にする']] : []);
export const today = (t = Date.now()) => new Date(t + 9 * 36e5).toISOString().slice(0, 10); // 日本の日付
// Googleしごと検索に出すのに足りないもの。1つでもあれば、承認へ進めない
export function lacking(a, now = today()) {
  const j = a.job || {}, out = [], add = (k, t) => out.push([`job-${k}`, t]), u = UNIT[j.unit], n = (v) => /^\d{1,9}$/.test(v || '');
  if (!EMPLOY[j.employ]) add('employ', '雇用形態を選ぶ'); if (!PREF.includes(j.pref)) add('pref', '勤務地の都道府県を選ぶ'); if (!clean(j.city)) add('city', '勤務地の市区町村');
  else if (/\d|[０-９]|丁目|番地/.test(j.city)) add('city', '市区町村の欄は、市区町村だけにする（番地は下の欄へ）');
  if (clean(j.street) && !a.ja.body.normalize('NFKC').includes(j.street.normalize('NFKC'))) add('street', '番地を入れたときは、本文の勤務地にも同じ番地を書く（ページに見えない住所は、Googleに送れません）');
  if (clean(j.zip) && !/^\d{3}-\d{4}$/.test(j.zip)) add('zip', '郵便番号は 972-8317 の形にする');
  if (!u) add('unit', '給与の単位（時給・月給など）を選ぶ'); if (!n(j.min)) add('min', '給与の金額を数字で入れる'); else if (u && (+j.min < u[2] || +j.min > u[3])) add('min', `給与の金額と単位を確かめる（${u[0]}${yen(j.min)}円になっています）`);
  if (j.max) { if (!n(j.max) || +j.max < +j.min) add('max', '給与の上限は、下限より大きい数字にする'); else if (u && +j.max > u[3]) add('max', `給与の上限と単位を確かめる（${u[0]}${yen(j.max)}円になっています）`); }
  if (j.until && !realDate(j.until)) add('until', '応募の締切の日付'); else if (j.until && a.open && j.until < now) add('until', '応募の締切が過ぎています。日付を直すか、募集を止める');
  if (!/^[^\s@,;:<>"?&]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(j.mail || '')) add('mail', '応募先のメールアドレス');
  return out;
}
// 条件に入れたのに、本文に見当たらない金額。止めはしないが、直し忘れに気づけるように知らせる
export function unsaid(a) {
  const b = a.ja.body.normalize('NFKC').replace(/,/g, ''); if (!clean(b)) return [];
  return [a.job?.min, a.job?.max].filter((v) => /^\d{1,9}$/.test(v || '') && !new RegExp(`(^|\\D)(${+v}(?!\\d)${+v % 1e4 ? '' : `|${v / 1e4}万`})`).test(b)).map((v) => `${yen(v)}円`);
}
const ADDRESS = /[\d０-９]+\s*[-－−‐ー–]\s*[\d０-９]+|丁目|番地|[\d０-９]+\s*(階|[FＦ])/i;
export function missing(a, lang) {
  const L = lang === 'en' ? '英語の' : '', names = { title: a.kind === 'job' ? '職種' : '題名', body: '本文', ...Object.fromEntries(JOB) }, out = [];
  // 日常は、題名と写真だけでもよい。日本語に本文があれば、英語にも要る
  const pics = a.kind === 'post' && a.photos.length > 0 && !clean(a.ja.body);
  for (const f of fields(a, lang)) if (!clean(a[lang][f]) && !(f === 'body' && pics)) out.push([`${lang}-${f}`, L + names[f]]);
  // 今のサイトから移した写真は、説明が無いまま載っていたものもあるので求めない
  a.photos.forEach((p, i) => { if (!p.path && !clean(p[lang])) out.push([`${lang}-photo-${p.id}`, `${i + 1}枚目の写真の${L}説明`]); });
  for (const n of new Set(a[lang].body.split('\n').map(photoAt))) if (n > a.photos.length) out.push([`${lang}-body`, `${L}本文の${token(n)}に合う写真`]);
  if (/\]\((https?:\/\/)?\)/.test(a[lang].body)) out.push([`${lang}-body`, `${L}本文のリンクの行き先`]);
  const no = siteOf(a).never; if (no) for (const f of ['title', 'body']) if (a[lang][f].toLowerCase().includes(no)) out.push([`${lang}-${f}`, `${L}${names[f]}の「${no}」を「${no.slice(4)}」に直す（wwwは付けない）`]);
  if (lang === 'ja' && !realDate(a.date)) out.push(['date', '日付']);
  if (lang === 'ja' && siteOf(a).cats && !siteOf(a).cats[a.cat]) out.push(['cat', '分類を選ぶ']);
  if (a.kind === 'job' && lang === 'ja') out.push(...lacking(a)); if (a.kind === 'job' && lang === 'en' && ADDRESS.test(a.en.place)) out.push(['en-place', '英語の勤務地は市区町村まで（番地を消す）']);
  return out;
}
export function blockers(a) { // 承認へ進めない理由
  const m = [...missing(a, 'ja'), ...missing(a, 'en')];
  if (!missing(a, 'en').length && !enOk(a)) m.push(['en-ok', '英語の見直し']);
  return m;
}

// 窓口チームの下書きは、チームのだれでも続きを書ける（owner は人ではなく役割）
export function can(u, a, act) {
  if (!mayUse(u, siteId(a))) return false;
  const r = u?.role, mine = a.owner === r, s = a.state, writes = r === 'writer' || r === 'approver';
  switch (act) {
    case 'edit': return (s === 'draft' && (mine || r === 'checker')) || (s === 'check' && r === 'checker');
    case 'submit': return s === 'draft' && writes && mine;
    case 'recall': return s === 'check' && writes && mine;
    case 'ask': return r === 'checker' && (s === 'check' || (s === 'draft' && mine));
    case 'back': return (s === 'check' && r === 'checker' && !mine) || (s === 'approve' && r === 'approver');
    case 'publish': case 'book': return s === 'approve' && r === 'approver';
    case 'unbook': return s === 'approve' && (r === 'approver' || r === 'checker'); // 止めるだけなら、確認する人にもできる
    case 'revise': return (s === 'live' || s === 'off') && (r === 'checker' || writes);
    case 'remove': return !!a.live && r === 'approver'; // 直している途中でも、出ている記事はすぐ止められる
    case 'restore': return s === 'live' && r === 'approver';
    case 'discard': return s === 'draft' && mine;
    case 'erase': return s === 'off' && !a.live && r === 'approver'; // 取り下げた記事だけを、一覧からも消す
    default: return false;
  }
}
export const kindsFor = (u, site = HOME) => (['writer', 'checker', 'approver'].includes(u?.role) && mayUse(u, site) ? SITES[site].kinds : []);
// いま動く番の役割
export const turn = (a) => ({ draft: a.owner, check: 'checker', approve: 'approver' }[a.state] || null);

const CONTENT = ['date', 'ja', 'en', 'photos', 'open'];
const shot = (a, by, at) => copy({ kind: a.kind, ...Object.fromEntries([...CONTENT, ...(a.job ? ['job'] : []), ...(a.cat === undefined ? [] : ['cat'])].map((k) => [k, a[k]])), by, at });
const refill = (a, v) => { for (const k of CONTENT) a[k] = copy(v[k]); if (v.job) a.job = copy(v.job); else delete a.job; if (v.cat !== undefined) a.cat = v.cat; a.enFor = stamp(a); a.back = null; };

const blank = () => Object.fromEntries(TEXT.map((k) => [k, '']));
export function create(u, kind, id, today, site = HOME) {
  if (!Object.hasOwn(SITES, site) || !kindsFor(u, site).includes(kind)) fail('この種類の記事は作れません', [], 403);
  return { id, kind, state: 'draft', rev: 1, owner: u.role, date: today, ja: blank(), en: blank(), photos: [], open: true, enFor: '', back: null, live: null, meta: {}, ...(kind === 'job' ? { job: blankJob() } : {}), ...(site === HOME ? {} : { site }), ...(SITES[site].cats ? { cat: '' } : {}) };
}

// change は画面から届くので、知っている項目と長さだけを受け取る
const text = (v, max) => { if (typeof v !== 'string') fail('送られた内容の形が違います', [], 400); if (v.length > max) fail(`長すぎます（${max}文字まで）`, [], 400); return v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f\u2028\u2029]/g, ''); };
export function edit(a0, u, change) {
  if (!can(u, a0, 'edit')) fail('いまは直せません', [], 403);
  const a = copy(a0), en = u.role === 'checker', langs = en ? ['ja', 'en'] : ['ja'];
  if ('date' in change) a.date = text(change.date, 10);
  if ('cat' in change && siteOf(a).cats) { const c = text(change.cat, 40); if (c && !siteOf(a).cats[c]) fail('送られた内容の形が違います', [], 400); a.cat = c; }
  if ('open' in change) a.open = change.open === true;
  if ('plan' in change) { const p = text(change.plan, 16); if (p && !planMs(p)) fail('公開の予約の日時の形が違います', [], 400); if (p) a.plan = p; else delete a.plan; }
  if (change.job && a.kind === 'job') { a.job = { ...blankJob(), ...a.job }; for (const k of Object.keys(a.job)) if (k in change.job) { const v = text(change.job[k], MAX[k] || 40).replace(/\n/g, ' ').trim(); a.job[k] = ['min', 'max', 'zip', 'until'].includes(k) ? v.normalize('NFKC').replace(k === 'zip' ? /〒|\s/g : /[,、円\s]/g, '') : v; } }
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

// 求人の掲載日は、はじめて公開した日。止めていた募集を再び始めたときは、その日にする。直しただけでは変えない
const posted = (a, was, at) => { if (a.kind === 'job' && a.open && !(a.meta.posted && was?.open)) a.meta.posted = today(at); };

// rev は「見ていた内容」の番号。見たあとに変わっていたら進めない
// 戻り値: a 進めたあとの記事（null なら下書きを消す）、did 記録に残す言葉、archive 前の内容としてしまうもの、site サイトの変更（put / drop）
export function act(a0, u, name, { rev, note = '', at, version } = {}) {
  if (!can(u, a0, name)) fail(name === 'publish' ? '公開できるのは、承認する人だけです' : 'いまはこの操作ができません', [], 403);
  if (rev !== a0.rev) fail('見ているあいだに内容が変わりました。もう一度見てください', [], 409);
  const a = copy(a0), who = u.email, why = text(note, MAX.note).trim(); let archive = null, site = null, did = '';
  a.rev = a0.rev + 1;
  switch (name) {
    case 'submit': { const m = [...missing(a, 'ja'), ...planLate(a, at)]; if (m.length) fail('まだ足りないものがあります', m); a.state = 'check'; a.back = null; did = '確認をお願いした'; break; }
    case 'recall': a.state = 'draft'; did = '下書きに戻した'; break;
    case 'ask': { const m = [...blockers(a), ...planLate(a, at)]; if (m.length) fail('日本語と英語がそろうと、承認に進めます', m); a.state = 'approve'; a.back = null; did = '承認をお願いした'; break; }
    case 'back': if (!why) fail('理由を書いてください'); a.back = { by: u.name, role: u.role, note: why, at }; a.state = a0.state === 'approve' ? (a.owner === 'checker' ? 'draft' : 'check') : 'draft'; did = '差し戻した'; break;
    case 'publish': { const m = blockers(a); if (m.length) fail('日本語と英語がそろっていません', m); archive = a.live; a.live = shot(a, who, at); posted(a, archive, at); a.state = 'live'; a.back = null; delete a.plan; site = 'put'; did = '承認して公開した'; break; }
    case 'revise': a.state = 'draft'; a.owner = u.role; a.back = null; did = '直し始めた'; break;
    case 'remove': archive = a.live; a.live = null; if (a.state === 'live') a.state = 'off'; site = 'drop'; did = '取り下げた'; break;
    case 'restore': if (!version) fail('前の内容が見つかりません', [], 404); archive = a.live; a.live = { ...copy(version), by: who, at }; refill(a, version); posted(a, archive, at); site = 'put'; did = '前の内容に戻した'; break;
    case 'erase': return { a: null, did: '取り下げた記事を消した' };
    case 'discard': { const v = a.live || version; if (!v) return { a: null, did: '下書きを消した' }; refill(a, v); delete a.plan; a.state = a.live ? 'live' : 'off'; did = '直すのをやめた'; break; }
  }
  return { a, did, note: why, archive, site };
}

// 記事管理の画面。できること・できないことの判断は shared/rules.js と同じものを使い、最後はサーバーが決める
import { KINDS, STATES, MAX, EMPLOY, UNIT, PREF, blankJob, jobText, lacking, unsaid, today, missing, blockers, planMs, planText, planBad, planLate, can, kindsFor, turn, edit, enOk, token, dropToken, SITES, HOME, siteId, siteOf, sitesFor, mayUse } from './shared/rules.js';
import { bodyMd } from './shared/article.js';
import { makeMd, withTables } from './shared/md.js';
import { linksScreen } from './links.js';

const $ = (s, r = document) => r.querySelector(s), main = $('#main'), dlg = $('#dlg');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const p2 = (n) => String(n).padStart(2, '0'), when = (t) => { const d = new Date(t); return `${d.getMonth() + 1}月${d.getDate()}日 ${d.getHours()}:${p2(d.getMinutes())}`; };
const day = (s, en) => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s || ''); if (!m) return en ? 'No date' : '日付なし'; return en ? new Date(+m[1], m[2] - 1, +m[3]).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) : `${+m[1]}年${+m[2]}月${+m[3]}日`; };
const NONE = '（題名はまだありません）';
let me = null, people = [], items = [], cur = null, view = 'home', filter = 'all', lang = 'ja', info = null, unlinked = false;
let here = HOME, word = ''; // here: 選んでいるサイト、word: 題名でさがす言葉
try { here = localStorage.getItem('site') || HOME; } catch { /* なくても動く */ }
let tid; const toast = (t) => { $('#toast').textContent = t; clearTimeout(tid); tid = setTimeout(() => { $('#toast').textContent = ''; }, 6000); };
// 役割ごとの呼び名。確認する人と承認する人は名前で、窓口は「窓口チーム」と呼ぶ
// eligitel のほかのサイトの書く人は、3人までなら名前で呼ぶ
const desk = (s) => { const L = people.filter((p) => p.role === 'writer' && s !== HOME && mayUse(p, s)); return L.length && L.length < 4 ? L.map((p) => p.name).join('と') : SITES[s].desk; };
const call = (r, a = cur?.article) => (r === 'writer' ? desk(siteId(a)) : people.filter((p) => p.role === r).map((p) => p.name).join('と') || { checker: '確認する人', approver: '承認する人' }[r]);

/* ---------- サーバーとのやり取り ---------- */
class Bad extends Error { constructor(status, j) { super(j.error || 'うまくいきませんでした'); Object.assign(this, { status, list: j.list || [], login: j.login, again: j.again }); } }
async function api(method, path, body, raw) {
  let r; try { r = await fetch(`/api/${path}`, { method, headers: { 'X-CMS': '1', ...(body === undefined || raw ? {} : { 'Content-Type': 'application/json' }) }, body: raw ? body : body === undefined ? undefined : JSON.stringify(body), credentials: 'same-origin', cache: 'no-store' }); } catch { throw new Bad(0, { error: 'つながりませんでした。電波を確かめて、もう一度試してください' }); }
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Bad(r.status, j); return j;
}

/* ---------- 自動保存。打つのが止まったら送り、つながらない間は持っておいて送り直す ---------- */
let wait = null, timer = 0, sending = null, stuck = false;
const merge = (a, b) => { const o = { ...a, ...b }; for (const l of ['ja', 'en', 'job']) if (a?.[l] || b[l]) o[l] = { ...a?.[l], ...b[l] }; return o; };
const status = (t, bad) => { const s = $('#state'); if (s) { s.textContent = t; s.classList.toggle('unsaved', !!bad); } };
function change(c) {
  cur.article = { ...edit(cur.article, me, c), rev: cur.article.rev }; wait = merge(wait, c); if (stuck) return;
  status('保存しています'); clearTimeout(timer); timer = setTimeout(() => flush().catch(() => {}), 700);
}
async function flush() {
  clearTimeout(timer); if (sending) await sending.catch(() => {}); if (!wait) return; if (stuck) throw new Bad(409, { error: 'まだ保存できていません。読み直してください' });
  const c = wait, x = cur; wait = null;
  sending = api('PUT', `articles/${x.article.id}`, { rev: x.article.rev, change: c }); let e = null;
  try { x.article.rev = (await sending).rev; status(`保存しました ${when(Date.now())}`); } catch (err) { e = err; }
  sending = null; if (!e) return wait ? flush() : undefined;
  wait = merge(c, wait || {});
  if (e.status === 409 || e.status === 403 || e.status === 404) { stuck = true; const s = $('#state'); if (s) { status('ほかの人が先に変えたため、保存できません。書いた文を残したいときは、写してから読み直してください', 1); s.insertAdjacentHTML('beforeend', ' <button type="button" class="link" id="reload">読み直す</button>'); } }
  else if (e.status === 401) { const s = $('#state'); if (s) { status('ログインの時間が切れました。', 1); s.insertAdjacentHTML('beforeend', '<a class="link" href="/auth/start" target="_blank" rel="noopener">別の画面でログインする</a> と、続きから保存します'); } timer = setTimeout(() => flush().catch(() => {}), 8000); }
  else if (e.status >= 400 && e.status < 500) { wait = null; status(e.message, 1); }
  else { status('まだ保存できていません。つながったら保存します', 1); timer = setTimeout(() => flush().catch(() => {}), 5000); }
  throw e;
}
addEventListener('beforeunload', (e) => { if (wait || sending) e.preventDefault(); });

/* ---------- 部品 ---------- */
const src = (p) => { const s = siteId(cur?.article); return window.PHOTO?.(p, s) || (p.path ? `/api/moved/${s === HOME ? p.path : `${s}/${p.path.split('/').pop()}`}` : `/api/photos/${p.id}`); };
const kindName = (a) => siteOf(a).cats?.[a.cat] || KINDS[a.kind];
function page(v, l) { // サイトと同じ決まりで本文を組む
  const x = { ...v[l], ...(v.kind === 'job' ? jobText(v, l) : {}) }, en = l === 'en', md = (siteId(cur?.article) === HOME ? (f) => f : withTables)(makeMd({ image: (id, alt) => { const p = v.photos.find((q) => q.id === id); return p ? `<figure><img src="${esc(src(p))}" alt="${esc(alt)}">${alt ? `<figcaption>${esc(alt)}</figcaption>` : ''}</figure>` : ''; } }));
  return `<article class="view" lang="${l}" data-site="${siteId(cur?.article)}"><header><h2>${esc(x.title) || (en ? '（英語の題名はまだありません）' : NONE)}</h2>${x.sub ? `<p>${esc(x.sub)}</p>` : ''}<p>${v.kind === 'job' ? [x.place, x.type, x.pay].filter(Boolean).map(esc).join('　') : day(v.date, en)}</p></header><div class="prose">${md(bodyMd(v, l, (p) => p.id), { breaks: true }) || `<p>（${en ? '英語' : '本文'}はまだありません）</p>`}</div></article>`;
}
// 予約ずみ（うまくいかなかったものは除く）。だれの番でもない
const booked = (a) => a.state === 'approve' && a.book && !a.book.error, whose = (a) => (booked(a) ? null : turn(a));
const flow = (a) => { const n = booked(a) ? 3 : { draft: 0, check: 1, approve: 2, live: 4, off: -1 }[a.state]; return `<ol class="flow" aria-label="いまの段階">${['下書き', '確認と英訳', '承認', booked(a) ? '公開の予約' : '公開'].map((t, i) => `<li class="${i < n ? 'done' : i === n ? 'now' : ''}"${i === n ? ' aria-current="step"' : ''}>${t}</li>`).join('')}</ol>`; };
const tabs = () => `<div class="tabs" role="group" aria-label="言葉">${[['ja', '日本語'], ['en', '英語']].map(([k, t]) => `<button type="button" data-lang="${k}" aria-pressed="${lang === k}">${t}</button>`).join('')}</div>`;
const late = (a) => Date.now() - a.want_at > 15 * 60e3;
// サイトを確かめた結果。1分より古い結果では「まだ」と言わない
let asked = { at: 0, sure: false };
const reflect = (a) => (a.seen ? '' : late(a) && Date.now() - asked.at > 60e3 ? 'サイトを確かめています' : late(a) && !asked.sure ? `サイトを確かめられません。${call('checker')}に知らせてください` : a.state === 'live' ? (late(a) ? `サイトにまだ出ていません。${call('checker')}に知らせてください` : '承認済み。サイトに反映しています') : late(a) ? `サイトからまだ消えていません。${call('checker')}に知らせてください` : 'サイトから消しています');
const say = (a) => {
  if (a.back && (a.state === 'draft' || a.state === 'check')) return `<em>${esc(a.back.by)}から戻りました：${esc(a.back.note)}</em>`;
  if (a.state === 'draft') return a.is_live ? '公開中の記事を直しています' : '書きかけ'; if (a.state === 'check') return a.has_en ? '英語もあります' : '英語がまだありません';
  if (a.until && a.until < today()) return '<em>応募の締切が過ぎています。募集を止めるか、締切を直してください</em>';
  if (a.state === 'approve') return a.book?.error ? `<em>予約した公開ができていません：${esc(a.book.error)}</em>` : a.book ? `${planText(a.book.at)}に公開します` : planMs(a.plan) ? `日本語と英語がそろっています。公開の希望は${planText(planMs(a.plan))}` : '日本語と英語がそろっています'; const r = reflect(a); return r ? (/知らせて/.test(r) ? `<em>${r}</em>` : r) : a.state === 'live' ? (a.closed ? '公開中（募集は終了）' : '公開中') : '取り下げました';
};
const row = (a, _, all) => `<li><button type="button" class="row" data-open="${esc(a.id)}"><span><small>${all.many ? `<i class="site" data-site="${siteId(a)}">${siteOf(a).name}</i>` : ''}${esc(kindName(a))}・${day(a.date)}</small><b>${esc(a.title.trim() || NONE)}</b><small>${say(a)}</small></span>${a.state === 'off' ? '<small>公開していません</small>' : flow(a)}</button></li>`;

/* ---------- 一覧 ---------- */
let shown = 30, tab = 'all'; // tab: 選んでいる種類。記事を開いて戻っても、そのまま
function home() {
  const S = sitesFor(me); if (!S.includes(here)) here = S[0] || HOME; const st = SITES[here], own = items.filter((a) => siteId(a) === here), cats = st.cats, T = { ...(cats || KINDS) }, type = (a) => (cats ? a.cat : a.kind); if (tab !== 'all' && !T[tab]) tab = 'all';
  const mine = items.filter((a) => whose(a) === me.role), pool = own.filter((a) => whose(a) !== me.role && (filter === 'all' || a.state === filter)), make = kindsFor(me, here); mine.many = S.length > 1;
  const nz = (s) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, ''), rest = pool.filter((a) => (tab === 'all' || type(a) === tab) && nz(a.title).includes(nz(word)));
  const names = S.length > 1 ? `<div class="sites" role="group" aria-label="サイト">${S.map((s) => { const n = items.filter((a) => siteId(a) === s && whose(a) === me.role).length; return `<button type="button" data-site="${s}" aria-pressed="${here === s}">${SITES[s].name}${n ? `<em aria-label="あなたの番${n}件">${n}</em>` : ''}</button>`; }).join('')}</div>` : '', pull = here !== HOME && me.role !== 'writer';
  const lead = { writer: `書いた記事は、${call('checker')}が確認して英語にし、${call('approver')}が承認すると公開されます。`, checker: `日本語を確認し、英語を書いて、${call('approver')}へ渡します。`, approver: `承認すると公開されます。自分で書いた記事も、${call('checker')}が確認して英語にしてから、承認に戻ってきます。` }[me.role];
  main.innerHTML = `${info ? `<div class="news"><span>${esc(info)}</span></div>` : ''}${unlinked ? '<div class="news"><span>承認した記事をサイトへ送る準備が、まだ終わっていません。</span><a class="btn main" href="/setup/github">GitHubとつなぐ</a></div>' : ''}
<div class="head"><h1>${mine.length ? `あなたの番の記事：${mine.length}件` : 'あなたの番の記事はありません'}</h1>${make.length && !names ? '<button type="button" class="btn main" id="new">新しい記事を書く</button>' : ''}<p>${esc(lead)}</p></div>
${mine.length ? `<ul class="list">${mine.map(row).join('')}</ul>` : ''}
${names ? `<h2 class="h2" id="where">サイトを選ぶ</h2>${names}<div class="head sub"><h2>${st.name}の記事</h2>${make.length ? `<button type="button" class="btn main" id="new">${st.name}の記事を書く</button>` : ''}</div>` : `<h2 class="h2">${S.length > 1 || here === HOME ? 'ほか' : st.name}の記事</h2>`}
${pull && !own.some((a) => a.is_live) ? `<div class="news"><span>いま${st.name}のサイトに出ている記事は、まだここにありません。</span><button type="button" class="btn" id="sync">サイトの記事を取り込む</button></div>` : ''}<div class="kinds" role="group" aria-label="記事の種類">${[['all', 'すべて'], ...Object.entries(T)].map(([k, t]) => `<button type="button" data-kind="${k}" aria-pressed="${tab === k}">${t}<small>${pool.filter((a) => k === 'all' || type(a) === k).length}件</small></button>`).join('')}</div><div class="chips" role="group" aria-label="段階でしぼりこむ">${[['all', 'すべて'], ...Object.entries(STATES)].map(([k, t]) => `<button type="button" data-filter="${k}" aria-pressed="${filter === k}">${t}</button>`).join('')}</div>${own.length > 20 ? `<div class="f find"><label for="word">題名でさがす</label><input id="word" type="search" value="${esc(word)}" autocomplete="off"></div>` : ''}
<ul class="list">${rest.slice(0, shown).map(row).join('') || '<li class="empty">この条件に合う記事はありません。</li>'}</ul>${rest.length > shown ? `<button type="button" class="btn" id="more">続きを見る（あと${rest.length - shown}件）</button>` : ''}${pull && own.some((a) => a.is_live) ? '<p class="resync">記事管理を通さずにサイトを直したときは、<button type="button" class="link" id="sync">サイトの内容を読み直す</button></p>' : ''}`;
}

/* ---------- 書く、英語にする ---------- */
const field = (id, label, value, max, o = {}) => `<div class="f"><label for="${id}">${label}</label>${o.help ? `<small id="${id}-h">${o.help}</small>` : ''}${o.area ? `<div class="bar" role="group" aria-label="本文の飾り">${[['h', '見出し'], ['b', '太字'], ['l', '箇条書き'], ['a', 'リンク']].map(([k, t]) => `<button type="button" data-mark="${k}" data-for="${id}">${t}</button>`).join('')}</div><textarea id="${id}" maxlength="${max}"${o.help ? ` aria-describedby="${id}-h"` : ''} lang="${o.lang}">${esc(value)}</textarea>` : `<input id="${id}" type="${o.type || 'text'}" value="${esc(value)}" maxlength="${max}"${o.help ? ` aria-describedby="${id}-h"` : ''}${o.lang ? ` lang="${o.lang}"` : ''}${o.mode ? ` inputmode="${o.mode}"` : ''} autocomplete="off">`}</div>`;
const pick = (id, label, value, list, help = '') => `<div class="f"><label for="${id}">${label}</label>${help ? `<small id="${id}-h">${help}</small>` : ''}<select id="${id}"${help ? ` aria-describedby="${id}-h"` : ''}><option value="">選んでください</option>${list.map(([k, t]) => `<option value="${esc(k)}"${k === value ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></div>`;
// 求人の条件。選ぶだけ、数字を入れるだけで、ページの表示とGoogleしごと検索向けのデータができる
const differ = (a) => { const L = unsaid(a); return L.length ? `本文に${L.join('と')}が見当たりません。本文の給与も、同じ金額か確かめてください。` : ''; };
const ready = (a) => { const n = lacking(a).length; return a.open === false ? 'Googleしごと検索：募集を止めているので、出しません' : n ? `Googleしごと検索：あと${n}つで、出す準備ができます` : 'Googleしごと検索：出す準備ができました'; };
const terms = (a) => { const j = { ...blankJob(), ...a.job }; return `<fieldset class="terms"><legend>求人の条件</legend><p>ハローワークなどの求人票と同じ内容を入れます。ページの表示と、Googleしごと検索に出すデータは、ここから自動で作ります。</p>
${pick('job-employ', '雇用形態', j.employ, Object.entries(EMPLOY).map(([k, t]) => [k, t[0]]))}
<div class="pair">${pick('job-pref', '勤務地の都道府県', j.pref, PREF.map((p) => [p, p]))}${field('job-city', '市区町村', j.city, MAX.city, { help: '例：いわき市' })}</div>
<div class="pair">${field('job-street', '番地（なくてもよい）', j.street, MAX.street, { help: '番地まで載せる求人だけ。本文にも同じ番地を書きます。' })}${field('job-zip', '郵便番号（なくてもよい）', j.zip, MAX.zip, { help: '例：972-8317' })}</div>
<div class="trio">${pick('job-unit', '給与の単位', j.unit, Object.entries(UNIT).map(([k, t]) => [k, t[0]]))}${field('job-min', '金額（円）', j.min, 12, { mode: 'numeric' })}${field('job-max', '上限（あれば）', j.max, 12, { mode: 'numeric' })}</div>
<small>決まった額なら、上限は空のままにします。試用期間中の額や手当は、本文に書きます。</small>
${field('job-until', '応募の締切（なくてもよい）', j.until, 10, { type: 'date', help: '締切を過ぎると、Googleしごと検索に出なくなります。ページは残るので、募集が終わったら下のチェックを外して公開します。' })}
${field('job-mail', '応募先のメールアドレス', j.mail, MAX.mail, { type: 'email' })}
<p class="gj" id="gj" role="status">${ready(a)}</p><p id="un" role="status">${differ(a)}</p><small>掲載日は、はじめて公開した日が自動で入ります。${a.meta?.posted ? `この求人は${day(a.meta.posted)}です。` : ''}</small></fieldset>`; };
function photosOf(a, l) {
  return `<ul class="ph">${a.photos.map((p, i) => `<li><img src="${esc(src(p))}" alt="${i + 1}枚目"><div>${field(`${l}-photo-${p.id}`, `${i + 1}枚目の説明${p.path ? '（なくてもよい）' : ''}`, p[l], MAX.photo, { lang: l })}<div class="acts"><button type="button" class="link" data-put="${i + 1}" data-for="${l}-body">本文の中に置く</button>${l === 'ja' ? `<button type="button" class="link" data-unphoto="${i}">この写真を外す</button>` : ''}</div></div></li>`).join('')}</ul>`;
}
const auto = (a) => { const t = jobText(a, 'en'); return `雇用形態と給与は、日本語の条件から自動で入ります：${[t.type, t.pay].filter(Boolean).join('、') || 'まだありません'}`; };
function editor() {
  const a = cur.article, en = me.role === 'checker', job = a.kind === 'job';
  const col = (l) => `<div class="col"><h2>${en ? (l === 'ja' ? '日本語' : '英語') : siteId(a) === HOME ? KINDS[a.kind] : `${siteOf(a).name}のお知らせ`}</h2>
${l === 'ja' && siteOf(a).cats ? pick('cat', '分類', a.cat, Object.entries(siteOf(a).cats)) : ''}${field(`${l}-title`, job ? '職種' : '題名', a[l].title, MAX.title, { lang: l })}${a.kind === 'news' && siteId(a) === HOME ? field(`${l}-sub`, '副題（なくてもよい）', a[l].sub, MAX.sub, { lang: l }) : ''}
${l === 'ja' ? field('date', '日付', a.date, 10, { type: 'date', help: 'サイトに出る日付です。先の日付にしても、自動では公開されません。' }) + field('plan', '公開の予約（なくてもよい）', a.plan || '', 16, { type: 'datetime-local', help: `日本時間で入れます。${call('approver')}がこの日時で承認すると、その時刻に自動で公開されます。空のままなら、承認したときに公開されます。` }) : ''}
${job && l === 'ja' ? terms(a) : ''}${job && l === 'en' ? `${field('en-place', '勤務地（英語、市区町村まで）', a.en.place, MAX.place, { lang: 'en', help: '例：Iwaki, Fukushima' })}<p class="auto" id="auto">${esc(auto(a))}</p>` : ''}
${field(`${l}-body`, '本文', a[l].body, MAX.body, { area: 1, lang: l, help: l === 'ja' ? `1行あけると、段落が分かれます。${a.kind === 'post' ? '写真だけの記事なら、空のままでかまいません。' : ''}` : '' })}
${l === 'ja' && job ? `<label class="check"><input type="checkbox" id="open"${a.open ? ' checked' : ''}><span>募集中<small>チェックを外して公開すると、求人の一覧と、Googleに渡すデータから同時に外れ、ページには「募集は終了しました」と出ます。</small></span></label>` : ''}
<div class="f"><span class="lab">写真</span>${l === 'ja' ? `<small>${MAX.photos}枚まで入れられます。何もしなければ、本文の下に並びます。撮影場所の情報は自動で消えます。</small>` : a.photos.length ? '' : '<small>写真はありません。</small>'}
${photosOf(a, l)}${l === 'ja' ? '<div><button type="button" class="btn" id="add">写真を選ぶ</button><input type="file" id="file" accept="image/*" multiple hidden></div>' : ''}</div>
${l === 'en' ? `<label class="check"><input type="checkbox" id="en-ok"${enOk(a) ? ' checked' : ''}><span>英語が、いまの日本語と合っていることを確かめた</span></label>` : ''}</div>`;
  main.innerHTML = `<button type="button" class="link back" data-home>一覧へ戻る</button><h1 id="h">${esc(a.ja.title.trim() || NONE)}</h1><div class="big">${flow(a)}</div>
${a.back ? `<div class="alert"><b>${esc(a.back.by)}から：</b><p>${esc(a.back.note)}</p></div>` : ''}${a.live ? '<p class="news">いまサイトに出ている内容は、承認されるまで変わりません。</p>' : ''}
<div class="two${en ? ' on' : ''}">${col('ja')}${en ? col('en') : ''}</div><div id="need"></div>
<div class="foot edit"><span class="state" id="state" role="status">入力は自動で保存されます</span>
${can(me, a, 'discard') ? `<button type="button" class="link" data-do="discard">${a.meta.file ? '直すのをやめる' : 'この下書きを消す'}</button>` : ''}
<button type="button" class="btn" id="see">見た目を確かめる</button>
${can(me, a, 'back') ? `<button type="button" class="btn bad" data-do="back">${esc(call(a.owner))}へ戻す</button>` : ''}
${can(me, a, 'submit') ? `<button type="button" class="btn main" data-do="submit">${esc(call('checker'))}に確認をお願いする</button>` : ''}${can(me, a, 'ask') ? `<button type="button" class="btn main" data-do="ask">${esc(call('approver'))}に承認をお願いする</button>` : ''}</div>`;
}
const keep = (f) => { const y = scrollY; f(); scrollTo(0, y); };
main.addEventListener('input', (e) => {
  const id = e.target.id; if (id === 'word' && view === 'home') { if (e.isComposing) return; word = e.target.value; shown = 30; const n = e.target.selectionStart; keep(home); const t = $('#word'); t.focus({ preventScroll: true }); t.setSelectionRange(n, n); return; } if (view !== 'edit' || !cur || id === 'file') return; const a = cur.article;
  try {
    if (id === 'date') change({ date: e.target.value }); else if (id === 'plan') change({ plan: e.target.value.slice(0, 16) }); else if (id === 'cat') change({ cat: e.target.value }); else if (id === 'open') change({ open: e.target.checked }); else if (id === 'en-ok') change({ enOk: e.target.checked }); else if (id.startsWith('job-')) change({ job: { [id.slice(4)]: e.target.value } });
    else { const m = /^(ja|en)-(photo-)?(.+)$/.exec(id); if (!m) return; change(m[2] ? { photos: a.photos.map((p) => ({ id: p.id, ja: p.ja, en: p.en, ...(p.id === m[3] ? { [m[1]]: e.target.value } : {}) })) } : { [m[1]]: { [m[3]]: e.target.value } }); }
  } catch (x) { return toast(x.message); }
  if ($('#gj')) { $('#gj').textContent = ready(cur.article); $('#un').textContent = differ(cur.article); } if ($('#auto')) $('#auto').textContent = auto(cur.article);
  if ($('#en-ok') && id !== 'en-ok') $('#en-ok').checked = enOk(cur.article);
  $('#need')?.replaceChildren(); document.querySelectorAll('.bad-f').forEach((x) => x.classList.remove('bad-f')); if (id === 'ja-title') $('#h').textContent = cur.article.ja.title.trim() || NONE;
});
// 長い辺を1600pxまで縮めて描き直し、撮影場所などが入る部分を取りのぞく
export function strip(b) {
  const out = [b.subarray(0, 2)]; let i = 2;
  while (i + 4 <= b.length && b[i] === 0xff) { const t = b[i + 1]; if (t === 0xda) { out.push(b.subarray(i)); break; } const n = 2 + b[i + 2] * 256 + b[i + 3]; if (![0xe1, 0xed, 0xfe].includes(t)) out.push(b.subarray(i, i + n)); i += n; }
  const o = new Uint8Array(out.reduce((n, x) => n + x.length, 0)); let k = 0; for (const x of out) { o.set(x, k); k += x.length; } return o;
}
const b64 = (u) => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
async function shrink(f) {
  const u = URL.createObjectURL(f); try {
    const i = new Image(); i.src = u; await i.decode();
    for (const [side, q] of [[1600, 0.82], [1600, 0.7], [1200, 0.7], [1000, 0.6]]) {
      const k = Math.min(1, side / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(i.naturalWidth * k); c.height = Math.round(i.naturalHeight * k);
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(i, 0, 0, c.width, c.height);
      const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', q)), s = b64(strip(new Uint8Array(await b.arrayBuffer()))); if (s.length < 1.2e6) return s;
    }
    throw new Error('大きすぎる');
  } finally { URL.revokeObjectURL(u); }
}
main.addEventListener('change', async (e) => {
  if (e.target.id !== 'file') return; const x = cur, list = [...e.target.files]; let bad = 0, why = ''; const b = $('#add'); b.disabled = true;
  try { await flush(); } catch (er) { b.disabled = false; return toast(er.message); }
  for (const [n, f] of list.entries()) {
    b.textContent = `写真を入れています（${n + 1}/${list.length}）`; let s; try { s = await shrink(f); } catch { bad++; continue; }
    try { await flush(); const r = await api('POST', `articles/${x.article.id}/photos`, s, 1); x.article = { ...x.article, rev: r.rev, photos: [...x.article.photos, r.photo] }; } catch (er) { why = er.message; break; }
  }
  if (cur === x && view === 'edit') keep(editor); if (why) toast(why); else if (bad) toast(`${bad}枚は開けませんでした。JPEGかPNGの写真を選んでください`);
});
const typed = (t) => t.dispatchEvent(new Event('input', { bubbles: true }));
function put(t, text) { // 写真の置き場所を、カーソルのある行の下に入れる
  const v = t.value, at = t.dataset.used ? v.indexOf('\n', t.selectionEnd) : -1, i = at < 0 ? v.length : at, s = `${i && v[i - 1] !== '\n' ? '\n' : ''}\n${text}\n`; t.setRangeText(i ? s : `${text}\n`, i, i, 'end'); typed(t); t.focus(); toast(`本文に${text}を入れました。行ごと動かすと、写真の場所が変わります`);
}
main.addEventListener('focusin', (e) => { if (e.target.tagName === 'TEXTAREA') e.target.dataset.used = '1'; });
function mark(kind, t) {
  const [s, z] = [t.selectionStart, t.selectionEnd], v = t.value, sel = v.slice(s, z), line = v.lastIndexOf('\n', s - 1) + 1;
  const [from, to, text, a, b] = kind === 'h' ? [line, line, `${line && v[line - 2] !== '\n' ? '\n' : ''}## `, 0, 0] : kind === 'l' ? [line, z, v.slice(line, z).split('\n').map((x) => (x.startsWith('- ') ? x : `- ${x}`)).join('\n'), 0, 0] : kind === 'b' ? [s, z, `**${sel || '太字にする言葉'}**`, 2, -2] : [s, z, `[${sel || 'リンクの言葉'}](https://)`, sel ? sel.length + 3 : 1, -1];
  t.focus(); t.setRangeText(text, from, to, 'end'); if (a || b) t.setSelectionRange(from + a, from + text.length + b); typed(t);
}

/* ---------- 読む、承認する ---------- */
function diff(a) {
  if (!a.live || a.state === 'live') return ''; const out = [];
  for (const l of ['ja', 'en']) { const n = l === 'ja' ? '日本語' : '英語', L = (v) => [v[l].title, v[l].sub, ...(v.kind === 'job' ? [Object.values(jobText(v, l)).filter(Boolean).join('　')] : []), ...v[l].body.split('\n'), ...v.photos.map((p, i) => `写真${i + 1}：${p[l] || '説明なし'}`)].filter((x) => x?.trim()), o = L(a.live), w = L(a); o.filter((x) => !w.includes(x)).forEach((x) => out.push(`<li class="d"><b>${n} 前</b>${esc(x)}</li>`)); w.filter((x) => !o.includes(x)).forEach((x) => out.push(`<li class="a"><b>${n} 後</b>${esc(x)}</li>`)); }
  const pics = (v) => v.photos.map((p) => p.id).join(); if (pics(a.live) !== pics(a)) out.push('<li class="a"><b>写真</b>枚数か並びが変わりました</li>');
  if (a.job) { const T = (v) => { const j = { ...blankJob(), ...v.job }; return [['住所', [j.zip, j.pref, j.city, j.street].filter(Boolean).join(' ')], ['締切', j.until ? day(j.until) : 'なし'], ['応募先', j.mail]]; }, w = T(a); T(a.live).forEach(([k, o], i) => { if (o !== w[i][1]) out.push(`<li class="a"><b>${k}</b>${esc(o || 'なし')} から ${esc(w[i][1] || 'なし')} へ</li>`); }); }
  if (a.live.cat !== a.cat) out.push(`<li class="a"><b>分類</b>${esc(kindName({ ...a, cat: a.live.cat }))} から ${esc(kindName(a))} へ</li>`);
  if (a.live.date !== a.date) out.push(`<li class="a"><b>日付</b>${day(a.live.date)} から ${day(a.date)} へ</li>`); if (a.live.open !== a.open) out.push(`<li class="a"><b>募集</b>${a.open ? '募集を始める' : '募集を止める（一覧とGoogleしごと検索から外す）'}</li>`);
  return `<h2>公開中の内容から変わったところ</h2><ul class="diff">${out.join('') || '<li>文章の変わりはありません。</li>'}</ul>`;
}
function reader() {
  const a = { ...cur.article, book: cur.book }, go = can(me, a, 'publish'), on = booked(a), plan = go && !on && !planBad(a.plan) ? a.plan : '', t = whose(a), v = a.state === 'live' && a.live ? a.live : a, r = reflect({ ...a, seen: cur.seen, want_at: cur.want_at });
  main.innerHTML = `<button type="button" class="link back" data-home>一覧へ戻る</button><h1>${go && !on ? 'この内容で公開してよいですか？' : esc(a.ja.title.trim() || NONE)}</h1><div class="big">${a.state === 'off' ? '取り下げた記事です。' : flow(a)}</div>
${r ? `<p class="news">${r}。</p>` : ''}${on ? `<p class="news">承認ずみです。${planText(a.book.at)}に、自動で公開します。サイトに出るまで、そこから数分かかります。</p>` : a.state === 'approve' && a.book ? `<div class="alert"><b>${planText(a.book.at)}に予約した公開ができていません。</b><p>${esc(a.book.error)}。サイトには出ていません。</p></div>` : plan ? `<p class="news">公開の希望：${planText(planMs(plan))}</p>` : ''}${t && t !== me.role ? `<p class="news">いまは${esc(call(t))}の番です。${STATES[a.state]}の段階です。</p>` : ''}${diff(a)}${tabs()}${a.live && cur.seen && a.meta.slug ? `<p class="out"><a class="link" href="${esc(`${siteOf(a).url}/${lang === 'en' ? 'en/' : ''}${siteOf(a).page(a.kind, a.meta.slug)}`)}" target="_blank" rel="noopener">サイトで見る</a></p>` : ''}${page(v, lang)}
<h2>これまでの動き</h2><ul class="log">${cur.log.map((l) => `<li><time>${when(l.at)}</time><span>${esc(l.name)}が${esc(l.act)}</span>${l.note ? `<p>${esc(l.note)}</p>` : ''}</li>`).join('') || '<li><span>前のサイトから移した記事です。</span></li>'}</ul>
${can(me, a, 'restore') && cur.versions.length ? `<h2>前の内容</h2><ul class="log">${cur.versions.map((p) => `<li><time>${when(p.at)}まで</time><span>${esc(p.title)}</span><button type="button" class="link" data-do="restore" data-v="${p.id}" data-t="${esc(p.title)}">この内容に戻す</button></li>`).join('')}</ul>` : ''}
${['back', 'publish', 'revise', 'remove', 'recall', 'erase'].some((k) => can(me, a, k)) || (a.book && can(me, a, 'unbook')) ? `<div class="foot"><span class="state"></span>${can(me, a, 'recall') ? '<button type="button" class="btn" data-do="recall">下書きに戻して直す</button>' : ''}${can(me, a, 'back') ? '<button type="button" class="btn bad" data-do="back">理由を書いて差し戻す</button>' : ''}${can(me, a, 'remove') ? `<button type="button" class="${a.state === 'live' ? 'btn bad' : 'link'}" data-do="remove">いまの公開をやめる</button>` : ''}${can(me, a, 'erase') ? '<button type="button" class="btn bad" data-do="erase">この記事を消す</button>' : ''}${can(me, a, 'revise') ? '<button type="button" class="btn" data-do="revise">内容を直す</button>' : ''}${a.book && can(me, a, 'unbook') ? '<button type="button" class="btn bad" data-do="unbook">予約を取り消す</button>' : ''}${go ? `<button type="button" class="btn" data-do="book">${on ? '予約の日時を変える' : plan ? '別の日時にする' : '日時を決めて公開する'}</button><button type="button" class="btn${on || plan ? '' : ' main'}" data-do="publish">${on || plan ? 'すぐに公開する' : '承認して公開する'}</button>${plan ? `<button type="button" class="btn main" data-do="book" data-at="${plan}">承認して、${planText(planMs(plan)).replace(/^\d+年/, '')}に公開する</button>` : ''}` : ''}</div>` : ''}`;
}

/* ---------- 段階を進める ---------- */
const ask = (h, body, ok, bad) => new Promise((res) => {
  dlg.className = ''; dlg.innerHTML = `<form method="dialog"><h2 id="dlg-t">${h}</h2>${body}<p class="err" id="dlg-e" role="alert"></p><div class="acts"><button type="submit" class="btn ${bad ? 'bad' : 'main'}" value="ok">${ok}</button><button type="button" class="btn" id="dlg-no">やめる</button></div></form>`;
  let r = null; $('form', dlg).onsubmit = (e) => { const n = $('textarea', dlg); if (n && !n.value.trim()) { e.preventDefault(); $('#dlg-e').textContent = '理由を書いてください'; n.focus(); return; } const t = $('#when', dlg), no = t && planBad(t.value.slice(0, 16)); if (no) { e.preventDefault(); $('#dlg-e').textContent = no; t.focus(); return; } r = { at: t?.value.slice(0, 16), note: n?.value || '', kind: $('[name=k]:checked', dlg)?.value, sites: ticked(dlg) }; };
  $('#dlg-no').onclick = () => dlg.close(); dlg.onclose = () => res(r); dlg.showModal();
});
function need(list, name) {
  list.forEach(([id]) => document.getElementById(id)?.closest('.f')?.classList.add('bad-f')); const n = $('#need'); if (!n) return toast(list.map((x) => x[1]).join('、'));
  n.innerHTML = `<div class="need"><b>${name === 'ask' ? '日本語と英語がそろうと、承認に進めます。' : '確認をお願いする前に、'}あと${list.length}つです。</b><ul>${list.map(([id, t]) => `<li><button type="button" class="link" data-jump="${esc(id)}">${esc(t)}</button></li>`).join('')}</ul></div>`; n.scrollIntoView({ block: 'center' }); $('button', n).focus({ preventScroll: true });
}
let busy = false;
const slot = (t) => new Date(t + 9 * 36e5).toISOString().slice(0, 16); // 日本時間の「2027-01-04T10:00」
async function step(name, d) {
  if (busy) return; const x = cur, a = x.article, to = { submit: 'checker', ask: 'approver' }[name]; let note = '', at = d.at || '';
  const lack = name === 'submit' ? [...missing(a, 'ja'), ...planLate(a)] : name === 'ask' ? [...blockers(a), ...planLate(a)] : []; if (lack.length) return need(lack, name);
  const Q = { book: at ? ['この日時で公開しますか？', `<p>${planText(planMs(at))}に、日本語と英語の両方が、自動でサイトに出ます。それまでは、予約を取り消すことも、日時を変えることもできます。</p>`, '承認して予約する'] : ['いつ公開しますか？', `<p>決めた時刻に、日本語と英語の両方が、自動でサイトに出ます。それまでは、予約を取り消すことも、日時を変えることもできます。</p><div class="f"><label for="when">公開する日時（日本時間）</label><input id="when" type="datetime-local" value="${x.book?.at ? slot(x.book.at) : planBad(a.plan) ? '' : a.plan}"></div>`, x.book && !x.book.error ? 'この日時に変える' : '承認して予約する'], unbook: ['予約を取り消しますか？', '<p>自動では公開されなくなり、記事は承認待ちに戻ります。</p>', '予約を取り消す', 1], publish: ['公開しますか？', '<p>日本語と英語の両方が、サイトに出ます。あとから直すことも、公開をやめることもできます。</p>', '公開する'], remove: ['公開をやめますか？', '<p>日本語と英語の両方が、サイトから消えます。内容はここに残り、もう一度公開できます。</p>', '公開をやめる', 1], discard: a.meta.file ? ['直すのをやめますか？', '<p>直した内容は消え、直す前の内容に戻ります。</p>', '直すのをやめる', 1] : ['この下書きを消しますか？', '<p>消すと、元に戻せません。</p>', '下書きを消す', 1], erase: ['この記事を消しますか？', `<p>「${esc(a.ja.title.trim() || NONE)}」の日本語、英語、写真を、記事管理から消します。消すと、元に戻せません。</p>`, '記事を消す', 1], restore: ['この内容に戻しますか？', `<p>「${esc(d.t)}」が、すぐにサイトに出ます。いまの内容も残ります。</p>`, 'この内容に戻す'], back: [me.role === 'approver' ? '差し戻す理由' : `${esc(call(a.owner))}へ戻す理由`, `<label for="why">どこを直してほしいかを書いてください。</label><textarea id="why" class="s" maxlength="${MAX.note}"></textarea>`, '戻す', 1] }[name];
  if (Q) { const r = await ask(...Q); if (!r) return; note = r.note; at = at || r.at; }
  busy = true; document.querySelectorAll('.foot button').forEach((b) => { b.disabled = true; }); const T = a.ja.title.trim() || '下書き';
  try {
    if (name === 'discard' && !stuck) { clearTimeout(timer); if (sending) await sending.catch(() => {}); wait = null; } else await flush();
    if (name === 'publish' || name === 'restore' || name === 'book') { const p = a.photos.filter((q) => !q.path); for (const [i, q] of p.entries()) { toast(`写真を送っています（${i + 1}/${p.length}）`); await api('POST', `photos/${q.id}/push`); } toast(name === 'book' ? '予約しています' : 'サイトへ送っています'); }
    const own = name === 'book' || name === 'unbook', r = own ? await api('POST', `articles/${a.id}/${name}`, { rev: x.article.rev, at }) : await api('POST', `articles/${a.id}/step`, { name, rev: x.article.rev, note, version: d.v ? +d.v : undefined }); $('#toast').textContent = '';
    if (name === 'revise' || name === 'recall') return await go(a.id);
    const next = to || (name === 'back' ? turn({ ...a, state: r.state }) : null), told = next ? (r.mail ? 'メールで知らせました。' : 'メールで知らせられませんでした。直接伝えてください。') : '';
    info = { submit: `「${T}」の確認を${call('checker')}にお願いしました。${told}`, ask: `「${T}」の承認を${call('approver')}にお願いしました。${told}`, back: `「${T}」を${call(next)}へ戻しました。${told}`, publish: `「${T}」を承認しました。数分でサイトに出ます。`, book: `「${T}」を承認しました。${r.at ? planText(r.at) : ''}に、自動で公開します。`, unbook: `「${T}」の公開の予約を取り消しました。記事は承認待ちです。`, remove: `「${T}」の公開をやめました。数分でサイトから消えます。`, restore: `「${T}」を前の内容に戻しました。数分でサイトに出ます。`, erase: `「${T}」を消しました。`, discard: r.gone ? '下書きを消しました。' : '直す前の内容に戻しました。' }[name];
    await list(true);
  } catch (e) { if (e.login) return login(); if (e.list?.length) need(e.list, name); toast(e.message); if (e.status === 409 && view === 'read') await go(a.id, true); } finally { busy = false; document.querySelectorAll('.foot button').forEach((b) => { b.disabled = false; }); }
}

/* ---------- ログイン ---------- */
const TOP = { 'login-again': 'ログインがうまくいきませんでした。もう一度押してください。', 'login-unknown': 'このGoogleアカウントは登録されていません。別のアカウントを選ぶか、登録を頼んでください。', 'login-wait': 'コードを何度も送ったので、1時間ほど待ってからやり直してください。', 'login-mail': `コードのメールを送れませんでした。少し待ってから、もう一度押してください。続くときは、そうたに知らせてください。`, 'mail-ok': 'メールを送れるようになりました。', 'mail-no': 'メールをつなげませんでした。決めたアカウントで、送信を許すを選んでください。' };
let after = '';
function login(why = '') { view = 'login'; me = null; $('#me').innerHTML = ''; main.innerHTML = `<div class="login"><h1>記事の管理にログイン</h1><p>登録した人だけが入れます。まずGoogleで本人を確かめ、次にメールで届く6桁のコードを入れます。</p>${why ? `<p class="err" role="alert">${esc(why)}</p>` : ''}<a class="btn main" href="/auth/start">Googleでログイン</a></div>`; }
function codeForm() { view = 'code'; main.innerHTML = `<form class="login" id="cf"><h1>メールのコードを入れてください</h1><p>ログインしたGoogleアカウントのメールに、6桁のコードを送りました。10分たつと使えなくなります。</p><div class="f"><label for="code">6桁のコード</label><input id="code" inputmode="numeric" autocomplete="one-time-code" maxlength="12"></div><p class="err" id="ce" role="alert"></p><button class="btn main">入る</button><button type="button" class="link" id="again">コードを送り直す</button></form>`; $('#code').focus(); }
main.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (e.target.id === 'cf') { const b = $('.btn', e.target); b.disabled = true; try { await api('POST', 'code', { code: $('#code').value }); await boot(); } catch (x) { if (x.again) return login(x.message); $('#ce').textContent = x.message; $('#code').value = ''; $('#code').focus(); } finally { b.disabled = false; } }
  if (e.target.id === 'pf') { const f = new FormData(e.target); try { users((await api('POST', 'users', { email: f.get('email'), name: f.get('name'), role: f.get('role'), sites: ticked(e.target) })).users); toast('登録しました'); } catch (x) { $('#pe').textContent = x.message; } }
  if (e.target.id === 'pb') { // 先に全部の行を確かめてから、1人ずつ足す
    const L = $('#pl').value.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => /^(.*\S)[\s,、]+([^\s,、@]+@[^\s,、@]+)$/.exec(l.normalize('NFKC'))), no = L.findIndex((m) => !m); if (!L.length || no >= 0) { $('#pbe').textContent = L.length ? `${no + 1}人目の行を、名前、空白、アドレスの順にしてください` : '1行に1人ずつ入れてください'; return; }
    const b = $('.btn', e.target); b.disabled = true; let r, n = 0; try { for (const [, name, email] of L) { r = await api('POST', 'users', { email, name, role: 'writer', keep: true, sites: ticked(e.target) }); n++; } users(r.users); toast(`${n}人を登録しました`); } catch (x) { b.disabled = false; $('#pbe').textContent = `${n + 1}人目で止まりました。${x.message}`; }
  }
});

/* ---------- 使う人（承認する人だけ） ---------- */
const boxes = (id, on) => `<fieldset class="boxes" id="${id}"><legend>書けるサイト</legend>${Object.entries(SITES).map(([s, x]) => `<label><input type="checkbox" name="sites" value="${s}"${on.includes(s) ? ' checked' : ''}>${x.name}</label>`).join('')}</fieldset>`, ticked = (r) => [...r.querySelectorAll('[name=sites]:checked')].map((x) => x.value);
function users(L) {
  view = 'users'; const n = { writer: '書く人', checker: '確認と英訳', approver: '承認' };
  main.innerHTML = `<button type="button" class="link back" data-home>一覧へ戻る</button><h1>使う人</h1><p class="mt h2">ここにあるアドレスの人だけが、ログインできます。</p><ul class="people">${L.map((u) => `<li><span>${esc(u.name)}<small>${esc(u.email)}・${n[u.role]}${u.active ? '' : '・止めています'}<br>${u.role === 'writer' ? `書けるサイト：${sitesFor(u).map((s) => SITES[s].name).join('、')}` : 'すべてのサイト'}</small></span>${u.role === 'writer' && u.active ? `<button type="button" class="link" data-allow="${esc(JSON.stringify({ email: u.email, name: u.name, sites: sitesFor(u) }))}">サイトを選ぶ</button>` : ''}${u.role === 'approver' ? '' : `<button type="button" class="link" data-user="${esc(JSON.stringify({ email: u.email, name: u.name, role: u.role, active: !u.active }))}">${u.active ? '使えなくする' : 'また使えるようにする'}</button>${u.active ? '' : `<button type="button" class="link" data-gone="${esc(JSON.stringify({ email: u.email, name: u.name, role: u.role }))}">この人を消す</button>`}`}</li>`).join('')}</ul>
<form class="addp" id="pb"><h2>書く人をまとめて足す、登録した人の名前を直す</h2><div class="f"><label for="pl">名前とGoogleアカウントのアドレス</label><small id="pl-h">1行に1人ずつ、名前、空白、アドレスの順に入れます。もう登録してある人は、名前だけが変わります。本人にメールは届きません。</small><textarea id="pl" class="s" aria-describedby="pl-h"></textarea></div>${boxes('pbs', [HOME])}<p class="err" id="pbe" role="alert"></p><div><button class="btn main">この内容で登録する</button></div></form>
<form class="addp" id="pf"><h2>1人ずつ足す</h2><div class="f"><label for="pn">名前</label><input id="pn" name="name" maxlength="40" autocomplete="off"></div><div class="f"><label for="pm">Googleアカウントのメールアドレス</label><input id="pm" name="email" type="email" maxlength="200" autocomplete="off"></div><div class="f"><label for="pr">役割</label><select id="pr" name="role"><option value="writer">書く人（下書きを書く）</option><option value="checker">確認と英訳</option></select></div>${boxes('pfs', [HOME])}<p class="err" id="pe" role="alert"></p><div><button class="btn">この人を足す</button></div></form>`;
}

/* ---------- 画面の切り替え ---------- */
const top = () => { $('#me').innerHTML = `<span>${esc(me.name)}</span><button type="button" id="links">リダイレクションマネージャー</button>${me.role === 'approver' ? '<button type="button" id="users">使う人</button>' : ''}<button type="button" id="logout">ログアウト</button>`; };
const fresh = (f, stay) => { f(); if (!stay) { scrollTo(0, 0); main.focus({ preventScroll: true }); } };
async function list(told) {
  const r = await api('GET', 'articles'); items = r.items; people = r.people; cur = null; wait = null; stuck = false; view = 'home'; if (!told) info = null; history.replaceState(null, '', '/'); fresh(home); watch();
}
async function go(id, stay) {
  const r = await api('GET', `articles/${id}`); cur = r; wait = null; stuck = false; info = null; if (!stay) lang = 'ja'; history.replaceState(null, '', `/#a-${id}`);
  const mine = can(me, r.article, 'edit') && turn(r.article) === me.role; view = mine ? 'edit' : 'read'; fresh(mine ? editor : reader, stay); watch();
}
const words = () => [...items.map((a) => reflect(a)), cur?.seen === 0 ? reflect({ ...cur.article, seen: 0, want_at: cur.want_at }) : ''].join('\n');
let w = 0, last = ''; // 承認した記事がサイトに出るまで、ときどき確かめる
function watch() {
  clearTimeout(w); if (!items.some((a) => !a.seen) && cur?.seen !== 0) return;
  const old = Date.now() - asked.at > 60e3; last = words();
  w = setTimeout(async () => { try { const { waiting, unsure } = await api('POST', 'look'); asked = { at: Date.now(), sure: !unsure }; let c = words() !== last; items.forEach((a) => { const s = waiting.includes(a.id) ? 0 : 1; if (a.seen !== s) { a.seen = s; c = 1; } }); if (cur && cur.seen === 0 && !waiting.includes(cur.article.id)) { cur.seen = 1; c = 1; } if (c && !dlg.open && !busy) { if (view === 'home') keep(home); else if (view === 'read') keep(reader); } } catch { /* 次の回に確かめる */ w = setTimeout(watch, 15000); return; } watch(); }, old ? 0 : 15000);
}
// 一覧を開いたままでも、戻ってきた記事やお願いされた記事が出るようにする
async function renew() { if (!me || view !== 'home' || busy || dlg.open || document.hidden) return; try { const r = await api('GET', 'articles'); if (view !== 'home' || JSON.stringify(r.items) === JSON.stringify(items)) return; items = r.items; people = r.people; keep(home); watch(); } catch (e) { if (e.login) login(); } }
document.addEventListener('visibilitychange', renew); setInterval(renew, 60000);
const safe = (f) => f().catch((e) => { if (e.login) login(); else toast(e.message); });
// 画面を離れる前に保存する。保存できないときは離れず、ほかの人が先に変えて保存できないときは聞く
const leave = async () => {
  if (view !== 'edit') return; if (!stuck && (wait || sending)) await flush();
  if (stuck && wait && !(await ask('入力が保存できていません', '<p>ほかの人が先にこの記事を変えました。この画面を離れると、まだ保存していない入力は消えます。残したい文は、先に写してください。</p>', '保存せずに離れる', 1))) throw new Error('');
};
document.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b || dlg.contains(b) || b.disabled) return; const d = b.dataset;
  if (d.open) safe(() => go(d.open)); else if ('home' in d) me && safe(async () => { await leave(); await list(); }); else if (d.filter) { filter = d.filter; shown = 30; keep(home); $(`[data-filter="${filter}"]`).focus({ preventScroll: true }); }
  else if (d.site) { here = d.site; tab = 'all'; word = ''; shown = 30; try { localStorage.setItem('site', here); } catch { /* なくても動く */ } keep(view === 'links' ? short.draw : home); $(`.sites [data-site="${here}"]`).focus({ preventScroll: true }); }
  else if (d.kind) { tab = d.kind; shown = 30; keep(home); $(`[data-kind="${tab}"]`).focus({ preventScroll: true }); }
  else if (d.lang) { lang = d.lang; keep(reader); $(`[data-lang="${lang}"]`).focus({ preventScroll: true }); }
  else if (d.do) step(d.do, d); else if (d.mark) mark(d.mark, document.getElementById(d.for)); else if (d.put) put(document.getElementById(d.for), token(+d.put));
  else if (d.jump) { const t = document.getElementById(d.jump); t?.scrollIntoView({ block: 'center' }); t?.focus({ preventScroll: true }); }
  else if (d.unphoto) { const a = cur.article, i = +d.unphoto; change({ photos: a.photos.filter((_, k) => k !== i).map(({ id, ja, en }) => ({ id, ja, en })), ja: { body: dropToken(a.ja.body, i + 1) }, ...(me.role === 'checker' ? { en: { body: dropToken(a.en.body, i + 1) } } : {}) }); keep(editor); }
  else if (d.allow) { const u = JSON.parse(d.allow); ask(`${esc(u.name)}が書けるサイト`, boxes('das', u.sites), 'これにする').then((r) => r && safe(async () => { users((await api('POST', 'users', { email: u.email, sites: r.sites, only: 'sites' })).users); toast('書けるサイトを変えました'); })); }
  else if (d.user) { const u = JSON.parse(d.user); (u.active ? Promise.resolve({}) : ask('使えなくしますか？', `<p>${esc(u.name)}は、すぐにログインできなくなります。書いた記事は残ります。</p>`, '使えなくする', 1)).then((r) => r && safe(async () => users((await api('POST', 'users', u)).users))); }
  else if (d.gone) { const u = JSON.parse(d.gone); ask('この人を消しますか？', `<p>${esc(u.name)}（${esc(u.email)}）を、使う人の一覧から消します。書いた記事と記録は残ります。</p>`, 'この人を消す', 1).then((r) => r && safe(async () => users((await api('POST', 'users', { ...u, gone: true })).users))); }
  else if (b.id === 'add') $('#file').click(); else if (b.id === 'more') { shown += 60; keep(home); } else if (b.id === 'reload') safe(() => go(cur.article.id));
  else if (b.id === 'see') { const en = me.role === 'checker', l0 = lang, draw = () => { dlg.innerHTML = `<h2 id="dlg-t">サイトでの見え方</h2>${en ? tabs() : ''}${page(cur.article, lang)}<div class="acts"><button type="button" class="btn" id="dlg-no">閉じる</button></div>`; $('#dlg-no').onclick = () => dlg.close(); dlg.querySelectorAll('[data-lang]').forEach((x) => { x.onclick = () => { lang = x.dataset.lang; draw(); }; }); }; dlg.className = 'wide'; draw(); dlg.onclose = () => { lang = l0; }; dlg.showModal(); }
  else if (b.id === 'new' && here !== HOME) safe(async () => { const x = await api('POST', 'articles', { kind: 'news', site: here }); if (tab !== 'all') { const r = await api('PUT', `articles/${x.article.id}`, { rev: x.article.rev, change: { cat: tab } }); x.article.rev = r.rev; } await go(x.article.id); $('#cat')?.focus(); });
  else if (b.id === 'sync') safe(async () => { b.disabled = true; let n = 0, c = 0; for (;;) { const r = await api('POST', 'sync', { site: here }); n += r.added; c += r.changed + r.gone; b.textContent = `読み込んでいます（あと${r.left}件）`; if (!r.left) break; } info = n || c ? `${SITES[here].name}のサイトから、${[n && `${n}件を取り込み`, c && `${c}件を合わせ`].filter(Boolean).join('、')}ました。` : `${SITES[here].name}のサイトと、同じ内容でした。`; await list(true); }).finally(() => { b.disabled = false; });
  else if (b.id === 'new') { const K = kindsFor(me), first = K.includes(tab) ? tab : K[0]; ask('何を書きますか？', `<div class="login"><div class="pick">${K.map((k) => `<label><input type="radio" name="k" value="${k}"${k === first ? ' checked' : ''}>${KINDS[k]}</label>`).join('')}</div></div>`, '書き始める').then((r) => r && safe(async () => { const x = await api('POST', 'articles', { kind: r.kind || first }); await go(x.article.id); $('#ja-title')?.focus(); })); }
  else if (b.id === 'links') safe(async () => { await leave(); await short.open(); }); else if (b.id === 'users') safe(async () => { await leave(); users((await api('GET', 'users')).users); scrollTo(0, 0); }); else if (b.id === 'logout') safe(async () => { await leave(); await api('POST', 'logout'); items = []; cur = null; login(); });
  else if (b.id === 'again') api('POST', 'resend').then(() => { $('#ce').textContent = '新しいコードを送りました。'; $('#code').value = ''; $('#code').focus(); }, (x) => (x.again ? login(x.message) : ($('#ce').textContent = x.message)));
});
const short = linksScreen({ $, main, esc, api, ask, safe, toast, when, day, fresh, setView: () => { view = 'links'; cur = null; clearTimeout(w); history.replaceState(null, '', '/'); }, on: () => view === 'links', me: () => me, here: () => here, setHere: (s) => { here = s; } });
async function boot() {
  const h = location.hash.slice(1); if (/^a-[a-z0-9]+$/.test(h)) { after = h.slice(2); try { sessionStorage.setItem('after', after); } catch { /* なくても動く */ } }
  if (h === 'code') { history.replaceState(null, '', '/'); return codeForm(); } if (TOP[h]) { history.replaceState(null, '', '/'); return login(TOP[h]); }
  try { ({ me, unlinked } = await api('GET', 'me')); } catch (e) { return e.login ? login() : (main.innerHTML = `<p class="err">${esc(e.message)}</p>`); }
  top(); try { after ||= sessionStorage.getItem('after') || ''; sessionStorage.removeItem('after'); } catch { /* なくても動く */ }
  await safe(async () => { const id = after; after = ''; await list(); if (id) await go(id); });
}
addEventListener('hashchange', () => { const m = /^#a-([a-z0-9]+)$/.exec(location.hash); if (m && me && m[1] !== cur?.article.id) safe(async () => { await leave(); await go(m[1]); }); });
boot();

if (window.TRIAL) window.TRIAL.boot = boot; // 試し用の画面（trial/）が、役を替えたときに開き直す

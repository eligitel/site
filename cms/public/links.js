// 短縮URLの画面。作る、飛び先を変える、止める、使われた回数を見る。部品は app.js から受け取る
import { SITES, sitesFor } from './shared/sites.js';
import { linkName, linkBad, NAME, MEMO, URLS } from './shared/links.js';
import qrcode from './shared/qr.js';

const host = (s) => SITES[s].url.replace('https://', ''), full = (l) => `${SITES[l.site].url}/${l.name}`;
const coded = (l) => `${SITES[l.site].url}/${l.name.split('/').map(encodeURIComponent).join('/')}`;
export function qrSvg(text) { // まわりに4マスの余白を付ける（読み取りに要る）
  const q = qrcode(0, 'M'); q.addData(text); q.make(); const n = q.getModuleCount(); let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
  return { n: n + 8, d, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 8} ${n + 8}" shape-rendering="crispEdges" role="img" aria-label="QRコード"><path fill="#fff" d="M0 0h${n + 8}v${n + 8}H0z"/><path fill="#000" d="${d}"/></svg>` };
}
export function linksScreen({ $, main, esc, api, ask, safe, toast, when, day, fresh, setView, on, me, here, setHere }) {
  let all = [], today = '', word = '', one = null;
  const nz = (s) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, ''), num = (n) => Number(n).toLocaleString('ja-JP');
  const state = (l) => (!l.active ? '<em>止めています</em>' : l.until && l.until < today ? '<em>期限が過ぎたので、使えません</em>' : l.until ? `${day(l.until)}まで使えます` : '');
  const field = (id, label, value, max, help = '', type = 'text') => `<div class="f"><label for="${id}">${label}</label>${help ? `<small id="${id}-h">${help}</small>` : ''}<input id="${id}" type="${type}" value="${esc(value)}" maxlength="${max}"${help ? ` aria-describedby="${id}-h"` : ''} autocomplete="off" autocapitalize="off" spellcheck="false"></div>`;
  const rows = () => { const L = all.filter((l) => l.site === here() && nz(`${l.name} ${l.url} ${l.memo}`).includes(nz(word))); return L.map((l) => `<li><button type="button" class="row" data-link="${esc(l.id)}"><span><b>${esc(host(l.site))}/${esc(l.name)}</b><small>${esc(l.url)}</small>${l.memo ? `<small>${esc(l.memo)}</small>` : ''}<small>${state(l)}</small></span><span class="nums"><span><b>${num(l.total)}</b>合計</span><span><b>${num(l.month)}</b>30日</span><span><b>${num(l.today)}</b>今日</span></span></button></li>`).join('') || `<li class="empty">${word ? 'この言葉に合う短縮URLはありません。' : 'まだ短縮URLはありません。'}</li>`; };
  function draw() {
    const S = sitesFor(me()); if (!S.includes(here())) setHere(S[0]); one = null; const s = here(), keepNew = ['ln', 'lu', 'lm', 'lt'].map((i) => $(`#${i}`)?.value ?? '');
    main.innerHTML = `<button type="button" class="link back" data-home>記事の一覧へ戻る</button><h1>リダイレクションマネージャー</h1><p class="mt h2">長いURLを、短く覚えやすいURL（短縮URL）にします。作るとすぐに使えて、使われた回数がわかります。</p>
${S.length > 1 ? `<div class="sites" role="group" aria-label="サイト">${S.map((x) => `<button type="button" data-site="${x}" aria-pressed="${s === x}">${SITES[x].name}</button>`).join('')}</div>` : ''}
<form class="addp wide" id="lf"><h2>${SITES[s].name}の短縮URLを作る</h2><div class="f"><label for="ln">短い名前</label><small id="ln-h">英数字がおすすめです。例：a1、seminar2027</small><div class="pre"><span>${host(s)}/</span><input id="ln" maxlength="${NAME}" aria-describedby="ln-h" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(keepNew[0])}"></div></div>
${field('lu', '飛び先のURL', keepNew[1], URLS, 'Googleフォームやドキュメントなどの、長いURLを貼り付けます。', 'url')}<div class="pair">${field('lm', 'メモ（なくてもよい）', keepNew[2], MEMO, '何に使うものか。例：チラシ用')}${field('lt', '期限（なくてもよい）', keepNew[3], 10, 'この日の終わりまで使えます。', 'date')}</div>
<p class="err" id="lfe" role="alert"></p><div><button class="btn main">短縮URLを作る</button></div></form>
<h2 class="h2">${SITES[s].name}の短縮URL<small class="cnt">${all.filter((l) => l.site === s).length}件</small></h2>${all.filter((l) => l.site === s).length > 8 ? `<div class="f find"><label for="lw">名前、飛び先、メモでさがす</label><input id="lw" type="search" value="${esc(word)}" autocomplete="off"></div>` : ''}<ul class="list" id="ll">${rows()}</ul>`;
    $('#lu').type = 'text'; $('#lu').inputMode = 'url';
  }
  const bars = (L, name) => { const top = Math.max(1, ...L.map((x) => x.n)); return `<ul class="bars">${L.map((x) => `<li><span>${name(x)}</span><i><b data-w="${Math.round((x.n / top) * 100)}"></b></i><span>${num(x.n)}回</span></li>`).join('')}</ul>`; };
  function detail() {
    const { link: l, total, days, months, from, log } = one, on30 = days.reduce((a, x) => a + x.n, 0), q = qrSvg(coded(l));
    main.innerHTML = `<button type="button" class="link back" id="lb">リダイレクションマネージャーへ戻る</button><h1>${esc(host(l.site))}/${esc(l.name)}</h1><p class="mt h2 meta">${state(l) || '使えます'}</p>
<div class="two on lk"><div class="col"><h2>使う</h2><p class="mail"><span id="lfull">${esc(full(l))}</span></p><div class="acts"><button type="button" class="btn main" id="lcopy">URLをコピーする</button><a class="btn" href="${esc(coded(l))}" target="_blank" rel="noopener">開いて確かめる</a></div>
<div class="qr">${q.svg}<div><button type="button" class="btn" id="lqr">QRコードを保存する</button><small>印刷に使える大きさのPNGです。</small></div></div></div>
<form class="col" id="le"><h2>設定</h2>${field('lu', '飛び先のURL', l.url, URLS, '変えると、すぐに切り替わります。短い名前は変わりません。')}${field('lm', 'メモ（なくてもよい）', l.memo, MEMO)}${field('lt', '期限（なくてもよい）', l.until, 10, 'この日の終わりまで使えます。', 'date')}<p class="err" id="lee" role="alert"></p><div class="acts"><button class="btn main">変更を保存する</button>${l.active ? '<button type="button" class="btn bad" id="lstop">使えなくする</button>' : '<button type="button" class="btn" id="lgo">また使えるようにする</button><button type="button" class="link" id="lgone">この短縮URLを消す</button>'}</div></form></div>
<h2 class="mt4">使われた回数</h2><div class="nums big"><span><b>${num(total)}</b>合計</span><span><b>${num(on30)}</b>30日</span><span><b>${num(days.find((x) => x.day === one.today)?.n || 0)}</b>今日</span></div><p class="meta">検索ロボットなどの機械は、できるだけ除いています。使った人のIPアドレスは残していません。</p>
${total ? `<div class="two on lk"><div class="col"><h3>日ごと（30日）</h3>${days.length ? bars(days, (x) => day(x.day).replace(/^\d+年/, '')) : '<p class="meta">この30日は、使われていません。</p>'}</div><div class="col"><h3>月ごと</h3>${bars(months, (x) => `${+x.month.slice(0, 4)}年${+x.month.slice(5)}月`)}<h3>どこから来たか</h3>${bars(from, (x) => esc(x.src))}</div></div>` : ''}
<h2 class="mt4">これまでの変更</h2><ul class="log">${log.map((x) => `<li><time>${when(x.at)}</time><span>${esc(x.name)}が${esc(x.act)}</span>${x.note ? `<p>${esc(x.note)}</p>` : ''}</li>`).join('')}</ul>`;
    main.querySelectorAll('[data-w]').forEach((b) => { b.style.width = `${b.dataset.w}%`; });
  }
  const load = async () => { const r = await api('GET', 'links'); all = r.links; today = r.today; };
  const open = async () => { await load(); word = ''; main.innerHTML = ''; setView(); fresh(draw); };
  const show = (r, stay) => { one = r; today = r.today; setView(); fresh(detail, stay); };
  const vals = () => ({ url: $('#lu').value.trim(), memo: $('#lm').value.trim(), until: $('#lt').value });
  const wrong = (v) => linkBad.url(v.url) || linkBad.memo(v.memo) || linkBad.until(v.until);
  const set = (c) => api('PUT', `links/${one.link.id}`, { rev: one.link.rev, ...c });
  main.addEventListener('submit', async (e) => {
    const id = e.target.id; if (id !== 'lf' && id !== 'le') return; e.preventDefault(); const v = vals(), err = $(id === 'lf' ? '#lfe' : '#lee'), b = $('button.main', e.target), name = id === 'lf' ? linkName($('#ln').value) : ''; err.textContent = (id === 'lf' && linkBad.name(name)) || wrong(v); if (err.textContent) return;
    b.disabled = true; try { const r = id === 'lf' ? await api('POST', 'links', { site: here(), name, ...v }) : await set(v); show(r, id === 'le'); toast(id === 'lf' ? '作りました。もう使えます' : '保存しました'); } catch (x) { if (x.login) return safe(() => Promise.reject(x)); err.textContent = x.message; } finally { b.disabled = false; }
  });
  main.addEventListener('input', (e) => { if (e.target.id !== 'lw' || e.isComposing) return; word = e.target.value; $('#ll').innerHTML = rows(); });
  main.addEventListener('compositionend', (e) => { if (e.target.id === 'lw') { word = e.target.value; $('#ll').innerHTML = rows(); } });
  main.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || !on() || b.disabled) return;
    if (b.dataset.link) safe(async () => show(await api('GET', `links/${b.dataset.link}`)));
    else if (b.id === 'lb') safe(open);
    else if (b.id === 'lcopy') navigator.clipboard.writeText(coded(one.link)).then(() => toast('コピーしました'), () => { getSelection().selectAllChildren($('#lfull')); toast('コピーできませんでした。選んだ文字を写してください'); });
    else if (b.id === 'lstop') ask('使えなくしますか？', '<p>この短縮URLを開いた人には、「ページが見つかりません」と出ます。回数の記録は残り、また使えるようにもできます。</p>', '使えなくする', 1).then((r) => r && safe(async () => { show(await set({ active: false }), true); toast('止めました'); }));
    else if (b.id === 'lgo') safe(async () => { show(await set({ active: true }), true); toast('また使えるようにしました'); });
    else if (b.id === 'lgone') ask('この短縮URLを消しますか？', '<p>使われた回数の記録も消えます。消すと、元に戻せません。</p>', '消す', 1).then((r) => r && safe(async () => { await api('POST', `links/${one.link.id}/gone`); await open(); toast('消しました'); }));
    else if (b.id === 'lqr') { const q = qrSvg(coded(one.link)), k = Math.ceil(1200 / q.n), c = document.createElement('canvas'); c.width = c.height = q.n * k; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#000'; for (const [, a, y] of q.d.matchAll(/M(\d+) (\d+)h/g)) x.fillRect(a * k, y * k, k, k); c.toBlob((f) => { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = `QR-${host(one.link.site)}-${one.link.name.replace(/[^\p{L}\p{N}-]+/gu, '-')}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }, 'image/png'); }
  });
  return { open, draw };
}

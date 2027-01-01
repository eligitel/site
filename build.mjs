// サイトを組み立てる。追加のライブラリは不要。
//   node build.mjs           → dist/     本番用（今と同じURL）
//   node build.mjs preview   → preview/  試作用（noindex、「試作」の表示つき、ファイル名は英数字）
// 記事の追加: content/news/ か content/post/ に .md を1つ置くだけで、一覧・記事ページ・トップ・RSSに出る。
import fs from 'node:fs';
import path from 'node:path';
import { createHash, verify } from 'node:crypto';
import { site, home, about, business, jobs, workstyle, workAlt, blog, redirects } from './content/pages.mjs';
import * as en from './content/en/pages.mjs';
import { GA_ID, section } from './content/analytics.mjs';
import { makeMd } from './cms/public/shared/md.js';
import { approvalPath, approvalText } from './cms/public/shared/article.js';

const PREVIEW = process.argv[2] === 'preview';
const ROOT = path.dirname(new URL(import.meta.url).pathname);
const OUT = path.join(ROOT, PREVIEW ? 'preview' : 'dist');
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

/* ---------- 小さな道具 ---------- */
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nl = (s) => esc(s).replace(/\n/g, '<br>');
const edate = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
const jdate = (d) => { const [y, m, dd] = d.split('-').map(Number); return `${y}年${m}月${dd}日`; };

function readDir(kind) {
  const dir = path.join(ROOT, 'content', kind);
  return fs.readdirSync(dir).filter((f) => f.endsWith('.md')).map((f) => {
    const raw = fs.readFileSync(path.join(dir, f), 'utf8'), m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
    if (!m) throw new Error(`${kind}/${f}: 先頭の --- で囲んだ部分がありません`);
    const a = { kind, raw, body: m[2].trim(), id: f.replace(/\.md$/, '') }, file = a.id;
    for (const line of m[1].split('\n')) { const i = line.indexOf(':'); if (i > 0) a[line.slice(0, i).trim()] = line.slice(i + 1).trim(); }
    a.slug ||= a.id; a.file = file;
    a.images = [...a.body.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)].map((x) => x[1]);
    return a;
  }).filter((a) => !a.status || a.status === 'published'); // 下書き・確認待ちは出さない
}
const byDate = (a, b) => (b.date + b.id).localeCompare(a.date + a.id);
const news = readDir('news').sort(byDate);
const posts = readDir('post').sort(byDate);
// いわきの求人は1件ずつのページ（iwaki/…）にし、/jobs/iwaki はその一覧にした。昔の1ページだけの求人が記事管理から戻っても、一覧と重ならないように外す
const jobFiles = readDir('jobs'), iwakiSplit = jobFiles.some((j) => j.slug.startsWith('iwaki/'));
const allJobs = jobFiles.filter((j) => !iwakiSplit || j.slug !== 'iwaki' || console.warn('jobs/iwaki: 一覧のページと重なるので出しません')).sort((a, b) => jobs.order.indexOf(a.slug) - jobs.order.indexOf(b.slug));
const openJobs = allJobs.filter((j) => j.open !== 'no'); // open: no の求人は、ページは残して一覧から外す
// 英語版の記事。content/en/news/ か content/en/post/ に、日本語版と同じファイル名で置く（題名・副題・本文だけ。日付と画像の一覧は日本語版から取る）
for (const [kind, list] of [['news', news], ['post', posts], ['jobs', allJobs]]) {
  const dir = path.join(ROOT, 'content/en', kind); if (!fs.existsSync(dir)) continue;
  for (const e of readDir('en/' + kind)) { const a = list.find((x) => x.id === e.id); if (!a) { console.warn(`${e.kind}/${e.id}: 日本語版がありません`); continue; } a.en = { ...e, slug: a.slug, date: a.date }; }
}
for (const a of [...news, ...posts]) if (!a.title || !/^\d{4}-\d\d-\d\d$/.test(a.date || '')) throw new Error(`${a.kind}/${a.id}: 題名か日付（2026-01-31の形）がありません`);

/* ---------- 画像の大きさ（読み込み中に文がずれないように） ---------- */
const dims = {}, used = new Set(); // used: ページに出す画像。取り下げた記事の写真は公開先へ持っていかない
function size(rel) {
  if (!/^[\w-]+\/[\w.-]+$/.test(rel)) return null;
  if (dims[rel]) return dims[rel];
  const f = path.join(ROOT, 'static/images', rel);
  if (!fs.existsSync(f)) { console.warn('画像なし', rel); return (dims[rel] = null); }
  const b = fs.readFileSync(f);
  if (b[0] === 0x89) return (dims[rel] = [b.readUInt32BE(16), b.readUInt32BE(20)]);
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const t = b[i + 1];
    if (t >= 0xc0 && t <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(t)) return (dims[rel] = [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]);
    i += 2 + b.readUInt16BE(i + 2);
  }
  return null;
}

/* ---------- URL ---------- */
const url = (kind, a) => PREVIEW ? (kind === 'page' ? (a === '' ? 'index.html' : a === 'en' ? 'en/index.html' : `${a}.html`) : `${kind}/${kind === 'jobs' ? 'j' + (allJobs.indexOf(a) + 1) : a.id}.html`)
  : (kind === 'page' ? (a === '' ? '' : `${a}`) : `${kind}/${a.slug}`);
let base = ''; // いま書いているページから見た根
const href = (kind, a, hash = '') => esc((PREVIEW ? base : '/') + url(kind, a) + hash);
const asset = (p) => esc((PREVIEW ? base : '/') + p);
function img(rel, alt = '', { cls = '', eager = false } = {}) {
  const s = size(rel); if (!s) return ''; used.add(rel);
  return `<img src="${asset('images/' + rel)}" alt="${esc(alt)}" width="${s[0]}" height="${s[1]}"${cls ? ` class="${cls}"` : ''}${eager ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async">`;
}

/* ---------- 記事の本文（かんたんな書式だけ） ---------- */
// 自分のサイトの記事への https:// のリンクは、試作ではこの中のページを開く
const own = (u) => { const m = PREVIEW && u.match(/^https:\/\/www\.eligitel\.com\/(en\/)?(news|post)\/([^/?#]+)$/); const a = m && (m[2] === 'news' ? news : posts).find((x) => x.slug === m[3]); return a ? href((m[1] && a.en ? 'en/' : '') + m[2], a) : u; };
const md0 = makeMd({ link: own, image: (rel, alt, title) => {
  const im = img(rel, alt || (title ? (lang === 'en' ? `Photo: ${title}` : `${title}の写真`) : ''), {}); if (!im) return '';
  const s = size(rel); return `<figure${s[1] > s[0] * 1.05 ? ' class="tall"' : ''}>${im}${alt ? `<figcaption>${esc(alt)}</figcaption>` : ''}</figure>`;
} });
const md = (src, title = '', a = {}) => md0(src, { title, breaks: a.breaks === 'yes' });

/* ---------- 電話のプッシュ音（DTMF）の波形と、そのフーリエ変換。ページごとに番号が違うので、形も違う ---------- */
const LOW = [697, 770, 852, 941], HIGH = [1209, 1336, 1477];
const PAD = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'];
const tone = (k) => { const i = PAD.indexOf(k); return [LOW[Math.floor(i / 3)], HIGH[i % 3]]; };
// 白い線が f(t) = Σ e^(-at) sin ωt、青の線がその |F(s)|（横軸 0〜1700 Hz）。極（s = -a ± jω）を通る断面 s = -a + jω を、周波数ごとの大きさを足して描く（谷で線が折れないように）。
// 高さもトップの図（site.js の high）と同じ目盛：低い所は |F| に比例し、極では無限に高くなるのを1に収める。裾が平らで、極だけが針のように立つ（2027-01-01に対数から変更）
const PEAK = [0, 0.3, 0.7, 1.2, 1.9, 2.8, 3.9, 5.2, 6.8, 8.7, 11, 14, 17.5, 22, 27, 33, 40, 48, 57, 67, 78]; // 極からの距離（Hz）。先ほど細かく
function poles(F, W, base, tip) { // 青い線。base は |F| = 0 の高さ、tip は極の先の高さ
  const xs = new Set([1700]); for (let f = 0; f < 1700; f += 20) xs.add(f); for (const g of F) for (const o of PEAK) { xs.add(g - o); xs.add(g + o); }
  const high = (f) => { const m = F.reduce((n, g) => n + Math.abs(g / (g * g - f * f)), 0); return m === Infinity ? 1 : m / (m + 0.045); };
  return [...xs].filter((f) => f >= 0 && f <= 1700).sort((a, b) => a - b).map((f, i) => (i ? 'L' : 'M') + ((f / 1700) * W).toFixed(1) + ' ' + (base - high(f) * (base - tip)).toFixed(1)).join('');
}
function wave(key) {
  const F = tone(key), A = 14, W = 1600, H = 300, T = 0.02, r = 2 * Math.PI, q = poles(F, W, 200, 9); let w = '';
  for (let x = 0; x <= W; x += 3) { const t = (x / W) * T; w += (x ? 'L' : 'M') + x + ' ' + (118 - 100 * Math.exp(-r * A * t) * F.reduce((n, f) => n + Math.sin(r * f * t), 0) / 2).toFixed(1); }
  return `<div class="scope" aria-hidden="true"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><path fill="#0b1a2d" d="${q}V${H}H0Z"/><path class="ft" fill="none" stroke="#fff" stroke-width="2" d="${w}"/><path fill="none" stroke="#5799d5" stroke-width="3" stroke-linejoin="round" d="${q}"/></svg>${F.map((f) => `<i class="hz" style="left:${((f / 1700) * 100).toFixed(1)}%">${f} Hz</i>`).join('')}</div>`;
}

// 404 の図。4・0・4 と押した音を左から順に流し、切れたあとはまっすぐな線になる。下の山は、鳴った4つの周波数のスペクトル
function lost() {
  const W = 1600, H = 540, M = 236, A = 14, r = 2 * Math.PI, keys = ['4', '0', '4'], T = 0.013, L = 400; let w = `M0 ${M}`, q = '';
  keys.forEach((k, n) => { const x0 = W * (2 * n + 1) / 6 - L / 2; for (let i = 0; i <= L; i += 2) { const u = i / L, t = u * T, env = Math.min(1, u / 0.06) * Math.min(1, (1 - u) / 0.3) ** 1.5; w += `L${(x0 + i).toFixed(0)} ${(M - 118 * env * tone(k).reduce((s, f) => s + Math.sin(r * f * t), 0) / 2).toFixed(1)}`; } });
  w += `H${W}`;
  const F = [770, 941, 1209, 1336], xs = []; for (let f = 0; f <= 1700; f += 10) xs.push(f); for (const f of F) for (const o of [-14, -7, -3, 0, 3, 7, 14]) xs.push(f + o);
  const y = (f) => { let m = 0; for (const g of F) m += g / Math.hypot(A * A - f * f + g * g, 2 * A * f); return H - 8 - Math.max(0, Math.min(1, (20 * Math.log10(m) + 66) / 38)) * 128; };
  xs.sort((a, b) => a - b).forEach((f, i) => { q += (i ? 'L' : 'M') + ((f / 1700) * W).toFixed(1) + ' ' + y(f).toFixed(1); });
  return `<div class="scope"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path fill="#0b1a2d" d="${q}V${H}H0Z"/><path fill="none" stroke="#5799d5" stroke-width="3" stroke-linejoin="round" d="${q}"/><path class="ft" fill="none" stroke="#5799d5" stroke-width="1.5" d="${w}"/></svg><div class="num">${keys.map((k) => `<button type="button" data-tone="${k}" aria-label="${UI[lang].tone(k)}"><b aria-hidden="true">${k}</b><span aria-hidden="true">${tone(k).join(' + ')} Hz</span></button>`).join('')}</div></div>`;
}

/* ---------- 共通の枠 ---------- */
// lang が 'en' のあいだは英語版の枠で書き出す
let lang = 'ja';
const NAVS = {
  ja: [['news', 'お知らせ', '1'], ['aboutus', '会社概要', '2'], ['business', '事業内容', '3'], ['jobs', '採用', '4'], ['blog', 'Eligitelの日常', '5'], ['stat', 'ポリシー', '6']],
  en: [['news', 'News', '1'], ['aboutus', 'About us', '2'], ['business', 'Our values', '3'], ['jobs', 'Careers', '4'], ['blog', 'Eligitel blog', '5'], ['stat', 'Privacy Policy Statement', '6']],
};
const UI = {
  ja: { rest: ['働く環境', 'お問い合わせ', 'LinkedIn', '募集中の求人', 'ホーム', '先頭へ'], menu: 'メニュー', close: '閉じる', main: 'メイン', foot: 'フッター', skip: '本文へ', home: 'Eligitel ホーム', ring: 'Press to hear', tone: (k) => `電話の${k}番のプッシュ音を鳴らす`, who: `<p>${site.name}</p><p>〒105-7510 東京都港区海岸1-7-1<br>東京ポートシティ竹芝 10F</p>` },
  en: { rest: ['Working style', 'Contact', 'LinkedIn', 'Job openings', 'Home', 'Back to top'], menu: 'Menu', close: 'Close', main: 'Main', foot: 'Footer', skip: 'Skip to content', home: 'Eligitel home', ring: 'Press to hear', tone: (k) => `Play the push-button tone for ${k}`, who: `<p>${en.site.name}</p><p>${en.site.address.join('<br>')}</p>` },
};
const loc = (k) => (lang === 'en' ? (k ? 'en/' + k : 'en') : k); // いまの言語のページ名
const KEYS = () => { const R = UI[lang].rest; return [...NAVS[lang], ['workstyle', R[0], '7'], PREVIEW ? ['contact', R[1], '8'] : ['@lang', lang === 'en' ? '日本語' : 'English', '8'], ['@linkedin', R[2], '9'], ['@openings', R[3], '*'], ['', R[4], '0'], ['@top', R[5], '#']]; };
const keypad = (cur) => `<ul class="pad">${KEYS().map(([k, label, d]) => {
  const u = k === '@linkedin' ? site.linkedin : k === '@openings' ? href('page', loc('jobs'), '#openings') : k === '@lang' ? href('page', lang === 'en' ? '' : 'en') : k === '@top' ? '#top' : href('page', loc(k));
  return `<li><a href="${u}" data-key="${d}"${k === cur ? ' aria-current="page"' : ''}${k === '@linkedin' ? ' rel="noopener"' : ''}><b aria-hidden="true">${d}</b><span>${label}</span></a></li>`;
}).join('')}</ul>`;
const logoSvg = fs.existsSync(path.join(ROOT, 'static/logo.svg')) ? fs.readFileSync(path.join(ROOT, 'static/logo.svg'), 'utf8').trim() : '<b>eligitel</b>';

const logoTop = logoSvg.replace('fill="currentColor"', 'fill="#fff"').replace('class="mk"', 'class="mk" fill="#2289b9"'); // 印は新しいロゴ（EligitelLogo2026）の青。下の線は文字の下の線と同じ高さ。文字は濃紺の上なので白（今のサイトの下の帯と同じ白）
const logoFoot = logoSvg.replace('fill="currentColor"', 'fill="#fff"');

// 電話を押した回数（tel_*）と、フォームの書き始めと送信（form_begin、form_sent）も数える。送るのは回数とページだけで、番号と書いた内容は送らない（2026-12-31 こうじさんのOK、470）
const GA = GA_ID && !PREVIEW ? `\n<script async src="https://www.googletagmanager.com/gtag/js?id=${GA_ID}"></script>\n<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${GA_ID}',{allow_google_signals:false,allow_ad_personalization_signals:false});(function(){var b=new WeakSet(),q=new WeakSet(),f=function(e){var t=e.target;t=t&&(t.form||t);return t&&t.tagName==='FORM'&&t.method==='post'?t:0},g=function(x){try{gtag('event',x)}catch(e){}},on=function(t,h){document.addEventListener(t,h,{capture:true,passive:true})};on('click',function(e){var a=e.target.closest&&e.target.closest('a[href^="tel:"]');if(a)g('tel_center')});on('input',function(e){var t=f(e);if(t&&!b.has(t)){b.add(t);g('form_begin')}});on('submit',function(e){var t=f(e);if(t)q.add(t)});on('reset',function(e){var t=f(e);if(t&&q.has(t)){q.delete(t);b.delete(t);g('form_sent')}})})()</script>` : '';
function page({ kind = 'page', ref = '', nav = ref, title, desc, body, cls = '', alt = '', extra = '' }) {
  const file = PREVIEW ? url(kind, ref) : path.join(url(kind, ref), 'index.html');
  base = '../'.repeat(url(kind, ref).split('/').length - 1);
  const T = UI[lang]; const full = title ? `${title} | ${lang === 'en' ? en.site.name : site.name}` : (lang === 'en' ? en.site.title : site.title);
  const missing = kind === 'page' && /(^|\/)404$/.test(ref), pair = kind === 'page' && !missing, here = missing ? null : nav;
  const canonical = encodeURI(site.url + '/' + (kind === 'page' ? ref : `${kind}/${ref.slug}`));
  const html = `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<title>${esc(PREVIEW && ref === '' ? 'Eligitel 移行版サイト（試作）' : full)}</title>
${PREVIEW ? `<meta name="claude:search" content="株式会社Eligitelのコーポレートサイトの移行版の試作。会社概要、事業内容、お知らせ、ブログ、採用情報を青い画面と電話のプッシュ音の波形で見せる静的サイト。">
<meta name="robots" content="noindex,nofollow">` : `<link rel="canonical" href="${canonical}">${pair ? ['ja', 'en'].map((l) => `\n<link rel="alternate" hreflang="${l}" href="${site.url}/${l === 'en' ? (nav ? 'en/' + nav : 'en') : nav}">`).join('') : alt ? [kind, alt].sort((a, b) => a.length - b.length).map((k, i) => `\n<link rel="alternate" hreflang="${i ? 'en' : 'ja'}" href="${encodeURI(`${site.url}/${k}/${ref.slug}`)}">`).join('') : ''}`}
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="description" content="${esc(desc || (lang === 'en' ? en.business.intro[2] : home.lead))}">
<meta property="og:title" content="${esc(full)}">${PREVIEW ? '' : `<meta property="og:url" content="${canonical}">`}<meta property="og:type" content="website"><meta property="og:site_name" content="${site.name}">
<meta name="theme-color" content="#0d141f">
<link rel="preload" href="${asset('fonts/noto-jp-700.woff2')}" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${asset('style.css')}">${extra && '\n' + extra}${GA}
</head>
<body class="${cls}" id="top">
<a class="skip" href="#main">${T.skip}</a>
${PREVIEW ? `<p class="proto">${lang === 'en' ? 'This is a prototype. The official site is' : '試作サイトです。公式サイトは'} <a href="${site.url}" rel="noopener">eligitel.com</a></p>` : ''}
${body({ head: header(nav, nav || '', alt && href(alt, ref)) })}
<footer class="foot">
<div class="wrap">
<div class="who">${logoFoot}${T.who}<p class="copy">${site.copyright}</p></div>
<nav aria-label="${T.foot}">${keypad(here)}</nav>
</div>
</footer>
<dialog id="menu" aria-label="${T.menu}"><button type="button" class="close" data-close>${T.close}</button>${keypad(here)}</dialog>
<script src="${asset('site.js')}" defer></script>
</body>
</html>
`;
  const f = path.join(OUT, file); fs.mkdirSync(path.dirname(f), { recursive: true });
  // 昔の記事の本文にある www のアドレスは、承認済みの原稿を変えずに、出すときだけ正式アドレスへ直す
  fs.writeFileSync(f, html.replaceAll('https://www.eligitel.com', site.url));
}
const header = (nav, other, alt) => {
  // JP｜EN の切り替え。いまの言語は押せない文字にして、読み上げにも「現在」と伝える。記事は同じ記事のもう一方の言語へ（alt）。英語版が無い記事と求人は、英語の一覧へ移る
  const cur = (l, code) => `<span lang="${code}" aria-current="true">${l}</span>`, abbr = (short, full) => `<b aria-hidden="true">${short}</b><span class="sr">${full}</span>`, go = (l, code, ref) => `<a lang="${code}" hreflang="${code}" href="${alt || href('page', ref)}">${l}</a>`;
  const sw = lang === 'en' ? go(abbr('JP', '日本語'), 'ja', other) + cur(abbr('EN', 'English'), 'en') : cur(abbr('JP', '日本語'), 'ja') + go(abbr('EN', 'English'), 'en', other ? 'en/' + other : 'en');
  return `<header class="top"><a class="logo" href="${href('page', loc(''))}" aria-label="${UI[lang].home}">${logoTop}</a>
<nav aria-label="${UI[lang].main}"><ul>${NAVS[lang].map(([k, l]) => `<li><a href="${href('page', loc(k))}"${k === nav ? ' aria-current="page"' : ''}>${l}</a></li>`).join('')}</ul></nav>
<div class="lang" role="group" aria-label="${lang === 'en' ? 'Language' : '言語'}">${sw}</div>
<button type="button" class="dial" data-open aria-haspopup="dialog" aria-label="${UI[lang].menu}"><i aria-hidden="true">${'<s></s>'.repeat(9)}</i></button></header>`;
};
const band = (head, key, h1, sub = '') => `${head}<div class="band">${wave(key)}<div class="wrap title"><div><h1>${h1}</h1>${sub}</div>
<button type="button" class="tone" data-tone="${key}" aria-label="${UI[lang].tone(key)}"><b aria-hidden="true">${key}</b><span lang="en">${UI[lang].ring}</span></button></div></div>`;

/* ---------- 部品 ---------- */
// 英語の画面では英語版の題名と記事を出す。英語版がまだ無い記事は、日本語の題名のまま日本語の記事へ
const tr = (a) => (lang === 'en' && a.en ? { ...a, title: a.en.title, subtitle: a.en.subtitle } : a);
const at = (kind, a) => href((lang === 'en' && a.en ? 'en/' : '') + kind, a);
const ja = (a) => (lang === 'en' && !a.en ? ' lang="ja"' : '');
const day = (a) => `<time datetime="${a.date}">${lang === 'en' ? edate(a.date) : jdate(a.date)}</time>`;
const newsRow = (a) => { const t = tr(a); return `<li><a href="${at('news', a)}">${day(a)}<span${ja(a)}>${esc(t.title)}${t.subtitle ? `<small>${esc(t.subtitle)}</small>` : ''}</span></a></li>`; };
const postCard = (a) => { const f = a.images.find((x) => size(x)); return `<li${ja(a)}><a href="${at('post', a)}">${f ? img(f, '') : ''}<span>${day(a)}${esc(tr(a).title)}</span></a></li>`; };
const more = (kind, ref, label, hash) => `<a class="more" href="${href(kind, ref, hash)}">${label}<svg viewBox="0 0 40 12" aria-hidden="true"><path d="M0 6h37M31 1l6 5-6 5"/></svg></a>`;

/* ---------- 数式。tools/math/ が組んだ位置に、専用の小さなフォントの字を並べる。SVGの縮小指定（viewBox）がiPhoneで効かなかったので使わない ---------- */
const MATH = JSON.parse(fs.readFileSync(new URL('./content/formula.json', import.meta.url)));
const tex = (k) => { const { w, h, i } = MATH[k]; return `<span class="tex" aria-hidden="true" style="width:${w}em;height:${h}em">${i.map((o) => (o.r ? `<b style="left:${o.l}em;top:${o.t}em;width:${o.w}em"></b>` : `<i${o.v ? ` data-v="${o.v}"` : ''} style="${o.s === 1 ? '' : `font-size:${o.s}em;`}left:${o.l}em;top:${o.t}em">${o.c}</i>`)).join('')}</span>`; };
const defin = (label) => `<p role="img" translate="no" aria-label="${label}">${tex('def')}</p>`;
const slice = `<p class="lb lf" id="slice" aria-hidden="true">${tex('slice')}</p>`;
// いま鳴っている音の式。data-v の数字は site.js が図と同じ値から書き込む（時間はミリ秒、a と ω は 1ミリ秒あたりのラジアン）
const nowEq = (label) => `<div class="now" role="img" translate="no" data-label="${label}" aria-label="${label.replace('{0}', 697).replace('{1}', 1209)}">${tex('now')}</div>`;

/* ---------- ホーム ---------- */
page({ ref: '', cls: 'home', body: ({ head }) => `${head}<div class="band hero"><div class="scope" id="scope"><canvas id="lap" role="img" aria-label="電話のプッシュ音の図。減衰する波形と、周波数0から1700ヘルツまでのラプラス変換の大きさを表す地形、s=jω で切った断面のフーリエ変換"></canvas>
<div class="lb ls">${defin('ラプラス変換の定義式。f(t) に e の −st 乗を掛け、t について 0 から無限大まで積分すると F(s) になる')}${nowEq('いま図にしている音の式。{0}ヘルツと{1}ヘルツの減衰する波の和と、そのラプラス変換')}</div>${slice}
<button type="button" class="knob" aria-label="1つ目の山を動かす。左右で周波数、上下で減衰"></button><button type="button" class="knob" aria-label="2つ目の山を動かす。左右で周波数、上下で減衰"></button></div>
<div class="wrap title"><div><h1 lang="en">${home.h1}</h1><p>${home.h2}</p></div></div></div>
<main id="main">
<section class="intro${size('post/p28-2.jpg') ? '' : ' solo'}">${size('post/p28-2.jpg') ? `<div class="pic">${img('post/p28-2.jpg', 'オフィスの窓から見える東京の街', { eager: true })}</div>` : ''}<div class="txt"><p>${home.lead}</p>${more('page', 'business', '事業内容')}</div></section>
<section class="wrap services"><h2>事業内容</h2><ol>${business.services.map((s) => `<li><a href="${href('page', 'business', '#' + s.id)}"><span>${s.title}</span>${img(`site/${s.img}.jpg`, '')}</a></li>`).join('')}</ol></section>
<section class="wrap latest"><div><h2>お知らせ</h2>${more('page', 'news', 'お知らせ一覧')}</div><ul class="rows">${news.slice(0, 3).map(newsRow).join('')}</ul></section>
<section class="life"><div class="wrap"><h2>Eligitelの日常</h2>${more('page', 'blog', 'すべて見る')}</div><ul class="strip" tabindex="0" aria-label="ブログの最新記事">${posts.filter((p) => p.images.some((x) => size(x))).slice(0, 10).map(postCard).join('')}</ul></section>
<section class="recruit"><div class="wrap"><div><h2>${jobs.h2}</h2><p>${jobs.body[3]}</p>${more('page', 'jobs', '採用')}</div>${img('site/w-team.jpg', 'オフィスに集まったEligitelのメンバーとこむぎ先輩')}</div></section>
</main>` });

/* ---------- お知らせ ---------- */
const years = [...new Set(news.map((a) => a.date.slice(0, 4)))];
page({ ref: 'news', title: 'お知らせ', body: ({ head }) => `${band(head, '1', 'お知らせ')}
<main id="main" class="wrap years">${years.map((y) => `<section><h2>${y}</h2><ul class="rows">${news.filter((a) => a.date.startsWith(y)).map(newsRow).join('')}</ul></section>`).join('')}</main>` });
const PG = { ja: ['前後の記事', '前の記事', '次の記事'], en: ['Previous and next articles', 'Previous', 'Next'] };
const pager = (list, i, kind, top, label) => { const P = PG[lang], one = (a, w) => (a ? `<a href="${at(kind, a)}"${ja(a)}><small>${w}</small>${esc(tr(a).title)}</a>` : '<span></span>'); return `<nav class="pager" aria-label="${P[0]}">${one(list[i + 1], P[1])}<a href="${href('page', loc(top))}" class="up">${label}</a>${one(list[i - 1], P[2])}</nav>`; };
const plain = (b) => b.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/[#*!\[\]\n]/g, lang === 'en' ? ' ' : '').replace(/ {2,}/g, ' ').trim();
const newsPage = (a, i) => { const e = lang === 'en' ? a.en : a; page({ kind: loc('news'), ref: a, nav: 'news', alt: lang === 'en' ? 'news' : a.en && 'en/news', title: e.title, desc: lang === 'en' ? plain(e.body).slice(0, 160) : a.body.replace(/[#*!\[\]\n]/g, '').slice(0, 110), cls: 'article', body: ({ head }) => `${band(head, '1', esc(e.title), `${e.subtitle ? `<p>${esc(e.subtitle)}</p>` : ''}${day(a)}`)}
<main id="main" class="wrap"><article class="prose">${md(e.body, e.title, e)}</article>${pager(news, i, 'news', 'news', lang === 'en' ? 'All news' : 'お知らせ一覧')}</main>` }); };
const postPage = (a, i) => { const e = lang === 'en' ? a.en : a; page({ kind: loc('post'), ref: a, nav: 'blog', alt: lang === 'en' ? 'post' : a.en && 'en/post', title: e.title, desc: lang === 'en' ? plain(e.body).slice(0, 160) || e.title : '', cls: 'article', body: ({ head }) => `${band(head, '5', esc(e.title), day(a))}
<main id="main" class="wrap"><article class="prose photo">${md(e.body, e.title, e)}</article>${pager(posts, i, 'post', 'blog', lang === 'en' ? 'Eligitel blog' : 'Eligitelの日常')}</main>` }); };
news.forEach(newsPage);

/* ---------- 会社概要 ---------- */
page({ ref: 'aboutus', title: '会社概要', body: ({ head }) => `${band(head, '2', '会社概要')}
<main id="main"><section class="wrap facts"><dl>${about.facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v.map(esc).join('<br>')}</dd></div>`).join('')}</dl><ul class="logos">${about.logos.map(([i, a, x = 'jpg']) => `<li>${img(`site/${i}.${x}`, a)}</li>`).join('')}</ul></section>
<section class="team"><div class="wrap"><h2 lang="en">Team members</h2>${about.team.map((t) => `<article><div class="face">${img(`site/${t.img}.jpg`, t.name)}</div><div><h3>${t.name}<small>${t.role}</small></h3>${t.body.map((b) => `<p>${nl(b)}</p>`).join('')}</div></article>`).join('')}</div></section></main>` });

/* ---------- 事業内容 ---------- */
const framework = `<svg class="frame" viewBox="0 0 600 600" role="img" aria-label="Eligitel Inc. Consulting Framework。Business、Technology、Regulations の3つを組み合わせる図" fill="none" font-family="Sofia,Noto,sans-serif" font-weight="900">
<defs><clipPath id="fw-c"><path clip-rule="evenodd" transform="translate(44 44) scale(1.16) translate(-67 -62)" d="M67 266L256.500 62L329 140L213 266H164L280 140L256.500 114.500L116 266ZM261 266L353.500 167L378 193L310 266Z"/></clipPath><linearGradient id="fw-l" gradientUnits="userSpaceOnUse" x1="0" y1="44" x2="0" y2="281"><stop offset="0" stop-color="#e2f5ff"/><stop offset="1" stop-color="#0092c6"/></linearGradient></defs><g clip-path="url(#fw-c)"><rect x="44" y="44.0" width="370" height="1.20" fill="url(#fw-l)"/><rect x="44" y="51.9" width="370" height="1.37" fill="url(#fw-l)"/><rect x="44" y="59.8" width="370" height="1.55" fill="url(#fw-l)"/><rect x="44" y="67.7" width="370" height="1.72" fill="url(#fw-l)"/><rect x="44" y="75.6" width="370" height="1.89" fill="url(#fw-l)"/><rect x="44" y="83.4" width="370" height="2.07" fill="url(#fw-l)"/><rect x="44" y="91.3" width="370" height="2.24" fill="url(#fw-l)"/><rect x="44" y="99.2" width="370" height="2.41" fill="url(#fw-l)"/><rect x="44" y="107.1" width="370" height="2.59" fill="url(#fw-l)"/><rect x="44" y="115.0" width="370" height="2.76" fill="url(#fw-l)"/><rect x="44" y="122.9" width="370" height="2.93" fill="url(#fw-l)"/><rect x="44" y="130.8" width="370" height="3.11" fill="url(#fw-l)"/><rect x="44" y="138.7" width="370" height="3.28" fill="url(#fw-l)"/><rect x="44" y="146.5" width="370" height="3.45" fill="url(#fw-l)"/><rect x="44" y="154.4" width="370" height="3.63" fill="url(#fw-l)"/><rect x="44" y="162.3" width="370" height="3.80" fill="url(#fw-l)"/><rect x="44" y="170.2" width="370" height="3.97" fill="url(#fw-l)"/><rect x="44" y="178.1" width="370" height="4.15" fill="url(#fw-l)"/><rect x="44" y="186.0" width="370" height="4.32" fill="url(#fw-l)"/><rect x="44" y="193.9" width="370" height="4.49" fill="url(#fw-l)"/><rect x="44" y="201.8" width="370" height="4.67" fill="url(#fw-l)"/><rect x="44" y="209.6" width="370" height="4.84" fill="url(#fw-l)"/><rect x="44" y="217.5" width="370" height="5.01" fill="url(#fw-l)"/><rect x="44" y="225.4" width="370" height="5.19" fill="url(#fw-l)"/><rect x="44" y="233.3" width="370" height="5.36" fill="url(#fw-l)"/><rect x="44" y="241.2" width="370" height="5.53" fill="url(#fw-l)"/><rect x="44" y="249.1" width="370" height="5.71" fill="url(#fw-l)"/><rect x="44" y="257.0" width="370" height="5.88" fill="url(#fw-l)"/><rect x="44" y="264.9" width="370" height="6.05" fill="url(#fw-l)"/><rect x="44" y="272.8" width="370" height="6.23" fill="url(#fw-l)"/></g><path d="M270.0 290.6V360.6" stroke="#a6dcff" stroke-width="2" stroke-opacity="1.00"/><path d="M277.0 290.6V360.6" stroke="#a6dcff" stroke-width="2" stroke-opacity="0.68"/><path d="M284.0 290.6V360.6" stroke="#a6dcff" stroke-width="2" stroke-opacity="0.36"/><text x="297.0" y="360.6" font-size="62" fill="#fff">Business</text><path d="M157.5 290.6V448.6" stroke="#4fa9e6" stroke-width="2" stroke-opacity="1.00"/><path d="M164.5 290.6V448.6" stroke="#4fa9e6" stroke-width="2" stroke-opacity="0.68"/><path d="M171.5 290.6V448.6" stroke="#4fa9e6" stroke-width="2" stroke-opacity="0.36"/><text x="184.5" y="448.6" font-size="62" fill="#fff">Technology</text><path d="M45.0 290.6V536.6" stroke="#0092c6" stroke-width="2" stroke-opacity="1.00"/><path d="M52.0 290.6V536.6" stroke="#0092c6" stroke-width="2" stroke-opacity="0.68"/><path d="M59.0 290.6V536.6" stroke="#0092c6" stroke-width="2" stroke-opacity="0.36"/><text x="72.0" y="536.6" font-size="62" fill="#fff">Regulations</text></svg>`;
page({ ref: 'business', title: '事業内容', body: ({ head }) => `${band(head, '3', '事業内容')}
<main id="main"><section class="wrap fw">${framework}<div class="prose">${business.intro.map((p) => `<p>${p}</p>`).join('')}</div></section>
<section class="strength"><div class="wrap"><h2>${business.strengthsTitle}</h2>${business.strengths.map(([h, p]) => `<article><h3>${h}</h3><p>${p}</p></article>`).join('')}</div></section>
<section class="wrap svc">${business.services.map((s) => `<article id="${s.id}">${img(`site/${s.img}.jpg`, '')}<div><h2>${s.title}</h2>${s.body.map((b) => `<p>${nl(b)}</p>`).join('')}</div></article>`).join('')}</section></main>` });

/* ---------- 採用 ---------- */
const IWAKI = { slug: 'iwaki' }, jobRow = (j) => `<li data-place="${esc(j.location)}"><a href="${href('jobs', j)}"><b>${esc(j.title)}</b><span>${esc(j.place)}</span><span>${esc(j.jobtype)}</span></a></li>`;
page({ ref: 'jobs', title: '採用情報', body: ({ head }) => `${band(head, '4', jobs.h1, `<p lang="en">${esc(jobs.en)}<br>${jobs.sub}</p>`)}
<main id="main"><section class="wrap vision"><h2>${jobs.h2}</h2><div class="prose">${jobs.body.map((p) => `<p>${p}</p>`).join('')}</div></section>
<section class="work"><div class="pic">${img('site/j-office.jpg', 'Eligitelのロゴが入ったオフィスのガラス')}</div><div class="txt"><h2>${jobs.workTitle}</h2>${more('page', 'workstyle', jobs.workLink)}</div></section>
<section class="wrap openings" id="openings"><h2>${jobs.listTitle}<small lang="en">${jobs.listEn}</small></h2><p>${jobs.listNote}</p>
<div class="filter" role="group" aria-label="勤務地でしぼる"><button type="button" aria-pressed="true" data-place="">すべて</button>${[...new Set(openJobs.map((j) => j.location))].map((l) => `<button type="button" aria-pressed="false" data-place="${esc(l)}">${esc(l)}</button>`).join('')}</div>
<ul class="joblist">${openJobs.map(jobRow).join('')}</ul></section></main>` });
/* 求人データ（schema.org の JobPosting）。Googleしごと検索が読む。募集中の求人のページに、1件ずつ自動で入れる
   決まり：https://developers.google.com/search/docs/appearance/structured-data/job-posting
   ページと同じ原稿から作るので、見える内容とずれない。足りないものや食い違いがあれば、まちがったデータは出さず、組み立ての記録に理由を書く
   募集が終わったら open: no にする（データ、一覧、sitemap から外れ、検索に出ない設定になり、応募ボタンも消える） */
const closed = (j) => j.open === 'no';
const NEED = { employment: '雇用形態', posted: '掲載日', salary: '給与の金額', address: '勤務地の住所' };
function posting(j) {
  const why = Object.keys(NEED).filter((k) => !j[k]).map((k) => `${NEED[k]}（${k}）がありません`), m = /^(\d+)(?:-(\d+))? (HOUR|DAY|MONTH|YEAR)$/.exec(j.salary || ''), [postalCode, addressRegion, addressLocality, streetAddress] = (j.address || '').split(','), seen = `${j.pay || ''}\n${j.body}`.normalize('NFKC');
  if (j.salary && !m) why.push('給与（salary）の書き方が違います'); if (j.address && !(addressRegion && addressLocality)) why.push('住所（address）の書き方が違います');
  // Googleの決まり：ページに見えていないことを、データだけに入れない
  if (m) for (const n of [m[1], m[2]].filter(Boolean)) if (!seen.includes(Number(n).toLocaleString('en-US') + '円')) why.push(`給与 ${n}円 がページに見えていません`);
  if (streetAddress && !seen.includes(streetAddress.normalize('NFKC'))) why.push('番地がページに見えていません');
  if (why.length) { console.warn(`求人データを出していません  jobs/${j.file}: ${why.join('、')}`); return ''; }
  used.add('site/logo-job.png');
  const data = {
    '@context': 'https://schema.org/', '@type': 'JobPosting', title: j.datatitle || j.title,
    description: md(j.body, '', j).replace(/ id="s\d+"/g, ''),
    identifier: { '@type': 'PropertyValue', name: site.name, value: j.ident || j.slug }, datePosted: j.posted, ...(j.until && { validThrough: j.until }), employmentType: j.employment,
    hiringOrganization: { '@type': 'Organization', name: site.name, sameAs: site.url + '/', logo: site.url + '/images/site/logo-job.png' },
    jobLocation: { '@type': 'Place', address: { '@type': 'PostalAddress', ...(streetAddress && { streetAddress }), addressLocality, addressRegion, ...(postalCode && { postalCode }), addressCountry: 'JP' } },
    baseSalary: { '@type': 'MonetaryAmount', currency: 'JPY', value: { '@type': 'QuantitativeValue', ...(m[2] ? { minValue: +m[1], maxValue: +m[2] } : { value: +m[1] }), unitText: m[3] } },
    directApply: true, url: `${site.url}/jobs/${j.slug}`,
  };
  return `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
}
const jobPage = (j) => { const E = lang === 'en', e = E ? j.en : j, mail = decodeURIComponent((j.apply || '').replace(/^mailto:/, '').split('?')[0]), iwaki = !E && j.slug.startsWith('iwaki/'); page({ kind: loc('jobs'), ref: j, nav: 'jobs', alt: E ? 'jobs' : j.en && 'en/jobs', title: e.title, desc: j.employment && !E ? `${j.title}の求人。${[j.pay || j.body.match(/^(時給|月給).*$/m)?.[0].trim(), j.place.replace(/^日本、/, '')].filter(Boolean).join('、')}。株式会社Eligitelの採用情報です。` : '', extra: closed(j) ? '<meta name="robots" content="noindex">' : E ? '' : posting(j), cls: 'article', body: ({ head }) => `${band(head, '4', esc(e.title), `<p>${[e.place, e.jobtype, e.pay].filter(Boolean).map(esc).join('　')}</p>`)}
<main id="main" class="wrap"><article class="prose">${closed(j) ? `<p><strong>${E ? 'This position is now closed.' : 'この求人の募集は終了しました。'}</strong></p>` : ''}${md(e.body, '', e)}${closed(j) ? '' : `<p class="apply"><a class="btn" href="${esc(j.apply)}">${E ? 'Apply by email' : '応募する（メール）'}</a><span>${esc(mail)}</span></p>`}</article><nav class="pager">${iwaki ? `<a href="${href('jobs', IWAKI)}">いわきの求人</a>` : '<span></span>'}<a class="up" href="${href('page', loc('jobs'), '#openings')}">${E ? 'All openings' : '求人一覧'}</a><span></span></nav></main>` }); };
/* いわきの求人の一覧（/jobs/iwaki）。求人データは入れない */
const iwakiJobs = openJobs.filter((j) => j.slug.startsWith('iwaki/'));
if (iwakiSplit) page({ kind: 'jobs', ref: IWAKI, nav: 'jobs', title: 'いわきの求人', desc: '株式会社Eligitelの福島県いわき市で働く求人の一覧です。', body: ({ head }) => `${band(head, '4', 'いわきの求人', '<p>日本、福島県いわき市</p>')}
<main id="main"><section class="wrap openings">${iwakiJobs.length ? `<ul class="joblist">${iwakiJobs.map(jobRow).join('')}</ul>` : '<p>いま募集中の求人はありません。</p>'}<p class="back">${more('page', 'jobs', 'すべての求人', '#openings')}</p></section></main>` });
allJobs.forEach(jobPage);

/* ---------- 働く環境 ---------- */
page({ ref: 'workstyle', title: '働き方・働く環境', body: ({ head }) => `${band(head, '7', workstyle.h1)}
<main id="main"><section class="lead"><div class="pic">${img('site/w-team.jpg', 'オフィスに集まったEligitelのメンバーとこむぎ先輩', { eager: true })}</div><p class="wrap">${workstyle.lead.join('<br>')}</p></section>
${workstyle.chapters.map(([h, items]) => `<section class="chapter wrap n${items.length}"><h2>${h}</h2><ul>${items.map(([i, t, p]) => `<li>${img(`site/${i}.jpg`, workAlt[i]?.[0])}<h3>${t}</h3><p>${p}</p></li>`).join('')}</ul></section>`).join('')}
<p class="wrap back">${more('page', 'jobs', workstyle.back)}</p></main>` });

/* ---------- ブログ ---------- */
page({ ref: 'blog', title: 'Eligitelの日常', body: ({ head }) => `${band(head, '5', blog.h1, `<p>${blog.lead.join('<br>')}</p>`)}
<main id="main" class="wide"><ul class="wall">${posts.map(postCard).join('')}</ul></main>` });
posts.forEach(postPage);

/* ---------- ポリシー ---------- */
{ const s = fs.readFileSync(path.join(ROOT, 'content/stat.md'), 'utf8').replace(/^---[\s\S]*?\n---\n/, ''); const h = md(s) + section('ja'); const toc = [...h.matchAll(/<h2 id="(s\d+)">(.*?)<\/h2>/g)];
  page({ ref: 'stat', title: 'ポリシー', body: ({ head }) => `${band(head, '6', 'ポリシー')}<main id="main" class="wrap policy"><nav aria-label="目次"><ul>${toc.map((t) => `<li><a href="#${t[1]}">${t[2]}</a></li>`).join('')}</ul></nav><article class="prose">${h}</article></main>` }); }

/* ---------- お問い合わせ（今のサイトには無いページ。形だけの見本なので、本番には出さない） ---------- */
if (PREVIEW) page({ ref: 'contact', title: 'お問い合わせ', body: ({ head }) => `${band(head, '8', 'お問い合わせ')}
<main id="main" class="wrap contact"><p class="note">画面の見本です。入力しても送信されません。</p><form id="contact-form" novalidate>
<label for="c-org">会社名</label><input id="c-org" autocomplete="organization">
<label for="c-name">お名前</label><input id="c-name" autocomplete="name">
<label for="c-mail">メールアドレス</label><input id="c-mail" type="email" autocomplete="email">
<label for="c-text">ご相談の内容</label><textarea id="c-text" rows="7"></textarea>
<button class="btn" type="submit">送信する</button><p id="c-msg" role="status" data-msg="見本のため、送信していません。"></p></form></main>` });

/* ---------- 英語版（今のサイトの /en と同じURL。求人の本文は日本語版と共通） ---------- */
lang = 'en';
{
  const { home: H, about: A, business: B, jobs: J, workstyle: W, blog: G } = en;
  page({ ref: 'en', nav: '', cls: 'home', body: ({ head }) => `${head}<div class="band hero"><div class="scope" id="scope"><canvas id="lap" role="img" aria-label="Diagram of a push-button phone tone: the damped waveform, a landscape showing the size of its Laplace transform from 0 to 1700 hertz, and the Fourier transform as the slice at s = j omega"></canvas>
<div class="lb ls">${defin('Definition of the Laplace transform: F of s equals the integral from zero to infinity of f of t times e to the minus s t, d t')}${nowEq('Equation of the tone now shown: the sum of a {0} hertz and a {1} hertz damped wave, and its Laplace transform')}</div>${slice}
<button type="button" class="knob" aria-label="Move the first peak. Left and right for frequency, up and down for damping"></button><button type="button" class="knob" aria-label="Move the second peak. Left and right for frequency, up and down for damping"></button></div>
<div class="wrap title"><div><h1>${H.h1}</h1><p>${H.h2}</p></div></div></div>
<main id="main">
<section class="intro${size('post/p28-2.jpg') ? '' : ' solo'}">${size('post/p28-2.jpg') ? `<div class="pic">${img('post/p28-2.jpg', 'View over Tokyo from the office window', { eager: true })}</div>` : ''}<div class="txt"><p>${B.intro[2]}</p>${more('page', 'en/business', B.h1)}</div></section>
<section class="wrap services"><h2>${B.h1}</h2><ol>${B.services.map((s) => `<li><a href="${href('page', 'en/business', '#' + s.id)}"><span>${s.title}</span>${img(`site/${s.img}.jpg`, '')}</a></li>`).join('')}</ol></section>
<section class="wrap latest"><div><h2>News</h2>${more('page', 'en/news', 'All news')}</div><ul class="rows">${news.slice(0, 3).map(newsRow).join('')}</ul></section>
<section class="life"><div class="wrap"><h2>Eligitel blog</h2>${more('page', 'en/blog', 'See all')}</div><ul class="strip" tabindex="0" aria-label="Latest blog posts">${posts.filter((p) => p.images.some((x) => size(x))).slice(0, 10).map(postCard).join('')}</ul></section>
<section class="recruit"><div class="wrap"><div><h2>${J.workTitle}</h2>${more('page', 'en/jobs', J.sub)}</div>${img('site/w-team.jpg', 'Eligitel members gathered in the office with Komugi')}</div></section>
</main>` });
  page({ ref: 'en/news', nav: 'news', title: 'News', body: ({ head }) => `${band(head, '1', 'News')}
<main id="main" class="wrap years">${years.map((y) => `<section><h2>${y}</h2><ul class="rows">${news.filter((a) => a.date.startsWith(y)).map(newsRow).join('')}</ul></section>`).join('')}</main>` });
  page({ ref: 'en/aboutus', nav: 'aboutus', title: 'About us', body: ({ head }) => `${band(head, '2', 'About us')}
<main id="main"><section class="wrap facts wide-dt"><dl>${A.facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v.map(esc).join('<br>')}</dd></div>`).join('')}</dl><ul class="logos">${about.logos.map(([i, a, x = 'jpg']) => `<li>${img(`site/${i}.${x}`, i === 'about-iso' ? 'ISO 27001:2022 (Intertek, UKAS)' : i === 'about-jusa' ? 'JUSA' : a)}</li>`).join('')}</ul></section>
<section class="team"><div class="wrap"><h2>${A.teamTitle}</h2>${A.team.map((t) => `<article><div class="face">${img(`site/${t.img}.jpg`, t.name)}</div><div><h3>${t.name}<small>${t.role}</small></h3>${t.body.map((b) => `<p>${nl(b)}</p>`).join('')}</div></article>`).join('')}</div></section></main>` });
  page({ ref: 'en/business', nav: 'business', title: B.h1, body: ({ head }) => `${band(head, '3', B.h1)}
<main id="main"><section class="wrap fw">${framework}<div class="prose">${B.intro.map((p) => `<p>${p}</p>`).join('')}</div></section>
<section class="wrap svc">${B.services.map((s) => `<article id="${s.id}">${img(`site/${s.img}.jpg`, '')}<div><h2>${s.title}</h2>${s.body.map((b) => `<p>${nl(b)}</p>`).join('')}</div></article>`).join('')}</section></main>` });
  page({ ref: 'en/jobs', nav: 'jobs', title: 'Jobs', body: ({ head }) => `${band(head, '4', esc(J.h1), `<p>${J.sub}</p>`)}
<main id="main"><section class="work"><div class="pic">${img('site/j-office.jpg', 'Office glass door with the Eligitel logo')}</div><div class="txt"><h2>${J.workTitle}</h2>${more('page', 'en/workstyle', J.workLink)}</div></section>
<section class="wrap openings" id="openings"><h2>${J.listTitle}<small>${J.listEn}</small></h2><p>${J.listNote}</p>
<div class="filter" role="group" aria-label="Filter by workplace"><button type="button" aria-pressed="true" data-place="">All</button>${[...new Set(openJobs.map((j) => j.location))].map((l) => `<button type="button" aria-pressed="false" data-place="${esc(l)}">${esc(l)}</button>`).join('')}</div>
<ul class="joblist">${openJobs.map((j) => { const e = j.en || j; return `<li data-place="${esc(j.location)}"><a href="${at('jobs', j)}"><b${/^[\x20-\x7e]+$/.test(e.title) ? '' : ' lang="ja"'}>${esc(e.title)}</b><span>${esc(j.location)}</span><span>${esc(e.jobtype)}</span></a></li>`; }).join('')}</ul></section></main>` });
  page({ ref: 'en/workstyle', nav: 'workstyle', title: 'Working style', body: ({ head }) => `${band(head, '7', W.h1)}
<main id="main"><section class="lead"><div class="pic">${img('site/w-team.jpg', 'Eligitel members gathered in the office with Komugi', { eager: true })}</div><p class="wrap">${W.lead.join('<br>')}</p></section>
${W.chapters.map(([h, items]) => `<section class="chapter wrap n${items.length}"><h2>${h}</h2><ul>${items.map(([i, t, p, l]) => `<li>${img(`site/${i}.jpg`, workAlt[i]?.[1])}<h3${l ? ` lang="${l}"` : ''}>${t}</h3>${p ? `<p>${p}</p>` : ''}</li>`).join('')}</ul></section>`).join('')}
<p class="wrap back">${more('page', 'en/jobs', W.back)}</p></main>` });
  page({ ref: 'en/blog', nav: 'blog', title: 'Eligitel blog', body: ({ head }) => `${band(head, '5', G.h1, `<p>${G.lead.join('<br>')}</p>`)}
<main id="main" class="wide"><ul class="wall">${posts.map(postCard).join('')}</ul></main>` });
  const h = md(fs.readFileSync(path.join(ROOT, 'content/en/stat.md'), 'utf8').replace(/^---[\s\S]*?\n---\n/, '')) + section('en'); const toc = [...h.matchAll(/<h2 id="(s\d+)">(.*?)<\/h2>/g)];
  page({ ref: 'en/stat', nav: 'stat', title: 'Privacy Policy Statement', body: ({ head }) => `${band(head, '6', 'Policy')}<main id="main" class="wrap policy"><nav aria-label="Contents"><ul>${toc.map((t) => `<li><a href="#${t[1]}">${t[2]}</a></li>`).join('')}</ul></nav><article class="prose">${h}</article></main>` });
  if (PREVIEW) page({ ref: 'en/contact', nav: 'contact', title: 'Contact', body: ({ head }) => `${band(head, '8', 'Contact')}
<main id="main" class="wrap contact"><p class="note">This is a sample screen. Nothing you enter is sent.</p><form id="contact-form" novalidate>
<label for="c-org">Company</label><input id="c-org" autocomplete="organization">
<label for="c-name">Name</label><input id="c-name" autocomplete="name">
<label for="c-mail">Email</label><input id="c-mail" type="email" autocomplete="email">
<label for="c-text">Message</label><textarea id="c-text" rows="7"></textarea>
<button class="btn" type="submit">Send</button><p id="c-msg" role="status" data-msg="This is a sample. Nothing was sent."></p></form></main>` });
  news.forEach((a, i) => a.en && newsPage(a, i));
  posts.forEach((a, i) => a.en && postPage(a, i));
  allJobs.forEach((j) => j.en && jobPage(j));
}
lang = 'ja';

/* ---------- 承認の記録を確かめる。記録がない、または承認のあとに変わった記事が1つでもあれば、組み立てを止める（サイトは前のまま残る） ---------- */
const mark = (a) => createHash('sha256').update(a.raw + (a.en ? '\0' + a.en.raw : '')).digest('hex').slice(0, 16);
function approvals(list) {
  const at = (p) => path.join(ROOT, p), read = (p) => (fs.existsSync(at(p)) ? JSON.parse(fs.readFileSync(at(p), 'utf8')) : null);
  const cloud = !!(process.env.CF_PAGES || process.env.WORKERS_CI), pub = fs.existsSync(at('approvals/key.pub')) ? fs.readFileSync(at('approvals/key.pub'), 'utf8') : '', base = read('approvals/base.json') || { text: {}, photos: {} }, bad = [];
  if (!pub && !cloud) return; // 手元の確認では省く。key.pub がないうちは、移行した記事（base.json）だけが通る
  const blob = (p) => { const b = fs.readFileSync(at(p)); return createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex'); };
  for (const [k, a] of list) {
    const o = read(approvalPath(k)), signed = o && pub && o.key === k && verify(null, approvalText(o), pub, Buffer.from(String(o.sig), 'base64')), ok = o ? signed && o.text === mark(a) : base.text[k] === mark(a);
    if (!ok) { bad.push(`${k}: ${o ? '承認のあとに内容が変わっています' : '承認の記録がありません'}`); continue; }
    for (const i of new Set([...a.images, ...(a.en?.images || [])])) { const p = `static/images/${i}`; if (fs.existsSync(at(p)) && blob(p) !== (signed && o.photos[p] || base.photos[p])) bad.push(`${k}: 写真 ${i} に承認の記録がありません`); }
  }
  if (bad.length) { fs.rmSync(OUT, { recursive: true, force: true }); throw new Error(`承認の記録と合わないので、公開を止めました\n${bad.join('\n')}`); }
}

/* ---------- 404 と、検索・転送の設定 ---------- */
// 図の中の 4・0・4 は、押すとその番号の音が鳴る。Cloudflare は、ないページのときに、いちばん近い 404.html を探す（/en/ の下は英語）
for (const [l, title, call, text, go] of [
  ['ja', 'ページが見つかりません', 'おかけになったページは、現在使われておりません。', 'アドレスが変わったか、ページがなくなっています。', 'トップページへ'],
  ['en', 'Page not found', 'The page you have dialed is not in service.', 'The address may have changed, or the page may have been removed.', 'Go to the home page'],
]) {
  lang = l; const ref = loc('404');
  page({ ref, nav: '', title, body: ({ head }) => `${head}<main id="main" class="band nf">${lost()}<div class="wrap title"><div><h1>${title}</h1><p><strong>${call}</strong><br>${text}</p></div><a class="btn" href="${href('page', loc(''))}">${go}</a></div></main>` });
  if (!PREVIEW) { fs.renameSync(path.join(OUT, ref, 'index.html'), path.join(OUT, `${ref}.html`)); fs.rmdirSync(path.join(OUT, ref)); }
}
lang = 'ja';
for (const f of used) { fs.mkdirSync(path.dirname(path.join(OUT, 'images', f)), { recursive: true }); fs.copyFileSync(path.join(ROOT, 'static/images', f), path.join(OUT, 'images', f)); }
fs.cpSync(path.join(ROOT, 'static/fonts'), path.join(OUT, 'fonts'), { recursive: true });
for (const f of ['style.css', 'site.js']) fs.copyFileSync(path.join(ROOT, 'src', f), path.join(OUT, f));
if (!PREVIEW) {
  const abs = (p) => encodeURI(site.url + p);
  const urls = ['/', '/news', '/aboutus', '/business', '/jobs', '/workstyle', '/blog', '/stat', '/en', ...['news', 'aboutus', 'business', 'jobs', 'workstyle', 'blog', 'stat'].map((p) => '/en/' + p), ...news.map((a) => '/news/' + a.slug), ...posts.map((a) => '/post/' + a.slug), ...news.filter((a) => a.en).map((a) => '/en/news/' + a.slug), ...posts.filter((a) => a.en).map((a) => '/en/post/' + a.slug), ...allJobs.filter((a) => !closed(a)).map((a) => '/jobs/' + a.slug), ...allJobs.filter((a) => a.en && !closed(a)).map((a) => '/en/jobs/' + a.slug)];
  fs.writeFileSync(path.join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `<url><loc>${abs(u)}</loc></url>`).join('\n')}\n</urlset>\n`);
  fs.writeFileSync(path.join(OUT, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${site.url}/sitemap.xml\n`);
  fs.writeFileSync(path.join(OUT, 'feed.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>Eligitelの日常</title><link>${site.url}/blog</link><description>${blog.lead.join('')}</description>\n${posts.slice(0, 20).map((a) => `<item><title>${esc(a.title)}</title><link>${abs('/post/' + a.slug)}</link><guid>${abs('/post/' + a.slug)}</guid><pubDate>${new Date(a.date + 'T00:00:00+09:00').toUTCString()}</pubDate></item>`).join('\n')}\n</channel></rss>\n`);
  // 転送はファイルより先に効くので、英語版がある求人は /en/jobs/ から転送しない
  const enJobs = allJobs.filter((j) => !j.en).concat(iwakiSplit ? IWAKI : []).map((j) => [`/en/jobs/${j.slug}`, `/jobs/${j.slug}`]), rules = redirects.flatMap((x) => (x[0] === '/en/jobs/:slug' ? enJobs : x[0].startsWith('/jobs/') ? [x, ['/en' + x[0], '/en/jobs']] : [x]));
  fs.writeFileSync(path.join(OUT, '_redirects'), rules.map(([a, b]) => `${encodeURI(a)} ${encodeURI(b)} 301`).join('\n') + '\n');
  approvals([['news', news], ['post', posts], ['jobs', allJobs]].flatMap(([k, l]) => l.map((a) => [`${k}/${a.file}`, a])));
  // SITE_HIDDEN=1 を付けると、仮の住所に置いているあいだ検索に出ない。DNSを切り替えるときに外す
  // 記事管理画面が「サイトに出たか」を確かめるための印。中身は記事のファイルから作った短い番号だけ
  fs.writeFileSync(path.join(OUT, 'version.json'), JSON.stringify(Object.fromEntries([['news', news], ['post', posts], ['jobs', allJobs]].flatMap(([k, l]) => l.map((a) => [`${k}/${a.file}`, mark(a)])))) + '\n');
  fs.writeFileSync(path.join(OUT, '_headers'), ['/*', ...(process.env.SITE_HIDDEN ? ['  X-Robots-Tag: noindex, nofollow'] : []), '  X-Content-Type-Options: nosniff', '  Referrer-Policy: strict-origin-when-cross-origin', '  X-Frame-Options: DENY', '  Permissions-Policy: camera=(), microphone=(), geolocation=()', '', '/version.json', '  Cache-Control: no-store', '  X-Robots-Tag: noindex', ''].join('\n'));
  if (fs.existsSync(path.join(ROOT, 'firebase.json'))) fs.writeFileSync(path.join(ROOT, 'firebase.json'), JSON.stringify({ hosting: { public: 'dist', cleanUrls: true, trailingSlash: false, redirects: redirects.map(([source, destination]) => ({ source, destination, type: 301 })) } }, null, 2) + '\n');
  if (fs.existsSync(path.join(ROOT, 'docs'))) fs.writeFileSync(path.join(ROOT, 'docs/redirects.csv'), '\ufeff古いURL,新しいURL,理由\n' + redirects.map((r) => r.join(',')).join('\n') + '\n');
}
console.log(`${OUT}: お知らせ${news.length} ブログ${posts.length} 求人${openJobs.length}`);

// 「ポリシー」のページの3節（/stat と /en/stat）。計測を足す、外す、送り先を変えるときは、ここも同じ日に直す
// Google アナリティクスの計測番号（G-…）。空のあいだは Google の計測なしで、3節は lead0 と not0 の文になり、Google の項目（ga: 1）は出ない
export const GA_ID = 'G-2BK4TZVDJY';
const G = 'https://policies.google.com/technologies/partner-sites', O = 'https://tools.google.com/dlpage/gaoptout', C = 'https://www.cloudflare.com/privacypolicy/';
const a = (u, t) => `<a href="${u}" rel="noopener">${t}</a>`;
export const COOK = {
  ja: {
    nav: 'アクセスの分析', t: 'アクセスの分析と情報の送信について',
    lead: 'このサイト（eligitel.com）では、どのページがよく見られているかを知り、見やすく直すために、2つの分析サービスを使っています。',
    lead0: 'このサイト（eligitel.com）では、どのページがよく見られているかを知り、見やすく直すために、分析サービスを使っています。',
    not0: 'ページを開くと、下の情報がこのサービスの会社へ自動で送られます。お名前やメールアドレスを、分析のために送ることはありません。当社が、この情報を広告に使うこともありません。',
    not: 'ページを開くと、下の情報がそれぞれの会社へ自動で送られます。お名前やメールアドレスを、分析のために送ることはありません。当社が、この情報を広告に使うこともありません。',
    sv: [
      { ga: 1, h: 'Google アナリティクス', r: [
        ['送り先', 'Google LLC（米国）'],
        ['送る情報', '見たページのアドレスと題名、直前に見ていたページのアドレス、見た日時、ページ内での操作（スクロールやリンクを押したことなど）、端末とブラウザーの種類、画面の大きさ、言語、IPアドレス（おおよその地域を知るため）、ブラウザーを見分けるための番号（クッキーに最長2年保存）'],
        ['当社の目的', 'アクセス数、よく見られるページ、どこから来られたかを調べ、サイトを見やすくするため'],
        ['Google の目的', `サービスの提供、維持、改善、開発、広告の効果の測定、不正の防止など。当社では、広告むけの機能を切って使っています。くわしくは ${a(G + '?hl=ja', 'Google の説明')}`],
        ['止めたいとき', `ブラウザーの設定でクッキーを受け取らないようにするか、Google の ${a(O + '?hl=ja', '計測を止める追加機能')} を入れてください。止めても、このサイトはそのままご利用いただけます。`]] },
      { h: 'Cloudflare Web Analytics', r: [
        ['送り先', 'Cloudflare, Inc.（米国）'],
        ['送る情報', '見たページのアドレス、直前に見ていたページのアドレス、端末とブラウザーの種類、国、ページの表示にかかった時間。クッキーは使いません。'],
        ['当社の目的', 'アクセス数と、ページが早く表示されているかを調べるため'],
        ['Cloudflare の目的', `分析結果とサイトを届けるサービスの提供、改善、安全の確保。くわしくは ${a(C, 'Cloudflare の説明（英語）')}`]] }],
  },
  en: {
    nav: 'Access analysis', t: 'Access analysis and data sent to others',
    lead: 'This site (eligitel.com) uses two analytics services to learn which pages people read and to make the site easier to use.',
    lead0: 'This site (eligitel.com) uses an analytics service to learn which pages people read and to make the site easier to use.',
    not0: 'When you open a page, the information below is sent automatically to the company that provides this service. Your name and email address are not sent for analysis. We do not use this information for advertising.',
    not: 'When you open a page, the information below is sent automatically to each company. Your name and email address are not sent for analysis. We do not use this information for advertising.',
    sv: [
      { ga: 1, h: 'Google Analytics', r: [
        ['Sent to', 'Google LLC (United States)'],
        ['What is sent', 'The address and title of the page, the address of the page you came from, the date and time, actions on the page (such as scrolling or selecting a link), device and browser type, screen size, language, IP address (to estimate your approximate region), and a number that identifies your browser (kept in a cookie for up to 2 years)'],
        ['Why we use it', 'To learn how many people visit, which pages they read, and how they found us, so that we can improve the site'],
        ['Why Google uses it', `To provide, maintain, improve, and develop its services, to measure advertising, to prevent abuse, and for similar purposes. We have turned the advertising features off. See ${a(G + '?hl=en', 'Google’s explanation')}`],
        ['To stop it', `Set your browser to refuse cookies, or install Google’s ${a(O + '?hl=en', 'opt-out add-on')}. You can still use this site as usual.`]] },
      { h: 'Cloudflare Web Analytics', r: [
        ['Sent to', 'Cloudflare, Inc. (United States)'],
        ['What is sent', 'The address of the page, the address of the page you came from, device and browser type, country, and how long the page took to appear. No cookies are used.'],
        ['Why we use it', 'To learn how many people visit and whether pages appear quickly'],
        ['Why Cloudflare uses it', `To provide, improve, and secure its analytics and its service that delivers this site. See ${a(C, 'Cloudflare’s explanation')}`]] }],
  },
};
// 3節の見出しと中身。見出しの id は、記事の書式と同じ形（s番号）にそろえる
export const section = (l) => { const c = COOK[l], g = !!GA_ID; return `<h2 id="s90">${l === 'en' ? '3. ' : '3．'}${c.t}</h2><p>${g ? c.lead : c.lead0}</p><p>${g ? c.not : c.not0}</p>${c.sv.filter((v) => g || !v.ga).map((v) => `<h3>${v.h}</h3><ul>${v.r.map(([a, d]) => `<li>${a}${l === 'en' ? ': ' : '：'}${d}</li>`).join('')}</ul>`).join('')}`; };

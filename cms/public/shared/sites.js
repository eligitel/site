// 記事管理で扱うサイトと、サイトごとの違い。画面とサーバーが同じものを使う
//   repo 記事を入れるリポジトリ、kinds 書ける記事の種類、cats 分類（あるサイトだけ）、page 公開したときの場所、never 書いてはいけない住所
//   eligitel のほかは、記事が content/news/ と content/en/news/ に1本ずつ、写真が static/photos/ にある
export const SITES = {
  eligitel: { name: 'Eligitel', url: 'https://eligitel.com', repo: 'eligitel/site', desk: '窓口チーム', kinds: ['news', 'post', 'job'], page: (k, s) => ({ news: `news/${s}`, post: `post/${s}`, job: `jobs/${s}` })[k] },
  jusa: { name: 'JUSA', url: 'https://jusa.jp', repo: 'eligitel/jusa-site', desk: 'JUSAの記事を書く人', kinds: ['news'], page: (k, s) => `post/${s}`,
    cats: { act: '活動報告', evt: 'セミナー・イベント', pol: '提言・意見', sys: '制度のお知らせ', dw: 'でんわん・ETOC', mem: '会員紹介' } },
  etoc: { name: 'ETOC', url: 'https://etoc.jp', repo: 'eligitel/etoc-site', desk: 'ETOCの記事を書く人', kinds: ['news'], page: (k, s) => `pr/${s}`,
    cats: { release: '発表', exam: '審査', event: 'セミナー・催し' } },
  denwan: { name: 'でんわん', url: 'https://denwan.jp', repo: 'eligitel/denwan-site', desk: 'でんわんの記事を書く人', kinds: ['news'], never: 'www.denwan.jp', page: (k, s) => `post/${s}`,
    cats: { news: '報道等', crimeprevention: '防犯', lecture: '出張講義', information: '運営情報' } },
};
export const HOME = 'eligitel';
export const siteId = (a) => (a?.site && SITES[a.site] ? a.site : HOME);
export const siteOf = (a) => SITES[siteId(a)];
export const isSite = (s) => Object.hasOwn(SITES, s);
// 確認する人と承認する人は、どのサイトも扱う。書く人は、決めたサイトだけ
export const sitesFor = (u) => (!u ? [] : u.role === 'writer' ? String(u.sites ?? HOME).split(',').filter(isSite) : Object.keys(SITES));
export const mayUse = (u, s) => sitesFor(u).includes(s);

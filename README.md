# eligitel.com

株式会社Eligitelのウェブサイトと、記事管理の仕組み。

- `content/` 記事と固定ページの中身。記事は記事管理画面で承認されると、ここに入る
- `build.mjs` サイトを組み立てる。`node build.mjs` で `dist/` にできる。追加のライブラリは不要
- `src/` `static/` 見た目、画像、フォント（フォントは SIL Open Font License 1.1。`static/fonts/LICENSE.txt`）
- `tools/` フォントと数式を作り直すときの道具
- `cms/` 記事管理。Cloudflare Workers と D1 で動く
  - `public/shared/` 記事の流れの決まりと本文の書式。画面、サーバー、サイトの組み立てが同じものを使う
  - `npm ci` のあと `npm test` で、ログインから公開までを手元だけで通して試せる

本番の枝（main）に入ったものから、サイトが組み立てられる。記事には承認の記録（`approvals/`、署名つき）が要る。記録がない記事や、承認のあとに変わった記事が1つでもあると組み立てが止まり、サイトは前のまま残る。

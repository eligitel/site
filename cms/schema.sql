-- 記事管理のデータベース（Cloudflare D1）
CREATE TABLE IF NOT EXISTS users (
  email TEXT PRIMARY KEY, sub TEXT, -- sub: はじめて入ったGoogleアカウントの番号。別のアカウントが同じアドレスで来たら断る
  name TEXT NOT NULL, role TEXT NOT NULL CHECK (role IN ('writer', 'checker', 'approver')),
  active INTEGER NOT NULL DEFAULT 1, added_at INTEGER NOT NULL, added_by TEXT NOT NULL,
  sites TEXT NOT NULL DEFAULT 'eligitel' -- 書く人が書けるサイト（コンマ区切り）。確認する人と承認する人は全部
);
CREATE TABLE IF NOT EXISTS articles (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('news', 'post', 'job')), state TEXT NOT NULL, owner TEXT NOT NULL, rev INTEGER NOT NULL,
  date TEXT NOT NULL, title TEXT NOT NULL, has_en INTEGER NOT NULL, is_live INTEGER NOT NULL, back TEXT,
  file TEXT, slug TEXT, doc TEXT NOT NULL, updated INTEGER NOT NULL,
  busy INTEGER NOT NULL DEFAULT 0,            -- 公開の作業中（始めた時刻）
  want TEXT, seen INTEGER NOT NULL DEFAULT 1, -- want: サイトに出るはずの内容の印（空なら消えるはず）、seen: 出たのを確かめた
  want_at INTEGER NOT NULL DEFAULT 0,
  site TEXT NOT NULL DEFAULT 'eligitel', -- eligitel のほかの file と slug は「jusa:20261224」の形
  UNIQUE (kind, file), UNIQUE (kind, slug)
);
CREATE INDEX IF NOT EXISTS articles_state ON articles (state, date);
-- 公開の予約（src/book.js）。前からある表には、はじめて動いたときに自分で足す
CREATE TABLE IF NOT EXISTS bookings (
  article TEXT PRIMARY KEY, at INTEGER NOT NULL, rev INTEGER NOT NULL, email TEXT NOT NULL, name TEXT NOT NULL, made INTEGER NOT NULL,
  next INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0, done INTEGER NOT NULL DEFAULT 0, error TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS versions (id INTEGER PRIMARY KEY AUTOINCREMENT, article TEXT NOT NULL, at INTEGER NOT NULL, doc TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS versions_article ON versions (article, id);
CREATE TABLE IF NOT EXISTS photos (id TEXT PRIMARY KEY, article TEXT NOT NULL, at INTEGER NOT NULL, data TEXT NOT NULL, sha TEXT);
CREATE INDEX IF NOT EXISTS photos_article ON photos (article);
CREATE TABLE IF NOT EXISTS log (id INTEGER PRIMARY KEY AUTOINCREMENT, article TEXT, at INTEGER NOT NULL, email TEXT NOT NULL, name TEXT NOT NULL, act TEXT NOT NULL, note TEXT NOT NULL DEFAULT '');
CREATE INDEX IF NOT EXISTS log_article ON log (article, id);
-- id と code は、そのままではなくハッシュで持つ
CREATE TABLE IF NOT EXISTS challenges (id TEXT PRIMARY KEY, email TEXT NOT NULL, sub TEXT NOT NULL, code TEXT NOT NULL, expires INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS challenges_email ON challenges (email, created);
CREATE TABLE IF NOT EXISTS sends (email TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS sends_email ON sends (email, at);
-- メールを送るための鍵など。値は暗号にして入れる
CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, email TEXT NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL);
-- 短縮URL（src/links.js が、はじめて使うときに自分でも作る）。key は比べるときの形、until は期限の日（空ならなし）
CREATE TABLE IF NOT EXISTS links (
  id TEXT PRIMARY KEY, site TEXT NOT NULL, name TEXT NOT NULL, key TEXT NOT NULL, url TEXT NOT NULL,
  memo TEXT NOT NULL DEFAULT '', until TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1, rev INTEGER NOT NULL DEFAULT 1,
  by_name TEXT NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL, UNIQUE (site, key)
);
-- 短縮URLが使われた回数。日ごと、どのサイトから来たかごと。IPアドレスは残さない
CREATE TABLE IF NOT EXISTS link_hits (link TEXT NOT NULL, day TEXT NOT NULL, src TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (link, day, src)) WITHOUT ROWID;

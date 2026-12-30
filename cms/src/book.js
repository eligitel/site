// 公開の予約。承認する人が日時を決めて承認すると、その時刻に1回だけ、自動で公開する
// 記事の段階は「承認待ち」のまま変えず、予約だけを別の表に置く。前の版に戻しても、記事は承認待ちに見えるだけで、勝手には公開されない
import { can, blockers, planMs, planText, planBad, siteOf } from '../public/shared/rules.js';
import { BUSY, open, step, look, row, logged, clash, mine, shas } from './index.js';
import { keyed } from './keys.js';
import { send } from './mail.js';
import { Oops } from './util.js';
// rev: 承認したときの内容の番号。違っていたら公開しない。next: 次にサーバーが見る時刻。done: 1なら公開ずみで、サイトに出たかを見るのを待っている
export const BOOKINGS = "CREATE TABLE IF NOT EXISTS bookings (article TEXT PRIMARY KEY, at INTEGER NOT NULL, rev INTEGER NOT NULL, email TEXT NOT NULL, name TEXT NOT NULL, made INTEGER NOT NULL, next INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0, done INTEGER NOT NULL DEFAULT 0, error TEXT NOT NULL DEFAULT '')";
const NEVER = 9e15, TRIES = 5, LATE = 60 * 6e4, LOOK = 20 * 6e4, PICS = 14 * 864e5;

export async function book(env, u, id, { rev, at }) {
  const r = await row(env, id), a = open(r); if (!can(u, a, 'book')) throw new Oops(403, '公開を予約できるのは、承認する人だけです'); if (rev !== a.rev) throw clash();
  const no = planBad(at); if (no) throw new Oops(422, no); const lack = blockers(a); if (lack.length) throw new Oops(422, '日本語と英語がそろっていません');
  const t = planMs(at), now = Date.now(), ids = mine(a), s = await shas(env, ids); if (ids.some((p) => !s[p])) throw new Oops(409, '写真の準備が終わっていません。もう一度押してください');
  if (ids.length && t > now + PICS) throw new Oops(422, '写真のある記事を予約できるのは、14日先までです'); // 先に送った写真は、公開するまで GitHub に長くは残らない
  const x = await env.DB.prepare(`INSERT INTO bookings (article, at, rev, email, name, made, next) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?2 WHERE EXISTS (SELECT 1 FROM articles WHERE id = ?1 AND rev = ?3 AND state = 'approve' AND busy < ?7)
    ON CONFLICT (article) DO UPDATE SET at = ?2, rev = ?3, email = ?4, name = ?5, made = ?6, next = ?2, tries = 0, done = 0, error = ''`).bind(id, t, rev, u.email, u.name, now, now - BUSY).run();
  if (!x.meta.changes) throw clash(); await logged(env, u, id, '承認して、公開を予約した', planText(t)).run(); return { at: t };
}
export async function unbook(env, u, id) {
  const a = open(await row(env, id)); if (!can(u, a, 'unbook')) throw new Oops(403, 'いまはこの操作ができません');
  const x = await env.DB.prepare('DELETE FROM bookings WHERE article = ?1 AND done = 0 AND EXISTS (SELECT 1 FROM articles WHERE id = ?1 AND busy < ?2) RETURNING at').bind(id, Date.now() - BUSY).first();
  if (!x) throw new Oops(409, '予約が見つからないか、いま公開の作業中です。もう一度見てください'); await logged(env, u, id, '公開の予約を取り消した', planText(x.at)).run(); return { ok: true };
}

/* ---------- 時刻が来たとき ---------- */
// 失敗したことが、だれにも気づかれないままにならないように、予約した人と、確認する人に知らせる
async function warn(env, b, a, subject, text) {
  const to = await env.DB.prepare("SELECT email FROM users WHERE active = 1 AND (role = 'checker' OR email = ?)").bind(b.email).all();
  const r = await Promise.allSettled(to.results.map((p) => send(env, p.email, `[${siteOf(a).name}] ${subject}：${a.ja.title}`, `${text}\n\n${env.ORIGIN}/#a-${a.id}\n`))); r.filter((x) => x.status === 'rejected').forEach((x) => console.error(x.reason.message));
}
async function stop(env, b, a, why) {
  const x = await env.DB.prepare('UPDATE bookings SET error = ?, next = ? WHERE article = ? AND at = ? AND rev = ? AND done = 0').bind(why, NEVER, b.article, b.at, b.rev).run(); if (!x.meta.changes) return;
  await logged(env, b, b.article, '予約した公開ができなかった', why).run();
  await warn(env, b, a, '予約した公開ができませんでした', `${planText(b.at)}に予約した公開ができませんでした。\n\n理由：${why}\n\n記事は承認待ちのままで、サイトには出ていません。下のリンクから開き、「すぐに公開する」を押すか、日時を決め直してください。`);
}
async function fire(env, b, now) {
  // 先に印を付けてから始める。同時に2回呼ばれても、1回だけ通る
  const got = await env.DB.prepare('UPDATE bookings SET tries = tries + 1, next = ?1 WHERE article = ?2 AND at = ?3 AND next = ?4 AND done = 0').bind(now + BUSY + 1e4, b.article, b.at, b.next).run(); if (!got.meta.changes) return;
  const r = await env.DB.prepare('SELECT * FROM articles WHERE id = ?').bind(b.article).first(); if (!r) { await env.DB.prepare('DELETE FROM bookings WHERE article = ?').bind(b.article).run(); return; } const a = open(r);
  if (r.rev !== b.rev || r.state !== 'approve') return stop(env, b, a, '予約のあとに内容が変わりました');
  if (now - b.at > LATE) return stop(env, b, a, '予約の時刻から1時間以上たっていたので、公開しませんでした');
  const u = await env.DB.prepare("SELECT email, name, role, sites FROM users WHERE email = ? AND active = 1 AND role = 'approver'").bind(b.email).first(); if (!u) return stop(env, b, a, '予約した人が、いまは承認する人ではありません');
  try { await step(await keyed(env), u, b.article, { name: 'publish', rev: b.rev }, b); } catch (e) {
    console.error(`予約 ${b.article}: ${e.message}`); if (b.tries + 1 >= TRIES) return stop(env, b, a, e.status ? e.message : 'サイトへ送れませんでした');
    await env.DB.prepare('UPDATE bookings SET next = ? WHERE article = ? AND at = ? AND done = 0').bind(now + 6e4, b.article, b.at).run(); return;
  }
  // step が予約を消している。サイトに出たかを、あとで一度見るための行を置く
  await env.DB.prepare('INSERT INTO bookings (article, at, rev, email, name, made, next, done) VALUES (?, ?, ?, ?, ?, ?, ?, 1) ON CONFLICT (article) DO NOTHING').bind(b.article, b.at, b.rev + 1, b.email, b.name, b.made, now + LOOK).run();
}
async function seen(env, b) {
  await look(env); const r = await env.DB.prepare('SELECT * FROM articles WHERE id = ?').bind(b.article).first(); await env.DB.prepare('DELETE FROM bookings WHERE article = ? AND done = 1').bind(b.article).run();
  if (r && r.rev === b.rev && !r.seen) await warn(env, b, open(r), '予約した記事がサイトに出ていません', `${planText(b.at)}に予約どおり公開しましたが、20分たってもサイトに出たことを確かめられません。サイトの組み立てが止まっているかもしれません。`);
}
export async function due(env, now) {
  const L = (await env.DB.prepare('SELECT * FROM bookings WHERE next <= ? ORDER BY next LIMIT 3').bind(now).all()).results;
  for (const b of L) try { await (b.done ? seen(env, b) : fire(env, b, now)); } catch (e) { console.error(e.stack || e); }
}

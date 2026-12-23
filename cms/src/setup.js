// はじめの1回だけ: 空のデータベースに、表と今の記事（public/seed/、tools/import.mjs seed で作る）と使う人を入れる
// 無料の範囲（1回に命令50個、10ミリ秒）に収まるよう、開くたびに1つずつ進める。入れ終わると、何度開いても何も変わらない
export async function setup(env) {
  const at = (await env.DB.prepare("SELECT v FROM settings WHERE k = 'seed'").first().catch(() => null))?.v ?? '0';
  if (at === 'done') return 'done';
  const r = await env.ASSETS.fetch(new Request(`${env.ORIGIN}/seed/${at}.json`)), now = Date.now();
  const mark = (v) => env.DB.prepare("INSERT INTO settings (k, v, at) VALUES ('seed', ?1, ?2) ON CONFLICT (k) DO UPDATE SET v = ?1, at = ?2").bind(v, now);
  if (!r.ok) {
    if (at === '0') throw new Error('seed がない');
    // FIRST_USERS は「アドレス,名前,役割」を1行に1人。画面から足せない「承認する人」も、ここでだけ入る
    const people = (env.FIRST_USERS || '').split(/[\n;]/).map((l) => l.split(',').map((x) => x.trim())).filter((p) => p.length === 3); if (!people.some((p) => p[2] === 'approver')) return 'FIRST_USERS';
    await env.DB.batch([...people.map(([email, name, role]) => env.DB.prepare("INSERT OR IGNORE INTO users (email, name, role, active, added_at, added_by) VALUES (?, ?, ?, 1, ?, 'はじめの設定')").bind(email.toLowerCase(), name, role, now)), mark('done')]); return 'done';
  }
  const { sql = [], rows = [] } = await r.json();
  await env.DB.batch([...sql.map((s) => env.DB.prepare(s)), ...rows.map((x) => { const k = Object.keys(x); return env.DB.prepare(`INSERT OR IGNORE INTO articles (${k.join(', ')}) VALUES (${k.map(() => '?').join(', ')})`).bind(...Object.values(x)); }), mark(String(+at + 1))]);
  return at;
}

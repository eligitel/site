// メールは、会社の Google のメールから Gmail API で送る。必要な権限は「送信だけ」
// 送る人のアカウントが一度 /auth/mail で許すと、その鍵を暗号にしてデータベースに置く。パスワードを変えると鍵が切れるので、もう一度許す
import { b64, b64url, utf8, unlock, Oops } from './util.js';
let cached = { token: '', until: 0 };
async function token(env) {
  if (cached.until > Date.now()) return cached.token;
  const row = await env.DB.prepare("SELECT v FROM settings WHERE k = 'mail'").first(); if (!row) throw new Error('mail not connected');
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, refresh_token: await unlock(env.SECRET, row.v), grant_type: 'refresh_token' }) });
  if (!r.ok) throw new Error(`mail token ${r.status}`);
  const j = await r.json(); cached = { token: j.access_token, until: Date.now() + (j.expires_in - 120) * 1000 };
  return cached.token;
}
const word = (s) => `=?UTF-8?B?${b64(utf8(s))}?=`;
const subjectOf = (s) => { const out = []; let p = ''; for (const c of s.replace(/[\r\n]+/g, ' ')) { if (utf8(p + c).length > 42) { out.push(word(p)); p = ''; } p += c; } if (p) out.push(word(p)); return out.join('\r\n '); };
export function mime({ from, to, subject, text }) {
  for (const a of [from, to]) if (!/^[^\s<>,;:"]+@[^\s<>,;:"]+$/.test(a)) throw new Oops(500, 'メールの宛先の形が違います');
  return [`From: ${word('Eligitel 記事管理')} <${from}>`, `To: <${to}>`, `Subject: ${subjectOf(subject)}`, 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', 'Auto-Submitted: auto-generated', '', b64(utf8(text)).replace(/.{76}/g, '$&\r\n'), ''].join('\r\n');
}
export const forget = () => { cached = { token: '', until: 0 }; };
export async function send(env, to, subject, text) {
  const go = async () => fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', { method: 'POST', headers: { Authorization: `Bearer ${await token(env)}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ raw: b64url(utf8(mime({ from: env.MAIL_FROM || env.MAIL_ACCOUNT, to, subject, text }))) }) });
  let r = await go(); if (r.status === 401) { cached.until = 0; r = await go(); }
  if (!r.ok) throw new Error(`mail send ${r.status}`);
}

const enc = new TextEncoder();
export const b64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(s); };
export const b64url = (bytes) => b64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64 = (s) => { const b = atob(s.replace(/-/g, '+').replace(/_/g, '/')), o = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) o[i] = b.charCodeAt(i); return o; };
export const utf8 = (s) => enc.encode(s);
export const random = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)));
export const sha = async (s) => b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', utf8(s))));
export async function hmac(secret, s) {
  const k = await crypto.subtle.importKey('raw', utf8(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(new Uint8Array(await crypto.subtle.sign('HMAC', k, utf8(s))));
}
// SECRET から作った鍵で、データベースに置く値を暗号にする
const box = async (secret) => crypto.subtle.importKey('raw', unb64(await hmac(secret, 'box')), 'AES-GCM', false, ['encrypt', 'decrypt']);
export async function lock(secret, s) { const iv = crypto.getRandomValues(new Uint8Array(12)); return `${b64url(iv)}.${b64url(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await box(secret), utf8(s))))}`; }
export async function unlock(secret, v) { const [iv, d] = v.split('.'); return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await box(secret), unb64(d))); }
export const same = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
// 承認の記録に付ける署名。鍵はサーバーの秘密の値の中だけにある
export async function sign(key, s) { const k = await crypto.subtle.importKey('pkcs8', unb64(key), 'Ed25519', false, ['sign']); return b64(new Uint8Array(await crypto.subtle.sign('Ed25519', k, utf8(s)))); }
export class Oops extends Error { constructor(status, message, extra = {}) { super(message); this.status = status; this.extra = extra; } }
export const jst = (t) => new Date(t + 9 * 36e5).toISOString().slice(0, 10);
export const cookie = (req, name) => { for (const c of (req.headers.get('Cookie') || '').split(';')) { const i = c.indexOf('='); if (c.slice(0, i).trim() === name) return c.slice(i + 1).trim(); } return ''; };
// __Host- は「このホストだけ、https だけ」をブラウザに守らせる名前
export const setCookie = (name, value, seconds, site = 'Strict') => `${name}=${value}; Path=/; Secure; HttpOnly; SameSite=${site}; Max-Age=${seconds}`;

// eligitel.com の入口。ページや画像、もともとの転送は Cloudflare がそのまま出す。ここに来るのは、ページがない住所だけ
import { missing } from './links.js';
export default { async fetch(req, env) { const r = await env.ASSETS.fetch(req); return r.status === 404 ? missing(req, env, 'eligitel') : r; } };

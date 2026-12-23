// データベースの暗号とログインに使う秘密の値を、なければ作る。値は画面にも記録にも出さず、そのまま Cloudflare へ渡す（npm run release の最後に動く）
import { execFileSync } from 'node:child_process'; import { randomBytes } from 'node:crypto';
const w = (a, input) => execFileSync('npx', ['wrangler', ...a], { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'inherit'] });
const has = JSON.parse(w(['secret', 'list', '--format', 'json'])).map((x) => x.name);
if (has.includes('SECRET')) console.log('SECRET はもうある'); else { w(['secret', 'put', 'SECRET'], randomBytes(48).toString('base64url')); console.log('SECRET を作った'); }
for (const n of ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'MAIL_ACCOUNT', 'FIRST_USERS']) if (!has.includes(n)) console.log(`まだない: ${n}（Cloudflare の画面で入れる）`);

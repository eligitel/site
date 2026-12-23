// 承認の記録に付ける署名の鍵を作る。1回だけ使う
//   node tools/keys.mjs | npx wrangler secret put APPROVE_KEY    秘密の鍵は画面に出さず、そのままサーバーへ渡す
//   確かめるための鍵は approvals/key.pub に書く。これは見えてよい
import fs from 'node:fs'; import path from 'node:path'; import { generateKeyPairSync } from 'node:crypto';
if (process.stdout.isTTY) { console.error('秘密の鍵が画面に出てしまいます。wrangler secret put へつないで使ってください'); process.exit(1); }
const k = generateKeyPairSync('ed25519'), dir = path.join(path.dirname(new URL(import.meta.url).pathname), '../../approvals'); fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'key.pub'), k.publicKey.export({ type: 'spki', format: 'pem' })); process.stdout.write(k.privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'));

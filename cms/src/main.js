// 入口。記事管理の画面と API は index.js、各サイトからの短縮URLの問い合わせは Links（インターネットからは直接呼べない）
import { WorkerEntrypoint } from 'cloudflare:workers';
import { go } from './links.js';
export { default } from './index.js';
export class Links extends WorkerEntrypoint {
  async go(site, path, info) { // 飛び先か null を返す。数えるのは返したあと。数えられなくても転送は止めない
    const r = await go(this.env, site, path, info); if (!r) return null;
    if (r.hit) this.ctx.waitUntil(r.hit.run().catch((e) => console.error(e.message))); return r.to;
  }
}

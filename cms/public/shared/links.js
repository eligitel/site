// 短縮URLの名前と飛び先の決まり。画面とサーバーが同じものを使う
export const NAME = 200, URLS = 2000, MEMO = 200;
// 空白は「-」にそろえる（前のサイトの住所と同じ）
export const linkName = (s) => String(s ?? '').trim().replace(/^https?:\/\/[^/]+/i, '').replace(/^\/+|\/+$/g, '').normalize('NFC').replace(/\s+/g, '-');
// 比べるときの形。大文字と小文字、全角と半角、空白と「-」は同じとみなす
export const linkKey = (s) => { let t = String(s ?? ''); try { t = decodeURIComponent(t); } catch { /* そのまま比べる */ } return t.normalize('NFKC').toLowerCase().replace(/[\s-]+/g, '-').replace(/^\/+|\/+$/g, ''); };
export const linkBad = {
  name: (n) => (!n ? '短い名前を入れてください' : n.length > NAME ? `短い名前は${NAME}文字までにしてください` : /[?#%\\<>"'`{}^|\u0000-\u001f]/.test(n) || /(^|\/)\.{1,2}(\/|$)|\/\//.test(n) ? '短い名前に使えない記号があります。英数字と「-」がおすすめです' : /^(api|_|404$|en$|en\/404$)/i.test(n) ? 'この名前は、サイトのしくみが使うので選べません' : ''),
  url: (s) => { if (!s) return '飛び先のURLを入れてください'; if (s.length > URLS) return '飛び先のURLが長すぎます'; if (/[\s\u0000-\u001f\\]/.test(s)) return '飛び先のURLに、空白や使えない記号が入っています'; if (s.startsWith('/')) { try { decodeURI(s); } catch { return '飛び先のURLの形が違います'; } return s.startsWith('//') ? '飛び先のURLの形が違います' : ''; } let u; try { u = new URL(s); } catch { return '飛び先は「https://」から入れてください'; } return !/^https?:$/.test(u.protocol) || u.username || u.password || !u.hostname.includes('.') ? '飛び先は「https://」から入れてください' : ''; },
  memo: (s) => (s.length > MEMO ? `メモは${MEMO}文字までにしてください` : ''),
  until: (s) => (!s || (/^\d{4}-\d\d-\d\d$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s) ? '' : '期限の日付の形が違います'),
};

// 本文のかんたんな書式をHTMLにする。サイトの組み立て（build.mjs）と、記事管理画面の見え方の確認で、同じものを使う
export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const okUrl = (u) => /^(https?:\/\/[^\s/]|mailto:[^\s]|tel:[+\d]|\/(?!\/)|#)/i.test(u);

// link(行き先) はリンク先を差しかえるとき、image(場所, 説明) は写真のHTMLを返すときに使う
// breaks: true なら、改行をそのまま改行にする（記事管理画面で書いた記事）
export function makeMd({ link = (u) => u, image = () => '' } = {}) {
  const inline = (s) => esc(s)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, u) => { const v = link(u); return okUrl(v) || !/^[a-z][a-z\d+.-]*:/i.test(v) ? `<a href="${v}"${/^https?:/.test(v) ? ' rel="noopener"' : ''}>${t}</a>` : t; })
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/\\([.*_#-])/g, '$1');
  function md(src, { title = '', breaks = false } = {}) {
    const out = [], lines = src.split('\n'); let p = [], n = 0;
    const flush = () => { if (p.length) { out.push('<p>' + p.map((l, i) => inline(l.replace(/\s+$/, '')) + ((breaks || / {2}$/.test(l)) && i < p.length - 1 ? '<br>' : '')).join('\n') + '</p>'); p = []; } };
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i]; let m;
      if (!l.trim()) { flush(); continue; }
      if ((m = l.match(/^(#{1,4})\s+(.*)$/))) { flush(); const h = Math.max(2, m[1].length); out.push(`<h${h} id="s${++n}">${inline(m[2])}</h${h}>`); continue; }
      if ((m = l.match(/^!\[([^\]]*)\]\(([^)]+)\)\s*$/))) { flush(); const f = image(m[2], m[1], title); if (f) out.push(f); continue; }
      if (/^\s*([-*]|\d+\.)\s+/.test(l)) {
        flush(); const items = [];
        while (i < lines.length && (/^\s*([-*]|\d+\.)\s+/.test(lines[i]) || (/^\s{2,}\S/.test(lines[i]) && items.length))) {
          const x = lines[i].match(/^(\s*)([-*]|\d+\.)\s+(.*)$/);
          if (x) items.push({ d: x[1].length >= 5 ? 2 : x[1].length ? 1 : 0, o: /\d/.test(x[2]), t: x[3] }); else items.at(-1).t += '\n' + lines[i].trim();
          i++;
          // 番号つきの一覧は、空行をはさんでも次の番号へ続ける
          if (i < lines.length && !lines[i].trim() && /^\s+([-*]|\d+\.)\s+/.test(lines[i + 1] || '')) i++;
        }
        i--;
        const li = (t) => t.split('\n').map((y) => inline(y.trim())).join('<br>');
        let k = 0;
        const list = (d) => { const t = items[k].o ? 'ol' : 'ul'; let h = `<${t}>`; while (k < items.length && items[k].d >= d) { h += `<li>${li(items[k].t)}`; k++; if (k < items.length && items[k].d > d) h += list(items[k].d); h += '</li>'; } return h + `</${t}>`; };
        out.push(list(0)); continue;
      }
      p.push(l);
    }
    flush();
    return out.join('\n');
  }
  return md;
}
// 「| 項目 | 内容 |」の形で続く行を表にする（JUSA と ETOC のサイトの組み立てと同じ見え方）
export const withTables = (md) => (src, o) => src.split(/\n\n(?=\|)|(?<=\|)\n\n/).map((b) => { if (!b.startsWith('|')) return md(b, o); const c = b.split('\n').map((r) => r.replace(/^\||\|\s*$/g, '').split('|').map((x) => x.trim())).filter((r) => !r.every((x) => /^:?-+:?$/.test(x))); return `<div class="tw"><table>${c.map((r, i) => `<tr>${r.map((x) => (c.length > 1 && !i ? `<th scope="col">${esc(x)}</th>` : `<td>${md(x, o).replace(/^<p>|<\/p>$/g, '')}</td>`)).join('')}</tr>`).join('')}</table></div>`; }).join('\n');

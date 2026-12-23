// 数式を組んで content/math.json に書き出す。サイトの組み立てには要らない（式を変えるときだけ使う）。
//   npm i @mathjax/src @mathjax/mathjax-stix2-font のあるフォルダで: node make.mjs <出力先 math.json>
// 組版: MathJax 4（Apache-2.0）。字形: STIX Two Math（SIL OFL 1.1）の輪郭をSVGの線として埋め込む。
import {createRequire} from 'node:module'; import {pathToFileURL} from 'node:url'; import fs from 'node:fs';
const rq = createRequire(process.cwd() + '/'), im = (p) => import(pathToFileURL(rq.resolve(p)));
const {mathjax} = await im('@mathjax/src/js/mathjax.js'), {TeX} = await im('@mathjax/src/js/input/tex.js'), {SVG} = await im('@mathjax/src/js/output/svg.js');
const {liteAdaptor} = await im('@mathjax/src/js/adaptors/liteAdaptor.js'), {RegisterHTMLHandler} = await im('@mathjax/src/js/handlers/html.js');
for (const p of ['base/Base', 'ams/Ams', 'html/Html']) await im(`@mathjax/src/js/input/tex/${p}Configuration.js`);
const {MathJaxStix2Font: Font} = await im('@mathjax/mathjax-stix2-font/js/svg.js');
const r = String.raw, a = (i) => r`\class{a${i}}{0.24}`, w = (i) => r`\class{w${i}}{${i ? '7.60' : '4.38'}}`;
const wv = (i) => r`e^{-${a(i)}t}\sin ${w(i)}t`, fr = (i) => r`\frac{${w(i)}}{(s+${a(i)})^2+${w(i)}^2}`;
const EQ = {
  def: r`\displaystyle F(s)=\int_{0}^{\infty} f(t)\,e^{-st}\,dt`,
  slice: r`s=j\omega`,
  now: r`\begin{aligned}f(t)&=${wv(0)}+${wv(1)}\\[.35em]F(s)&=${fr(0)}+${fr(1)}\end{aligned}`,
  _digits: r`0123456789.`,
};
const ad = liteAdaptor(); RegisterHTMLHandler(ad);
const doc = mathjax.document('', {InputJax: new TeX({packages: ['base', 'ams', 'html']}), OutputJax: new SVG({fontData: Font, fontCache: 'none', linebreaks: {inline: false}})});
const glyphs = {}, out = {};
for (const [k, tex] of Object.entries(EQ)) {
  let s = ad.innerHTML(await mathjax.handleRetriesFor(() => doc.convert(tex, {display: false}))).match(/<svg[\s\S]*<\/svg>/)[0];
  const [x, y, W, H] = s.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number);
  s = s.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '').replace(/<path ([^>]*)>(<\/path>)?/g, (_, at) => {
    const get = (n) => at.match(new RegExp(`(?:^| )${n}="([^"]*)"`))?.[1], c = get('data-c'), d = get('d'), t = get('transform') ? ` transform="${get('transform')}"` : '';
    let id = c.toLowerCase(), n = 0; while (glyphs[id] && glyphs[id] !== d) id = c.toLowerCase() + 'v' + ++n; // 同じ字で形が違うもの（大きい積分記号など）
    glyphs[id] = d; return `<use href="#g${id}"${t}/>`;
  });
  s = s.replace(/ (stroke|fill|stroke-width|data-(?!v)[\w-]+)="[^"]*"/g, '').replace(/ class="([aw][01])"/g, ' class="v" data-v="$1"').replace(/<(rect|line)([^>]*?)\/?>(<\/\1>)?/g, '<$1$2/>');
  for (let p; p !== s;) { p = s; s = s.replace(/<g[^>]*><\/g>/g, '').replace(/<use href="#g2061"[^>]*\/>/g, '').replace(/<g>(<use[^>]*\/>)<\/g>/g, '$1'); }
  if (k[0] !== '_') out[k] = {x, y, w: W, h: H, body: s};
}
for (const c of '0123456789.') if (!glyphs[c.charCodeAt(0).toString(16)]) throw Error('数字の字形がない ' + c);
const bad = Object.keys(glyphs).filter((k) => /^(3\d|2e)v/.test(k)); if (bad.length) throw Error('数字の字形が大きさで違う ' + bad);
const left = Object.values(out).map((o) => o.body).join('').match(/<(?!\/?g\b|use\b|rect\b|line\b)[^>]*>/g); if (left) throw Error('想定外の要素 ' + left[0]);
delete glyphs[2061];
fs.writeFileSync(process.argv[2], JSON.stringify({glyphs, eq: out}));
console.log(Object.keys(glyphs).join(' '), fs.statSync(process.argv[2]).size, Object.entries(out).map(([k, o]) => k + ' ' + (o.w / 1000).toFixed(2) + 'x' + (o.h / 1000).toFixed(2) + 'em').join(', '));

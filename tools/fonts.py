"""サイトで使っている文字だけを抜き出した、軽いフォントを作る（pip install fonttools brotli）。
元の書体: Sofia Sans Condensed（英字と数字の見出し、図の目もり）、Noto Sans JP（それ以外のすべて）。どちらもSIL Open Font License 1.1。
使い方: python3 tools/fonts.py <@fontsource/noto-sans-jp/files> <@fontsource/noto-sans/files> <@fontsource-variable/sofia-sans-condensed/files>（noto-sans は数式のギリシャ文字だけに使う）
記事に新しい漢字が増えても表示は崩れない（端末のフォントで補う）。ときどき作り直せばそろう。"""
import sys,glob,os
from fontTools.ttLib import TTFont
from fontTools import subset
L,G,A=sys.argv[1:4]; R=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..')
t=set(''.join(open(f,encoding='utf8').read() for f in glob.glob(R+'/content/**/*.m*',recursive=True)+[R+'/build.mjs',R+'/src/site.js']))
t|={chr(c) for c in list(range(0x20,0x7f))+list(range(0x3041,0x30ff))+list(range(0xff01,0xff5f))}
def cut(src,out):
    o=subset.Options(); o.flavor='woff2'; o.layout_features=['*']; o.notdef_outline=True
    f=subset.load_font(src,o); s=subset.Subsetter(o); s.populate(unicodes=[ord(c) for c in t]); s.subset(f)
    subset.save_font(f,out,o); print(os.path.basename(out),os.path.getsize(out)//1024,'KB',len(f.getBestCmap())); return set(f.getBestCmap())
for w in (400,700):
    c=cut(f'{L}/noto-sans-jp-japanese-{w}-normal.woff2',f'{R}/static/fonts/noto-jp-{w}.woff2')
cut(f'{A}/sofia-sans-condensed-latin-wght-normal.woff2',f'{R}/static/fonts/sofia-sans-condensed.woff2')
# 大文字の高さ（655/1000）を Noto Sans JP の英字（733/1000）にそろえ、和文に混じっても小さく見えないようにする
_p=f'{R}/static/fonts/sofia-sans-condensed.woff2'; _f=TTFont(_p); _f['head'].unitsPerEm=round(1000*655/733); _f.save(_p)
for w in (400,700):
    c|=cut(f'{L}/noto-sans-jp-latin-{w}-normal.woff2',f'{R}/static/fonts/noto-{w}.woff2')
# 上の2つに無い記号・異体字・数式のギリシャ文字は、細かく分かれたファイルから拾って1つにまとめる
from fontTools.merge import Merger; import tempfile
from fontTools.ttLib import TTFont
rest={x for x in t if ord(x) not in c and x.strip()}; got=set()
for w in (400,700):
    parts=[]; got=set()
    for f in sorted(glob.glob(f'{L}/noto-sans-jp-[0-9]*-{w}-normal.woff2'))+[f'{G}/noto-sans-greek-{w}-normal.woff2']:
        h={x for x in rest-got if ord(x) in TTFont(f,lazy=True).getBestCmap()}
        if not h: continue
        got|=h; o=subset.Options(); o.layout_features=[]; o.drop_tables+=['GSUB','GPOS','GDEF','STAT','vhea','vmtx','VORG','BASE']; g=subset.load_font(f,o); z=subset.Subsetter(o); z.populate(text=''.join(h)); z.subset(g); g.flavor=None
        q=tempfile.mktemp('.ttf'); g.save(q); parts.append(q)
    m=Merger().merge(parts); m.flavor='woff2'; out=f'{R}/static/fonts/noto-x-{w}.woff2'; m.save(out); print(os.path.basename(out),os.path.getsize(out)//1024,'KB',''.join(sorted(got)))
print('入っていない文字:',''.join(sorted(rest-got)))

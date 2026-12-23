"""数式を、SVGではなく「文字の並び」に直す（pip install fonttools brotli）。
  python3 tools/math/layout.py <@fontsource/stix-two-text/files>   … content/math.json（make.mjs の出力）→ static/fonts/math.woff2 と content/formula.json
SVGの viewBox による縮小がiPhoneで効かず、字が画面いっぱいに出たため。文字なら縮小の指定そのものが要らない。
字形は STIX Two Math（SIL OFL 1.1）の輪郭。名前を変えた派生フォント「Eq」にし、式で使う字だけを入れる。
すべて斜体にする。数字、小数点、sin、かっこは STIX Two Text Italic（SIL OFL 1.1）の本物の斜体。＋ ＝ − ∞ は斜体の字形が無い（立体と同じ形）ので、
同じ角度（12度）だけ、高さの中心を軸に傾ける。∫ はもとから斜めの形なのでそのまま。
上端から .8em が必ず基線になるよう、上下の寸法を 800/200 にそろえてある。"""
import json,math,os,re,sys
from fontTools.ttLib import TTFont
from fontTools.pens.transformPen import TransformPen
import xml.etree.ElementTree as ET
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.recordingPen import RecordingPen
from fontTools.svgLib.path import parse_path
R=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..'); M=json.load(open(R+'/content/math.json'))
assert not [k for k in M['glyphs'] if 'v' in k], '同じ字で形が2つある'
IT=TTFont(sys.argv[1]+'/stix-two-text-latin-400-italic.woff2'); ig,ic=IT.getGlyphSet(),IT.getBestCmap(); TAN=math.tan(math.radians(-IT['post'].italicAngle)); ITALIC='0123456789.sin()'; LEAN='+=−∞'
names=['.notdef'];gl={'.notdef':TTGlyphPen(None).glyph()};cm={32:'space'};mt={'.notdef':(500,0),'space':(250,0)};names.append('space');gl['space']=TTGlyphPen(None).glyph();lo=hi=0
for k,d in M['glyphs'].items():
    n='u'+k; ch=chr(int(k,16)); r=RecordingPen()
    if ch in ITALIC: ig[ic[ord(ch)]].draw(r)
    else:
        q=BoundsPen(None); parse_path(d,q); mid=(q.bounds[1]+q.bounds[3])/2; parse_path(d,TransformPen(r,(1,0,TAN,1,-TAN*mid,0)) if ch in LEAN else r)
    b=BoundsPen(None); r.replay(b); p=TTGlyphPen(None); r.replay(Cu2QuPen(p,.5,reverse_direction=False)); gl[n]=p.glyph(); names.append(n); cm[int(k,16)]=n
    adv=495 if re.fullmatch('3[0-9]',k) else 245 if k=='2e' else round(b.bounds[2]+40); mt[n]=(adv,round(b.bounds[0])); lo=min(lo,b.bounds[1]);hi=max(hi,b.bounds[3])
f=FontBuilder(1000,isTTF=True); f.setupGlyphOrder(names); f.setupCharacterMap(cm); f.setupGlyf(gl); f.setupHorizontalMetrics(mt); f.setupHorizontalHeader(ascent=800,descent=-200)
f.setupNameTable({'copyright':'Outlines from STIX Two Math and STIX Two Text Italic, Copyright 2001-2021 The STIX Fonts Project Authors','familyName':'Eq','styleName':'Regular','uniqueFontIdentifier':'Eq-1','fullName':'Eq','version':'Version 1.0','psName':'Eq','licenseDescription':'SIL Open Font License, Version 1.1','licenseInfoURL':'https://scripts.sil.org/OFL'})
f.setupOS2(version=4,sTypoAscender=800,sTypoDescender=-200,sTypoLineGap=0,usWinAscent=round(hi)+1,usWinDescent=round(-lo)+1,fsSelection=0b11000000); f.setupPost(); f.font.flavor='woff2'; f.font.save(R+'/static/fonts/math.woff2')
out={}
for k,e in M['eq'].items():
    it=[]; y0=-e['y']
    def walk(n,x,y,s,v):
        for t in re.findall(r'(\w+)\(([^)]*)\)',n.get('transform','')):
            a=[float(q) for q in re.split('[ ,]+',t[1])]
            if t[0]=='translate': x+=a[0]*s; y+=(a[1] if len(a)>1 else 0)*s
            elif t[0]=='scale': s*=a[0]
            else: raise SystemExit(t)
        if n.tag=='use':
            c=chr(int(n.get('href')[2:],16))
            if v is not None: v['c']+=c; v.setdefault('x',x); v.setdefault('y',y); v['s']=s
            else: it.append(dict(c=c,x=x,y=y,s=s))
        elif n.tag=='rect':
            w,h=float(n.get('width')),float(n.get('height')); it.append(dict(r=1,x=x+float(n.get('x',0))*s,y=y+(float(n.get('y',0))+h)*s,w=w*s,h=h*s))
        elif n.tag=='line': raise SystemExit('line')
        if n.get('data-v'):
            v=dict(c='',v=n.get('data-v')); it.append(v)
        for q in n: walk(q,x,y,s,v)
    b=re.sub(r'transform="scale\(1,-1\)"','',e['body']); walk(ET.fromstring('<g>'+b+'</g>'),0,0,1,None)
    z=lambda q:round(q/1000,4)
    # 上端からの位置（em）。字は自分の大きさを1とした値
    out[k]=dict(w=z(e['w']),h=z(e['h']),i=[dict(r=1,l=z(o['x']-e['x']),t=z(y0-o['y']),w=z(o['w']),h=z(o['h'])) if 'r' in o else dict(c=o['c'],s=round(o['s'],3),l=z((o['x']-e['x'])/o['s']),t=z((y0-o['y'])/o['s']-800),**({'v':o['v']} if 'v' in o else {})) for o in it])
# sin は斜体のほうが字幅が狭い。空いた分を両側に分けて並べ直す
adv=lambda c:ig[ic[ord(c)]].width/1000
for o in out.values():
    L=o['i']
    for a,b,c in zip(L,L[1:],L[2:]):
        if [q.get('c') for q in (a,b,c)]==['s','i','n']: a['l']=round(a['l']+.02,4); b['l']=round(a['l']+adv('s'),4); c['l']=round(b['l']+adv('i'),4)
json.dump(out,open(R+'/content/formula.json','w'),ensure_ascii=False,separators=(',',':'))
print(os.path.getsize(R+'/static/fonts/math.woff2'),'B',os.path.getsize(R+'/content/formula.json'),'B',out['slice'],[i for i in out['now']['i'] if 'r' in i or 'v' in i][:4],lo,hi)

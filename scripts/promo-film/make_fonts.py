# Title fonts for the 3D letters: Google Fonts TTF (OFL) -> one weight, overlaps removed -> three.js typeface JSON.
# usage: python make_fonts.py <fonts-dir>   (needs Montserrat-var.ttf and Unbounded-var.ttf there; pip: fonttools skia-pathops)
import sys,json
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont,OverlapMode
from fontTools.pens.basePen import BasePen
D=sys.argv[1].rstrip("/")+"/"
CH="".join(map(chr,range(32,127)))+"".join(map(chr,range(0x410,0x450)))+"ЁёӘәҒғҚқҢңӨөҰұҮүҺһІі№«»—–·…’“”₸★✓→°"
class P(BasePen):
    def __init__(s,g):super().__init__(g);s.o=[]
    def _moveTo(s,p):s.o+=["m",*map(round,p)]
    def _lineTo(s,p):s.o+=["l",*map(round,p)]
    def _qCurveToOne(s,c,p):s.o+=["q",round(p[0]),round(p[1]),round(c[0]),round(c[1])]
    def _curveToOne(s,a,b,p):s.o+=["b",round(p[0]),round(p[1]),round(a[0]),round(a[1]),round(b[0]),round(b[1])]
    def _closePath(s):pass
for src,w,out in [("Montserrat",800,"mont800"),("Montserrat",600,"mont600"),("Unbounded",700,"unb700")]:
    f=instantiateVariableFont(TTFont(D+src+"-var.ttf"),{"wght":w},overlap=OverlapMode.REMOVE)
    gs,cm,hm=f.getGlyphSet(),f.getBestCmap(),f["hmtx"];G={}
    for c in CH:
        if ord(c) not in cm:continue
        pen=P(gs);gs[cm[ord(c)]].draw(pen);adv=hm[cm[ord(c)]][0];xs=[v for i,v in enumerate(pen.o) if not isinstance(v,str)]
        G[c]={"ha":adv,"x_min":0,"x_max":adv,"o":" ".join(map(str,pen.o))}
    h=f["hhea"];json.dump({"glyphs":G,"familyName":out,"ascender":h.ascent,"descender":h.descent,"underlinePosition":-100,"underlineThickness":50,"boundingBox":{"xMin":0,"xMax":1000,"yMin":h.descent,"yMax":h.ascent},"resolution":f["head"].unitsPerEm},open(D+out+".json","w",encoding="utf-8"),ensure_ascii=False)
    f.save(D+out+".ttf");print(out,len(G),"glyphs, cap height",f["OS/2"].sCapHeight,"/",f["head"].unitsPerEm)

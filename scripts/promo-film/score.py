# Original trailer score: written here as notes on the 120 BPM grid, played by FluidSynth with the FluidR3 GM soundfont (MIT licence),
# plus synthesized hits, risers and room tone. No samples of other music. usage: FILM=<workdir> python score.py <ru|kk|en>  -> $FILM/music-<lang>.wav (stereo, 48 kHz)
import os,sys,json,subprocess,numpy as np,mido,soundfile as sf
from scipy.signal import butter,sosfilt,fftconvolve
SR=48000;W=os.environ["FILM"];LANG=sys.argv[1];TOT=104.0;N=int(SR*(TOT+1));rng=np.random.default_rng(7);SF="/usr/share/sounds/sf2/FluidR3_GM.sf2"
PPQ=480;tk=lambda t:int(round(t*2*PPQ))  # 120 BPM: a beat is 0.5 s
NM={"C":0,"D":2,"E":4,"F":5,"G":7,"A":9,"B":11}
def n(s):
    a=NM[s[0]];i=1
    if s[1]=="b":a-=1;i=2
    elif s[1]=="#":a+=1;i=2
    return a+12*(int(s[i:])+1)
class Part:
    def __init__(s,name,prog,ch,gain=1.0,pan=0.0,rev=.3):s.name,s.prog,s.ch,s.gain,s.pan,s.rev=name,prog,ch,gain,pan,rev;s.ev=[]
    def note(s,t,d,p,v):
        for q in ([p] if isinstance(p,(int,str)) else p):
            q=n(q) if isinstance(q,str) else q;s.ev+=[(t,1,q,int(max(1,min(127,v)))),(t+d,0,q,0)]
    def cc(s,t0,t1,a,b,c=11):
        for i in range(25):s.ev.append((t0+(t1-t0)*i/24,2,c,int(a+(b-a)*i/24)))
    def render(s):
        if not s.ev:return np.zeros((N,2))
        m=mido.MidiFile(ticks_per_beat=PPQ);tr=mido.MidiTrack();m.tracks.append(tr);tr.append(mido.MetaMessage("set_tempo",tempo=500000));tr.append(mido.Message("program_change",program=s.prog,channel=s.ch));tr.append(mido.Message("control_change",control=7,value=110,channel=s.ch));tr.append(mido.Message("control_change",control=91,value=0,channel=s.ch));last=0
        for t,k,a,b in sorted(s.ev,key=lambda e:(e[0],e[1] if e[1]!=2 else -1)):
            d=tk(t)-last;last=tk(t)
            tr.append(mido.Message("control_change",control=a,value=b,channel=s.ch,time=d) if k==2 else mido.Message("note_on" if k else "note_off",note=a,velocity=b,channel=s.ch,time=d))
        f=f"{W}/mid-{LANG}-{s.name}";m.save(f+".mid");subprocess.run(["fluidsynth","-ni","-g","0.55","-r",str(SR),"-R","0","-C","0","-F",f+".wav",SF,f+".mid"],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        x,_=sf.read(f+".wav",dtype="float64");os.remove(f+".mid");os.remove(f+".wav");x=x[:N];return np.pad(x,((0,N-len(x)),(0,0)))
P={k:Part(k,*a) for k,a in dict(
 cel=(48,0,1.0,.25,.35),lowstr=(43,1,1.15,.15,.3),stac=(45,2,.9,-.3,.35),trem=(44,3,.75,0,.45),hiS=(48,4,.85,-.25,.45),horn=(60,5,1.05,-.2,.45),brass=(61,6,.95,.2,.4),tromb=(57,7,1.0,.15,.35),tuba=(58,8,1.05,0,.3),
 choir=(52,10,1.1,0,.6),choir2=(53,11,.8,0,.6),timp=(47,12,1.25,.05,.45),taiko=(116,13,1.5,0,.45),piano=(0,14,1.0,-.1,.5),cele=(8,15,.8,.3,.6),tub=(14,0,.9,.1,.6)).items()}
drum=Part("drum",0,9,1.0,0,.4)
B=.5
def pad(t,d,ch,v=80,parts=("cel","lowstr"),lo=None):
    for p in parts:P[p].note(t,d-.03,ch,v)
    if lo:P["lowstr"].note(t,d-.03,lo,v)
def osti(t,bars,pat,v=78,part="stac",step=.25,acc=(1.25,.8,.95,.8),grow=1.0):
    k=int(bars*2/step)
    for i in range(k):P[part].note(t+i*step,step*.8,pat[i%len(pat)],v*acc[i%4]*(1+(grow-1)*i/k))
def taikos(t,bars,pat,v=100,grow=1.0):
    k=int(bars*8)
    for i in range(k):
        q=pat[i%len(pat)]
        if q:P["taiko"].note(t+i*.25,.4,[38,41,36][q%3],v*(1 if q<3 else .7)*(1+(grow-1)*i/k))
def hitm(t,ch,d=1.2,v=118,low="D1"):
    P["brass"].note(t,d,ch,v);P["tromb"].note(t,d,[c-12 for c in map(n,ch[:2])],v);P["tuba"].note(t,d,n(low)+12,v);P["horn"].note(t,d,ch,v-6);P["timp"].note(t,.6,n(low)+12,v);P["taiko"].note(t,.7,36,127);P["trem"].note(t,d*.8,ch,v-20);drum.note(t,1.5,49,96);drum.note(t,.6,36,120)
# ---- cold open: D drone, cluster, clock; each language keeps its own colour
P["lowstr"].note(0,6,"D2",46);P["lowstr"].cc(0,3,10,92);P["cel"].note(1.5,4.4,["D3","A3"],38);P["choir2"].note(3,2.9,["D4","Eb4"],34)
for i,(t,p) in enumerate([(1.0,"A5"),(2.5,"F5"),(4.0,"Eb5"),(5.0,"D5")]):P["piano"].note(t,2.4,p,46 if LANG!="kk" else 40)
if LANG=="kk":[P["tub"].note(t,3,"D4",34) for t in (0.5,3.0)]
for k,(t,c) in enumerate([(6,["D2","Eb3","A3"]),(8,["D2","E3","Bb3"]),(10,["D2","F3","B3"])]):
    P["trem"].note(t,1.95,c,62+k*10);P["lowstr"].note(t,1.9,"D1" if k else "D2",80+k*8);P["timp"].note(t,.8,"D2",92+k*8);P["taiko"].note(t,.7,36,96+k*8);P["choir2"].note(t,1.9,[n("D4")+k,n("Eb4")+k,n("A4")+k],44+k*8);osti(t,1,["D3","D3","Eb3","D3"],50+k*12,step=.125 if k==2 else .25)
for i in range(4):hitm(12+i*.5,["D3","Ab3","Eb4"],.42,112+i*3)
P["trem"].note(12,2,["D4","Eb4","Ab4"],86);P["trem"].cc(12,14,70,120)
P["lowstr"].note(14,3.7,["D1","D2"],96);P["choir"].note(14,3.7,["D3","A3","F4"],72);P["choir"].cc(14,17.6,60,118);P["trem"].note(14,3.7,["D4","F4","Bb4"],70);P["trem"].cc(14,17.6,40,120);P["horn"].note(14,1.9,"D3",80);P["horn"].note(16,1.7,"Eb3",92);osti(14,1.85,["D3","A3","D3","Bb3"],64,grow=1.6);taikos(14,1.75,[1,0,0,0,1,0,3,3],80,1.35);P["timp"].note(14,.8,"D2",115)
# ---- turn: silence, one line of notes
for t,p,v in [(20.5,"D5",44),(21.0,"A5",46),(21.5,"D6",48),(22.0,"F#5",50),(22.5,"A5",54),(23.0,"D6",60)]:P["piano"].note(t,2.2,p,v);P["cele"].note(t,2,p,v-12)
P["hiS"].note(21.5,2.45,["A4","D5"],50);P["hiS"].cc(21.5,23.9,20,118);P["trem"].note(22.5,1.45,["A4","D5","F#5"],64);P["trem"].cc(22.5,23.9,10,122)
# ---- logo: D major, full orchestra
hitm(24,["D4","F#4","A4","D5"],1.9);pad(24,2,["D3","A3","D4","F#4"],104,("cel","hiS"),"D2");pad(26,2,["Bb2","F3","Bb3","D4"],104,("cel","hiS"),"Bb1");pad(28,1,["G2","D3","G3","B3"],100,("cel","hiS"),"G1");pad(29,1,["A2","E3","A3","C#4"],104,("cel","hiS"),"A1")
for a,c in [(24,["D4","A4","D5"]),(26,["Bb3","F4","D5"]),(28,["G3","D4","B4"]),(29,["A3","E4","C#5"])]:P["choir"].note(a,1.95 if a<28 else .97,c,104)
for t,d,p in [(24.5,1,"A4"),(25.5,.5,"D5"),(26,1.5,"F5"),(27.5,.5,"D5"),(28,.9,"B4"),(29,.95,"C#5")]:P["horn"].note(t,d,p,108);P["brass"].note(t,d,p,92)
hitm(26,["Bb3","D4","F4"],1.5,108,"Bb1");taikos(24,3,[1,0,3,0,1,3,1,0],100);P["cele"].note(24,2,["D6","F#6"],60)
# ---- AI: pulse
CH=[("D2",["D3","F3","A3"]),("Bb1",["D3","F3","Bb3"]),("F2",["C3","F3","A3"]),("C2",["C3","E3","G3"])]
for i,t in enumerate([30,31.5,33,34.75]):
    b,c=CH[i];d=[1.5,1.5,1.75,1.75][i];pad(t,d,c,58,("cel",),b);osti(t,d/2,[c[0],c[2],n(c[1])+12,c[2]],62+i*4)
for t,p in [(30.5,"A5"),(31.25,"D6"),(32,"C6"),(33,"A5"),(34.25,"G5"),(35,"C6")]:P["cele"].note(t,1.6,p,48);P["piano"].note(t,1.6,p,40)
taikos(30,3.2,[1,0,0,3],56,1.3)
# ---- emergency
for t in (36.5,37.5,38.5):P["timp"].note(t,.5,"D2",120);P["timp"].note(t+.25,.5,"D2",96);P["taiko"].note(t,.5,36,122);P["tromb"].note(t,.45,["D2","Ab2"],112);P["tuba"].note(t,.45,"D2",112)
P["trem"].note(36.5,3.4,["D4","Eb4","A4"],84);P["trem"].cc(36.5,39.9,80,122);osti(36.5,1.72,["D3","D3","Eb3","D3"],84,step=.125,grow=1.2)
# ---- booking: the theme
TH=[(40,"D2",["D3","F3","A3","D4"]),(42,"Bb1",["D3","F3","Bb3","D4"]),(44,"F2",["C3","F3","A3","C4"]),(46,"C2",["C3","E3","G3","C4"]),(48,"G1",["D3","G3","Bb3","D4"]),(49,"A1",["C#3","E3","A3","C#4"])]
for i,(t,b,c) in enumerate(TH):
    d=2 if t<48 else 1;pad(t,d,c,74+i*3,("cel",),b);osti(t,d/2,[c[0],c[2],c[3],c[2],n(c[1])+12,c[2],c[3],c[2]],76+i*4,step=.25)
MEL=[(40,1.5,"A4"),(41.5,.5,"D5"),(42,1,"F5"),(43,.5,"E5"),(43.5,.5,"D5"),(44,1.5,"C5"),(45.5,.5,"A4"),(46,1,"G4"),(47,1,"C5"),(48,1,"D5"),(49,.95,"E5")]
for t,d,p in MEL:P["horn"].note(t,d*.97,p,84);P["hiS"].note(t,d*.97,[p],78);P["hiS"].note(t,d*.97,n(p)+12,60)
taikos(40,5,[1,0,3,0,2,0,3,3],78,1.35);[drum.note(t,1.2,49,70) for t in (40,44,48)];P["timp"].note(40,.6,"D2",110)
P["trem"].note(50,1.95,["A3","E4","A4","C#5"],92);P["trem"].cc(50,51.9,40,125);P["choir"].note(50,1.95,["A3","E4","A4"],84);P["choir"].cc(50,51.9,40,122);P["lowstr"].note(50,1.95,"A1",96);taikos(50,1,[1,3,1,3,1,1,1,1],84,1.5)
# ---- the flight: the same theme, wide
FL=[(52,"D2",["D3","A3","D4","F#4"]),(54,"G1",["D3","G3","B3","D4"]),(56,"D2",["D3","F#3","A3","D4"]),(58,"Bb1",["D3","F3","Bb3","D4"]),(60,"C2",["E3","G3","C4","E4"]),(64,"D2",["D3","A3","D4","F#4"]),(65.5,"Bb1",["D3","F3","Bb3","F4"]),(67,"G1",["D3","G3","Bb3","D4"]),(68.5,"A1",["E3","A3","C#4","E4"])]
for i,(t,b,c) in enumerate(FL):
    d=[2,2,2,2,1,1.5,1.5,1.5,1.5][i];big=t in(52,64);pad(t,d,c,92,("cel","hiS"),b);P["choir"].note(t,d*.98,[n(c[0])+12,n(c[2]),n(c[3])],92 if t<60 else 100);osti(t,d/2,[c[0],c[2],c[3],c[2]],84,step=.25)
    if big:hitm(t,c[1:],1.4,112,b[:-1]+"1")
for t,d,p in [(52,1.5,"A4"),(53.5,.5,"D5"),(54,1.5,"B4"),(55.5,.5,"D5"),(56,1,"F#5"),(57,1,"E5"),(58,1.5,"F5"),(59.5,.5,"D5"),(60,.95,"C5"),(64,1,"D5"),(65,.5,"F#5"),(65.5,1.5,"F5"),(67,1,"D5"),(68,.5,"F5"),(68.5,1.4,"E5")]:P["horn"].note(t,d*.98,p,104);P["brass"].note(t,d*.98,p,84);P["hiS"].note(t,d*.98,n(p)+12,84)
taikos(52,4.4,[1,0,3,3,2,0,3,0],92);taikos(64,2.6,[1,3,1,3,2,3,1,3],100,1.25)
P["cel"].note(61,2.9,["A3","D4"],60);P["cel"].cc(61,63.9,60,118);P["cel"].cc(63.95,64,118,118);P["trem"].note(62.5,1.45,["A4","D5"],66);P["trem"].cc(62.5,63.9,20,122);[P["cele"].note(61+i*.5,1,["D6","A5"][i%2],44) for i in range(5)]
P["trem"].note(68.5,1.45,["E4","A4","C#5","E5"],100);P["trem"].cc(68.5,69.9,60,127)
# ---- montage: a hit on every bar, then on every beat
MO=[(70,"D2",["D4","F4","A4"]),(72,"Bb1",["D4","F4","Bb4"]),(74,"F2",["C4","F4","A4"]),(76,"C2",["C4","E4","G4"])]
for i,(t,b,c) in enumerate(MO):hitm(t,c,.9,110+i*2,b[:-1]+"1");pad(t,2,[n(x)-12 for x in c],82,("cel",),b);osti(t,1,[n(c[0])-12,n(c[2])-12,c[0],n(c[2])-12],92,step=.125 if i>1 else .25);P["choir"].note(t,1.9,c,84)
taikos(70,4,[1,3,2,3,1,1,2,3],96,1.2)
for i in range(8):
    b,c=[("D2",["D4","F4","A4"]),("D2",["D4","F4","A4"]),("Bb1",["D4","F4","Bb4"]),("Bb1",["D4","F4","Bb4"]),("G1",["D4","G4","Bb4"]),("G1",["D4","G4","Bb4"]),("A1",["E4","A4","C#5"]),("A1",["E4","A4","C#5"])][i];t=78+i*.5;hitm(t,c,.32,106+i*2,b[:-1]+"1")
osti(78,2,["D4","A3","D4","F4"],96,step=.125,grow=1.25)
for i in range(32):drum.note(78+i*.125,.1,38,30+i*2.4)
for t,b,c in [(82,"Bb1",["Bb3","D4","F4","Bb4"]),(83.5,"C2",["C4","E4","G4","C5"]),(85,"D2",["D4","F#4","A4","D5"])]:
    d=1.5 if t<85 else .95;hitm(t,c,d*.95,118,b[:-1]+"1");pad(t,d,[n(x)-12 for x in c],104,("cel","hiS"),b);P["choir"].note(t,d*.98,c,112);osti(t,d/2,[n(c[0])-12,n(c[2])-12,c[0],n(c[2])-12],96,step=.125)
taikos(82,2,[1,3,1,3,1,1,1,3],108)
# ---- the clinic: calm pulse
for t,b,c in [(86,"D2",["D3","A3","D4","F#4"]),(88,"G1",["D3","G3","B3","D4"]),(90,"A1",["E3","A3","C#4","E4"])]:pad(t,2,c,66,("cel",),b);osti(t,1,[c[0],c[2],c[3],c[2]],70)
for t,p in [(86.5,"A5"),(87.5,"D6"),(88.5,"B5"),(89.5,"D6"),(90.5,"C#6"),(91.25,"E6")]:P["cele"].note(t,1.4,p,52);P["piano"].note(t,1.4,p,46)
taikos(86,3,[1,0,0,3,2,0,3,0],60,1.4);P["trem"].note(91,.95,["E4","A4","C#5"],80);P["trem"].cc(91,91.95,40,125)
# ---- numbers
for t,c,b,d in [(92,["D4","F#4","A4","D5"],"D1",1.85),(93.95,["Bb3","D4","F4","Bb4"],"Bb1",.9),(94.95,["C4","E4","G4","C5"],"C1",1.2)]:hitm(t,c,d,120,b);P["choir"].note(t,d,c,112);pad(t,d,[n(x)-12 for x in c],100,("cel",))
taikos(92,1.9,[1,3,1,3,1,3,1,1],104,1.15);osti(92,2,["D4","A3","D4","F#4"],92,step=.125)
# ---- final: wide D major, then the four-note signature
hitm(97,["D4","F#4","A4","D5"],3.2,120);P["lowstr"].note(97,6.2,["D1","D2"],96);P["cel"].note(97,6.4,["D3","A3","D4","F#4"],86);P["hiS"].note(97,6.4,["A4","D5"],70);P["choir"].note(97,5.8,["D4","A4","F#5"],92)
for p in ("lowstr","cel","hiS","choir"):P[p].cc(100.5,103.4,118,18)
for t,p in [(98.5,"D5"),(99,"A5"),(99.5,"D6"),(100,"F#6"),(102,"D6")]:P["piano"].note(t,3,p,54);P["cele"].note(t,3,p,46)
for p in P.values():p.cc(0,.01,110,110) if not any(e[1]==2 and e[0]<1 for e in p.ev) else None
# a controller set by one crescendo must not mute the next entry
for p in P.values():
    ends=sorted({round(e[0],3) for e in p.ev if e[1]==1});cres=sorted({round(e[0],3) for e in p.ev if e[1]==2})
    for t in ends:
        if not any(abs(t-c)<.02 for c in cres) and t>0:
            # inside a running crescendo? then leave it
            prev=[c for c in cres if c<t];nxt=[c for c in cres if c>t]
            if prev and nxt and nxt[0]-prev[-1]<.4:continue
            p.ev.append((t-.002,2,11,112))
from concurrent.futures import ThreadPoolExecutor
parts=[p for p in [*P.values(),drum] if p.ev]
with ThreadPoolExecutor(4) as ex:au=list(ex.map(lambda p:p.render(),parts))
def bp(x,lo=None,hi=None,o=2):
    if lo:x=sosfilt(butter(o,lo,"high",fs=SR,output="sos"),x,axis=0)
    if hi:x=sosfilt(butter(o,hi,"low",fs=SR,output="sos"),x,axis=0)
    return x
def hallir(sec=2.8,pre=.022,lp=5200,seed=1):
    r=np.random.default_rng(seed);m=int(sec*SR);t=np.arange(m)/SR;x=r.standard_normal((m,2))*np.exp(-t*6.9/sec)[:,None];x=bp(x,140,lp);x[:int(.004*SR)]*=.2;x=np.pad(x,((int(pre*SR),0),(0,0)));return x/np.sqrt((x**2).sum(0))
IR=hallir();dry=np.zeros((N,2));send=np.zeros((N,2))
for p,x in zip(parts,au):
    l,r=np.cos((p.pan+1)*np.pi/4)*1.414,np.sin((p.pan+1)*np.pi/4)*1.414;y=x*p.gain*[l,r];dry+=y;send+=y*p.rev
wet=np.stack([fftconvolve(send[:,i],IR[:,i])[:N] for i in (0,1)],1);orch=dry*.8+wet*1.25;orch=bp(orch,28)
# ---- synthesized effects
fx=np.zeros((N,2))
def put(t,x,g=1.0,pan=0.0):
    x=np.asarray(x);x=np.stack([x*np.cos((pan+1)*np.pi/4)*1.414,x*np.sin((pan+1)*np.pi/4)*1.414],1) if x.ndim==1 else x;i=int(t*SR);e=min(N,i+len(x));
    if i<0:x=x[-i:];i=0
    fx[i:e]+=x[:e-i]*g
T=lambda d:np.arange(int(d*SR))/SR
def boom(d=2.4,f0=92,f1=34,dr=2.2):
    t=T(d);f=f1+(f0-f1)*np.exp(-t*11);x=np.sin(2*np.pi*np.cumsum(f)/SR)*np.exp(-t*2.3);c=rng.standard_normal(len(t))*np.exp(-t*46);return np.tanh((x+.35*bp(c,300,5200))*dr)*.62
def braam(d=2.4,root=36.7,g=1):
    t=T(d);x=np.zeros((len(t),2))
    for k,(m,a) in enumerate([(1,1),(2,.8),(3,.55),(4,.34),(1.4983,.5),(2.9966,.3)]):
        for s in (0,1):
            for det in (-.35,.2,.5):x[:,s]+=a*(2*((t*root*m*(1+det*.006*(1 if s else -1))+rng.random())%1)-1)
    e=np.minimum(1,t/.035)*np.exp(-t*1.35);cut=np.clip(260+3600*np.exp(-t*3.2),200,6000);y=np.zeros_like(x);st=np.zeros(2);a_=1-np.exp(-2*np.pi*cut/SR)
    for blk in range(0,len(t),256):
        lo=bp(x[blk:blk+256],None,None);k=a_[min(blk,len(a_)-1)]
        for i in range(len(lo)):st+=k*(lo[i]-st);y[blk+i]=st
    return np.tanh(y*.55)*e[:,None]*.6*g
def noise(d):return rng.standard_normal((int(d*SR),2))
def riser(d,lo=300,hi=7000,p=2.2):
    x=noise(d);t=T(d)/d;out=np.zeros_like(x);K=24;L=len(x)//K+1
    for k in range(K):
        a=max(0,k*L-2000);b=min(len(x),(k+1)*L);f=lo*(hi/lo)**(k/K);y=bp(x[a:b],f*.6,min(f*1.8,20000));out[k*L:b]=y[k*L-a:]
    s=np.sin(2*np.pi*np.cumsum(110*(2**(t*2.2)))/SR);return (out*1.4+s[:,None]*.10)*(t**p)[:,None]
def whoosh(d=.7,lo=250,hi=4200):
    t=T(d)/d;x=noise(d);e=np.sin(np.pi*t**.8)**2;a=bp(x,lo,hi);pn=np.stack([np.cos(t*np.pi/2),np.sin(t*np.pi/2)],1);return a*e[:,None]*pn*.9
def heart(g=1):
    t=T(.34);a=np.sin(2*np.pi*(58-22*t)*t)*np.exp(-t*17);x=np.zeros(int(.75*SR));x[:len(a)]+=a;x[int(.23*SR):int(.23*SR)+len(a)]+=a*.7;return np.tanh(x*2.2)*g
def tick(f=2600):
    t=T(.05);return np.sin(2*np.pi*f*t)*np.exp(-t*130)+.4*bp(rng.standard_normal(len(t)),3000)*np.exp(-t*220)
def ding(f=1318,d=1.8):
    t=T(d);return sum(a*np.sin(2*np.pi*f*m*t)*np.exp(-t*k) for m,a,k in [(1,1,2.6),(2.01,.5,4),(3.02,.22,6),(.5,.25,3)])*.4
def rev(x):return x[::-1]
room=bp(noise(20.2),40,190)*1.1+bp(noise(20.2),2200,5200)*.016;t=T(20.2);room*=(np.minimum(1,t/2)*np.where(t<17.8,1,np.exp(-(t-17.8)*7)))[:,None];put(0,room,.10)
hb=[.4,1.5,2.6,3.7,4.7,5.55];[put(t,heart(),.34) for t in hb];[put(t,heart(),.42) for t in (14.2,15.1,15.9,16.6,17.2)];put(18.35,heart(),.55);put(19.35,heart(),.34)
if LANG=="ru":
    r=bp(noise(6),900,9000)*.055;r*=(np.minimum(1,T(6)/.8)*np.minimum(1,(6-T(6))/.12))[:,None];put(0,r);[put(2.5+i*.085,tick(1900+rng.random()*900),.045) for i in range(22)];put(4.55,ding(740,1.0),.10)
if LANG=="kk":
    hum=np.sin(2*np.pi*100*T(6))*.03+np.sin(2*np.pi*200*T(6))*.022+np.sin(2*np.pi*300*T(6))*.01;put(0,hum);[put(3.72+i*.105,boom(.25,160,70,1.4),.17) for i in range(15)];[put(.7+i*.52,bp(rng.standard_normal(int(.09*SR)),200,1500)*np.exp(-T(.09)*60),.16,(-1)**i*.25) for i in range(10)]
def ring(t0,k=2):
    for j in range(k):
        t=T(.42);x=(np.sin(2*np.pi*425*t)+.5*np.sin(2*np.pi*850*t))*np.minimum(1,t/.01)*np.minimum(1,(.42-t)/.02);put(t0+j*.62,bp(x,300,3400),.085)
if LANG=="en":[ring(t) for t in (.5,2.5,4.5)];[put(5.4+i*.16,np.sin(2*np.pi*480*T(.09)),.07) for i in range(4)]
if LANG=="ru":ring(8.1,2);[put(9.45+i*.16,np.sin(2*np.pi*480*T(.09)),.07) for i in range(4)]
if LANG=="kk":[put(8+i*.077,tick(1500),.06) for i in range(20)];put(9.55,ding(523,1),.12)
for t,g in [(6,.55),(8,.6),(10,.68)]:put(t,boom(),g);put(t-.35,whoosh(.5),.22)
for i in range(4):put(12+i*.5,boom(1.0,120,42,3),.72);put(12+i*.5,braam(.9),.30)
put(14,boom(3.2,80,30),.8);put(14,braam(3.4),.42);r=riser(3.7,200,5200);r*=np.minimum(1,(3.7-T(3.7))/.03)[:,None];put(14,r,.36);put(17.7,bp(noise(.05),200,2500)*np.exp(-T(.05)*80)[:,None],.4)
put(20.25,whoosh(3.3,900,9000),.10);r=riser(2.6,500,11000,3);put(21.4,r,.42);[put(23.99-1.6,rev(boom(1.6,70,40,1.4)),.35)]
put(24,boom(4.2,110,28,3),1.0);put(24,braam(3.2,36.7),.52);put(24,bp(noise(2.6),1500,14000)*np.exp(-T(2.6)*2.6)[:,None],.16);put(26.0,boom(2,80,36),.5)
put(30,boom(1.6,80,40),.55);put(33.85,whoosh(.45,600,8000),.25);put(33.95,ding(1568,1.4),.15);[put(30.6+i*.07,tick(2100+rng.random()*800),.05) for i in range(36)]
put(36.5,boom(1.6,120,40,3),.8);put(36.5,braam(1.9,36.7),.34);put(37.5,boom(1,100,40),.55);put(38.5,boom(1,100,40),.55)
for i in range(6):t=T(.42);put(36.6+i*.56,np.sin(2*np.pi*np.cumsum(np.where(t<.21,988,740))/SR)*np.minimum(1,t/.01)*np.minimum(1,(.42-t)/.02),.022)
put(39.5,whoosh(.6),.35);put(40,boom(2,90,38),.65);put(41.55,ding(1174,1.2),.17);[put(43.15+i*.14,boom(.3,220,110,1.5),.16) for i in range(3)];put(44.55,ding(1568,1.2),.16);put(45.35,whoosh(.5,500,7000),.2);put(45.95,ding(1318,1.8),.21);put(46.08,ding(1975,1.6),.14);put(47.55,ding(1174,1.6),.19)
put(50,riser(2.0,300,12000,2.4),.52);put(52,boom(3.6,105,30,3),.95);put(52,braam(2.6,36.7),.42);put(54.6,whoosh(1.1,200,2400),.22);put(55.55,whoosh(.55),.38);put(56,boom(1.6,80,38),.5)
put(61,ding(1046,2.2),.24);put(61.05,ding(1318,2.0),.14);t=T(2.0);put(61.1,np.sin(2*np.pi*np.cumsum(52+16*np.sin(np.pi*t/2)**2)/SR)*np.sin(np.pi*t/2)**.7,.13);put(63.0,ding(1318,1.8),.22);put(63.1,whoosh(.8,300,3200),.22)
put(64,boom(2.4,100,34,2.8),.85);put(64.6,whoosh(1.5,200,3000),.32);put(65.4,whoosh(1.4,200,3600),.32);put(67.2,ding(1568,2.0),.17);put(67.75,riser(2.25,400,13000,2.6),.5);put(70,boom(3,115,32,3),.95);put(70,bp(noise(1.6),1800,14000)*np.exp(-T(1.6)*3.4)[:,None],.15)
for t in (72,74,76):put(t,boom(1.6,105,36,2.6),.7);put(t-.28,whoosh(.42),.3)
for i in range(8):put(78+i*.5,boom(.8,125,44,3),.62);put(78+i*.5-.12,whoosh(.2,700,9000),.26)
put(80.0,riser(2.0,500,12000,2.2),.36);put(82,boom(3.4,110,29,3),.95);put(82,braam(2.8,29.14),.42);put(83.2,whoosh(.7),.26);put(85.0,riser(1.0,800,12000,2),.28)
put(86,boom(1.6,80,40),.45);put(87.0,whoosh(.45,500,7000),.2);put(88.1,whoosh(.45,500,7000),.2);put(89.3,whoosh(.45,500,7000),.2);[put(89.5+i*.09,tick(1500+i*170),.08) for i in range(6)];put(91.0,riser(1.0,500,11000,2.2),.4)
for t,g in [(92,.95),(93.95,.8),(94.95,.85)]:put(t,boom(2,115,34,3),g);put(t,braam(1.3,36.7),.34)
put(96.2,rev(boom(.8,70,42,1.2)),.3);put(97,boom(4.6,105,27,3),1.0);put(97,braam(3.4,36.7),.46);put(97,bp(noise(3),1500,14000)*np.exp(-T(3)*2.2)[:,None],.13)
fw=np.stack([fftconvolve(fx[:,i],IR[:,i])[:N] for i in (0,1)],1);
# levels of the two buses, automation, cuts to silence
orch*=.30/np.sqrt((orch[int(52*SR):int(60*SR)]**2).mean());fxb=fx+fw*.30
g=np.ones(N);tt=np.arange(N)/SR
def lev(a,b,v,f=.25):
    global g
    m=np.clip(np.minimum((tt-a)/f,(b-tt)/f),0,1);g=g*(1-m)+v*m
lev(0,6,1.9,.4);lev(6,12,1.35,.1);lev(20.2,23.9,1.8,.2);lev(30,36.4,1.15,.2);lev(61,63.9,1.4,.2);lev(86,91.8,1.12,.2)
mus=orch*g[:,None]+fxb*.95
for a,b in [(17.72,20.15),(96.28,96.98)]:
    k=np.ones(N);i,j=int(a*SR),int(b*SR);f=int(.06*SR);k[i:j]=0;k[i-f:i]=np.linspace(1,0,f);k[j:j+f]=np.linspace(0,1,f);keep=np.zeros(N);keep[i:j]=1;mus=mus*k[:,None]+fxb*keep[:,None]*(.95 if a<30 else .0)
mus=np.tanh(mus*1.05)*.93;f=int(.7*SR);e=int(TOT*SR);mus=mus[:e];mus[-f:]*=np.linspace(1,0,f)[:,None]**1.5
sf.write(f"{W}/music-{LANG}.wav",mus,SR,subtype="PCM_24");rms=lambda a,b:round(20*np.log10(np.sqrt((mus[int(a*SR):int(b*SR)]**2).mean())+1e-9),1)
print(LANG,"peak",round(np.abs(mus).max(),2),{f"{a}-{b}":rms(a,b) for a,b in [(0,6),(6,12),(12,14),(14,17.6),(18,20),(20.3,23.8),(24,30),(30,36),(36.5,40),(40,50),(52,60),(61,64),(64,70),(70,78),(78,82),(82,86),(86,92),(92,96),(97,101),(101,104)]})

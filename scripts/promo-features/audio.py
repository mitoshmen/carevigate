# Music, sounds and voice of one reel. usage: FEAT=<workdir> python audio.py <ru|kk|en>  -> $FEAT/mix-<lang>.wav (48 kHz stereo, about -14 LUFS)
# The music is written here as notes and played by FluidSynth with FluidR3 GM (MIT). Every reel has its own: ru – sly pizzicato that turns into funk, kk – guitar and vibraphone, en – night synths.
import os,sys,json,re,subprocess,numpy as np,mido,soundfile as sf
from scipy.signal import butter,sosfilt,sosfiltfilt,resample_poly
SR=48000;L=sys.argv[1];W=os.environ["FEAT"];V=f"{W}/vo/{L}/";TM=json.load(open(V+"time.json"));B=TM["beats"];TOT=TM["total"];N=int((TOT+.1)*SR);rng=np.random.default_rng(4);CUE=json.load(open(V+"cues.json"))
BPM={"ru":112,"kk":96,"en":120}[L];q=60/BPM;bar=4*q
class P:
    def __init__(s,prog,ch,gain,pan=0):s.prog,s.ch,s.gain,s.pan,s.ev=prog,ch,gain,pan,[]
    def n(s,t,d,ps,v):
        for p in ([ps] if isinstance(ps,int) else ps):
            if t<TOT-.05:s.ev+=[(t,1,p,int(min(127,max(1,v*(1+rng.uniform(-.06,.06)))))),(t+d,0,p,0)]
    def out(s):
        if not s.ev:return np.zeros((N,2))
        m=mido.MidiFile(ticks_per_beat=960);tr=mido.MidiTrack();m.tracks.append(tr);tr.append(mido.MetaMessage("set_tempo",tempo=500000));tr.append(mido.Message("program_change",program=s.prog,channel=s.ch));last=0
        for t,k,p,v in sorted(s.ev):
            x=int(t*1920);tr.append(mido.Message("note_on" if k else "note_off",note=p,velocity=v,channel=s.ch,time=x-last));last=x
        f=f"{W}/_{L}{s.ch}";m.save(f+".mid");subprocess.run(["fluidsynth","-ni","-g","0.5","-r",str(SR),"-F",f+".wav","/usr/share/sounds/sf2/FluidR3_GM.sf2",f+".mid"],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL);x,_=sf.read(f+".wav");os.remove(f+".mid");os.remove(f+".wav");x=x[:N];x=np.pad(x,((0,N-len(x)),(0,0)));return x*s.gain*np.array([1-max(0,s.pan),1+min(0,s.pan)])
dr=P(0,9,1);parts=[dr];bars=int(TOT/bar)+1;KICK,SN,CL,HH,OH,RIM,SH,TB=36,38,39,42,46,37,70,54
at=lambda k:B[k]["t0"];end=B["o"]["v1"]+.4
def chord(r,k):return [r+i for i in k]
if L=="ru":
    pz=P(45,0,.95,-.2);bs=P(33,1,1.0);cl=P(7,2,.55,.3);br=P(61,3,.6,.15);parts+=[pz,bs,cl,br];SEQ=[(45,(0,3,7)),(41,(0,4,7)),(48,(0,4,7)),(40,(0,4,7))]
    for b in range(bars):
        t=b*bar;r,k=SEQ[b%4];hot=t>=at("b")-.3
        if t>end:break
        if not hot:
            for i,s in enumerate([0,7,12,7,15,12,7,3]):pz.n(t+i*q/2,q*.3,r+12+(s if s!=3 else k[1]),70 if i%2 else 86)
            for i in range(4):dr.n(t+i*q,.1,RIM if i%2 else KICK,60)
            for i in range(8):dr.n(t+i*q/2,.05,SH,34)
        else:
            for x,s in [(0,0),(.75,0),(1.5,12),(2,0),(2.75,7),(3.5,10)]:bs.n(t+x*q,q*.42,r-12+s if s!=10 else r-2,100)
            for x in (.5,1.5,2.5,3.25):cl.n(t+x*q,q*.2,chord(r+12,k),74)
            for i in range(4):dr.n(t+i*q,.1,KICK,104)
            for x in (1,3):dr.n(t+x*q,.1,CL,92);dr.n(t+x*q,.1,SN,78)
            for i in range(16):dr.n(t+i*q/4,.04,OH if i%4==2 else HH,60 if i%4==2 else 40)
            if b%4==3:br.n(t+2.5*q,q*.3,chord(r+12,k),84);br.n(t+3.5*q,q*.4,chord(r+14,k),88)
    F=chord(57,(0,3,7,12))
elif L=="kk":
    g=P(24,0,1.0,-.2);vb=P(11,1,.75,.3);bs=P(32,2,.95);st=P(48,3,.42);parts+=[g,vb,bs,st];SEQ=[(48,(0,4,7)),(43,(0,4,7)),(45,(0,3,7)),(41,(0,4,7))];MEL=[[(0,76),(1.5,79),(2.5,76)],[(0,74),(1.5,71),(3,74)],[(0,72),(1,76),(2.5,72)],[(0,69),(1.5,72),(3,74)]]
    for b in range(bars):
        t=b*bar;r,k=SEQ[b%4]
        if t>end:break
        for i,s in enumerate([0,k[2],12,12+k[1],k[2]+12,12+k[1],12,k[2]]):g.n(t+i*q/2,q*.9,r+s,78 if i%4==0 else 58)
        st.n(t,bar*.98,chord(r+12,k),52)
        if t>=at("a")-.2:
            bs.n(t,q*1.3,r-12,88);bs.n(t+2.5*q,q*.8,r-12+7,74)
            for x,p in MEL[b%4]:vb.n(t+x*q,q*1.2,p,70)
            for i in range(4):dr.n(t+i*q,.05,KICK if i%2==0 else RIM,66 if i%2==0 else 58)
            for i in range(8):dr.n(t+i*q/2,.05,SH,30+14*(i%2))
        if t>=at("c")-.2:
            for x in (1,3):dr.n(t+x*q,.1,CL,62)
    F=chord(60,(0,4,7,12))
else:
    pl=P(81,0,.42,-.25);bs=P(38,1,.85);pd=P(89,2,.6);bl=P(98,3,.5,.3);parts+=[pl,bs,pd,bl];SEQ=[(45,(0,3,7)),(41,(0,4,7)),(36,(0,4,7)),(43,(0,4,7))]
    for b in range(bars):
        t=b*bar;r,k=SEQ[b%4];hot=t>=at("b")-.3
        if t>end:break
        pd.n(t,bar*.98,chord(r+12,k),70)
        for i in range(16):pl.n(t+i*q/4,q*.2,r+24+[0,k[1],k[2],12][(i*3)%4],52+20*(i%4==0)+(8 if hot else -8))
        for i in range(8):bs.n(t+i*q/2,q*.4,r-(12 if r>40 else 0)+(12 if i%4==3 and hot else 0),88 if hot else 62)
        if hot or at("k")<=t<at("a")-.5:
            for i in range(4):dr.n(t+i*q,.1,KICK,100 if hot else 74)
        if hot:
            for x in (1,3):dr.n(t+x*q,.1,CL,82)
            for i in range(4):dr.n(t+(i+.5)*q,.05,OH,54)
            if b%2:bl.n(t+2*q,q*2,r+36+k[1],60)
    F=chord(57,(0,3,7,12))
fin=B["o"]["v1"]+.45;[p.n(fin,2.2,[x+(12 if i==2 else 0) for x in F],92) for i,p in enumerate(parts[1:4])];dr.n(fin,.5,KICK,110);dr.n(fin,1.5,49,64)
mus=sum(p.out() for p in parts);mus/=np.abs(mus).max()+1e-9
# sounds, synthesized
fx=np.zeros((N,2));tt=lambda d:np.arange(int(d*SR))/SR;nz=lambda d:rng.standard_normal(int(d*SR));bp=lambda x,a,b:sosfilt(butter(2,[a,b],"band",fs=SR,output="sos"),x)
def add(t,x,g,pan=0):
    i=int(max(0,t)*SR);x=x[:max(0,N-i)];fx[i:i+len(x)]+=(x*g)[:,None]*np.array([1-max(0,pan),1+min(0,pan)])
def S(name):
    if name=="boom":t=tt(.9);return np.sin(2*np.pi*np.cumsum(120*np.exp(-t*7)+38)/SR)*np.exp(-t*5)+nz(.9)*np.exp(-t*45)*.25,.55
    if name=="tear":t=tt(.5);return bp(nz(.5),1200,7000)*np.exp(-t*7)*(.55+.45*np.sign(np.sin(t*420+6*np.sin(t*60)))),1.0
    if name=="whoosh":t=tt(.5);return bp(nz(.5),350,3200)*np.sin(np.pi*t/.5)**2,.55
    if name=="suck":t=tt(.55);return bp(nz(.55),400,4200)*(t/.55)**3,.8
    if name=="page":t=tt(.42);return bp(nz(.42),1500,8000)*np.sin(np.pi*(t/.42)**.6)**2,.55
    if name=="pop":t=tt(.12);return np.sin(2*np.pi*np.cumsum(420+900*(t/.12))/SR)*np.exp(-t*34),.30
    if name=="tick":t=tt(.06);return np.sin(2*np.pi*1900*t)*np.exp(-t*90)+nz(.06)*np.exp(-t*220)*.4,.28
    if name=="flip":t=tt(.07);return bp(nz(.07),900,5000)*np.exp(-t*60),.6
    if name=="tap":t=tt(.09);return np.sin(2*np.pi*700*t)*np.exp(-t*70)+nz(.09)*np.exp(-t*160)*.35,.32
    if name=="click":t=tt(.12);return nz(.12)*(np.exp(-t*190)+.7*np.exp(-np.abs(t-.06)*260)),.22
    if name=="rattle":t=tt(.35);return bp(nz(.35),1800,7000)*np.exp(-t*7)*(np.sin(2*np.pi*13*t)>.2),.42
    if name=="stamp":t=tt(.35);return np.sin(2*np.pi*np.cumsum(160*np.exp(-t*20)+55)/SR)*np.exp(-t*13)+bp(nz(.35),300,2500)*np.exp(-t*40)*.8,.6
    if name=="ding":t=tt(1.2);return (np.sin(2*np.pi*1318*t)+.5*np.sin(2*np.pi*1976*t)+.2*np.sin(2*np.pi*2637*t))*np.exp(-t*4.5),.13
    if name.startswith("pen"):
        d=int(name[3:])/10;t=tt(d);return bp(nz(d),2200,6500)*(.35+.65*np.abs(np.sin(2*np.pi*5.5*t+np.sin(t*9))))*np.minimum(1,(d-t)*20),.22
for i,(t,n) in enumerate(CUE):x,g=S(n);add(t,x,g,.25*np.sin(i*2.1))
# voice
vo=np.zeros(N)
for k in "kabcdo":
    x,sr=sf.read(V+k+".wav");x=resample_poly(x,SR//300,sr//300);x=sosfiltfilt(butter(2,75,"high",fs=SR,output="sos"),x);hi=sosfiltfilt(butter(1,[2300,5200],"band",fs=SR,output="sos"),x);x=x+.3*hi
    e=np.sqrt(np.convolve(x**2,np.ones(1200)/1200,"same"));x=x*np.minimum(1,(.10/(e+1e-6)))**.45;e=np.sqrt(np.convolve(x**2,np.ones(2400)/2400,"same"));x*=.16/np.sqrt((e[e>e.max()*.15]**2).mean());i=int(B[k]["v0"]*SR);x=x[:N-i];vo[i:i+len(x)]+=x
a=np.convolve(np.abs(vo),np.ones(9600)/9600,"same");duck=1/(1+np.clip(a/.03,0,1)*1.3)
mixd=mus*1.25*duck[:,None]+fx*(.55+.45*duck)[:,None]*.75+vo[:,None]*1.15
f=int(.5*SR);mixd[-f:]*=np.linspace(1,0,f)[:,None]
sf.write(f"{W}/_{L}.wav",np.tanh(mixd*.9),SR,subtype="FLOAT")
o=subprocess.run(["ffmpeg","-hide_banner","-nostats","-i",f"{W}/_{L}.wav","-af","ebur128=peak=true","-f","null","-"],capture_output=True,text=True).stderr;I=float(re.search(r"I:\s+(-?[\d.]+)",o[o.rindex("Summary:"):])[1])
subprocess.run(["ffmpeg","-y","-loglevel","error","-i",f"{W}/_{L}.wav","-af",f"volume={-14-I}dB,alimiter=limit=0.84:attack=2:release=60:level=0,aresample={SR}",f"{W}/mix-{L}.wav"],check=True);os.remove(f"{W}/_{L}.wav")
o=subprocess.run(["ffmpeg","-hide_banner","-nostats","-i",f"{W}/mix-{L}.wav","-af","ebur128=peak=true","-f","null","-"],capture_output=True,text=True).stderr;s=o[o.rindex("Summary:"):]
m=sosfiltfilt(butter(2,[250,4500],"band",fs=SR,output="sos"),(mus*1.25*duck[:,None]).mean(1));v=sosfiltfilt(butter(2,[250,4500],"band",fs=SR,output="sos"),vo*1.15);w=a>.03
print(L,"LUFS",re.search(r"I:\s+(-?[\d.]+)",s)[1],"peak",re.search(r"Peak:\s+(-?[\d.]+)",s)[1],"voice over music dB",round(20*np.log10(np.sqrt((v[w]**2).mean()/(m[w]**2).mean())),1),"len",round(TOT,1))

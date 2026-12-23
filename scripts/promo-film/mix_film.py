# Voice + score. usage: FILM=<workdir> python mix_film.py <ru|kk|en>  (needs $FILM/music-<lang>.wav and $FILM/vo/<lang>/*.wav) -> $FILM/mix-<lang>.wav, 48 kHz stereo, about -14 LUFS, peak <= -1 dBTP
import os,sys,json,re,subprocess,numpy as np,soundfile as sf
from scipy.signal import butter,sosfiltfilt,sosfilt,fftconvolve,resample_poly
SR=48000;W=os.environ["FILM"];LANG=sys.argv[1];HERE=os.path.dirname(os.path.abspath(__file__));TL=json.load(open(HERE+"/timeline.json"));SL=TL["voice"]
mus,sr=sf.read(f"{W}/music-{LANG}.wav",dtype="float64");assert sr==SR;N=len(mus);db=lambda x:10**(x/20)
def flt(x,lo=None,hi=None,o=2,z=True):
    f=sosfiltfilt if z else sosfilt
    if lo:x=f(butter(o,lo,"high",fs=SR,output="sos"),x,axis=0)
    if hi:x=f(butter(o,hi,"low",fs=SR,output="sos"),x,axis=0)
    return x
def shelf(x,f,g):  # simple parallel shelf/bell from band-passes, zero phase
    lo,hi=f;return x+(db(g)-1)*flt(x,lo,hi,1)
def follow(x,at,re):
    n=int(.004*SR);e=np.sqrt(np.convolve(x**2,np.ones(n)/n,"same"));h=48;e=e[::h];y=np.zeros_like(e);a,b=np.exp(-h/SR/at),np.exp(-h/SR/re);p=0
    for i,v in enumerate(e):p=v+(p-v)*(a if v>p else b);y[i]=p
    return np.interp(np.arange(len(x)),np.arange(len(y))*h,y)
def comp(x,th=-24,ra=2.6,at=.006,re=.09,mk=0):
    l=20*np.log10(follow(x,at,re)+1e-7);g=np.where(l>th,(th-l)*(1-1/ra),0);return x*db(g+mk)
def loud(x):
    e=np.sqrt(np.convolve(flt(x,150,None)**2,np.ones(2400)/2400,"same"));a=e[e>e.max()*.12];return 20*np.log10(np.sqrt((a**2).mean())+1e-9)
vo=np.zeros(N);act=np.zeros(N);LV={"v1":-1.5,"v2a":-1,"v2b":-1,"v2c":-1,"v3":-1,"v4":-.5,"v5":1,"v15":1.2,"v18":1.2,"v20a":2.4,"v20b":2.4,"v20c":2.8,**{"kk":{"v5":2.6,"v21":1.2},"en":{"v5":2.4,"v21":.8}}.get(LANG,{})};rep=[];prev=0
for k,(t0,ln) in SL.items():
    x,s=sf.read(f"{W}/vo/{LANG}/{k}.wav",dtype="float64");x=resample_poly(x,160,147) if s==44100 else x
    x=flt(x,85 if LANG!="kk" else 75);x=shelf(x,(110,240),1.5);x=shelf(x,(300,520),-1.8);x=shelf(x,(2300,5200),2.6);x=shelf(x,(8500,14000),1.5);x=comp(x*db(-22-loud(x)),-24,2.8);x*=db(-17.2+LV.get(k,0)-loud(x))
    d=len(x)/SR;st=t0+max(0,min(.25,(ln-d)/2)) if d<ln else t0-min(.25,(d-ln)*.8)
    if st<prev+.06:st=prev+.06
    prev=st+d;f=int(.008*SR);x[:f]*=np.linspace(0,1,f);x[-f:]*=np.linspace(1,0,f);i=int(st*SR);vo[i:i+len(x)]+=x[:max(0,N-i)];a,b=int((st-.10)*SR),int((prev+.06)*SR);act[max(0,a):b]=1;rep.append((k,round(st,2),round(prev,2)))
act=flt(act[:,None],None,3.2,1)[:,0].clip(0,1)
# reverb of the voice: long and dark in the cold open, short later
def ir(sec,lp,seed):
    r=np.random.default_rng(seed);m=int(sec*SR);t=np.arange(m)/SR;x=flt(r.standard_normal((m,2))*np.exp(-t*6.9/sec)[:,None],260,lp,2,False);x=np.pad(x,((int(.028*SR),0),(0,0)));return x/np.sqrt((x**2).sum(0))
tt=np.arange(N)/SR;co=np.interp(tt,[0,23.6,24.2,N/SR],[1,1,0,0]);ep=np.interp(tt,[97,97.1],[0,1])
wet=lambda v,q:np.stack([fftconvolve(v,q[:,i])[:N] for i in (0,1)],1)
voice=vo[:,None]*np.ones(2)+wet(vo*co,ir(2.6,3600,3))*.30+wet(vo*(1-co),ir(1.1,5200,4))*.115+wet(vo*ep,ir(2.4,4200,5))*.10
# music steps back under the voice, mostly in the speech band; the low end keeps its weight
lo=flt(mus,None,170);hi=flt(mus,5600,None);mid=mus-lo-hi
def bandrms(x):return 20*np.log10(follow(np.abs(x).mean(1),.03,.5)+1e-6)
lm=bandrms(mid);need=np.clip(lm-(-31.5),0,17)      # the louder the music, the deeper the dip
xt=np.interp(tt,[91.5,91.8,96.4,96.7],[0,5,5,0])      # the numbers are said over the loudest bars
if LANG!="ru":xt+=np.interp(tt,[25.05,25.25,26.5,27.1],[0,4,4,0])+np.interp(tt,[98.2,98.4,99.7,100.3],[0,3,3,0])   # and the name over the big hit
need=need+xt
gm=db(-need*act);gl=db(-np.clip(bandrms(lo)+24,0,8)*act);gh=db(-(np.clip(bandrms(hi)+42,0,9)+xt)*act)
m2=lo*gl[:,None]+mid*gm[:,None]+hi*gh[:,None];mix=m2*db(-1.5)+voice
def meas(x):
    sf.write(f"{W}/_m-{LANG}.wav",x,SR,subtype="FLOAT");o=subprocess.run(["ffmpeg","-hide_banner","-nostats","-i",f"{W}/_m-{LANG}.wav","-af","ebur128=peak=true","-f","null","-"],capture_output=True,text=True).stderr;s=o[o.rindex("Summary:"):];return float(re.search(r"I:\s+(-?[\d.]+)",s)[1]),float(re.search(r"LRA:\s+(-?[\d.]+)",s)[1]),float(re.search(r"Peak:\s+(-?[\d.]+)",s)[1])
def limit(x,c=db(-1.6)):
    p=np.abs(x).max(1);w=int(.0035*SR);from scipy.ndimage import maximum_filter1d,uniform_filter1d
    g=np.minimum(1,c/(maximum_filter1d(p,2*w+1)+1e-9));rel=np.empty_like(g);h=np.exp(-1/(SR*.09));q=1.0
    for i in range(0,len(g),16):
        v=g[i:i+16].min();q=v if v<q else v+(q-v)*h**16;rel[i:i+16]=q
    return x*uniform_filter1d(np.minimum(rel,g),w)[:,None]
tgt=-14.0;g=0
for _ in range(3):
    y=limit(mix*db(g));I,LRA,PK=meas(y);g+=tgt-I
    if abs(tgt-I)<.25:break
sf.write(f"{W}/mix-{LANG}.wav",y.clip(-.98,.98),SR,subtype="PCM_24");os.remove(f"{W}/_m-{LANG}.wav")
# voice-to-music ratio while speaking, in the speech band
v1=flt(voice.mean(1),250,4500);m1=flt((m2*db(-1.5)).mean(1),250,4500);R=[]
for k,a,b in rep:
    i,j=int(a*SR),int(b*SR);R.append((k,a,b,round(20*np.log10(np.sqrt((v1[i:j]**2).mean())/np.sqrt((m1[i:j]**2).mean()+1e-12)),1)))
print(LANG,"LUFS",I,"LRA",LRA,"TP",PK,"gain",round(g,1));print("voice over music, dB:"," ".join(f"{k}@{a}-{b}:{r}" for k,a,b,r in R));over=[(rep[i][0],rep[i+1][0]) for i in range(len(rep)-1) if rep[i][2]>rep[i+1][1]];print("overlaps",over)

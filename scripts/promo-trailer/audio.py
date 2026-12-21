# usage: python3 audio.py <workdir> [ru|en]   (workdir holds voice-trailer.json and vo/*.wav; writes mix.wav)
import sys,json,wave,os,numpy as np
W=sys.argv[1];LANG=sys.argv[2] if len(sys.argv)>2 else 'ru';SUF='' if LANG=='ru' else '-'+LANG;HERE=os.path.dirname(os.path.abspath(__file__));SR=44100
TL=json.load(open(HERE+'/timeline.json'));V=json.load(open(W+'/voice-trailer'+SUF+'.json'))
B={};acc=0
for b in TL['order']:
    d=max(V.get(b,0)+TL['pad'],TL['min'][b]);B[b]=(acc,d);acc+=d
T=acc;n=int((T+.3)*SR);rng=np.random.default_rng(11);t=np.arange(n)/SR
OFF={'a':.9,'b':.35,'c':.35,'d':1.2,'e':.35,'f':.35,'g':.8,'h':.8,'i':.35,'j':.6}
def rd(p):
    with wave.open(p) as w:
        x=np.frombuffer(w.readframes(w.getnframes()),np.int16).astype(float)/32768;sr=w.getframerate()
    return np.interp(np.arange(int(len(x)*SR/sr))*sr/SR,np.arange(len(x)),x) if sr!=SR else x
def fftconv(x,h):
    m=len(x)+len(h)-1;N=1<<(m-1).bit_length();return np.fft.irfft(np.fft.rfft(x,N)*np.fft.rfft(h,N),N)[:m]
vo=np.zeros(n)
for b in TL['order']:
    p=f'{W}/vo{SUF}/{b}.wav'
    if not os.path.exists(p):continue
    x=rd(p);s=int((B[b][0]+OFF[b])*SR);f=int(.02*SR);x[:f]*=np.linspace(0,1,f);x[-f:]*=np.linspace(1,0,f);vo[s:s+len(x)]+=x[:n-s]
# short cinematic reverb on the voice
ir=rng.standard_normal(int(.9*SR))*np.exp(-np.arange(int(.9*SR))/SR*5.5);ir[:int(.012*SR)]=0
wet=fftconv(vo,ir)[:n];wet*=np.abs(vo).max()/(np.abs(wet).max()+1e-9)
vo=vo*1.0+wet*.22
mu=np.zeros(n)
def seg(a,b,x):return np.clip((x-a)/(b-a),0,1)
def note(m):return 440*2**((m-69)/12)
# ---- act 1 (a,b,c): drone + heartbeat + chaos
a0,b0,c0,d0=B['a'][0],B['b'][0],B['c'][0],B['d'][0]
drone=(np.sin(2*np.pi*55*t)+.6*np.sin(2*np.pi*82.4*t*1.002)+.35*np.sin(2*np.pi*110*t*.998))*(.6+.4*np.sin(2*np.pi*.11*t))
env=seg(0,2.5,t)*(1-seg(d0-.05,d0+.15,t))*(.55+.45*seg(a0,b0+3,t))
mu+=drone*env*.05
def thump(tm,g=.35,f=62):
    s=int(tm*SR);L=int(.35*SR)
    if s+L>=n:return
    tt=np.arange(L)/SR;mu[s:s+L]+=np.sin(2*np.pi*(f+40*np.exp(-tt*40))*tt)*np.exp(-tt*11)*g
tm=a0+1.0;bpm=58
while tm<c0+.2:
    bpm=58+52*seg(a0,b0+B['b'][1],tm)**1.2;per=60/bpm
    thump(tm,.30);thump(tm+.17*per/ (60/bpm)*(60/bpm)*1.0,.2);tm+=per
def whoosh(tm,dur=.8,g=.3,up=True,pan=0):
    s=int(tm*SR);L=int(dur*SR)
    if s+L>=n:return
    x=rng.standard_normal(L);k=np.ones(48)/48;x=np.convolve(x,k,'same');e=np.sin(np.linspace(0,np.pi,L))**2
    sw=np.linspace(0,1,L) if up else np.linspace(1,0,L);mu[s:s+L]+=x*e*(.25+sw*.95)*g
def hit(tm,g=.5):
    s=int(tm*SR);L=int(2.4*SR)
    if s+L>=n:return
    tt=np.arange(L)/SR;mu[s:s+L]+=(np.sin(2*np.pi*(44+70*np.exp(-tt*18))*tt)*np.exp(-tt*2.2)*g+rng.standard_normal(L)*np.exp(-tt*9)*g*.35)
for k in range(26):
    tm=b0+.3+k*(B['b'][1]-.6)/26+rng.random()*.15;whoosh(tm,.5+.4*rng.random(),.10+.14*seg(b0,b0+B['b'][1],tm))
# tension riser through b
s=int(b0*SR);L=int(B['b'][1]*SR);tt=np.arange(L)/SR;sw=np.cumsum(220+900*(tt/tt[-1])**2)/SR
mu[s:s+L]+=np.sin(2*np.pi*sw)*(tt/tt[-1])**2*.035*(1-seg(tt[-1]-.12,tt[-1],tt))
# c: silence-ish, glassy riser to flash, then impact at d
s=int((c0+.6)*SR);L=int((d0-c0-.6)*SR);tt=np.arange(L)/SR;r=tt/tt[-1]
fr=np.cumsum(260*2**(r*3.6))/SR
mu[s:s+L]+=(np.sin(2*np.pi*fr)+.5*np.sin(2*np.pi*fr*1.5))*r**2.2*.06
whoosh(c0+1.6,B['c'][1]-1.7,.35,True)
hit(d0-.02,.62)
# bell shimmer on reveal
for k,m in enumerate([81,84,88,93]):
    s=int((d0+.05+k*.12)*SR);L=int(3*SR);tt=np.arange(L)/SR;mu[s:s+L]+=np.sin(2*np.pi*note(m)*tt)*np.exp(-tt*1.6)*.04
# ---- act 2: music from d
bpm=88;beat=60/bpm;bar=4*beat
chords=[[57,60,64,67],[53,57,60,64],[48,52,55,59],[55,59,62,67]]
def pad(t0,t1,gain,hi=1.0):
    i0=int(t0/bar)
    for i in range(i0,int(t1/bar)+2):
        c=chords[i%4];ts=i*bar;s=int(max(ts,t0)*SR);e=int(min(ts+bar*1.15,t1+.5)*SR);e=min(e,n)
        if e<=s:continue
        tt=np.arange(e-s)/SR+(max(ts,t0)-ts);seg_=np.zeros(e-s)
        for m in c:
            f=note(m-12);seg_+=np.sin(2*np.pi*f*tt)*.5+np.sin(2*np.pi*f*1.005*tt)*.4+hi*(np.sin(2*np.pi*f*2*tt)*.15+((tt*f*2%1)-.5)*.05)
        a=np.minimum(1,(tt-(0))/1.1);r_=np.minimum(1,np.maximum(0,((ts+bar*1.15)-(tt+ts))/1.0))
        mu[s:e]+=seg_*np.minimum(a,1)*np.minimum(1,np.maximum(0,(t1+.4-(s/SR+np.arange(e-s)/SR))/1.2))*gain
pad(d0,T,.03)
# arpeggio 8ths from e
arp=[0,2,1,3,2,1,3,2]
def arps(t0,t1,g,oct=12):
    k=0;tm=t0
    while tm<t1:
        c=chords[int(tm/bar)%4];m=c[arp[k%8]]+oct;s=int(tm*SR);L=int(.8*SR)
        if s+L>=n:break
        tt=np.arange(L)/SR;mu[s:s+L]+=(np.sin(2*np.pi*note(m)*tt)+.3*np.sin(2*np.pi*note(m)*2*tt))*np.exp(-tt*5)*g;tm+=beat/2;k+=1
arps(B['e'][0]+1.0,B['j'][0]+B['j'][1]*.5,.035)
# bass pulse + soft kick from f to i
def kick(tm,g):
    s=int(tm*SR);L=int(.3*SR)
    if s+L>=n:return
    tt=np.arange(L)/SR;mu[s:s+L]+=np.sin(2*np.pi*(48+90*np.exp(-tt*30))*tt)*np.exp(-tt*8)*g
tm=B['f'][0]
while tm<B['i'][0]+B['i'][1]:
    kick(tm,.16 if B['g'][0]<=tm<B['g'][0]+B['g'][1] else .20);tm+=beat
tm=B['g'][0]+beat/2
while tm<B['i'][0]+B['i'][1]:
    c=chords[int(tm/bar)%4];s=int(tm*SR);L=int(.35*SR)
    if s+L>=n:break
    tt=np.arange(L)/SR;mu[s:s+L]+=np.sin(2*np.pi*note(c[0]-24)*tt)*np.exp(-tt*6)*.09;tm+=beat
# sfx: cards, route dings, hand-offs
def ding(tm,f=1318,g=.09):
    s=int(tm*SR);L=int(1.4*SR)
    if s+L>=n:return
    tt=np.arange(L)/SR;mu[s:s+L]+=(np.sin(2*np.pi*f*tt)+.4*np.sin(2*np.pi*f*2.01*tt))*np.exp(-tt*4)*g
def tick(tm,g=.06):
    s=int(tm*SR);L=int(.06*SR)
    if s+L>=n:return
    tt=np.arange(L)/SR;mu[s:s+L]+=np.sin(2*np.pi*2400*tt)*np.exp(-tt*90)*g
e0,f0,dv0,g0,h0,i0,j0=[B[k][0] for k in ['e','f','dv','g','h','i','j']]
for tm in [e0+1.0,e0+B['e'][1]*.42,f0+.9,f0+B['f'][1]*.3,f0+B['f'][1]*.55,h0+.5,h0+B['h'][1]*.34,h0+B['h'][1]*.58]:
    whoosh(tm-.1,.5,.16,True);tick(tm+.3,.07)
whoosh(dv0+B['dv'][1]*.3,B['dv'][1]*.55,.5,True);hit(dv0+B['dv'][1]*.8,.22)
for fr in [0,.16,.5,.9]:ding(g0+B['g'][1]*(.08+.8*fr),[880,988,1175,1568][[0,.16,.5,.9].index(fr)],.07)
ding(g0+B['g'][1]*.97,2093,.09)
whoosh(g0+B['g'][1]*.82,B['g'][1]*.18,.45,True);hit(h0-.02,.30)
for k in range(3):hit(i0+.1+k*0,0) # placeholder no-op
for tm,f in [(i0+.3,1046),(i0+2.0,1318),(i0+3.2,1568)]:hit(tm,.14);ding(tm+.05,f,.08)
whoosh(j0-.6,.7,.4,True);hit(j0,.4)
for k,m in enumerate([69,72,76,81]):
    s=int((j0+.1+k*.15)*SR);L=int(4*SR);tt=np.arange(L)/SR;mu[s:s+L]+=np.sin(2*np.pi*note(m)*tt)*np.exp(-tt*.9)*.05
# duck music under voice, final fade
env=np.convolve(np.abs(vo),np.ones(int(.15*SR))/(.15*SR),'same');duck=1-.62*np.clip(env*12,0,1)
fadeL=int(1.8*SR);mu[-fadeL:]*=np.linspace(1,0,fadeL)
mix=np.tanh(mu*duck*1.25+vo*1.0)
mix[:int(.03*SR)]*=np.linspace(0,1,int(.03*SR))
st=(np.stack([mix,mix],1)*.9*32767).astype(np.int16)
with wave.open(W+'/mix'+SUF+'.wav','wb') as w:w.setnchannels(2);w.setsampwidth(2);w.setframerate(SR);w.writeframes(st.tobytes())
print('total',round(T,2),'s');print({k:(round(v[0],1),round(v[1],1)) for k,v in B.items()})

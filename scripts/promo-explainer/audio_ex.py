# usage: python audio_ny.py lang   (run in the folder with vo-<lang>/ and voice-<lang>.json) -> mix-<lang>.wav
import sys,json,wave,numpy as np
lang=sys.argv[1];SR=44100
V=json.load(open(f'voice-{lang}.json'));ORDER=['h','w','s1','s2','s3','s4','o'];MIN={'h':6.4,'w':4.8,'s1':9.4,'s2':7.0,'s3':5.8,'s4':6.4,'o':7.2}
B={};acc=0
for b in ORDER:
    d=max(V[b]+.9,MIN[b]);B[b]=(acc,d);acc+=d
T=acc+.3;n=int(SR*(T+.2));rng=np.random.default_rng(11);t=np.arange(n)/SR
def rd(p):
    with wave.open(p) as w:
        x=np.frombuffer(w.readframes(w.getnframes()),np.int16).astype(float)/32768;sr=w.getframerate()
    return x if sr==SR else np.interp(np.arange(int(len(x)*SR/sr))*sr/SR,np.arange(len(x)),x)
vo=np.zeros(n)
for b in ORDER:
    x=rd(f'vo-{lang}/{b}.wav');s=int((B[b][0]+.4)*SR);fade=int(.02*SR);x[:fade]*=np.linspace(0,1,fade);x[-fade:]*=np.linspace(1,0,fade);vo[s:s+len(x)]+=x[:n-s]
mu=np.zeros(n)
def note(m):return 440*2**((m-69)/12)
def bell(tm,m,g=.06,dec=3.2):
    s=int(tm*SR);L=min(int(2.2*SR),n-s)
    if L<=0:return
    tt=np.arange(L)/SR;f=note(m)
    mu[s:s+L]+=(np.sin(2*np.pi*f*tt)+.35*np.sin(2*np.pi*f*2.76*tt)+.18*np.sin(2*np.pi*f*5.4*tt))*np.exp(-tt*dec)*g
bpm=96;beat=60/bpm;bar=4*beat
CH=[[48,52,55],[45,48,52],[41,45,48],[43,47,50]]          # C Am F G (pads, low)
for i in range(int(T/bar)+2):
    s=int(i*bar*SR);L=min(int(bar*SR*1.1),n-s)
    if L<=0:break
    tt=np.arange(L)/SR;seg=np.zeros(L)
    for m in CH[i%4]:seg+=np.sin(2*np.pi*note(m)*tt)*.5+np.sin(2*np.pi*note(m)*1.003*tt)*.3
    e=np.ones(L);A=min(int(.7*SR),L//2);R=min(int(.9*SR),L//2);e[:A]=np.linspace(0,1,A);e[-R:]*=np.linspace(1,0,R);mu[s:s+L]+=seg*e*.035
ARP=[0,1,2,1,2,1,2,1]
for k in range(int(T/(beat/2))):
    tm=k*beat/2
    if tm<.6:continue
    c=CH[int(tm/bar)%4];bell(tm,c[ARP[k%8]]+24,.05)
    if k%8==0:bell(tm,c[0]+36,.03,2.5)
# sleigh-bell shaker on every 8th (soft), from the features beat
for k in range(int(T/(beat/2))):
    tm=k*beat/2
    if tm<B['s1'][0]-.2:continue
    s=int(tm*SR);L=int(.12*SR);x=rng.standard_normal(L);x=np.diff(x,prepend=0);x=np.diff(x,prepend=0)
    mu[s:s+L]+=x*np.exp(-np.arange(L)/SR*38)*(.020 if k%2==0 else .012)
def whoosh(tm,dur=.9,g=.3):
    s=int(tm*SR);L=int(dur*SR);x=np.convolve(rng.standard_normal(L),np.ones(60)/60,'same');e=np.sin(np.linspace(0,np.pi,L))**2
    mu[s:s+L]+=(x*e*g)[:max(0,min(L,n-s))] if s+L<=n else (x*e*g)[:n-s]
def chime(tm,f=1318,g=.09):
    s=int(tm*SR);L=min(int(1.3*SR),n-s);tt=np.arange(L)/SR;mu[s:s+L]+=(np.sin(2*np.pi*f*tt)+.4*np.sin(2*np.pi*f*2.01*tt))*np.exp(-tt*4)*g
whoosh(.05,1.2,.14)
for k in ORDER[1:]:
    b=B[k];whoosh(b[0]+.05,.6,.2);chime(b[0]+.35,[1318,1175,1046,1318,1175,1568][ORDER.index(k)-1],.06)
o=B['o']
for tm,fq in [(o[0]+.6,1568),(o[0]+1.6,2093)]:
    chime(tm,fq,.08)
fadeL=int(1.6*SR);mu[-fadeL:]*=np.linspace(1,0,fadeL)
env=np.convolve(np.abs(vo),np.ones(int(.12*SR))/(.12*SR),'same');duck=1-.55*np.clip(env*14,0,1)
mix=np.tanh(mu*duck*1.4+vo*1.0)
st=(np.stack([mix,mix],1)*.9*32767).astype(np.int16)
with wave.open(f'mix-{lang}.wav','wb') as w:w.setnchannels(2);w.setsampwidth(2);w.setframerate(SR);w.writeframes(st.tobytes())
print(lang,'total',round(T,2),'s')

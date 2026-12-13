import sys,json,wave,numpy as np
lang=sys.argv[1];SR=44100
V=json.load(open(f'voice-{lang}.json'));ORDER=['h','f','d','r','a','o'];MIN={'h':4.4,'f':7.4,'d':3.4,'r':9.6,'a':7.2,'o':6.2}
B={};acc=0
for b in ORDER:
    d=max(V[b]+.9,MIN[b]);B[b]=(acc,d);acc+=d
T=acc;n=int(SR*(T+.2));rng=np.random.default_rng(7)
def rd(p):
    with wave.open(p) as w:
        x=np.frombuffer(w.readframes(w.getnframes()),np.int16).astype(float)/32768;sr=w.getframerate()
    if sr!=SR:x=np.interp(np.arange(int(len(x)*SR/sr))*sr/SR,np.arange(len(x)),x)
    return x
vo=np.zeros(n)
for b in ORDER:
    x=rd(f'vo-{lang}/{b}.wav');s=int((B[b][0]+.35)*SR);fade=int(.02*SR);x[:fade]*=np.linspace(0,1,fade);x[-fade:]*=np.linspace(1,0,fade);vo[s:s+len(x)]+=x[:n-s]
# ---- music: calm pad + soft arpeggio
mu=np.zeros(n);t=np.arange(n)/SR
def note(m):return 440*2**((m-69)/12)
bpm=84;beat=60/bpm;bar=4*beat
chords=[[57,60,64,67],[53,57,60,64],[48,52,55,59],[55,59,62,67]]
for i in range(int(T/bar)+2):
    c=chords[i%4];s=int(i*bar*SR);L=min(int(bar*SR*1.15),n-s)
    if L<=0:break
    tt=np.arange(L)/SR;seg=np.zeros(L)
    for m in c:
        f=note(m-12);seg+=np.sin(2*np.pi*f*tt)*.5+np.sin(2*np.pi*f*1.004*tt)*.35+np.sin(2*np.pi*f*2*tt)*.12
    e=np.ones(L);A=min(int(.9*SR),L//2);R=min(int(1.0*SR),L//2);e[:A]=np.linspace(0,1,A);e[-R:]*=np.linspace(1,0,R)
    mu[s:s+L]+=seg*e*.03
for k in range(int(T/(beat/2))):
    tm=k*beat/2
    if tm<1.5:continue
    c=chords[int(tm/bar)%4];m=c[[0,2,1,3,2,1,3,2][k%8]]+12;s=int(tm*SR);L=min(int(.9*SR),n-s)
    if L<=0:break
    tt=np.arange(L)/SR;mu[s:s+L]+=(np.sin(2*np.pi*note(m)*tt)+.3*np.sin(2*np.pi*note(m)*2*tt))*np.exp(-tt*5.5)*.045
# soft heartbeat-ish bass pulse on route beat for drive
for k in range(int(B['r'][1]/beat)):
    tm=B['r'][0]+k*beat;s=int(tm*SR);L=int(.3*SR);tt=np.arange(L)/SR
    mu[s:s+L]+=np.sin(2*np.pi*(55+45*np.exp(-tt*25))*tt)*np.exp(-tt*9)*.10
# ---- sfx
def whoosh(tm,dur=.9,up=True,g=.35):
    s=int(tm*SR);L=int(dur*SR);x=rng.standard_normal(L);k=np.ones(60)/60;x=np.convolve(x,k,'same')
    e=np.sin(np.linspace(0,np.pi,L))**2;sw=np.linspace(0,1,L) if up else np.linspace(1,0,L)
    y=x*e*(.3+sw*.9)*g;mu[s:s+L]+=y[:n-s] if s+L>n else y
def ding(tm,f=1318,g=.10):
    s=int(tm*SR);L=int(1.2*SR);tt=np.arange(L)/SR;mu[s:s+L]+=(np.sin(2*np.pi*f*tt)+.4*np.sin(2*np.pi*f*2.01*tt))*np.exp(-tt*4)*g
def tick(tm,g=.05):
    s=int(tm*SR);L=int(.05*SR);tt=np.arange(L)/SR;mu[s:s+L]+=np.sin(2*np.pi*2400*tt)*np.exp(-tt*90)*g
h=B['h'];tick(h[0]+1.2);whoosh(h[0]+.1,1.6,True,.18)
f=B['f']
for p in [.5/B['f'][1]*0+0.1,.4,.62,.82]:tick(f[0]+p*f[1]+.35,.06)
d=B['d'];whoosh(d[0]+d[1]*.28,d[1]*.6,True,.55);ding(d[0]+d[1]*.8,880,.09)
r=B['r'];ding(r[0]+r[1]*.46,1046,.07);ding(r[0]+r[1]*.97,1568,.12);ding(r[0]+r[1]*.97+.12,2093,.06)
a=B['a'];whoosh(a[0]+a[1]*.2,a[1]*.25,False,.45);tick(a[0]+a[1]*.5,.06);tick(a[0]+a[1]*.66,.06);tick(a[0]+a[1]*.8,.06)
o=B['o'];ding(o[0]+1.7,1318,.08)
fadeL=int(1.6*SR);mu[-fadeL:]*=np.linspace(1,0,fadeL)
env=np.convolve(np.abs(vo),np.ones(int(.12*SR))/(.12*SR),'same');duck=1-.6*np.clip(env*14,0,1)
mix=np.tanh(mu*duck*1.5*.7+vo*1.0)
st=(np.stack([mix,mix],1)*.9*32767).astype(np.int16)
with wave.open(f'mix-{lang}.wav','wb') as w:w.setnchannels(2);w.setsampwidth(2);w.setframerate(SR);w.writeframes(st.tobytes())
print(lang,'total',round(T,2),'s')

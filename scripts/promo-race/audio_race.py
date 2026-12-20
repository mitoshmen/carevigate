# usage: python audio_race.py lang   (run in the folder with vo-<lang>/ and voice-<lang>.json) -> mix-race-<lang>.wav
import sys,json,wave,numpy as np
lang=sys.argv[1];SR=44100
V=json.load(open(f'voice-{lang}.json'));ORDER=['k','t','d','r','o'];MIN={'k':2.6,'t':3.8,'d':4.2,'r':3.4,'o':6.6}
B={};acc=0
for b in ORDER:
    d=max(V[b]+.3,MIN[b]);B[b]=(acc,d);acc+=d
T=acc+.3;n=int(SR*(T+.2));rng=np.random.default_rng(5);t=np.arange(n)/SR
def rd(p):
    with wave.open(p) as w:
        x=np.frombuffer(w.readframes(w.getnframes()),np.int16).astype(float)/32768;sr=w.getframerate()
    return x if sr==SR else np.interp(np.arange(int(len(x)*SR/sr))*sr/SR,np.arange(len(x)),x)
vo=np.zeros(n)
for b in ORDER:
    x=rd(f'vo-{lang}/{b}.wav');s=int((B[b][0]+.1)*SR);fade=int(.02*SR);x[:fade]*=np.linspace(0,1,fade);x[-fade:]*=np.linspace(1,0,fade);vo[s:s+len(x)]+=x[:n-s]
mu=np.zeros(n)
def note(m):return 440*2**((m-69)/12)
def add(s,x):
    if s>=n:return
    x=x[:n-s];mu[s:s+len(x)]+=x
def pluck(tm,m,g=.07,dec=7):
    s=int(tm*SR);L=int(.5*SR);tt=np.arange(L)/SR;f=note(m)
    x=(np.sin(2*np.pi*f*tt)+.5*np.sin(2*np.pi*f*2*tt)+.25*np.sin(2*np.pi*f*3*tt))*np.exp(-tt*dec)*g;add(s,x)
def kick(tm,g=.16):
    s=int(tm*SR);L=int(.22*SR);tt=np.arange(L)/SR;f=95*np.exp(-tt*22)+42;x=np.sin(2*np.pi*np.cumsum(f)/SR)*np.exp(-tt*16)*g;add(s,x)
def hat(tm,g=.03):
    s=int(tm*SR);L=int(.05*SR);x=np.diff(rng.standard_normal(L),prepend=0)*np.exp(-np.arange(L)/SR*90)*g;add(s,x)
bpm=124;beat=60/bpm;bar=4*beat
CH=[[45,48,52],[41,45,48],[48,52,55],[43,47,50]]   # Am F C G
# pad
for i in range(int(T/bar)+2):
    s=int(i*bar*SR);L=min(int(bar*SR*1.1),n-s)
    if L<=0:break
    tt=np.arange(L)/SR;seg=np.zeros(L)
    for m in CH[i%4]:seg+=np.sin(2*np.pi*note(m)*tt)*.5+np.sin(2*np.pi*note(m)*1.004*tt)*.3
    e=np.ones(L);A=min(int(.5*SR),L//2);R=min(int(.6*SR),L//2);e[:A]=np.linspace(0,1,A);e[-R:]*=np.linspace(1,0,R);mu[s:s+L]+=seg*e*.03
def whoosh(tm,dur=.7,g=.2):
    s=int(tm*SR);L=int(dur*SR);x=np.convolve(rng.standard_normal(L),np.ones(50)/50,'same');e=np.sin(np.linspace(0,np.pi,L))**2;add(s,x*e*g)
def ding(tm,f=1568,g=.12):
    s=int(tm*SR);L=int(1.4*SR);tt=np.arange(L)/SR;add(s,(np.sin(2*np.pi*f*tt)+.4*np.sin(2*np.pi*f*2.0*tt))*np.exp(-tt*3.5)*g)
def pop(tm,f=1318,g=.10):
    s=int(tm*SR);L=int(.45*SR);tt=np.arange(L)/SR;add(s,(np.sin(2*np.pi*f*tt)+.3*np.sin(2*np.pi*f*3*tt))*np.exp(-tt*9)*g)
def ring(tm,g=.16):   # old phone ring: two alternating tones
    s=int(tm*SR);L=int(.5*SR);tt=np.arange(L)/SR;f=np.where((tt*20)%2<1,1330,1480);add(s,np.sin(2*np.pi*np.cumsum(f)/SR)*np.minimum(1,tt*300)*np.minimum(1,(.5-tt)*300)*g)
def boom(tm,g=.5):
    s=int(tm*SR);L=int(.9*SR);tt=np.arange(L)/SR;f=140*np.exp(-tt*6)+36;add(s,np.sin(2*np.pi*np.cumsum(f)/SR)*np.exp(-tt*4.5)*g+rng.standard_normal(L)*np.exp(-tt*30)*g*.25)
def riser(tm,dur,g=.10):
    s=int(tm*SR);L=int(dur*SR);tt=np.arange(L)/SR;f=300+1600*(tt/dur)**2;add(s,np.sin(2*np.pi*np.cumsum(f)/SR)*(tt/dur)*g)
def tick(tm,hi,g):
    s=int(tm*SR);L=int(.035*SR);x=np.diff(rng.standard_normal(L),prepend=0)*np.exp(-np.arange(L)/SR*160);tt=np.arange(L)/SR
    add(s,x*g+np.sin(2*np.pi*(1900 if hi else 1500)*tt)*np.exp(-tt*140)*g*.8)
K,Tb,D,R,O=[B[x][0] for x in ORDER]
# hook: impact + ringing phone + riser into the cut
boom(0.0,.55);ring(.45);ring(1.0);riser(1.3,Tb-1.3,.12)
# from the timer beat: beat drops in, bright arpeggio, kick every beat
boom(Tb,.35);whoosh(Tb-.15,.5,.22)
ARP=[0,1,2,1,2,1,0,2]
for k in range(int(T/(beat/2))):
    tm=k*beat/2
    if tm<Tb-.02:continue
    c=CH[int(tm/bar)%4];pluck(tm,c[ARP[k%8]]+24,.06,8)
    if k%2==0:hat(tm,.028)
for k in range(int(T/beat)):
    tm=k*beat
    if tm>=Tb:kick(tm,.15 if k%2==0 else .09)
# clock ticks while the timer runs
tm=Tb+.2;kk=0
while tm<R+.9:
    tick(tm,kk%2==0,.10);kk+=1;tm+=.5
for dt in [.4,1.3,2.2,3.1]:pop(D+dt,1175+int(dt*120),.11)   # taps / steps
whoosh(D-.1,.5,.18)
# success: rising arpeggio + notifications
for j,fq in enumerate([1046,1318,1568,2093]):ding(R+.05+j*.09,fq,.12)
f0=R+.1
for dt,fq in [(.35,988),(1.1,1175),(1.8,1318)]:pop(f0+dt,fq,.10)
whoosh(O+.05,.6,.2)
for dt,fq in [(.6,1568),(1.6,2093)]:ding(O+dt,fq,.09)
fadeL=int(1.6*SR);mu[-fadeL:]*=np.linspace(1,0,fadeL)
env=np.convolve(np.abs(vo),np.ones(int(.12*SR))/(.12*SR),'same');duck=1-.55*np.clip(env*14,0,1)
mix=np.tanh(mu*duck*1.4+vo*1.0)
st=(np.stack([mix,mix],1)*.9*32767).astype(np.int16)
with wave.open(f'mix-race-{lang}.wav','wb') as w:w.setnchannels(2);w.setsampwidth(2);w.setframerate(SR);w.writeframes(st.tobytes())
print(lang,'total',round(T,2),'s')

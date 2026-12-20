# usage: python audio_lost.py lang   (run in the folder with vo-<lang>/ and voice-<lang>.json) -> mix-lost-<lang>.wav
import sys,json,wave,numpy as np
lang=sys.argv[1];SR=44100
V=json.load(open(f'voice-{lang}.json'));ORDER=['k','h','p','s','f','o'];MIN={'k':3.2,'h':5.6,'p':3.2,'s':5.2,'f':4.4,'o':6.6}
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
bpm=108;beat=60/bpm;bar=4*beat
CH=[[45,48,52],[41,45,48],[48,52,55],[43,47,50]]   # Am F C G
# pad
for i in range(int(T/bar)+2):
    s=int(i*bar*SR);L=min(int(bar*SR*1.1),n-s)
    if L<=0:break
    tt=np.arange(L)/SR;seg=np.zeros(L)
    for m in CH[i%4]:seg+=np.sin(2*np.pi*note(m)*tt)*.5+np.sin(2*np.pi*note(m)*1.004*tt)*.3
    e=np.ones(L);A=min(int(.5*SR),L//2);R=min(int(.6*SR),L//2);e[:A]=np.linspace(0,1,A);e[-R:]*=np.linspace(1,0,R);mu[s:s+L]+=seg*e*.03
# the first part (lost): tense, sparse; from the solution beat: bright arpeggio + beat
sol=B['s'][0]
ARP=[0,1,2,1,2,1,0,2]
for k in range(int(T/(beat/2))):
    tm=k*beat/2;c=CH[int(tm/bar)%4]
    if tm<sol-.1:
        if k%4==0:pluck(tm,c[0]+12,.05,4)
    else:
        pluck(tm,c[ARP[k%8]]+24,.06,8)
        if k%2==0:hat(tm,.025)
for k in range(int(T/beat)):
    tm=k*beat
    if tm>=sol:kick(tm,.14 if k%2==0 else .08)
# clock tick-tock during h and p
end_lost=B['p'][0]+B['p'][1]-.3;k=0;tm=B['h'][0]+.4
while tm<end_lost:
    s=int(tm*SR);L=int(.035*SR);x=np.diff(rng.standard_normal(L),prepend=0)*np.exp(-np.arange(L)/SR*160)
    pr=(tm-B['h'][0])/(end_lost-B['h'][0]);g=.11+.18*pr
    tt=np.arange(L)/SR;add(s,(x*g*(1.0 if k%2==0 else .7))+np.sin(2*np.pi*(1900 if k%2==0 else 1500)*tt)*np.exp(-tt*140)*g*.8);k+=1;tm+=.5
def whoosh(tm,dur=.7,g=.2):
    s=int(tm*SR);L=int(dur*SR);x=np.convolve(rng.standard_normal(L),np.ones(50)/50,'same');e=np.sin(np.linspace(0,np.pi,L))**2;add(s,x*e*g)
def ding(tm,f=1568,g=.12):
    s=int(tm*SR);L=int(1.4*SR);tt=np.arange(L)/SR;add(s,(np.sin(2*np.pi*f*tt)+.4*np.sin(2*np.pi*f*2.0*tt))*np.exp(-tt*3.5)*g)
def pop(tm,f=1318,g=.10):
    s=int(tm*SR);L=int(.45*SR);tt=np.arange(L)/SR;add(s,(np.sin(2*np.pi*f*tt)+.3*np.sin(2*np.pi*f*3*tt))*np.exp(-tt*9)*g)
def beep(tm,f=1046,g=.13,L0=.11):
    s=int(tm*SR);L=int(L0*SR);tt=np.arange(L)/SR;e=np.minimum(1,tt*400)*np.minimum(1,(L0-tt)*400);add(s,np.sign(np.sin(2*np.pi*f*tt))*e*g*.5)
def riser(tm,dur,g=.10):
    s=int(tm*SR);L=int(dur*SR);tt=np.arange(L)/SR;f=300+1600*(tt/dur)**2;add(s,np.sin(2*np.pi*np.cumsum(f)/SR)*(tt/dur)*g)
beep(.02);beep(.2);beep(.38,1318);riser(.5,B['k'][1]-.5)   # alarm + riser: stops the scroll
kick(B['h'][0]-.02,.22);whoosh(B['h'][0]-.1,.5,.22)
whoosh(.05,.6,.10)
for k in ['p','s','f','o']:whoosh(B[k][0]+.05,.6,.2)
ding(B['s'][0]+.15,1568,.14);ding(B['s'][0]+.55,2093,.10)   # elevator ding: the fix
f0=B['f'][0]+B['f'][1]*.42
for dt,fq in [(.1,988),(1.2,1175),(2.2,1318)]:pop(f0+dt,fq,.11)
o=B['o'][0]
for dt,fq in [(.6,1568),(1.6,2093)]:ding(o+dt,fq,.09)
fadeL=int(1.6*SR);mu[-fadeL:]*=np.linspace(1,0,fadeL)
env=np.convolve(np.abs(vo),np.ones(int(.12*SR))/(.12*SR),'same');duck=1-.55*np.clip(env*14,0,1)
mix=np.tanh(mu*duck*1.4+vo*1.0)
st=(np.stack([mix,mix],1)*.9*32767).astype(np.int16)
with wave.open(f'mix-lost-{lang}.wav','wb') as w:w.setnchannels(2);w.setsampwidth(2);w.setframerate(SR);w.writeframes(st.tobytes())
print(lang,'total',round(T,2),'s')

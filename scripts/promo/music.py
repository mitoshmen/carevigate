import numpy as np, wave
import sys,json
SC=json.load(open(sys.argv[1])); OUT=sys.argv[2]
SR=44100; T=sum(d for _,d in SC); n=int(SR*T); t=np.arange(n)/SR
out=np.zeros(n)
def note(f): return 440*2**((f-69)/12)
def env(L,a=0.01,r=0.3):
    e=np.ones(L); A=int(a*SR); R=int(r*SR)
    e[:A]=np.linspace(0,1,A); e[-R:]*=np.linspace(1,0,R); return e
bpm=100; beat=60/bpm; bar=4*beat
chords=[[60,64,67,71],[57,60,64,67],[53,57,60,64],[55,59,62,67]]
# pad
for i in range(int(T/bar)+1):
    c=chords[i%4]; s=int(i*bar*SR); L=min(int(bar*SR*1.05),n-s)
    if L<=0: break
    tt=np.arange(L)/SR; seg=np.zeros(L)
    for m in c:
        f=note(m); seg+=np.sin(2*np.pi*f*tt)*0.5+np.sin(2*np.pi*f*1.003*tt)*0.5
    out[s:s+L]+=seg*env(L,0.4,0.6)*0.035
# pluck arp from 2.6s
for k in range(int(T/(beat/2))):
    tm=k*beat/2
    if tm<2.6 or tm>T-1.0: continue
    c=chords[int(tm/bar)%4]; m=c[k%4]+12; s=int(tm*SR); L=min(int(0.5*SR),n-s); tt=np.arange(L)/SR
    out[s:s+L]+=np.sin(2*np.pi*note(m)*tt)*np.exp(-tt*7)*0.07
# kick + hat from 2.6s
for k in range(int(T/beat)):
    tm=k*beat
    if tm<2.6 or tm>T-1.5: continue
    s=int(tm*SR); L=int(0.25*SR); tt=np.arange(L)/SR
    out[s:s+L]+=np.sin(2*np.pi*(50+90*np.exp(-tt*30))*tt)*np.exp(-tt*12)*0.22
    s2=int((tm+beat/2)*SR); L2=int(0.05*SR)
    if s2+L2<n: out[s2:s2+L2]+=np.random.randn(L2)*np.exp(-np.arange(L2)/SR*80)*0.02
def whoosh(tm):
    s=int((tm-0.25)*SR); L=int(0.5*SR); x=np.random.randn(L)
    x=np.convolve(x,np.ones(30)/30,'same'); e=np.sin(np.linspace(0,np.pi,L))**2
    out[s:s+L]+=x*e*0.25
def ding(tm,f=1318):
    s=int(tm*SR); L=int(0.8*SR); tt=np.arange(L)/SR
    out[s:s+L]+=(np.sin(2*np.pi*f*tt)+0.4*np.sin(2*np.pi*f*2*tt))*np.exp(-tt*5)*0.12
def tap(tm):
    s=int(tm*SR); L=int(0.04*SR); out[s:s+L]+=np.random.randn(L)*np.exp(-np.arange(L)/SR*150)*0.18
cuts=np.cumsum([d for _,d in SC[:-1]])
for c in cuts: whoosh(c)
# hook hit
ding(1.3,880)
tap(cuts[1]+1.6)
c2=cuts[2]; dc=SC[3][1]
ding(c2+dc*0.42); tap(c2+dc*0.6+0.5); ding(c2+dc*0.6+0.7,1568)
ding(cuts[-1]+0.6,1046)
out[-int(1.0*SR):]*=np.linspace(1,0,int(1.0*SR))
out=np.tanh(out*1.4)*0.8
st=np.stack([out,out],1)
with wave.open(OUT,'wb') as w:
    w.setnchannels(2);w.setsampwidth(2);w.setframerate(SR);w.writeframes((st*32767).astype(np.int16).tobytes())

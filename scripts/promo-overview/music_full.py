# Calm background for a long overview: soft pads and a few plucks, ducked under the voice, no drums. usage: music_full.py <parts dir>
import numpy as np, wave, json, sys
P=sys.argv[1];SR=44100
def rd(p):
    with wave.open(p) as w:
        x=np.frombuffer(w.readframes(w.getnframes()),np.int16).astype(float)/32768
        if w.getnchannels()==2: x=x.reshape(-1,2).mean(1)
    return x
vo=rd(P+'/voice.wav'); n=len(vo); T=n/SR; cuts=json.load(open(P+'/cuts.json'))
out=np.zeros(n); rng=np.random.default_rng(7)
note=lambda m:440*2**((m-69)/12)
def env(L,a,r):
    e=np.ones(L);A=int(a*SR);R=min(int(r*SR),L);e[:A]=np.linspace(0,1,A);e[-R:]*=np.linspace(1,0,R);return e
bpm=84;beat=60/bpm;bar=4*beat
chords=[[60,64,67,71],[57,60,64,67],[53,57,60,64],[55,59,62,67]]
for i in range(int(T/bar)+1):
    c=chords[i%4];s=int(i*bar*SR);L=min(int(bar*SR*1.08),n-s)
    if L<=0:break
    tt=np.arange(L)/SR;seg=sum(np.sin(2*np.pi*note(m)*tt)*0.5+np.sin(2*np.pi*note(m)*1.003*tt)*0.5 for m in c)
    out[s:s+L]+=seg*env(L,0.6,0.8)*0.04
for k in range(int(T/(beat))):
    tm=k*beat
    if tm<cuts[0] or tm>T-2: continue
    c=chords[int(tm/bar)%4];s=int(tm*SR);L=min(int(0.7*SR),n-s);tt=np.arange(L)/SR
    out[s:s+L]+=np.sin(2*np.pi*note(c[k%4]+12)*tt)*np.exp(-tt*6)*0.035
for c in cuts:
    s=int((c-0.2)*SR);L=int(0.4*SR)
    if s<0 or s+L>n: continue
    x=np.convolve(rng.standard_normal(L),np.ones(30)/30,'same');out[s:s+L]+=x*np.sin(np.linspace(0,np.pi,L))**2*0.1
fade=int(2.5*SR);out[-fade:]*=np.linspace(1,0,fade)
env_v=np.convolve(np.abs(vo),np.ones(4410)/4410,'same');duck=1-0.6*np.clip(env_v*12,0,1)
mix=out*0.6*duck+vo*1.25;mix=np.tanh(mix*1.1)*0.92
st=(np.stack([mix,mix],1)*32767).astype(np.int16)
with wave.open(P+'/mix.wav','wb') as w: w.setnchannels(2);w.setsampwidth(2);w.setframerate(SR);w.writeframes(st.tobytes())
print('music',round(T,1))

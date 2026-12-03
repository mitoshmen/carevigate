import sys,json,wave,numpy as np
lang,SC=sys.argv[1],json.load(open(sys.argv[2]));SR=44100
def rd(p):
    with wave.open(p) as w:
        x=np.frombuffer(w.readframes(w.getnframes()),np.int16).astype(float)/32768;ch=w.getnchannels();sr=w.getframerate()
    if ch==2:x=x.reshape(-1,2).mean(1)
    if sr!=SR: x=np.interp(np.arange(int(len(x)*SR/sr))*sr/SR,np.arange(len(x)),x)
    return x
m=rd(f'music-{lang}.wav');vo=np.zeros_like(m);acc=0
for i,(n,d) in enumerate(SC):
    v=rd(f'vo-{lang}-{i}.wav');s=int((acc+0.15)*SR);e=min(len(vo),s+len(v));vo[s:e]+=v[:e-s];acc+=d
env=np.convolve(np.abs(vo),np.ones(4410)/4410,'same');duck=1-0.65*np.clip(env*12,0,1)
mix=m*0.55*duck+vo*1.25;mix=np.tanh(mix*1.1)*0.92
st=(np.stack([mix,mix],1)*32767).astype(np.int16)
with wave.open(f'mix-{lang}.wav','wb') as w:w.setnchannels(2);w.setsampwidth(2);w.setframerate(SR);w.writeframes(st.tobytes())

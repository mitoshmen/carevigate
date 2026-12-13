import sys,types,os
import importlib.machinery
for m in ("spacy","spacy.language","spacy.tokens"):
    mod=types.ModuleType(m); mod.__spec__=importlib.machinery.ModuleSpec(m,None); sys.modules.setdefault(m,mod)
import torch, soundfile as sf, numpy as np
torch.set_num_threads(4)
from kokoro import KModel
from misaki import espeak
D=os.path.join(os.path.dirname(os.path.abspath(__file__)),"kokoro-kk")
g2p=espeak.EspeakG2P(language="kk")
model=KModel(config=D+"/config.json",model=D+"/kokoro_kazakh.pth").eval()
vp=torch.load(D+"/km_m1.pt",map_location="cpu",weights_only=True)
def say(text,speed=1.0):
    r=g2p(text); ph=r[0] if isinstance(r,tuple) else r; ref=vp[min(len(ph)-1,vp.shape[0]-1)]
    with torch.no_grad(): a=model(ph,ref,speed=speed)
    return (a.audio if hasattr(a,"audio") else a).numpy()
if __name__=="__main__":
    t="Дәрігерге жазылу — бір минутта. Қоңыраусыз, кезексіз."
    a=say(t); sf.write("test-kk.wav",a,24000); print(len(a)/24000,"sec")

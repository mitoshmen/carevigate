import sys,os,json,subprocess,time,unicodedata
sys.path.insert(0,"/tmp/claude-0/-home-user-carevigate/89f7b589-b2c1-5967-a183-8cb0cc2f317a/scratchpad/video5")
from script5 import TEXT,BEATS
import soundfile as sf, torch, numpy as np
torch.set_num_threads(4)
OUT="/tmp/claude-0/-home-user-carevigate/89f7b589-b2c1-5967-a183-8cb0cc2f317a/scratchpad/video5/"
lang=sys.argv[1]
def clean(t): return unicodedata.normalize("NFC",t.replace("́",""))
if lang=="kk":
    import kk_tts
    gen=lambda t: (kk_tts.say(t,speed=1.08),24000)
else:
    from qwen_tts import Qwen3TTSModel
    m=Qwen3TTSModel.from_pretrained("qwen17",device_map="cpu",dtype=torch.float32)
    L,S={"ru":("Russian","Aiden"),"en":("English","Ryan")}[lang]
    ins="Calm, warm, friendly voice of a modern health-tech advertisement. Clear, natural pace, gentle smile."
    def gen(t):
        w,sr=m.generate_custom_voice(text=t,language=L,speaker=S,instruct=ins); return w[0],sr
os.makedirs(OUT+f"vo-{lang}",exist_ok=True); res={}
for b in BEATS:
    t0=time.time(); a,sr=gen(clean(TEXT[lang][b])); tmp=OUT+f"vo-{lang}/{b}.raw.wav"
    a=np.asarray(a,dtype="float32"); idx=np.where(np.abs(a)>0.012)[0]
    if len(idx): a=a[max(0,idx[0]-int(.05*sr)):idx[-1]+int(.25*sr)]
    sf.write(tmp,a,sr)
    subprocess.run(["ffmpeg","-y","-loglevel","error","-i",tmp,"-ar","22050","-ac","1","-af","highpass=f=70",OUT+f"vo-{lang}/{b}.wav"],check=True)
    os.remove(tmp); x,s=sf.read(OUT+f"vo-{lang}/{b}.wav"); res[b]=round(len(x)/s,3); print(lang,b,res[b],round(time.time()-t0),"s",flush=True)
json.dump(res,open(OUT+f"voice-{lang}.json","w")); print(lang,res,round(sum(res.values()),1))

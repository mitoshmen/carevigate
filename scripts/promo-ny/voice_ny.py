# usage (run from the TTS workspace that holds qwen17/, k5/ and kk-ref.wav):
#   python voice_ny.py ru|en   (Qwen3-TTS, Apache-2.0)   |   python voice_ny.py kk  (k5 Kazakh VoxCPM2, Apache-2.0)
import sys,os,json,subprocess,time,unicodedata,numpy as np,soundfile as sf,torch
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from script_ny import TEXT,BEATS
torch.set_num_threads(4)
OUT=os.environ["NY_OUT"]+"/"; lang=sys.argv[1]
def clean(t): return unicodedata.normalize("NFC",t)
if lang=="kk":
    from voxcpm import VoxCPM
    m=VoxCPM.from_pretrained("k5",load_denoiser=False,local_files_only=True,optimize=False,device="cpu"); SR=m.tts_model.sample_rate
    def gen(t):
        torch.manual_seed(11)
        return m.generate(text=t,reference_wav_path="kk-ref.wav",inference_timesteps=12,cfg_value=2.0),SR
else:
    from qwen_tts import Qwen3TTSModel
    m=Qwen3TTSModel.from_pretrained("qwen17",device_map="cpu",dtype=torch.float32)
    L,S={"ru":("Russian","Aiden"),"en":("English","Ryan")}[lang]
    ins="Warm, friendly, slightly festive voice of a New Year health-tech advertisement. Clear natural pace, gentle smile."
    def gen(t):
        w,sr=m.generate_custom_voice(text=t,language=L,speaker=S,instruct=ins); return w[0],sr
os.makedirs(OUT+f"vo-{lang}",exist_ok=True); res={}
for b in BEATS:
    t0=time.time(); a,sr=gen(clean(TEXT[lang][b])); a=np.asarray(a,dtype="float32")
    idx=np.where(np.abs(a)>0.012)[0]
    if len(idx): a=a[max(0,idx[0]-int(.05*sr)):idx[-1]+int(.25*sr)]
    tmp=OUT+f"vo-{lang}/{b}.raw.wav"; sf.write(tmp,a,sr)
    subprocess.run(["ffmpeg","-y","-loglevel","error","-i",tmp,"-ar","22050","-ac","1","-af","highpass=f=70",OUT+f"vo-{lang}/{b}.wav"],check=True)
    os.remove(tmp); x,s=sf.read(OUT+f"vo-{lang}/{b}.wav"); res[b]=round(len(x)/s,3); print(lang,b,res[b],round(time.time()-t0),"s",flush=True)
json.dump(res,open(OUT+f"voice-{lang}.json","w")); print(lang,res,round(sum(res.values()),1))

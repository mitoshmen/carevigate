# usage (in the TTS workspace that holds qwen17/): NY_OUT=<dir> python voice_full.py phone|pc
# Qwen3-TTS 1.7B CustomVoice, speaker Ryan (Apache-2.0). Each take is retried until it has no long internal gap and a sane length.
import sys,os,json,wave,time,unicodedata,subprocess
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from script_full import PHONE,PC
kind=sys.argv[1];BEATS=PHONE if kind=="phone" else PC
OUT=os.environ["NY_OUT"]+"/"+kind+"/";os.makedirs(OUT,exist_ok=True);res={}
import numpy as np,soundfile as sf,torch
torch.set_num_threads(4)
from qwen_tts import Qwen3TTSModel
m=Qwen3TTSModel.from_pretrained("qwen17",device_map="cpu",dtype=torch.float32)
spoken=lambda t:unicodedata.normalize("NFC",t.replace("Carevigate","Кэрвигейт"))
TRIM="silenceremove=start_periods=1:start_threshold=-46dB,areverse,silenceremove=start_periods=1:start_threshold=-46dB,areverse"
INS=["Calm, friendly and clear product-demo narration, steady confident pace, warm and engaged, no long pauses.","Warm, upbeat and professional explainer voice, continuous, natural pauses only at commas."]
def gap(x,sr):
    n=int(.05*sr);e=[np.sqrt(np.mean(x[i:i+n]**2)) for i in range(0,len(x)-n,n)];best=cur=0
    for v in e:
        cur=cur+1 if v<.004 else 0;best=max(best,cur)
    return best*.05
for k,text in BEATS:
    lim=len(text.split())*0.6+2.0;best=None
    for att in range(6):
        t0=time.time();w,sr=m.generate_custom_voice(text=spoken(text),language="Russian",speaker="Ryan",instruct=INS[att%2]);x=np.asarray(w[0],dtype="float32")
        raw=OUT+f"{k}.raw.wav";sf.write(raw,x,sr);dst=OUT+f"{k}.wav"
        subprocess.run(["ffmpeg","-y","-loglevel","error","-i",raw,"-ar","22050","-ac","1","-af",TRIM+",highpass=f=70",dst],check=True);os.remove(raw)
        y,s2=sf.read(dst);d=round(len(y)/s2,3);g=gap(y,s2);print(kind,k,att,d,"lim",round(lim,1),"gap",round(g,2),round(time.time()-t0),"s",flush=True)
        if g<=1.0 and d<=lim:break
    res[k]=d
json.dump(res,open(OUT+f"voice-{kind}.json","w"));print(kind,res,round(sum(res.values()),1))

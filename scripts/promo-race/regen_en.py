# usage: NY_OUT=<dir> python regen_en.py beat[,beat]  -- regenerate EN beats until the take has no internal gap > 0.45 s and a sane length
import sys,os,json,wave,time,unicodedata,subprocess
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from script_race import TEXT,SPOKEN
import numpy as np,soundfile as sf,torch
torch.set_num_threads(4)
from qwen_tts import Qwen3TTSModel
OUT=os.environ["NY_OUT"]+"/";a,b=SPOKEN["en"]
m=Qwen3TTSModel.from_pretrained("qwen17",device_map="cpu",dtype=torch.float32)
TRIM="silenceremove=start_periods=1:start_threshold=-46dB,areverse,silenceremove=start_periods=1:start_threshold=-46dB,areverse"
HOOKFX="highpass=f=90,acompressor=threshold=-24dB:ratio=6:attack=3:release=60,equalizer=f=3200:t=q:w=1:g=4,volume=1.6,alimiter=limit=0.95"
INS={"k":["Urgent, surprised and punchy, a loud sudden call-out. Short and fast.","Excited and loud, like a friend suddenly shouting a warning. Fast."],
     "d":["Quick, upbeat and confident, one smooth fast sentence flow, no pauses.","Fast energetic narration, continuous, no pauses between phrases."]}
def gap(x,sr):
    n=int(.05*sr);e=np.array([np.sqrt(np.mean(x[i:i+n]**2)) for i in range(0,len(x)-n,n)]);q=e<.004;best=cur=0
    for v in q:
        cur=cur+1 if v else 0;best=max(best,cur)
    return best*.05
for k in sys.argv[1].split(","):
    text=unicodedata.normalize("NFC",TEXT["en"][k].replace(a,b));limit={"k":3.2,"d":6.0}.get(k,6.0);ok=False
    for att in range(6):
        ins=INS.get(k,["Energetic, upbeat and clear, no pauses."])[att%len(INS.get(k,["x"]))]
        t0=time.time();w,sr=m.generate_custom_voice(text=text,language="English",speaker="Ryan",instruct=ins);x=np.asarray(w[0],dtype="float32")
        raw=OUT+f"vo-en/{k}.raw.wav";sf.write(raw,x,sr)
        subprocess.run(["ffmpeg","-y","-loglevel","error","-i",raw,"-ar","22050","-ac","1","-af",TRIM+(","+HOOKFX if k=="k" else ",highpass=f=70"),OUT+f"vo-en/{k}.new.wav"],check=True)
        y,s=sf.read(OUT+f"vo-en/{k}.new.wav");d=len(y)/s;g=gap(y,s);print(k,att,round(d,2),"gap",round(g,2),round(time.time()-t0),"s",flush=True)
        if g<=.45 and d<=limit:ok=True;break
    os.replace(OUT+f"vo-en/{k}.new.wav",OUT+f"vo-en/{k}.wav");os.remove(raw);print(k,"ok" if ok else "BEST-EFFORT",flush=True)

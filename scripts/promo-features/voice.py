# usage: FEAT=<workdir> python voice.py ru|en [keys] [take]  in the TTS workspace that holds qwen17/ (Qwen3-TTS 1.7B CustomVoice, speaker Ryan, Apache-2.0)
#        FEAT=<workdir> PIPER_VOICES=<dir> python3 voice.py kk [keys] (Piper kk_KZ-issai-high, speaker 4, CC BY 4.0 ISSAI)
import sys,os,json,time,wave,unicodedata,subprocess
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from script import BEATS,LIMIT,say
lang=sys.argv[1];keys=sys.argv[2].split(",") if len(sys.argv)>2 else BEATS
O=os.environ["FEAT"]+f"/vo/{lang}/";os.makedirs(O,exist_ok=True);J=O+"len.json";res=json.load(open(J)) if os.path.exists(J) else {}
TRIM="silenceremove=start_periods=1:start_threshold=-46dB,areverse,silenceremove=start_periods=1:start_threshold=-46dB,areverse,highpass=f=65"
def post(raw,dst):
    subprocess.run(["ffmpeg","-y","-loglevel","error","-i",raw,"-ar","44100","-ac","1","-af",TRIM,dst],check=True);os.remove(raw)
    with wave.open(dst) as w:return round(w.getnframes()/w.getframerate(),3)
T=lambda k:unicodedata.normalize("NFC",say(lang,k))
if lang=="kk":
    from piper import PiperVoice
    from piper.config import SynthesisConfig
    v=PiperVoice.load(os.environ["PIPER_VOICES"].rstrip("/")+"/kk_KZ-issai-high.onnx")
    for k in keys:
        with wave.open(O+"raw.wav","wb") as w:v.synthesize_wav(T(k),w,syn_config=SynthesisConfig(speaker_id=4,length_scale={"k":.86,"o":.96}.get(k,.9),noise_scale=.6,noise_w_scale=.8))
        res[k]=post(O+"raw.wav",O+k+".wav");print(lang,k,res[k],flush=True)
else:
    import numpy as np,soundfile as sf,torch
    torch.set_num_threads(4)
    from qwen_tts import Qwen3TTSModel
    m=Qwen3TTSModel.from_pretrained("qwen17",device_map="cpu",dtype=torch.float32)
    HOOK=["Dramatic, intriguing hook of a short social video, direct and clear, a small pause between the sentences.","Punchy, surprised, confident call-out, clear and quick."]
    BODY=["Confident, friendly and energetic narrator of a short tech ad, natural pace, no long pauses.","Upbeat, warm and clear, continuous, no long pauses."]
    def gap(x,sr):
        n=int(.05*sr);best=cur=0
        for i in range(0,len(x)-n,n):
            cur=cur+1 if np.sqrt(np.mean(x[i:i+n]**2))<.004 else 0;best=max(best,cur)
        return best*.05
    for k in keys:
        best=None
        for att in range(4):
            t0=time.time();w,sr=m.generate_custom_voice(text=T(k),language={"ru":"Russian","en":"English"}[lang],speaker="Ryan",instruct=(HOOK if k=="k" else BODY)[att%2],max_new_tokens=int(12.5*(LIMIT[lang][k]*1.6+1.5)))
            sf.write(O+"raw.wav",np.asarray(w[0],dtype="float32"),sr);d=post(O+"raw.wav",O+"try.wav");y,s2=sf.read(O+"try.wav");g=gap(y,s2);sc=max(0,d-LIMIT[lang][k])*2+max(0,g-.6)
            print(lang,k,att,d,"gap",round(g,2),round(time.time()-t0),"s",flush=True)
            if best is None or sc<best[0]:best=(sc,d);os.replace(O+"try.wav",O+k+".wav")
            else:os.remove(O+"try.wav")
            if sc==0:break
        res[k]=best[1];json.dump(res,open(J,"w"))
json.dump(res,open(J,"w"));print(lang,res,round(sum(res.values()),1))

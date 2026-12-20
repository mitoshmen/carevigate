# usage: NY_OUT=<dir> PIPER_VOICES=<dir> python voice_lost.py ru|kk   (Piper: ru_RU-dmitri-medium CC0, kk_KZ-issai-high speaker 4 CC BY 4.0)
#        NY_OUT=<dir> python voice_lost.py en   (Qwen3-TTS 1.7B CustomVoice, Apache-2.0; run in the TTS workspace holding qwen17/)
import sys,os,json,wave,time,unicodedata
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from script_lost import TEXT,BEATS,SPOKEN
OUT=os.environ["NY_OUT"]+"/";lang=sys.argv[1];a,b=SPOKEN[lang]
spoken=lambda t:unicodedata.normalize("NFC",t.replace(a,b).replace("ЖИ-көмекші","жасанды интеллект көмекшісі"))
os.makedirs(OUT+f"vo-{lang}",exist_ok=True);res={}
if lang in("ru","kk"):
    from piper import PiperVoice
    from piper.config import SynthesisConfig
    T=os.environ["PIPER_VOICES"].rstrip("/")+"/"
    model,spk=("ru_RU-dmitri-medium",None) if lang=="ru" else ("kk_KZ-issai-high",4)
    v=PiperVoice.load(T+model+".onnx");cfg=SynthesisConfig(speaker_id=spk,length_scale=0.86 if lang=="ru" else 0.9,noise_scale=0.6,noise_w_scale=0.8)
    for k in BEATS:
        p=OUT+f"vo-{lang}/{k}.wav"
        with wave.open(p,"wb") as w: v.synthesize_wav(spoken(TEXT[lang][k]),w,syn_config=cfg)
        with wave.open(p) as w: res[k]=round(w.getnframes()/w.getframerate(),3)
        print(lang,k,res[k],flush=True)
else:
    import subprocess,numpy as np,soundfile as sf,torch
    torch.set_num_threads(4)
    from qwen_tts import Qwen3TTSModel
    m=Qwen3TTSModel.from_pretrained("qwen17",device_map="cpu",dtype=torch.float32)
    ins="Energetic, confident, upbeat voice of a punchy social-media ad. Fast natural pace, no long pauses, clear and friendly."
    for k in BEATS:
        t0=time.time();w,sr=m.generate_custom_voice(text=spoken(TEXT[lang][k]),language="English",speaker="Ryan",instruct=ins);x=np.asarray(w[0],dtype="float32")
        idx=np.where(np.abs(x)>0.012)[0]
        if len(idx): x=x[max(0,idx[0]-int(.05*sr)):idx[-1]+int(.25*sr)]
        tmp=OUT+f"vo-{lang}/{k}.raw.wav";sf.write(tmp,x,sr)
        subprocess.run(["ffmpeg","-y","-loglevel","error","-i",tmp,"-ar","22050","-ac","1","-af","highpass=f=70",OUT+f"vo-{lang}/{k}.wav"],check=True);os.remove(tmp)
        y,s=sf.read(OUT+f"vo-{lang}/{k}.wav");res[k]=round(len(y)/s,3);print(lang,k,res[k],round(time.time()-t0),"s",flush=True)
json.dump(res,open(OUT+f"voice-{lang}.json","w"));print(lang,res,round(sum(res.values()),1))

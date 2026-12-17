# Piper voices, the same as in the posted 24-second ad: ru_RU-dmitri-medium (CC0), kk_KZ-issai-high speaker 4 (CC BY 4.0, ISSAI).
# usage: NY_OUT=<dir> PIPER_VOICES=<dir with .onnx> python voice_ny_piper.py ru|kk
import sys,os,json,wave
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from script_ny import TEXT,BEATS
from piper import PiperVoice
from piper.config import SynthesisConfig
T=os.environ["PIPER_VOICES"].rstrip("/")+"/";OUT=os.environ["NY_OUT"]+"/";lang=sys.argv[1]
model,spk=("ru_RU-dmitri-medium",None) if lang=="ru" else ("kk_KZ-issai-high",4)
v=PiperVoice.load(T+model+".onnx");cfg=SynthesisConfig(speaker_id=spk,length_scale=0.86 if lang=="ru" else 0.9,noise_scale=0.6,noise_w_scale=0.8)
os.makedirs(OUT+f"vo-{lang}",exist_ok=True);res={}
for b in BEATS:
    t=TEXT[lang][b].replace("Кэрвигейт","Кэрвиге́йт") if lang=="ru" else TEXT[lang][b]
    p=OUT+f"vo-{lang}/{b}.wav"
    with wave.open(p,"wb") as w: v.synthesize_wav(t,w,syn_config=cfg)
    with wave.open(p) as w: res[b]=round(w.getnframes()/w.getframerate(),3)
    print(lang,b,res[b],flush=True)
json.dump(res,open(OUT+f"voice-{lang}.json","w"));print(lang,res,round(sum(res.values()),1))

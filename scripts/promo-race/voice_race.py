# usage: NY_OUT=<dir> PIPER_VOICES=<dir> python voice_race.py ru|kk   (Piper: ru_RU-dmitri-medium CC0, kk_KZ-issai-high speaker 4 CC BY 4.0)
#        NY_OUT=<dir> python voice_race.py en   (Qwen3-TTS 1.7B CustomVoice, Apache-2.0; run in the TTS workspace holding qwen17/)
# The hook beat "k" is delivered faster and louder (shock effect); every file is trimmed of leading/trailing silence.
import sys,os,json,wave,time,unicodedata,subprocess
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from script_race import TEXT,BEATS,SPOKEN
OUT=os.environ["NY_OUT"]+"/";lang=sys.argv[1];a,b=SPOKEN[lang]
spoken=lambda t:unicodedata.normalize("NFC",t.replace(a,b))
os.makedirs(OUT+f"vo-{lang}",exist_ok=True);res={}
TRIM="silenceremove=start_periods=1:start_threshold=-46dB,areverse,silenceremove=start_periods=1:start_threshold=-46dB,areverse"
HOOKFX="highpass=f=90,acompressor=threshold=-24dB:ratio=6:attack=3:release=60,equalizer=f=3200:t=q:w=1:g=4,volume=1.6,alimiter=limit=0.95"
def post(src,dst,hook):
    af=TRIM+(","+HOOKFX if hook else ",highpass=f=70")
    subprocess.run(["ffmpeg","-y","-loglevel","error","-i",src,"-ar","22050","-ac","1","-af",af,dst],check=True)
    with wave.open(dst) as w: return round(w.getnframes()/w.getframerate(),3)
if lang in("ru","kk"):
    from piper import PiperVoice
    from piper.config import SynthesisConfig
    T=os.environ["PIPER_VOICES"].rstrip("/")+"/"
    model,spk=("ru_RU-dmitri-medium",None) if lang=="ru" else ("kk_KZ-issai-high",4)
    v=PiperVoice.load(T+model+".onnx")
    for k in BEATS:
        hook=k=="k";ls=(0.74 if lang=="ru" else 0.8) if hook else (0.86 if lang=="ru" else 0.9)
        cfg=SynthesisConfig(speaker_id=spk,length_scale=ls,noise_scale=0.85 if hook else 0.6,noise_w_scale=0.9 if hook else 0.8)
        raw=OUT+f"vo-{lang}/{k}.raw.wav"
        with wave.open(raw,"wb") as w: v.synthesize_wav(spoken(TEXT[lang][k]),w,syn_config=cfg)
        res[k]=post(raw,OUT+f"vo-{lang}/{k}.wav",hook);os.remove(raw);print(lang,k,res[k],flush=True)
else:
    import numpy as np,soundfile as sf,torch
    torch.set_num_threads(4)
    from qwen_tts import Qwen3TTSModel
    m=Qwen3TTSModel.from_pretrained("qwen17",device_map="cpu",dtype=torch.float32)
    INS={"k":"Shocked, loud and urgent, a sudden dramatic shout that stops someone in their tracks, very high energy.",
         "d":"Fast, energetic and confident, ticking off steps one by one, no pauses.","o":"Warm, confident, upbeat closing line of a social-media ad, clear and friendly."}
    base="Energetic, excited and playful, the fast voice of a punchy social-media challenge ad, no long pauses."
    for k in BEATS:
        t0=time.time();w,sr=m.generate_custom_voice(text=spoken(TEXT[lang][k]),language="English",speaker="Ryan",instruct=INS.get(k,base));x=np.asarray(w[0],dtype="float32")
        raw=OUT+f"vo-{lang}/{k}.raw.wav";sf.write(raw,x,sr)
        res[k]=post(raw,OUT+f"vo-{lang}/{k}.wav",k=="k");os.remove(raw);print(lang,k,res[k],round(time.time()-t0),"s",flush=True)
json.dump(res,open(OUT+f"voice-{lang}.json","w"));print(lang,res,round(sum(res.values()),1))

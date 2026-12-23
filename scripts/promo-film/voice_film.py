# usage: FILM=<workdir> python voice_film.py ru|en   (in the TTS workspace that holds qwen17/) — Qwen3-TTS 1.7B CustomVoice, speaker Ryan, Apache-2.0
#        FILM=<workdir> PIPER_VOICES=<dir> python voice_film.py kk   — Piper kk_KZ-issai-high speaker 4, same settings as the published Kazakh reels (CC BY 4.0, ISSAI)
import sys,os,json,time,wave,unicodedata,subprocess
HERE=os.path.dirname(os.path.abspath(__file__));sys.path.insert(0,HERE)
from script_film import TEXT,TONE
lang=sys.argv[1];only=sys.argv[2].split(",") if len(sys.argv)>2 else None
W=os.environ["FILM"];OUT=f"{W}/vo/{lang}/";os.makedirs(OUT,exist_ok=True)
SLOT={k:v[1] for k,v in json.load(open(HERE+"/timeline.json"))["voice"].items()}
RES=f"{W}/vo/{lang}.json";res=json.load(open(RES)) if os.path.exists(RES) else {}
TRIM="silenceremove=start_periods=1:start_threshold=-46dB,areverse,silenceremove=start_periods=1:start_threshold=-46dB,areverse"
def tighten(raw,keep=.42,longer=.6):
    # A long pause inside a phrase is shortened, not generated again: Qwen adds 1–2 s pauses in slow tones.
    import numpy as np,soundfile as sf
    x,sr=sf.read(raw,dtype="float32");n=int(.02*sr);e=np.array([np.sqrt(np.mean(x[i:i+n]**2)) for i in range(0,len(x)-n,n)]);q=e<.005;out=[];i=pos=0
    while i<len(q):
        if q[i]:
            j=i
            while j<len(q) and q[j]:j+=1
            if (j-i)*.02>longer and i>0 and j<len(q):
                a=(i*n)+int(keep/2*sr);b=(j*n)-int(keep/2*sr);out.append(x[pos:a]);pos=b
            i=j
        else:i+=1
    out.append(x[pos:]);f=int(.01*sr);y=out[0]
    for o in out[1:]:
        r=np.linspace(0,1,f);y=np.concatenate([y[:-f],y[-f:]*(1-r)+o[:f]*r,o[f:]])
    sf.write(raw,y,sr)
def post(raw,dst):
    tighten(raw)
    subprocess.run(["ffmpeg","-y","-loglevel","error","-i",raw,"-ar","44100","-ac","1","-af",TRIM+",highpass=f=60",dst],check=True)
    with wave.open(dst) as w:return round(w.getnframes()/w.getframerate(),3)
keys=[k for k in TEXT[lang] if not only or k in only]
if lang=="kk":
    from piper import PiperVoice
    from piper.config import SynthesisConfig
    v=PiperVoice.load(os.environ["PIPER_VOICES"].rstrip("/")+"/kk_KZ-issai-high.onnx")
    OWN={"v5":(1.1,.5,.5),"v19":(.94,.6,.8),"v21":(1,.6,.8)}   # slower where the brand name or a long list is said; the name is written the way this voice reads it clearly
    for k in keys:
        raw=OUT+k+".raw.wav";ls,ns,nw=OWN.get(k,(.9,.6,.8));cfg=SynthesisConfig(speaker_id=4,length_scale=ls,noise_scale=ns,noise_w_scale=nw)
        with wave.open(raw,"wb") as w:v.synthesize_wav(unicodedata.normalize("NFC",TEXT[lang][k]),w,syn_config=cfg)
        res[k]=post(raw,OUT+k+".wav");os.remove(raw);print(lang,k,res[k],"slot",SLOT[k],"OK" if res[k]<=SLOT[k] else "LONG",flush=True)
else:
    import numpy as np,soundfile as sf,torch
    torch.set_num_threads(4)
    from qwen_tts import Qwen3TTSModel
    m=Qwen3TTSModel.from_pretrained("qwen17",device_map="cpu",dtype=torch.float32)
    INS={"dark":["Low, hushed movie-trailer narrator. Slow, tense, intimate, worried. Clear short phrases.","Deep quiet cinematic voice, suspenseful and slow."],
         "hope":["Soft, low movie-trailer voice, slow, hopeful, a spark of wonder.","Deep warm cinematic voice, gentle, a little mysterious."],
         "epic":["Epic movie-trailer narrator. Deep, powerful, confident, unhurried, triumphant.","Deep cinematic trailer voice, big and confident, slow and clear."],
         "warm":["Confident warm cinematic narrator. Clear, energetic, measured, premium tech film.","Deep warm trailer voice, confident, smooth, clear."],
         "punch":["Punchy, crisp movie-trailer callout, one short phrase, strong and clear.","Strong short cinematic callout, confident."]}
    def gap(x,sr):
        n=int(.05*sr);e=[np.sqrt(np.mean(x[i:i+n]**2)) for i in range(0,len(x)-n,n)];best=cur=0
        for q in e:
            cur=cur+1 if q<.004 else 0;best=max(best,cur)
        return best*.05
    for k in keys:
        tone=TONE[k];best=None
        for att in range(4):
            t0=time.time();w,sr=m.generate_custom_voice(text=unicodedata.normalize("NFC",TEXT[lang][k]),language={"ru":"Russian","en":"English"}[lang],speaker="Ryan",instruct=INS[tone][att%2],max_new_tokens=int(12.5*(SLOT[k]*1.5+1.5)))
            x=np.asarray(w[0],dtype="float32");raw=OUT+k+".raw.wav";sf.write(raw,x,sr);dst=OUT+f"{k}.try.wav";d=post(raw,dst);os.remove(raw)
            y,s2=sf.read(dst);g=gap(y,s2);ok=d<=SLOT[k] and d>=.35 and g<=(1.0 if tone=="dark" else .8)
            print(lang,k,att,d,"slot",SLOT[k],"gap",round(g,2),"ok" if ok else "retry",round(time.time()-t0),"s",flush=True)
            score=max(0,d-SLOT[k])*3+max(0,g-.8)
            if best is None or score<best[0]:best=(score,d);os.replace(dst,OUT+k+".wav")
            elif os.path.exists(dst):os.remove(dst)
            if ok:break
        res[k]=best[1];json.dump(res,open(RES,"w"))
json.dump(res,open(RES,"w"));print(lang,"total",round(sum(res.values()),1),"long:",[k for k in res if res[k]>SLOT[k]])

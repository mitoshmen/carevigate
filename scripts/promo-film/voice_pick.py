# Short callouts come out unclear when they are generated one by one, so they are read in one breath and cut at the pauses.
# In the TTS workspace (qwen17/):  FILM=<workdir> python voice_pick.py gen <ru|en> <group[,group]> <takes>   -> vo/cand/<lang>-<group>-<take>.wav
# Anywhere with numpy+soundfile:   FILM=<workdir> python voice_pick.py cut <lang> <group> <take> [v5,_]      -> vo/<lang>/<key>.wav ("_" drops a part)
import sys,os,json,time,unicodedata,subprocess,numpy as np,soundfile as sf
HERE=os.path.dirname(os.path.abspath(__file__));sys.path.insert(0,HERE)
from script_film import TEXT
GROUPS=dict(m=["v14","v15","v16","v17"],w=["v11","v12","v13"],b=["v21"],n=["v20a","v20b","v20c"],q=["v2a","v2b","v2c"])
INS=["Confident warm cinematic narrator. Calm, very clear diction, every word pronounced fully. Pause between sentences.","Deep warm cinematic voice, confident, slow and clear, native speaker. Pause between sentences."]
DARK=["Low, hushed movie-trailer narrator. Slow, tense, worried, but every word is pronounced clearly. Pause between sentences.","Deep quiet cinematic voice, suspenseful, slow and clear. Pause between sentences."]
W=os.environ["FILM"];C=f"{W}/vo/cand";os.makedirs(C,exist_ok=True)
A=sys.argv[1:];mode,lang=A[0],A[1];sys.argv=sys.argv[:1]
keys=lambda g:GROUPS.get(g,[g])
if mode=="gen":
    import torch
    torch.set_num_threads(4)
    from qwen_tts import Qwen3TTSModel
    m=Qwen3TTSModel.from_pretrained("qwen17",device_map="cpu",dtype=torch.float32)
    for g in A[2].split(","):
        t=" ".join(TEXT[lang][k] for k in keys(g))
        for i in range(int(A[3])):
            t0=time.time();w,sr=m.generate_custom_voice(text=unicodedata.normalize("NFC",t),language={"ru":"Russian","en":"English"}[lang],speaker="Ryan",instruct=(DARK if g in ("q","v1","v3") else INS)[i%2],max_new_tokens=int(len(t)*1.35+30))
            x=np.asarray(w[0],dtype="float32");f=f"{C}/{lang}-{g}-{i}.wav";sf.write(f,x,sr);print(f,round(len(x)/sr,2),"s",round(time.time()-t0),"s",flush=True)
else:
    g=A[2];K=A[4].split(",") if len(A)>4 else keys(g);x,sr=sf.read(f"{C}/{lang}-{g}-{A[3]}.wav",dtype="float32");n=int(.01*sr);e=np.array([np.sqrt(np.mean(x[i:i+n]**2)) for i in range(0,len(x)-n,n)]);e=np.convolve(e,np.ones(3)/3,"same");thr=max(.004,.035*np.percentile(e,95))
    on=np.where(e>thr)[0];a,b=on[0],on[-1]+1;gaps=[];i=a
    while i<b:
        if e[i]<=thr:
            j=i
            while j<b and e[j]<=thr:j+=1
            gaps.append((j-i,i,j));i=j
        else:i+=1
    cut=sorted(sorted(gaps,reverse=True)[:len(K)-1],key=lambda q:q[1]);assert len(cut)==len(K)-1,"not enough pauses"
    S=[a]+[q[2] for q in cut];E=[q[1] for q in cut]+[b];slot=json.load(open(HERE+"/timeline.json"))["voice"]
    print("pauses, s:",[round(float(q[0])*.01,2) for q in cut],"next longest:",[round(float(q[0])*.01,2) for q in sorted(gaps,reverse=True)[len(K)-1:len(K)+1]])
    for k,s0,e0 in zip(K,S,E):
        if k=="_":continue
        y=x[max(0,(s0-3)*n):min(len(x),(e0+9)*n)].copy();f=int(.012*sr);y[:f]*=np.linspace(0,1,f);r=int(.06*sr);y[-r:]*=np.linspace(1,0,r);raw=f"{C}/_.wav";sf.write(raw,y,sr);dst=f"{W}/vo/{lang}/{k}.wav"
        subprocess.run(["ffmpeg","-y","-loglevel","error","-i",raw,"-ar","44100","-ac","1","-af","highpass=f=60",dst],check=True);os.remove(raw);print(k,round(len(y)/sr,2),"s, slot",slot[k][1])

import sys,os,json,subprocess,time,torch,numpy as np,soundfile as sf
sys.path.insert(0,"/tmp/claude-0/-home-user-carevigate/89f7b589-b2c1-5967-a183-8cb0cc2f317a/scratchpad/video5")
from script5 import TEXT,BEATS
torch.set_num_threads(4)
from voxcpm import VoxCPM
OUT="/tmp/claude-0/-home-user-carevigate/89f7b589-b2c1-5967-a183-8cb0cc2f317a/scratchpad/video5/"
m=VoxCPM.from_pretrained("k5",load_denoiser=False,local_files_only=True,optimize=False,device="cpu"); SR=m.tts_model.sample_rate
torch.manual_seed(7)
ref=m.generate(text=TEXT["kk"]["h"],inference_timesteps=12,cfg_value=2.0); sf.write("kk-ref.wav",ref,SR)
os.makedirs(OUT+"vo-kk-vox",exist_ok=True); res={}
def trim(a,sr):
    idx=np.where(np.abs(a)>0.01)[0]
    return a[max(0,idx[0]-int(.05*sr)):idx[-1]+int(.25*sr)] if len(idx) else a
for b in BEATS:
    t0=time.time(); torch.manual_seed(11)
    a=m.generate(text=TEXT["kk"][b],reference_wav_path="kk-ref.wav",inference_timesteps=12,cfg_value=2.0)
    tmp=OUT+f"vo-kk-vox/{b}.raw.wav"; sf.write(tmp,trim(np.asarray(a,dtype="float32"),SR),SR)
    subprocess.run(["ffmpeg","-y","-loglevel","error","-i",tmp,"-ar","22050","-ac","1","-af","highpass=f=70",OUT+f"vo-kk-vox/{b}.wav"],check=True)
    os.remove(tmp); x,s=sf.read(OUT+f"vo-kk-vox/{b}.wav"); res[b]=round(len(x)/s,3); print("kk",b,res[b],round(time.time()-t0),"s",flush=True)
json.dump(res,open(OUT+"voice-kk-vox.json","w")); print(res,sum(res.values()))

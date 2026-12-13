import wave, json, sys, os
from piper import PiperVoice, SynthesisConfig
from script5 import TEXT, BEATS
T="/tmp/claude-0/-home-user-carevigate/89f7b589-b2c1-5967-a183-8cb0cc2f317a/scratchpad/tts/"
lang=sys.argv[1]
if lang=="ru": v=PiperVoice.load(T+"ru_RU-dmitri-medium.onnx"); cfg=SynthesisConfig(length_scale=1.04,noise_scale=0.6,noise_w_scale=0.8)
elif lang=="kk": v=PiperVoice.load(T+"kk_KZ-issai-high.onnx"); cfg=SynthesisConfig(speaker_id=3,length_scale=1.02,noise_scale=0.6,noise_w_scale=0.8)
else: v=PiperVoice.load(T+"en_US-ljspeech-high.onnx"); cfg=SynthesisConfig(length_scale=1.06,noise_scale=0.5,noise_w_scale=0.7)
os.makedirs(f"vo-{lang}",exist_ok=True); out={}
for b in BEATS:
    p=f"vo-{lang}/{b}.wav"
    with wave.open(p,"wb") as w: v.synthesize_wav(TEXT[lang][b],w,syn_config=cfg)
    with wave.open(p) as w: out[b]=round(w.getnframes()/w.getframerate(),3)
json.dump(out,open(f"voice-{lang}.json","w")); print(lang,out,round(sum(out.values()),1))

import json, sys, wave, io
from piper import PiperVoice
from piper.config import SynthesisConfig
import os
# Piper voices from huggingface.co/rhasspy/piper-voices (ru_RU-dmitri-medium CC0, kk_KZ-issai-high CC-BY-4.0)
T=os.environ.get("PIPER_VOICES","./voices/")
LINES={
"ru":("ru_RU-dmitri-medium",None,[
 "Записались к врачу… а где кабинет двести один?",
 "Кэрвиге́йт — запись, подготовка и путь до кабинета в одном месте.",
 "Шаг первый: выберите частную клинику и отправьте заявку.",
 "Шаг второй: клиника подтвердит время. А вы нажмёте: подтверждаю, что приду.",
 "Шаг третий: все визиты семьи — в одном календаре.",
 "Шаг четвёртый: маршрут до нужного кабинета — на схеме и в объёме.",
 "Кэрвиге́йт точка ком. Клиникам — пилот, пишите в директ."]),
"kk":("kk_KZ-issai-high",4,[
 "Дәрігерге жазылдыңыз… ал екі жүз бірінші кабинет қайда?",
 "Кэрвигейт — жазылу, дайындық және кабинетке дейінгі жол бір жерде.",
 "Бірінші қадам: жеке клиниканы таңдап, өтінім жіберіңіз.",
 "Екінші қадам: клиника уақытты растайды. Ал сіз «келетінімді растаймын» батырмасын басасыз.",
 "Үшінші қадам: отбасының барлық қабылдаулары бір күнтізбеде.",
 "Төртінші қадам: кабинетке дейінгі жол — сызбада және үш өлшемді көріністе.",
 "Кэрвигейт нүкте ком. Клиникаларға — пилот, директке жазыңыз."])}
lang=sys.argv[1]; model,spk,lines=LINES[lang]
v=PiperVoice.load(T+model+".onnx")
cfg=SynthesisConfig(speaker_id=spk,length_scale=0.86 if lang=="ru" else 0.9,noise_scale=0.6,noise_w_scale=0.8)
durs=[]
for i,l in enumerate(lines):
    with wave.open(f"vo-{lang}-{i}.wav","wb") as w:
        v.synthesize_wav(l,w,syn_config=cfg)
    with wave.open(f"vo-{lang}-{i}.wav") as w: durs.append(w.getnframes()/w.getframerate())
json.dump(durs,open(f"vo-{lang}.json","w"));print(lang,[round(d,2) for d in durs],round(sum(durs),1))

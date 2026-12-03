# Промо-ролик Carevigate (TikTok / Reels)

Порядок сборки (Python 3, Pillow, numpy, piper-tts, ffmpeg):

1. Голоса Piper `ru_RU-dmitri-medium` (CC0) и `kk_KZ-issai-high` (CC BY 4.0, ISSAI — указывать авторство) (huggingface.co/rhasspy/piper-voices) положить в `./voices/` или указать `PIPER_VOICES`.
2. `python3 voice.py ru` и `python3 voice.py kk` — фразы озвучки и `vo-<lang>.json` с длительностями.
3. `LANG_AD=ru python3 render_ad.py video-ru.mp4` — видео; длительность сцен берётся из озвучки.
4. Сохранить `SCENES` в `sc-ru.json`, затем `python3 music.py sc-ru.json music-ru.wav` и `python3 mixvo.py ru sc-ru.json`.
5. `ffmpeg -i video-ru.mp4 -i mix-ru.wav -c:v copy -af loudnorm=I=-14:TP=-1.5 -c:a aac -b:a 192k -shortest -movflags +faststart out.mp4`.

Экран записи — иллюстрация с вымышленными данными; экраны телефона — снимки демо-сайта.

# Carevigate film trailer (1:44, RU / KK / EN)

A 3D cinema trailer of the whole service: 1920×1080 with black bars (picture 2.39:1), 24 fps, 104 s, 120 BPM.
Each language has its own cold open (0–12 s); the rest is one story. Everything on the phone and laptop is demo data.

Work files live outside the repo in `$FILM` (frames, voice, music, videos). Videos are not committed.

```sh
export FILM=/path/to/workdir NODE_PATH=$(npm root -g) FILM_SITE=$FILM/site   # site/ = symlinks to the repo files
python3 -m http.server 4175 -d <repo>                 # serves demo/ for the screen recorder
node rec_ui.cjs ru $FILM/ui/ru                        # 1. real screens of the site with demo answers
python voice_film.py ru                               # 2. narration (TTS workspace, see the file header)
python voice_pick.py gen ru m,w,n,b 3                 #    short callouts read in one breath, then `cut`
python score.py ru                                    # 3. music and sound effects (FluidR3 GM, MIT)
python mix_film.py ru                                 # 4. voice + music, -14 LUFS
./render_test.sh ru 12.5,24.2,65 3 640                # 5. test frames -> $FILM/g-ru.jpg
node render.cjs ru $FILM/fr/ru all 0/2 & node render.cjs ru $FILM/fr/ru all 1/2 &   # 6. frames (skips those that exist)
python post_film.py ru $FILM/fr/ru $FILM/master-ru.mp4 18    # 7. film look, bars, encode (only parts with new frames)
./deliver.sh ru $FILM/Carevigate-Film-RU.mp4          # 8. two-pass copy, about 44 MB
```

| File | What it holds |
| --- | --- |
| `timeline.json` | where each line of the narration sits |
| `script_film.py` | narration in three languages |
| `text.js` | every word on screen |
| `film.js` | order of shots, flashes, fades |
| `sets_cold.js`, `sets_app.js`, `sets_clinic.js`, `sets_end.js` | the 3D sets |
| `engine.js` | camera, 3D letters, phone, city, floors, lights |

Rules: only functions the service has; no users, clients or results; no X-ray module; the «demo data» label stays.
Voices: Qwen3-TTS (Apache-2.0) for RU and EN; Piper `kk_KZ-issai-high` (CC BY 4.0) for KK, so the Kazakh end card names ISSAI.
The Kazakh voice reads the brand name best when it is written «Керве гейт»; the final `v5` is cut from a take of `v21`. Pick takes by speech recognition, then listen to them.

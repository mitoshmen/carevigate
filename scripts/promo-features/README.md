# Three vertical reels about the new functions

1080×1920, 30 fps, about 32 s each. One topic, one language and one look per reel.

| Reel | Topic | Look | Voice |
| --- | --- | --- | --- |
| `ru` | CRM for clinics | red poster, paper notes | Qwen3-TTS, Ryan (Apache-2.0) |
| `kk` | health diary for patients | school notebook | Piper, ISSAI (CC BY 4.0, credited in the last frame) |
| `en` | treatment plan with dates | night metro map | Qwen3-TTS, Ryan (Apache-2.0) |

The phone shows the real site with made-up answers, so every reel carries a small "demo data" label.
Music is written as notes in `audio.py` and played with FluidR3 GM (MIT). Sounds are synthesized.

All results go to a work folder outside the repository, set as `FEAT`:

```sh
export FEAT=/path/to/work
node rec.cjs ru              # screens of the site
python voice.py ru           # voice, one file per part
python timing.py ru          # when each phrase starts
node render.cjs ru $FEAT/fr/ru all        # frames, add 0/2 and 1/2 to split the work
python audio.py ru           # music + sounds + voice, -14 LUFS
sh assemble.sh ru Carevigate-CRM-RU       # mp4
```

Test frames: `node render.cjs ru <folder> 1.5,4,9`.

Rules for the text: no X-ray, no client numbers, no promise of fewer missed visits.
The site does not contact patients by itself: the clinic sees the list and calls.

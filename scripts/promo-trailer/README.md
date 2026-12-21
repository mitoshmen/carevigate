# Cinematic trailer (RU, 1920x1080, ~75 s)

Three.js scene built on `scripts/promo3d` (phone, clinic building, glowing route), re-timed as a 16:9 trailer:
dark "chaos" act -> light reveal -> AI assistant -> booking -> flight through the 3D clinic -> clinic desk on a 3D laptop -> 50+ functions / 3 languages -> CTA.
All screens are demo data (labelled "демо-данные" in the corner). No claims about clients, users or results.

Pipeline (work dir = a scratch folder with `site/` that serves this folder's `main.js`, `scene.html`, `timeline.json`,
plus `node_modules/three`, `fonts/`, `assets/`, `shots/<lang>/*.png`, `pc/*.jpg` stills of the PC cabinet):

1. `voice_trailer.py` — Qwen3-TTS (Apache-2.0), speaker Ryan, text in `script_trailer.py` -> `vo/*.wav`, `voice-trailer.json`
2. `python3 -m http.server 4181` in `site/`, then `node render.cjs 30 <work>/frames all 0/3` (and 1/3, 2/3 in parallel); `r<from>-<to>` re-renders a frame range
3. `audio.py <work>` — synthesised score, heartbeat, risers, impacts, ducked under the voice -> `mix.wav`
4. `assemble.sh <work>` — x264 + loudnorm -> `Carevigate-Trailer-RU.mp4`

The mp4 is not committed.

# Carevigate 3D promo video (RU / KK / EN)

Three.js scene (`scene.html` + `main.js`) rendered frame by frame in headless Chromium (`render5.cjs`),
voice from Piper TTS (`voice5.py`, texts in `script5.py`), music and effects generated in `audio5.py`,
encoded by `assemble.sh`.

Needs `npm i three`, Playwright, ffmpeg, `piper-tts`, and the app screenshots in `shots/<lang>/{home,ai,clinics,route}.png`
(captured with `shots5.cjs` against `scripts/serve-demo.mjs`). Voices: Russian and English Qwen3-TTS 1.7B CustomVoice (Apache-2.0, `voice6.py`), 
Kazakh k5 Kazakh VoxCPM2 (Apache-2.0, fine-tuned on ISSAI KazakhTTS2, CC BY 4.0; `voice7_kk.py`). The Kazakh Kokoro and Piper voices were tested and rejected: lower ASR accuracy.

## New Year ad (RU / KK)
See `scripts/promo-ny/`: a 2D HTML scene (`scene_ny.html`, snow, garland, phone mock-up with app screenshots) rendered by `render_ny.cjs`,
texts in `script_ny.py`, voices: RU and KK from `voice_ny_piper.py` (the same Piper Dmitri CC0 / ISSAI CC BY 4.0 voices as the posted 24-second ad), EN from `voice_ny.py en` (Qwen3-TTS), music and effects generated in `audio_ny.py`, encoded by `assemble_ny.sh`.

## Explainer ad (RU / KK / EN, ~50-60 s)
`scripts/promo-explainer/`: light-theme 2D HTML scene (`scene_ex.html`), texts in `script_ex.py`, voices from `voice_ex.py` (Piper for RU and KK, Qwen3-TTS for EN), `audio_ex.py` (music and effects), `assemble_ex.sh`. Render with `render5.cjs`-style script pointing at `ex.html`.

## «Lost in the clinic» ad (scripts/promo-lost)
Dark 2D scene (canvas floor plan with a wandering dot, a ticking clock, then phone screens with the 3D route and booking). Same frame-by-frame pipeline: `script_lost.py` (texts), `voice_lost.py` (Piper for ru/kk, Qwen3-TTS for en), `audio_lost.py` (generated music, clock ticks, dings), `scene_lost.html` + `render_lost.cjs` (Playwright, `window.renderAt(t)`), `assemble_lost.sh` (loudnorm, x264). Phone screens come from `scripts/promo3d/shots5.cjs`-style captures of the local demo build with mocked API data (labelled "demo data").

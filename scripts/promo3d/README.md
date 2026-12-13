# Carevigate 3D promo video (RU / KK / EN)

Three.js scene (`scene.html` + `main.js`) rendered frame by frame in headless Chromium (`render5.cjs`),
voice from Piper TTS (`voice5.py`, texts in `script5.py`), music and effects generated in `audio5.py`,
encoded by `assemble.sh`.

Needs `npm i three`, Playwright, ffmpeg, `piper-tts`, and the app screenshots in `shots/<lang>/{home,ai,clinics,route}.png`
(captured with `shots5.cjs` against `scripts/serve-demo.mjs`). Voices: Russian and English Qwen3-TTS 1.7B CustomVoice (Apache-2.0, `voice6.py`), 
Kazakh k5 Kazakh VoxCPM2 (Apache-2.0, fine-tuned on ISSAI KazakhTTS2, CC BY 4.0; `voice7_kk.py`). The Kazakh Kokoro and Piper voices were tested and rejected: lower ASR accuracy.
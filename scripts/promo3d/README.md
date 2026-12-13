# Carevigate 3D promo video (RU / KK / EN)

Three.js scene (`scene.html` + `main.js`) rendered frame by frame in headless Chromium (`render5.cjs`),
voice from Piper TTS (`voice5.py`, texts in `script5.py`), music and effects generated in `audio5.py`,
encoded by `assemble.sh`.

Needs `npm i three`, Playwright, ffmpeg, `piper-tts`, and the app screenshots in `shots/<lang>/{home,ai,clinics,route}.png`
(captured with `shots5.cjs` against `scripts/serve-demo.mjs`). Voices: Russian Dmitri (CC0), English LJSpeech (public domain),
Kazakh ISSAI KazakhTTS (CC BY 4.0).

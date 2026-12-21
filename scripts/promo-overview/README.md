# Полный обзор платформы (RU): версия для телефона и для компьютера

Видео не публикуются на /promo/ и в соцсетях (в ПК-версии показан рентген-модуль панели владельца).

1. `voice_full.py phone|pc` — озвучка Qwen3-TTS (Ryan, Apache-2.0), текст в `script_full.py`.
2. `node scripts/serve-demo.mjs` (порт 4175), затем `REC_OUT=<dir> node record_full.cjs phone|pc` — запись экранов демо-сборки (API замокан, данные демонстрационные).
   Для сцены владельца в `<dir>/detector.json` кладётся реальный ответ `researchSummary()` из `server/ownerDetector.ts`; никаких рамок на снимках не рисуется.
3. `FULL=<dir> python3 compose_full.py phone|pc` — сборка (карточки «что есть / чего нет», музыка `music_full.py`).

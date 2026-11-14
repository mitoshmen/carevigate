# YOLOX Nano — отдельный стоматологический эксперимент

Архитектура и исходный COCO checkpoint из официального Megvii-BaseDetection/YOLOX (Apache 2.0). Полная лицензия, фиксированный коммит и изменения поднабора кода — в `inference/vendor_yolox/SOURCE.md`. Это сторонняя архитектура YOLOX с новым классификатором кариеса, а не первоначальная независимая Dental X Grid. COCO-результаты авторов не являются стоматологической точностью.

Начальные веса загружаются только из доверенного официального checkpoint с проверкой SHA-256 и `weights_only=True`. 636 тензоров используются как предобучение; 6 тензоров классификатора нового класса обучаются заново. Данные — тот же проверенный DentalOPG-1550 v3 (CC BY 4.0), 1 051 train / 234 validation / 240 ранее использованных test-снимков. Подготовка данных — scripts/prepare_dentalopg.py. Исходные имена пациентов не включаются в артефакты.

```bash
python -m inference.yolox_experiment.train --data /local/dental/manifest.json --pretrained /local/yolox_nano.pth --output /local/yolox-run --epochs 10 --size 320 --batch 8
python -m inference.yolox_experiment.evaluate --data /local/dental/manifest.json --weights /local/yolox-run/research.pt --split validation --output /local/yolox-run/calibration.json
python -m inference.yolox_experiment.evaluate --data /local/dental/manifest.json --weights /local/yolox-run/research.pt --split test --confidence VALIDATION_SELECTED_THRESHOLD --output /local/yolox-run/regression.json
```

Порог выбирается на validation. Test теперь служит фиксированной выборкой для сравнения версий: она уже использовалась для Dental X Grid и не является новой независимой проверкой. Подключение пациентам не выполняется автоматически независимо от результата метрик. Нужны внешняя проверка и оценка стоматологом. Метрика score не означает вероятность заболевания.

Для экспорта: `python -m inference.yolox_experiment.export --data ... --weights ... --training ... --calibration ... --test-report ... --output ...`. Экспорт сопоставляется с PyTorch на 12 изображениях. На сайте работает только ONNX Runtime; YOLOX/PyTorch не импортируются веб-процессом. Вход отличается от Grid: **BGR 0..255**, с растяжением до квадратного входа. Это учитывается в адаптере runtime.py.

Веб-просмотр остаётся закрытым для владельца. Красные рамки подписаны «Подозрение на кариес». Имплантов в этом наборе нет: зелёная легенда и рамки не выводятся. Пустой результат явно показывает 0 меток без легенды.

# Модели с GitHub: проверка 14 ноября 2026

Наличие лицензии на код не подтверждает качество модели и не всегда определяет условия весов или изображений. Результаты авторов не считаются результатами Dental X AI.

**Обновление после дополнительного поиска:** YOLOX Nano дообучена ещё 6 эпох на смеси DentalOPG и PanoraDent v1 (CC BY 4.0), выбрана дополнительная эпоха 3. На 429 test-снимках веб-адаптер дал TP 109 / FP 179 / FN 341. Полный отчёт: /downloads/Dental-X-AI-detector-expansion.html и DATASET-EXPANSION-2026-11-14-RU.md. Импланты не обучены. Найденный набор Zenodo 10.5281/zenodo.15487430 содержит DATABASE USAGE AGREEMENT с запретом коммерческого использования, поэтому не применён. Ниже сохранена история первого поиска и исходного эксперимента.

| Источник | Что проверено | Решение |
|---|---|---|
| Megvii-BaseDetection/YOLOX | Apache 2.0; официальный Model Zoo с YOLOX-Nano checkpoint; веса загружены через weights_only=True, SHA-256 зафиксирован, 636 из 642 тензоров совпали с Nano, 6 тензоров нового класса инициализированы заново | Дообучен 10 эпох на DentalOPG-1550 CC BY 4.0; выбран по validation и опубликован только в закрытом просмотре владельца. Это полноценная архитектура YOLOX, не собственная простая сетка и не стоматологическая точность COCO |
| pytorch/vision, SSD.compute_loss | BSD-3-Clause; hard-negative sampling в официальном коде | Принцип адаптирован для дополнительного эксперимента Dental X Grid v2; сохранены лицензия и ссылка. Предобученные веса Torchvision не использованы |
| zhiqin1998/DentalX | Apache 2.0; научная реализация на основе YOLOX; предлагает пользователю принести свои данные и скачать общие YOLOX-веса | Стоматологические готовые веса не найдены в проверенном дереве. Не подменяет дообучение; дополнительная сегментационная задача требует соответствующей разметки |
| Faiza27/mopg7-object-detection | MIT для репозитория, реальные веса и notebook, обучение Ultralytics YOLOv8/10/11 | Метка MIT не снимает условия Ultralytics. Также ссылка на данные в README отличается от ранее проверенного DOI. Не скопирован как бесспорно свободный готовый компонент |
| yagizyagli/universal_dental_ai | Apache 2.0; README прямо сообщает об uninitialized tensor graph и необходимости отдельно добавить модель | Не взят как работающий обученный детектор. Заявления medical-grade из README не являются доказательством |
| sayyidan-i/Dental-Health-Detection-using-FastestDet-and-Yolov8-on-Embedded-System | BSD-3-Clause, реальные ONNX/checkpoints, обычная внутриротовая камера; источник и права обучающих изображений не установлены по README/config | Не подключён к панорамным снимкам. Лицензия на код и число изображений не заменяют подтверждение происхождения данных |
| YuriiKharabara/ImplantDetect-LA | MIT, SVD/PCA, ссылка на Tufts для изображений | Не найден подтверждённый подходящий обученный панорамный детектор имплантов с полными условиями данных |
| BasharLoudah/dental-disease-panoramic-detection | MIT для репозитория; YOLOv11; происхождение данных и условия весов не установлены | Не подключён автоматически |

## Фиксированные источники
- YOLOX: https://github.com/Megvii-BaseDetection/YOLOX/tree/6ddff4824372906469a7fae2dc3206c7aa4bbaee
- Лицензия YOLOX: https://github.com/Megvii-BaseDetection/YOLOX/blob/6ddff4824372906469a7fae2dc3206c7aa4bbaee/LICENSE
- Официальный Model Zoo / веса: https://github.com/Megvii-BaseDetection/YOLOX/releases/download/0.1.1rc0/yolox_nano.pth
- SHA-256 исходного checkpoint: `cd28f55fbbc1829f99d9ac9b38a16d259a22889739c8728ea877610201feff7b`
- Torchvision SSD: https://github.com/pytorch/vision/blob/4260301135e34180d865426765487113f84e7707/torchvision/models/detection/ssd.py
- DentalX: https://github.com/zhiqin1998/DentalX/tree/27a4384356bf879695ddd80232865359553b6ede
- MOPG: https://github.com/Faiza27/mopg7-object-detection/tree/2a2978a2c192bee9aa6cec0da7179bf5fb5cee34
- Universal Dental AI: https://github.com/yagizyagli/universal_dental_ai
- FastestDet dental: https://github.com/sayyidan-i/Dental-Health-Detection-using-FastestDet-and-Yolov8-on-Embedded-System/tree/653522f35f8c3db535fcd901aca5ac2aa7fadc2d
- Импланты SVD/PCA: https://github.com/YuriiKharabara/ImplantDetect-LA

## Подсветка
В закрытом просмотре рамки пронумерованы и подписаны; снизу показаны список и легенда. Красный обозначает кандидата кариеса. Легенда показывается только для реально отображённых меток. При нуле меток нет цветной легенды. Необученный класс имплантов не показывается зелёным. Если модель не заявляет поддержку класса, полученная метка этого класса отбрасывается. Ни цвет, ни score не являются диагнозом или оценкой тяжести. В обычном режиме голубой обозначает маску зубных структур, а оранжевые точки — жалобы, отмеченные самим пользователем.

## Протокол проверки
Все новые эксперименты используют неизменные train/validation/test группы DentalOPG. Порог и выбор активного прототипа определяются на validation. Уже использовавшаяся для первой версии test-часть теперь является фиксированным набором для сравнения версий, а не новой независимой проверкой. Для клинического выпуска нужна отдельная внешняя проверка и оценка стоматологом. Покупка платного GPU или лицензий не выполнялась.

## Результат исходной версии до расширения данных
YOLOX Nano, фиксированная ранее использованная выборка 240 снимков: TP 54, FP 82, FN 210; precision 39,706%, recall 20,455%. Весь ONNX-путь дал те же числа. Качество недостаточно для пациентов; новая внешняя проверка и оценка специалистом ещё нужны. Полный протокол: DENTAL-GRID-TRAINING-2026-11-14-RU.md.

# Dental image model provenance and limitations

## Existing source weights

The user-provided `best.pt` was already part of this project. It comes from:

https://github.com/mitoshmen/dental-ai/tree/81a0a3961f84289549e696bc0134f7ab06798a5c

SHA-256: `c160f0ff273932f3e4e94778415ece54291bc7049f87622fbc2522afc904390a`.
The source repository declares Apache-2.0; its original license is preserved in `MODEL-SOURCE-LICENSE`. Its README describes a YOLOv8n model trained on a Roboflow DENTEX mirror, with classes Caries, Deep Caries, Impacted and Periapical Lesion. Its reported small validation results are not independent clinical validation. No retraining or claims of improved medical accuracy are made here.

## Export

`best.onnx` is an FP32, static `[1,3,640,640]` ONNX export (opset 17, no embedded NMS) of those same weights, using Ultralytics 8.4.208. `best-onnx.json` records the artifact hash and class mapping. `scripts/export-dental-onnx.py` refuses changed source weights. The runtime uses ONNX Runtime CPU, with one inference thread, a score threshold of 0.35 and class-aware NMS at IoU 0.45, at most 30 marks. Runtime inference never loads a `.pt` pickle or downloads weights. It checks the ONNX hash before loading.

A model score is not a probability of disease. No marks does not rule out any condition. The model is intended only for research on panoramic dental radiographs, not intraoral photographs, diagnostic decisions, treatment recommendations or clinical deployment without validation.

## Rights are not established by the mirror

The source README links https://universe.roboflow.com/dentex/dentex-3xe7e, whose public page displays CC BY 4.0. However, the original dataset project explicitly says **CC BY-NC-SA 4.0**:

https://github.com/ibrahimethemhamamci/DENTEX#license
https://creativecommons.org/licenses/by-nc-sa/4.0/

The mirror's more permissive label is not treated as permission to override the original dataset terms. Do not infer that the repository's Apache license establishes commercial dataset/weight rights. Preserve attribution and applicable share-alike terms for any permitted research distribution; obtain the relevant rights or a model with documented suitable rights before commercial use.

Ultralytics also publishes AGPL-3.0 / enterprise licensing terms. Its license text is retained in `ULTRALYTICS-LICENSE`; exporting to ONNX does not remove third-party obligations. ONNX Runtime itself is MIT licensed.

**Research YOLO is off by default.** Both the Node and Python APIs require `XRAY_RESEARCH_ENABLED=true`. The Node and Python code additionally disable that mode when `PAYMENTS_ENABLED=true`; this is a safeguard, not a determination of what counts as commercial use. There is no public UI switch that grants model rights. Use the research switch only for an authorized noncommercial research setting. There is no claim that these weights may be deployed in a paid product.

## Optional cloud description method

The optional cloud method describes either dental photos or panoramic X-rays through the already configured Google AI service, with separate explicit image consent. It does not use YOLO weights or pretend to produce YOLO boxes. The UI labels its output as visual observations, limitations and questions to ask a dentist. It is not a validated dental diagnostic classifier, does not estimate disease risk, and cannot exclude pathology. The two methods are labelled separately.

## Active replacement: own ToothMask v1

The production panoramic tooth-region mode now uses the project's own from-scratch U-Net, documented in [TOOTH-MASK-MODEL.md](../docs/TOOTH-MASK-MODEL.md). It uses CC BY 4.0 source radiographs and GPL-3.0 tooth annotations; its own code and weights are published under GPL-3.0-only. Commercial use is permitted subject to those licenses. It produces binary tooth-region masks, not disease labels or tooth counts. The original DENTEX `.pt`, `.onnx` and manifest are excluded from the Docker context. Disabling research YOLO does not disable ToothMask.

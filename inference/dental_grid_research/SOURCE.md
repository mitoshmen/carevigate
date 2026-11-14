# Active research detector — YOLOX Nano

Architecture, original code and official COCO base checkpoint: Megvii-BaseDetection/YOLOX, Apache 2.0. Copyright Megvii Inc. and affiliates. Source commit 6ddff4824372906469a7fae2dc3206c7aa4bbaee. Full source/license and modifications are preserved in inference/vendor_yolox.

Official checkpoint SHA-256: cd28f55fbbc1829f99d9ac9b38a16d259a22889739c8728ea877610201feff7b. The Model Zoo links the official checkpoint under the repository distribution. Newly fine-tuned weights retain Apache-2.0; the original COCO metrics are not dental metrics.

Dental fine-tuning data: Sakibul Hasan Chowdhury and Md. Shohel Arman, DentalOPG-1550 v3, https://doi.org/10.17632/rtt726b26d.3 , CC BY 4.0; full data license retained in DATA-LICENSE. Original archive SHA-256: 5a72279c4ff45cb9ef1922097c53e2159a1843dd44358bf453b4c1d1a80369cf. Changes: caries class selection, polygon-to-box conversion, pseudonymous regrouping, metadata removal and re-encoding. Original patient-bearing filenames and radiographs are not redistributed here.

Additional dental data: PanoraDent v1, Nusrat Islam Kohinoor, Mainul Hasan Mohsin, M Shahidur Rahman, S. A. M. Imran Hossain, Shah Safwan Ahmed Sayem. https://doi.org/10.17632/2w8ppb94s4.1 ; CC BY 4.0, https://creativecommons.org/licenses/by/4.0/ . Archive SHA-256: 2ffed8b586732505a369ab244092e16564ccbe01bde9cf2c0959301103d45236. Changes: caries-only labels, metadata removal, resize/re-encode, conservative cross-split near-pair exclusions. The authors do not endorse Dental X AI. Raw radiographs are not redistributed.

Initial experiment: 10 epochs, best checkpoint epoch 8. Continued training on 1942 mixed-source train images for 6 additional epochs; early stopping, best additional epoch 3. Validation and threshold selection use 423 images; test uses 240 previously-used DentalOPG and 189 withheld PanoraDent images. Patient independence cannot be guaranteed. Threshold .2 fixed on validation before test.

Actual NumPy/ONNX web adapter (429 images): DentalOPG TP69 FP91 FN195; PanoraDent TP40 FP88 FN146. Combined TP109 FP179 FN341 versus incumbent TP76 FP135 FN374. More true detections AND more false positives. Recall only 24.22%; this is NOT ready for patient health decisions. Python float-model metrics differ by one match and are preserved separately in the model manifest. Only suspected_caries is supported; implants are not detected.

Authenticated experimental preview with explicit user consent; clinical approval is not established. No Ultralytics code/weights or restricted Zenodo implant images were used. Full protocol: docs/DATASET-EXPANSION-2026-11-14-RU.md.

Access update: available to signed-in users as an explicitly consented experimental preview. Clinical validation and public medical release remain unapproved. No weights or test metrics changed.

# Active research detector — YOLOX Nano

Architecture, original code and official COCO base checkpoint: Megvii-BaseDetection/YOLOX, Apache 2.0. Copyright Megvii Inc. and affiliates. Source commit 6ddff4824372906469a7fae2dc3206c7aa4bbaee. Full source/license and modifications are preserved in inference/vendor_yolox.

Official checkpoint SHA-256: cd28f55fbbc1829f99d9ac9b38a16d259a22889739c8728ea877610201feff7b. The Model Zoo links the official checkpoint under the repository distribution. Newly fine-tuned weights retain Apache-2.0; the original COCO metrics are not dental metrics.

Dental fine-tuning data: Sakibul Hasan Chowdhury and Md. Shohel Arman, DentalOPG-1550 v3, https://doi.org/10.17632/rtt726b26d.3 , CC BY 4.0; full data license retained in DATA-LICENSE. Original archive SHA-256: 5a72279c4ff45cb9ef1922097c53e2159a1843dd44358bf453b4c1d1a80369cf. Changes: caries class selection, polygon-to-box conversion, pseudonymous regrouping, metadata removal and re-encoding. Original patient-bearing filenames and radiographs are not redistributed here.

Fine-tuned 10 epochs, best epoch 8, input BGR 0..255 at 320 square. Selected on validation F1 among the old grid, hard-negative grid and YOLOX experiment. On the fixed, previously used 240-image regression set: TP 54, FP 82, FN 210; precision 39.7059%, recall 20.4545%. Confidence threshold .2 was chosen only on validation; score is not a disease probability. These results are NOT suitable for patient-facing detection or health decisions. Only caries candidates are supported; implants are not detected. Patient grouping was inferred, not clinically verified.

The model is available only in the authenticated owner research preview. Public patient detection remains disabled. No Ultralytics code or weights are used in this artifact.

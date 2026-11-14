# Dental X Grid — research-only weights

Own weights trained from random initialization, code MIT, weights CC BY 4.0. No Ultralytics code or pretrained weights used. This is not an official YOLO release.

Training data: Sakibul Hasan Chowdhury and Md. Shohel Arman, DentalOPG-1550 v3, https://doi.org/10.17632/rtt726b26d.3 , CC BY 4.0. Source archive SHA-256: 5a72279c4ff45cb9ef1922097c53e2159a1843dd44358bf453b4c1d1a80369cf . Changes: selected caries class, polygon-to-box conversion, pseudonymous regrouping and new train/validation/test splits, metadata removal and re-encoding. Original image files and patient-bearing filenames are not distributed here.

24 epochs CPU, best checkpoint epoch 18; threshold selected on validation only. Held-out 240-image test at IoU 0.5: TP 27, FP 4229, FN 237; precision 0.6344%, recall 10.2273%. These results are poor. This model is NOT suitable for patient-facing detection or health decisions. Implants are not detected. Patient grouping was inferred from source metadata, not clinically verified.

ONNX export checked against PyTorch on random inputs and 12 held-out images, max absolute output difference 1.8835067749023438e-05. This is numerical parity, not clinical validation. Weights are available for technical research, exclusively in the website owner preview; public detection is disabled.

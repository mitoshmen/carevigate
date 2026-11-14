# YOLOX source subset

Upstream: https://github.com/Megvii-BaseDetection/YOLOX/tree/6ddff4824372906469a7fae2dc3206c7aa4bbaee
License: Apache-2.0; full LICENSE retained. Copyright Megvii Inc. and affiliates.

Files: darknet.py, network_blocks.py, yolo_pafpn.py, yolo_head.py, losses.py, yolox.py, compat.py.
Changes: package-relative utility imports; standard logging instead of loguru; removed optional assignment-image visualizer; extracted bboxes_iou into utils.py to avoid runtime installation of unrelated packages. Core architecture and loss equations are retained. This subset is used for offline training/export only; the website uses ONNX Runtime.

The official Model Zoo links YOLOX-Nano weights under the repository's Apache-2.0 distribution: https://github.com/Megvii-BaseDetection/YOLOX/releases/download/0.1.1rc0/yolox_nano.pth . SHA-256 cd28f55fbbc1829f99d9ac9b38a16d259a22889739c8728ea877610201feff7b . No Ultralytics or dental third-party weights are used. COCO performance does not establish dental accuracy.

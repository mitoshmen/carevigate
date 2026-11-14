# Authenticated experimental YOLOX Nano implants and restorations research

Architecture and source: Megvii-BaseDetection/YOLOX, Apache-2.0, commit 6ddff4824372906469a7fae2dc3206c7aa4bbaee. Copyright Megvii Inc. and affiliates. Full source and licence remain in inference/vendor_yolox. No Ultralytics code or weights.

Fine-tuning: Annotated Dental Panoramic Radiograph Dataset, Başkent University, https://doi.org/10.6084/m9.figshare.32846093.v1 ; CC BY 4.0, https://creativecommons.org/licenses/by/4.0/ . Authors: Elifnur Erdemir Aytekin, İlker Kocaoğlu, Esma Ergüner, Ayşe Gülşahı, Seyyit Yiğit Aydoğanlı, Dilara Ceren Yenihançer.

Source archive SHA-256: c62325d93da2e9f2f841b482940c88e3ea2c591ce3ddac33de0eddbe3c68f642, verified against the primary supplied MD5. Actual archive has five classes, not the six in the abstract. Classes: crown, filling, impacted_wisdom_tooth, implant, root_canal_treatment. Changes: resize to 320 square, metadata/name removal, normalized coordinates, removal of one identical duplicate root-canal box, grouping/overlap checks. Raw images are not redistributed.

Warm start uses our caries checkpoint backbone, originally trained on DentalOPG-1550 v3 (Sakibul Hasan Chowdhury, Md. Shohel Arman, https://doi.org/10.17632/rtt726b26d.3) and PanoraDent v1 (Nusrat Islam Kohinoor, Mainul Hasan Mohsin, M Shahidur Rahman, S. A. M. Imran Hossain, Shah Safwan Ahmed Sayem, https://doi.org/10.17632/2w8ppb94s4.1), both CC BY 4.0. Earlier official YOLOX COCO checkpoint SHA-256: cd28f55fbbc1829f99d9ac9b38a16d259a22889739c8728ea877610201feff7b. Six new class-output tensors initialized afresh. The separate active caries model is unchanged.

Six epochs; epoch 6 and threshold 0.3 selected only on 333 validation images. Actual web adapter, 167 held-out prepared images: implants TP110 FP16 FN13, precision 87.30%, recall 89.43%. This meets the prototype's 80% implant-recall target only on this holdout, not clinical validation or a real-world guarantee. Per-class metrics are in research.json; root canal recall remains low. Patient independence is unconfirmed; no external clinical validation. Score is not disease probability.

Authenticated experimental preview with explicit user consent; clinical approval is not established. Authors do not endorse Dental X AI. No restricted Zenodo implant data or patient uploads were used. Full protocol: docs/IMPLANT-TRAINING-2026-11-14-RU.md.

Access update: available to signed-in users as an explicitly consented experimental preview. Clinical validation and public medical release remain unapproved. No weights or test metrics changed.

# Training reference

Hard-negative sampling follows the principle used in Torchvision SSD.compute_loss.
Source: https://github.com/pytorch/vision/blob/4260301135e34180d865426765487113f84e7707/torchvision/models/detection/ssd.py
Commit: 4260301135e34180d865426765487113f84e7707
License: BSD-3-Clause; full notice in torchvision-LICENSE.

Our adaptation selects the hardest background grid cells per image using topk, handles all-negative images explicitly, and keeps the independent DentalGrid architecture. No Torchvision pretrained weights or dependencies are imported. This reference does not validate our dental model.

# SPDX-License-Identifier: MIT
"""Factory for the upstream Apache-2.0 YOLOX-Nano architecture."""
import torch
from ..vendor_yolox import YOLOX,YOLOPAFPN,YOLOXHead


def create(classes=1):
    if not isinstance(classes,int) or isinstance(classes,bool) or not 1<=classes<=20:raise ValueError('invalid number of classes')
    model=YOLOX(YOLOPAFPN(.33,.25,in_channels=[256,512,1024],depthwise=True),YOLOXHead(classes,.25,in_channels=[256,512,1024],depthwise=True))
    for m in model.modules():
        if isinstance(m,torch.nn.BatchNorm2d):m.eps=1e-3;m.momentum=.03
    model.head.initialize_biases(1e-2)
    return model

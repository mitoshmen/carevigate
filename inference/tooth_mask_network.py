# SPDX-License-Identifier: GPL-3.0-only
"""Small U-Net architecture for binary tooth-region segmentation, trained from scratch."""
import torch
from torch import nn
import torch.nn.functional as F

class Block(nn.Sequential):
    def __init__(self, inputs, outputs):
        super().__init__(nn.Conv2d(inputs, outputs, 3, padding=1, bias=False), nn.BatchNorm2d(outputs), nn.ReLU(),
                         nn.Conv2d(outputs, outputs, 3, padding=1, bias=False), nn.BatchNorm2d(outputs), nn.ReLU())

class ToothMaskNet(nn.Module):
    def __init__(self):
        super().__init__()
        self.e1=Block(1,8);self.e2=Block(8,16);self.e3=Block(16,32);self.bottom=Block(32,64)
        self.d3=Block(96,32);self.d2=Block(48,16);self.d1=Block(24,8);self.out=nn.Conv2d(8,1,1)
    def forward(self,x):
        a=self.e1(x);b=self.e2(F.max_pool2d(a,2));c=self.e3(F.max_pool2d(b,2));z=self.bottom(F.max_pool2d(c,2))
        z=self.d3(torch.cat([F.interpolate(z,size=c.shape[-2:],mode='bilinear',align_corners=False),c],1))
        z=self.d2(torch.cat([F.interpolate(z,size=b.shape[-2:],mode='bilinear',align_corners=False),b],1))
        z=self.d1(torch.cat([F.interpolate(z,size=a.shape[-2:],mode='bilinear',align_corners=False),a],1))
        return self.out(z)

class ExportToothMask(nn.Module):
    def __init__(self,model):super().__init__();self.model=model
    def forward(self,x):return torch.sigmoid(self.model(x))

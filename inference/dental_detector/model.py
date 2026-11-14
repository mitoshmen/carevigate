# SPDX-License-Identifier: MIT
"""Dental X Grid v0: a small, independently implemented single-stage detector.

YOLO-style grid prediction, not an implementation of an official YOLO release.
Two slots per cell, stride 16; intentionally a baseline, not a clinical model.
"""
import torch
from torch import nn
import torch.nn.functional as F


class DentalGrid(nn.Module):
    stride = 16
    slots = 2

    def __init__(self, classes=2):
        super().__init__()
        if not isinstance(classes, int) or classes < 1:
            raise ValueError('classes must be positive')
        self.classes = classes
        layers = []
        previous = 3
        for channels in (16, 32, 64, 96):
            layers.extend([nn.Conv2d(previous, channels, 3, stride=2, padding=1),
                           nn.GroupNorm(4, channels), nn.SiLU(),
                           nn.Conv2d(channels, channels, 3, padding=1), nn.SiLU()])
            previous = channels
        self.backbone = nn.Sequential(*layers)
        self.head = nn.Conv2d(previous, self.slots * (5 + classes), 1)
        # Start with low objectness rather than filling the image with detections.
        with torch.no_grad():
            for slot in range(self.slots):
                self.head.bias[slot * (5 + classes) + 4] = -4

    def forward(self, image):
        if image.ndim != 4 or image.shape[1] != 3 or image.shape[2] % 16 or image.shape[3] % 16:
            raise ValueError('expected BCHW RGB input with dimensions divisible by 16')
        raw = self.head(self.backbone(image))
        b, _, h, w = raw.shape
        return raw.reshape(b, self.slots, 5 + self.classes, h, w).permute(0, 3, 4, 1, 2).contiguous()


def encode_targets(boxes, height, width, classes, device='cpu'):
    """Boxes: batches of [class, cx, cy, width, height], normalized to input.

    Fail on slot collisions: silently dropping a small lesion is unacceptable.
    """
    target = torch.zeros(len(boxes), height, width, DentalGrid.slots, 6, device=device)
    for b, items in enumerate(boxes):
        for label, cx, cy, bw, bh in items:
            values = torch.tensor([label, cx, cy, bw, bh])
            if not torch.isfinite(values).all() or label != int(label) or not 0 <= label < classes:
                raise ValueError('invalid label')
            if not (0 <= cx < 1 and 0 <= cy < 1 and 0 < bw <= 1 and 0 < bh <= 1):
                raise ValueError('invalid normalized box')
            if cx-bw/2 < -1e-6 or cy-bh/2 < -1e-6 or cx+bw/2 > 1+1e-6 or cy+bh/2 > 1+1e-6:
                raise ValueError('box outside image')
            x, y = int(cx*width), int(cy*height)
            free = (target[b,y,x,:,4] == 0).nonzero().flatten()
            if not len(free):
                raise ValueError('grid slot collision: use larger input resolution or a different architecture')
            target[b,y,x,int(free[0])] = torch.tensor(
                [cx*width-x, cy*height-y, bw, bh, 1, label], device=device)
    return target


def detection_loss(raw, target, hard_negative_ratio=0):
    positive = target[...,4] > 0
    obj = F.binary_cross_entropy_with_logits(raw[...,4], target[...,4], reduction='none')
    # Balance a very large background grid against the few positive cells.
    if hard_negative_ratio:
        # BSD-3-Clause Torchvision SSD hard-negative-sampling principle;
        # independently adapted for this grid. See third_party/SOURCE.md.
        selected = []
        for batch in range(len(raw)):
            background = obj[batch][~positive[batch]]
            count = min(len(background), max(16, int(positive[batch].sum()) * hard_negative_ratio))
            if count:
                selected.append(background.topk(count).values)
        object_loss = torch.cat(selected).mean() if selected else raw.sum()*0
    else:
        object_loss = obj[~positive].mean() if (~positive).any() else raw.sum()*0
    if not positive.any():
        return object_loss
    object_loss = object_loss + obj[positive].mean()
    predicted = raw[...,:4][positive].sigmoid()
    expected = target[...,:4][positive]
    # Relative size error matters: a 0.02-width lesion must not be treated as
    # almost equivalent to a 0.10-width box merely because both are small.
    box_loss = F.smooth_l1_loss(predicted[:,:2], expected[:,:2]) + F.smooth_l1_loss(
        predicted[:,2:].clamp_min(1e-6).log(), expected[:,2:].clamp_min(1e-6).log())
    class_loss = F.cross_entropy(raw[...,5:][positive], target[...,5][positive].long())
    return object_loss + 5*box_loss + class_loss


def iou(a, b):
    left, top = max(a[0],b[0]), max(a[1],b[1])
    right, bottom = min(a[2],b[2]), min(a[3],b[3])
    intersection = max(0,right-left)*max(0,bottom-top)
    area = lambda x: max(0,x[2]-x[0])*max(0,x[3]-x[1])
    return intersection/max(area(a)+area(b)-intersection,1e-9)


def decode(raw, confidence=0.35, nms_iou=0.45, limit=100):
    """Return normalized xyxy boxes; class-specific NMS, deterministic tie order."""
    if not (0 < confidence <= 1 and 0 <= nms_iou <= 1 and 1 <= limit <= 1000):
        raise ValueError('invalid decoding thresholds')
    outputs = []
    for sample in raw.detach().cpu():
        height, width, slots, _ = sample.shape
        candidates = []
        for y,x,slot in (sample[...,4].sigmoid() >= confidence).nonzero().tolist():
            item = sample[y,x,slot]
            if not torch.isfinite(item).all():
                continue
            class_score, label = item[5:].softmax(-1).max(-1)
            score = float(item[4].sigmoid()*class_score)
            if score < confidence:
                continue
            ox,oy,bw,bh = item[:4].sigmoid().tolist()
            cx,cy = (x+ox)/width,(y+oy)/height
            box = [max(0,cx-bw/2),max(0,cy-bh/2),min(1,cx+bw/2),min(1,cy+bh/2)]
            if box[2] > box[0] and box[3] > box[1]:
                candidates.append({'class':int(label),'score':score,'box':box})
        keep = []
        for candidate in sorted(candidates,key=lambda x:-x['score']):
            if not any(candidate['class']==p['class'] and iou(candidate['box'],p['box'])>nms_iou for p in keep):
                keep.append(candidate)
            if len(keep) == limit:
                break
        outputs.append(keep)
    return outputs

# SPDX-License-Identifier: MIT
"""Fixed-threshold held-out detection metrics, not clinical accuracy or mAP."""
import argparse
import hashlib
import json
from pathlib import Path
import torch
from .data import DentalDataset
from .model import DentalGrid, decode, iou


def match_counts(predictions, targets, classes, threshold=0.5):
    counts=[{'tp':0,'fp':0,'fn':0} for _ in range(classes)]
    matched=set()
    for prediction in sorted(predictions,key=lambda x:-x['score']):
        label=prediction['class'];choices=[]
        for index,(c,cx,cy,w,h) in enumerate(targets):
            if int(c)==label and index not in matched:
                choices.append((iou(prediction['box'],[cx-w/2,cy-h/2,cx+w/2,cy+h/2]),index))
        overlap,index=max(choices,default=(0,-1))
        if overlap>=threshold and index>=0:
            counts[label]['tp']+=1;matched.add(index)
        else:counts[label]['fp']+=1
    for index,(label,*_) in enumerate(targets):
        if index not in matched:counts[int(label)]['fn']+=1
    return counts


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--data',type=Path,required=True)
    parser.add_argument('--weights',type=Path,required=True)
    parser.add_argument('--confidence',type=float,default=0.35)
    args=parser.parse_args()
    if not 0<args.confidence<=1:parser.error('invalid confidence')
    torch.set_num_threads(2)
    checkpoint=torch.load(args.weights,map_location='cpu',weights_only=True)
    if checkpoint.get('architecture')!='dental-grid-v0':raise ValueError('wrong architecture')
    if checkpoint.get('dataset_manifest_sha256')!=hashlib.sha256(args.data.read_bytes()).hexdigest():
        raise ValueError('use the same patient-split manifest as training; do not change the test set after training')
    dataset=DentalDataset(args.data,'test',checkpoint['size'],check_capacity=False)
    if dataset.meta['classes']!=checkpoint['classes']:raise ValueError('class order mismatch')
    model=DentalGrid(len(checkpoint['classes']));model.load_state_dict(checkpoint['state_dict']);model.eval()
    counts=[{'tp':0,'fp':0,'fn':0} for _ in checkpoint['classes']]
    with torch.inference_mode():
        for image,boxes in dataset:
            predictions=decode(model(image[None]),confidence=args.confidence,limit=30)[0]
            for total,increment in zip(counts,match_counts(predictions,boxes,model.classes)):
                for key in total:total[key]+=increment[key]
    for row in counts:
        row['precision']=row['tp']/(row['tp']+row['fp']) if row['tp']+row['fp'] else None
        row['recall']=row['tp']/(row['tp']+row['fn']) if row['tp']+row['fn'] else None
    print(json.dumps({'split':'test','images':len(dataset),'iou':0.5,'confidence':args.confidence,
                      'classes':dict(zip(checkpoint['classes'],counts)),
                      'max_detections':30,'clinical_validation':False,'deployment_approved':False},indent=2))


if __name__=='__main__':main()

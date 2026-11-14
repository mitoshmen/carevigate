# SPDX-License-Identifier: MIT
"""Validation calibration and fixed regression evaluation. No clinical claims."""
import argparse,hashlib,json
from pathlib import Path
import numpy as np
import torch
from ..dental_detector.data import DentalDataset
from ..dental_detector.evaluate import match_counts
from ..dental_detector.yolox_postprocess import decode
from .model import create


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--data',type=Path,required=True);p.add_argument('--weights',type=Path,required=True)
    p.add_argument('--split',choices=['validation','test'],default='validation');p.add_argument('--confidence',type=float)
    p.add_argument('--output',type=Path,required=True);args=p.parse_args();torch.set_num_threads(2)
    ck=torch.load(args.weights,map_location='cpu',weights_only=True)
    if ck.get('architecture')!='yolox-nano-caries-v1' or ck['dataset_manifest_sha256']!=hashlib.sha256(args.data.read_bytes()).hexdigest():raise ValueError('checkpoint mismatch')
    if args.split=='test' and args.confidence is None:p.error('test requires a threshold chosen on validation')
    if args.confidence is not None and not 0<args.confidence<=1:p.error('invalid confidence')
    dataset=DentalDataset(args.data,args.split,ck['size'],check_capacity=False)
    model=create();model.load_state_dict(ck['state_dict']);model.eval();cached=[]
    with torch.inference_mode():
        for image,boxes in dataset:
            cached.append((model(image[[2,1,0]][None]*255).numpy(),boxes))
    thresholds=[args.confidence] if args.confidence is not None else [.005,.01,.02,.05,.1,.2,.3,.35,.4,.5,.6,.7,.8,.9]
    rows=[]
    for threshold in thresholds:
        counts={'tp':0,'fp':0,'fn':0}
        for raw,boxes in cached:
            count=match_counts(decode(raw,ck['size'],threshold),boxes,1)[0]
            for key in counts:counts[key]+=count[key]
        tp,fp,fn=counts['tp'],counts['fp'],counts['fn']
        rows.append({'confidence':threshold,**counts,'precision':tp/(tp+fp) if tp+fp else 0,'recall':tp/(tp+fn) if tp+fn else 0,'f1':2*tp/(2*tp+fp+fn) if 2*tp+fp+fn else 0})
    selected=max(rows,key=lambda x:(x['f1'],x['precision'],x['confidence']))
    selection='maximum validation F1' if args.confidence is None else 'provided threshold fixed before this evaluation; see training record for validation selection'
    report={'split':args.split,'images':len(dataset),'iou':.5,'max_detections':30,'thresholds':rows,'selected_confidence':selected['confidence'],'selection':selection,'clinical_validation':False,'deployment_approved':False,'regression_set_previously_used':args.split=='test'}
    if args.split=='test':report.update({'confidence':selected['confidence'],'classes':{'suspected_caries':{k:v for k,v in selected.items() if k!='confidence'}}})
    args.output.write_text(json.dumps(report,indent=2));print(json.dumps(selected))


if __name__=='__main__':main()

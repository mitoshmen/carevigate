# SPDX-License-Identifier: MIT
"""Choose confidence on validation only. The test set is never consulted here."""
import argparse,hashlib,json
from pathlib import Path
import torch
from .data import DentalDataset
from .model import DentalGrid,decode
from .evaluate import match_counts


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--data',type=Path,required=True);p.add_argument('--weights',type=Path,required=True)
    p.add_argument('--output',type=Path,required=True)
    args=p.parse_args();torch.set_num_threads(2)
    checkpoint=torch.load(args.weights,map_location='cpu',weights_only=True)
    if checkpoint.get('dataset_manifest_sha256')!=hashlib.sha256(args.data.read_bytes()).hexdigest():raise ValueError('manifest changed')
    dataset=DentalDataset(args.data,'validation',checkpoint['size'],check_capacity=False)
    if dataset.meta['classes']!=checkpoint['classes']:raise ValueError('class mismatch')
    model=DentalGrid(len(checkpoint['classes']));model.load_state_dict(checkpoint['state_dict']);model.eval()
    cached=[]
    with torch.inference_mode():
        for image,boxes in dataset:cached.append((model(image[None]),boxes))
    rows=[]
    for confidence in [.1,.2,.3,.35,.4,.5,.6,.7,.8,.9]:
        counts={'tp':0,'fp':0,'fn':0}
        for raw,boxes in cached:
            for c in match_counts(decode(raw,confidence,limit=30)[0],boxes,model.classes):
                for k in counts:counts[k]+=c[k]
        tp,fp,fn=counts['tp'],counts['fp'],counts['fn']
        rows.append({'confidence':confidence,**counts,'precision':tp/(tp+fp) if tp+fp else 0,
                     'recall':tp/(tp+fn) if tp+fn else 0,'f1':2*tp/(2*tp+fp+fn) if 2*tp+fp+fn else 0})
    selected=max(rows,key=lambda x:(x['f1'],x['precision'],x['confidence']))
    report={'split':'validation','images':len(dataset),'iou':.5,'thresholds':rows,
            'selected_confidence':selected['confidence'],'selection':'highest validation F1, then precision, then confidence',
            'clinical_validation':False,'deployment_approved':False}
    args.output.write_text(json.dumps(report,indent=2));print(json.dumps(selected))


if __name__=='__main__':main()

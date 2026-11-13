# SPDX-License-Identifier: MIT
"""Train independent random-initialized weights offline. Never deploys weights."""
import argparse
import hashlib
import json
from pathlib import Path
import random
import numpy as np
import torch
from torch.utils.data import DataLoader
from .data import DentalDataset, collate
from .model import DentalGrid, detection_loss, encode_targets


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--data',type=Path,required=True)
    parser.add_argument('--output',type=Path,required=True)
    parser.add_argument('--epochs',type=int,default=50)
    parser.add_argument('--size',type=int,default=256)
    parser.add_argument('--batch',type=int,default=8)
    parser.add_argument('--device',default='cpu')
    parser.add_argument('--seed',type=int,default=20261113)
    args=parser.parse_args()
    if args.epochs<1 or args.batch<1:parser.error('epochs and batch must be positive')
    if args.output.exists():parser.error('output must be a new directory')
    torch.set_num_threads(2)
    random.seed(args.seed);np.random.seed(args.seed);torch.manual_seed(args.seed)
    train=DentalDataset(args.data,'train',args.size)
    validation=DentalDataset(args.data,'validation',args.size)
    present={int(box[0]) for row in train.rows for box in row['boxes']}
    if present!=set(range(len(train.meta['classes']))):
        raise ValueError('training split must contain reviewed positives for every class')
    manifest_hash=hashlib.sha256(args.data.read_bytes()).hexdigest()
    device=torch.device(args.device)
    model=DentalGrid(len(train.meta['classes'])).to(device)
    optimizer=torch.optim.AdamW(model.parameters(),lr=0.001,weight_decay=0.0001)
    loaders=[DataLoader(d,batch_size=args.batch,shuffle=i==0,collate_fn=collate,num_workers=0)
             for i,d in enumerate([train,validation])]
    args.output.mkdir(parents=True)
    best=float('inf');history=[]
    for epoch in range(args.epochs):
        losses=[]
        for training,loader in zip([True,False],loaders):
            model.train(training);total=0;count=0
            with torch.set_grad_enabled(training):
                for images,boxes in loader:
                    raw=model(images.to(device))
                    targets=encode_targets(boxes,raw.shape[1],raw.shape[2],model.classes,device)
                    loss=detection_loss(raw,targets)
                    if not torch.isfinite(loss):raise RuntimeError('nonfinite loss')
                    if training:
                        optimizer.zero_grad();loss.backward()
                        torch.nn.utils.clip_grad_norm_(model.parameters(),10)
                        optimizer.step()
                    total+=float(loss.detach())*len(images);count+=len(images)
            losses.append(total/count)
        row={'epoch':epoch+1,'train_loss':losses[0],'validation_loss':losses[1]}
        history.append(row);print(json.dumps(row),flush=True)
        if losses[1]<best:
            best=losses[1]
            torch.save({'state_dict':model.state_dict(),'classes':train.meta['classes'],
                        'architecture':'dental-grid-v0','size':args.size,'epoch':epoch+1,
                        'clinical_validation':False,'dataset_manifest_sha256':manifest_hash},args.output/'research.pt')
    report={'architecture':'dental-grid-v0','initialization':'random','pretrained_weights':False,
            'clinical_validation':False,'deployment_approved':False,'seed':args.seed,
            'dataset_manifest_sha256':manifest_hash,
            'rights':train.meta['rights'],'history':history,
            'note':'Loss is not medical accuracy. Held-out detection evaluation and clinician review are required.'}
    (args.output/'training.json').write_text(json.dumps(report,indent=2))


if __name__=='__main__':main()

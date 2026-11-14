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
    parser.add_argument('--resume-own',type=Path,help='Continue only this architecture and dataset from own research weights')
    parser.add_argument('--origin-report',type=Path,help='Original training.json, required with --resume-own')
    parser.add_argument('--hard-negative-ratio',type=int,default=0)
    parser.add_argument('--run-name',default='Dental X Grid — caries research v1')
    parser.add_argument('--seed',type=int,default=20261113)
    parser.add_argument('--patience',type=int,default=0,help='Stop after N epochs without lower validation loss; 0 disables')
    parser.add_argument('--augment',action='store_true',help='Training-only horizontal flips and mild brightness changes')
    args=parser.parse_args()
    if args.epochs<1 or args.batch<1 or args.patience<0 or not 0<=args.hard_negative_ratio<=20:parser.error('epochs and batch must be positive')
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
    origin=None;origin_epochs=0
    if args.resume_own:
        if not args.origin_report:parser.error('--origin-report is required for continuation')
        previous=torch.load(args.resume_own,map_location='cpu',weights_only=True)
        origin_report=json.loads(args.origin_report.read_text())
        if previous.get('architecture')!='dental-grid-v0' or previous.get('classes')!=train.meta['classes'] or previous.get('size')!=args.size:
            raise ValueError('only matching own research checkpoints can be continued')
        if previous.get('dataset_manifest_sha256')!=manifest_hash or origin_report.get('dataset_manifest_sha256')!=manifest_hash:
            raise ValueError('continuation dataset mismatch')
        model.load_state_dict(previous['state_dict'])
        origin={'checkpoint_sha256':hashlib.sha256(args.resume_own.read_bytes()).hexdigest(),'checkpoint_epoch':previous['epoch']}
        origin_epochs=origin_report.get('training_epochs_total',len(origin_report['history']))
    optimizer=torch.optim.AdamW(model.parameters(),lr=0.001,weight_decay=0.0001)
    loaders=[DataLoader(d,batch_size=args.batch,shuffle=i==0,collate_fn=collate,num_workers=0)
             for i,d in enumerate([train,validation])]
    args.output.mkdir(parents=True)
    best=float('inf');history=[];stale=0
    for epoch in range(args.epochs):
        losses=[]
        for training,loader in zip([True,False],loaders):
            model.train(training);total=0;count=0
            with torch.set_grad_enabled(training):
                for images,boxes in loader:
                    if training and args.augment:
                        if random.random()<.5:
                            images=images.flip(-1)
                            boxes=[[[c,1-x,y,w,h] for c,x,y,w,h in sample] for sample in boxes]
                        images=(images*random.uniform(.85,1.15)).clamp(0,1)
                    raw=model(images.to(device))
                    targets=encode_targets(boxes,raw.shape[1],raw.shape[2],model.classes,device)
                    loss=detection_loss(raw,targets,hard_negative_ratio=args.hard_negative_ratio)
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
            best=losses[1];stale=0
            torch.save({'state_dict':model.state_dict(),'classes':train.meta['classes'],
                        'architecture':'dental-grid-v0','size':args.size,'epoch':epoch+1,
                        'clinical_validation':False,'dataset_manifest_sha256':manifest_hash},args.output/'research.pt')
        else:stale+=1
        (args.output/'progress.json').write_text(json.dumps(history))
        if args.patience and stale>=args.patience:break
    report={'architecture':'dental-grid-v0','initialization':'own random-origin checkpoint continuation' if origin else 'random','pretrained_weights':False,
            'origin':origin,'training_epochs_total':origin_epochs+len(history),'hard_negative_ratio':args.hard_negative_ratio,
            'model_name':args.run_name,
            'clinical_validation':False,'deployment_approved':False,'seed':args.seed,'augmentation':args.augment,'loss':'relative-log-size-v1',
            'dataset_manifest_sha256':manifest_hash,
            'rights':train.meta['rights'],'history':history,
            'note':'Loss is not medical accuracy. Held-out detection evaluation and clinician review are required.'}
    (args.output/'training.json').write_text(json.dumps(report,indent=2))


if __name__=='__main__':main()

# SPDX-License-Identifier: MIT
"""Offline fine-tuning of Apache-2.0 YOLOX Nano, never automatic public enablement."""
import argparse,hashlib,json,random,time
from pathlib import Path
import numpy as np
import torch
from torch.utils.data import DataLoader
from ..dental_detector.data import DentalDataset,collate
from .model import create

PRETRAIN_SHA='cd28f55fbbc1829f99d9ac9b38a16d259a22889739c8728ea877610201feff7b'


def targets_for(boxes,size):
    result=torch.zeros(len(boxes),max(1,max(map(len,boxes))),5)
    for i,rows in enumerate(boxes):
        for j,(label,x,y,w,h) in enumerate(rows):result[i,j]=torch.tensor([label,x*size,y*size,w*size,h*size])
    return result


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--data',type=Path,required=True);p.add_argument('--pretrained',type=Path,required=True)
    p.add_argument('--output',type=Path,required=True);p.add_argument('--epochs',type=int,default=10)
    p.add_argument('--size',type=int,default=320);p.add_argument('--batch',type=int,default=8)
    args=p.parse_args()
    if args.output.exists():p.error('output must be new')
    if args.size<128 or args.size>640 or args.size%32 or args.epochs<1 or args.batch<2:p.error('invalid training dimensions')
    if hashlib.sha256(args.pretrained.read_bytes()).hexdigest()!=PRETRAIN_SHA:raise ValueError('wrong official pretrained checkpoint')
    torch.set_num_threads(2);random.seed(20261114);np.random.seed(20261114);torch.manual_seed(20261114)
    train=DentalDataset(args.data,'train',args.size,check_capacity=False);validation=DentalDataset(args.data,'validation',args.size,check_capacity=False)
    if train.meta['classes']!=['suspected_caries']:raise ValueError('this experiment is caries-only')
    model=create();weights=torch.load(args.pretrained,map_location='cpu',weights_only=True)['model'];own=model.state_dict()
    matching={k:v for k,v in weights.items() if k in own and own[k].shape==v.shape};missing=model.load_state_dict(matching,strict=False)
    if len(missing.missing_keys)!=6:raise ValueError('expected only new class-prediction tensors')
    optimizer=torch.optim.AdamW(model.parameters(),lr=.0003,weight_decay=.0005)
    manifest_hash=hashlib.sha256(args.data.read_bytes()).hexdigest();args.output.mkdir(parents=True)
    loaders=[DataLoader(d,batch_size=args.batch,shuffle=i==0,collate_fn=collate,num_workers=0,drop_last=i==0) for i,d in enumerate([train,validation])]
    best=float('inf');history=[];started=time.time()
    for epoch in range(args.epochs):
        means=[]
        for training,loader in zip([True,False],loaders):
            # YOLOX returns losses in training mode; validation freezes BatchNorm.
            model.train()
            if not training:
                for module in model.modules():
                    if isinstance(module,torch.nn.BatchNorm2d):module.eval()
            total=0;count=0
            with torch.set_grad_enabled(training):
                for images,boxes in loader:
                    if training:
                        if random.random()<.5:
                            images=images.flip(-1);boxes=[[[c,1-x,y,w,h] for c,x,y,w,h in rows] for rows in boxes]
                        images=(images*random.uniform(.9,1.1)).clamp(0,1)
                    # Upstream pretrained model expects BGR 0..255, not RGB /255.
                    images=images[:,[2,1,0]]*255
                    result=model(images,targets_for(boxes,args.size));loss=result['total_loss']
                    if not torch.isfinite(loss):raise RuntimeError('nonfinite YOLOX loss')
                    if training:
                        optimizer.zero_grad();loss.backward();torch.nn.utils.clip_grad_norm_(model.parameters(),10);optimizer.step()
                    total+=float(loss.detach())*len(images);count+=len(images)
            means.append(total/count)
        row={'epoch':epoch+1,'train_loss':means[0],'validation_loss':means[1],'elapsed_seconds':round(time.time()-started,1)};history.append(row);print(json.dumps(row),flush=True)
        if means[1]<best:
            best=means[1];tmp=args.output/'checkpoint.tmp'
            torch.save({'state_dict':model.state_dict(),'architecture':'yolox-nano-caries-v1','size':args.size,'classes':train.meta['classes'],'epoch':epoch+1,'dataset_manifest_sha256':manifest_hash,'clinical_validation':False},tmp);tmp.replace(args.output/'research.pt')
        (args.output/'progress.json').write_text(json.dumps(history,indent=2))
    report={'model':'YOLOX Nano — caries research','architecture':'yolox-nano-caries-v1','source_code':'https://github.com/Megvii-BaseDetection/YOLOX/tree/6ddff4824372906469a7fae2dc3206c7aa4bbaee','code_license':'Apache-2.0','pretrained_sha256':PRETRAIN_SHA,'pretraining':'official YOLOX-Nano COCO model','input':'BGR 0..255, stretch square','classes':train.meta['classes'],'dataset_manifest_sha256':manifest_hash,'source':train.meta['rights'],'history':history,'clinical_validation':False,'public_deployment_approved':False,'regression_set_previously_used':True}
    (args.output/'training.json').write_text(json.dumps(report,indent=2))


if __name__=='__main__':main()

# SPDX-License-Identifier: MIT
"""Bounded offline fine-tuning from our verified exported model. Never deploys."""
import argparse,hashlib,json,random,time
from pathlib import Path
import numpy as np
import torch
from torch.utils.data import DataLoader
from ..dental_detector.data import DentalDataset,collate
from .restore_export import restore,freeze_normalization
from .train_restorations import evaluate,CLASSES
from .train import targets_for

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--data',type=Path,required=True);p.add_argument('--model',type=Path,required=True);p.add_argument('--output',type=Path,required=True);p.add_argument('--epochs',type=int,default=2);p.add_argument('--threads',type=int,default=2);a=p.parse_args()
    if a.output.exists() or not 1<=a.epochs<=10 or not 1<=a.threads<=4:p.error('new output and bounded resources required')
    torch.set_num_threads(a.threads);random.seed(20261130);np.random.seed(20261130);torch.manual_seed(20261130)
    train=DentalDataset(a.data,'train',320,check_capacity=False);val=DentalDataset(a.data,'validation',320,check_capacity=False)
    if train.meta['classes']!=CLASSES:raise ValueError('class mismatch')
    model,metadata,parity=restore(a.model);a.output.mkdir(parents=True);started=time.monotonic();baseline=evaluate(model,val);best=baseline['macro_f1'];history=[]
    report={'source_model_sha256':metadata['sha256'],'dataset_manifest_sha256':hashlib.sha256(a.data.read_bytes()).hexdigest(),'restoration_parity':parity,'baseline':baseline,'classes':CLASSES,'training_images':len(train),'validation_images':len(val),'data_rights':train.meta['rights'],'prior_caries_overlap_checked':train.meta.get('prior_caries_overlap_checked',False),'patient_independence_confirmed':False,'test_used_for_selection':False,'clinical_validation':False,'public_deployment_approved':False,'epochs_requested':a.epochs,'learning_rate':.00003,'seed':20261130}
    (a.output/'training.json').write_text(json.dumps(report,indent=2));print(json.dumps({'baseline':baseline}),flush=True)
    opt=torch.optim.AdamW([v for v in model.parameters() if v.requires_grad],lr=.00003,weight_decay=.0005);loader=DataLoader(train,batch_size=4,shuffle=True,collate_fn=collate,num_workers=0,drop_last=True)
    for epoch in range(a.epochs):
        model.train();freeze_normalization(model);loss_sum=0;seen=0
        for i,(images,boxes) in enumerate(loader):
            if random.random()<.5:images=images.flip(-1);boxes=[[[c,1-x,y,w,h] for c,x,y,w,h in rows] for rows in boxes]
            images=(images*random.uniform(.95,1.05)).clamp(0,1)[:,[2,1,0]]*255
            loss=model(images,targets_for(boxes,320))['total_loss']
            if not torch.isfinite(loss):raise RuntimeError('nonfinite loss')
            opt.zero_grad();loss.backward();torch.nn.utils.clip_grad_norm_(model.parameters(),5);opt.step();loss_sum+=float(loss.detach())*len(images);seen+=len(images)
            if i%50==0:print(json.dumps({'epoch':epoch+1,'batch':i,'batches':len(loader),'elapsed_seconds':round(time.monotonic()-started,1)}),flush=True)
        metrics=evaluate(model,val);row={'epoch':epoch+1,'train_loss':loss_sum/seen,'validation':metrics,'elapsed_seconds':round(time.monotonic()-started,1)};history.append(row);print(json.dumps(row),flush=True)
        if metrics['macro_f1']>best:
            best=metrics['macro_f1'];tmp=a.output/'candidate.tmp';torch.save({'state_dict':model.state_dict(),'architecture':'yolox-nano-restorations-v1','size':320,'classes':CLASSES,'epoch':epoch+1,'selection':metrics,'dataset_manifest_sha256':report['dataset_manifest_sha256'],'clinical_validation':False,'public_deployment_approved':False},tmp);tmp.replace(a.output/'candidate.pt')
        report.update(history=history,improved_validation_macro_f1=best>baseline['macro_f1'],best_macro_f1=best,elapsed_seconds=round(time.monotonic()-started,1));(a.output/'training.json').write_text(json.dumps(report,indent=2))
    print(json.dumps({'finished':True,'improved_validation':best>baseline['macro_f1'],'public_deployment_approved':False}),flush=True)
if __name__=='__main__':main()

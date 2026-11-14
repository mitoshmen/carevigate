# SPDX-License-Identifier: MIT
"""Five-class offline YOLOX training; existing caries model stays separate."""
import argparse,hashlib,json,random,time
from pathlib import Path
import numpy as np
import torch
from torch.utils.data import DataLoader
from ..dental_detector.data import DentalDataset,collate
from ..dental_detector.evaluate import match_counts
from ..dental_detector.yolox_postprocess import decode
from .model import create
from .train import targets_for

CLASSES=['crown','filling','impacted_wisdom_tooth','implant','root_canal_treatment']

def evaluate(model,dataset,threshold=None):
    model.eval();cached=[]
    with torch.inference_mode():
        for image,boxes in dataset:cached.append((model(image[[2,1,0]][None]*255).numpy(),boxes))
    reports=[]
    for confidence in ([threshold] if threshold is not None else [.05,.1,.2,.3,.4,.5,.6,.7,.8]):
        counts=[{'tp':0,'fp':0,'fn':0} for _ in CLASSES]
        for raw,boxes in cached:
            values=match_counts(decode(raw,dataset.size,confidence),boxes,len(CLASSES))
            for total,row in zip(counts,values):
                for key in row:total[key]+=row[key]
        for row in counts:
            tp,fp,fn=row['tp'],row['fp'],row['fn'];row.update(precision=tp/(tp+fp) if tp+fp else 0,recall=tp/(tp+fn) if tp+fn else 0,f1=2*tp/(2*tp+fp+fn) if 2*tp+fp+fn else 0)
        reports.append({'confidence':confidence,'images':len(dataset),'classes':dict(zip(CLASSES,counts)),'macro_f1':sum(r['f1'] for r in counts)/len(counts),'iou':.5,'max_detections':30})
    return max(reports,key=lambda r:(r['macro_f1'],r['confidence']))

def main():
    p=argparse.ArgumentParser(description=__doc__)
    for key in ['data','warm-start','output']:p.add_argument('--'+key,type=Path,required=True)
    p.add_argument('--epochs',type=int,default=6);p.add_argument('--threads',type=int,default=2);a=p.parse_args()
    if a.output.exists():p.error('output must be new')
    if not 1<=a.epochs<=30 or not 1<=a.threads<=4:p.error('invalid resource parameters')
    torch.set_num_threads(a.threads);random.seed(20261114);np.random.seed(20261114);torch.manual_seed(20261114)
    train=DentalDataset(a.data,'train',320,check_capacity=False);val=DentalDataset(a.data,'validation',320,check_capacity=False)
    if train.meta['classes']!=CLASSES:raise ValueError('unexpected classes')
    ck=torch.load(a.warm_start,map_location='cpu',weights_only=True)
    if ck.get('architecture')!='yolox-nano-caries-v1':raise ValueError('unexpected warm start')
    model=create(len(CLASSES));own=model.state_dict();matching={k:v for k,v in ck['state_dict'].items() if k in own and own[k].shape==v.shape}
    missing=model.load_state_dict(matching,strict=False)
    if len(missing.missing_keys)!=6:raise ValueError('only class-output tensors may be new')
    classifier=[v for n,v in model.named_parameters() if '.cls_preds.' in n];other=[v for n,v in model.named_parameters() if '.cls_preds.' not in n]
    optimizer=torch.optim.AdamW([{'params':other,'lr':.0001},{'params':classifier,'lr':.001}],weight_decay=.0005)
    loader=DataLoader(train,batch_size=8,shuffle=True,collate_fn=collate,num_workers=0,drop_last=True)
    a.output.mkdir(parents=True);history=[];best=-1;stale=0;started=time.time();manifest_hash=hashlib.sha256(a.data.read_bytes()).hexdigest()
    for epoch in range(a.epochs):
        model.train();total=0;count=0
        for images,boxes in loader:
            if random.random()<.5:images=images.flip(-1);boxes=[[[c,1-x,y,w,h] for c,x,y,w,h in rows] for rows in boxes]
            images=(images*random.uniform(.9,1.1)).clamp(0,1)[:,[2,1,0]]*255
            loss=model(images,targets_for(boxes,320))['total_loss']
            if not torch.isfinite(loss):raise RuntimeError('nonfinite loss')
            optimizer.zero_grad();loss.backward();torch.nn.utils.clip_grad_norm_(model.parameters(),10);optimizer.step();total+=float(loss.detach())*len(images);count+=len(images)
        metrics=evaluate(model,val);row={'epoch':epoch+1,'train_loss':total/count,'validation':metrics,'elapsed_seconds':round(time.time()-started,1)};history.append(row);print(json.dumps(row),flush=True)
        if metrics['macro_f1']>best:
            stale=0;best=metrics['macro_f1'];tmp=a.output/'checkpoint.tmp';torch.save({'state_dict':model.state_dict(),'architecture':'yolox-nano-restorations-v1','size':320,'classes':CLASSES,'epoch':epoch+1,'selection':metrics,'dataset_manifest_sha256':manifest_hash,'clinical_validation':False,'public_deployment_approved':False},tmp);tmp.replace(a.output/'research.pt')
        else:stale+=1
        (a.output/'progress.json').write_text(json.dumps(history,indent=2))
        if epoch>=3 and stale>=2:break
    report={'architecture':'yolox-nano-restorations-v1','classes':CLASSES,'history':history,'dataset_manifest_sha256':manifest_hash,'source':train.meta['rights'],'warm_start_sha256':hashlib.file_digest(a.warm_start.open('rb'),'sha256').hexdigest(),'selection':'maximum macro validation F1 over the five supplied classes; threshold fixed on validation before test','caries_model_unchanged':True,'code_license':'Apache-2.0','clinical_validation':False,'public_deployment_approved':False};(a.output/'training.json').write_text(json.dumps(report,indent=2))

if __name__=='__main__':main()

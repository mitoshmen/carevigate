# SPDX-License-Identifier: MIT
"""Explicit offline warm start, checkpoint selected by macro validation F1."""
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

def validation(model,dataset):
    model.eval();cache=[]
    with torch.inference_mode():
        for i,(image,boxes) in enumerate(dataset):
            cache.append((model(image[[2,1,0]][None]*255).numpy(),boxes,dataset.rows[i]['source']))
    rows=[]
    for threshold in [.05,.1,.2,.3,.4,.5,.6,.7,.8]:
        counts={s:{'tp':0,'fp':0,'fn':0} for _,_,s in cache}
        for raw,boxes,source in cache:
            c=match_counts(decode(raw,dataset.size,threshold),boxes,1)[0]
            for k in c:counts[source][k]+=c[k]
        for c in counts.values():
            tp,fp,fn=c['tp'],c['fp'],c['fn'];c.update(precision=tp/(tp+fp) if tp+fp else 0,recall=tp/(tp+fn) if tp+fn else 0,f1=2*tp/(2*tp+fp+fn) if 2*tp+fp+fn else 0)
        rows.append({'confidence':threshold,'sources':counts,'macro_f1':sum(c['f1'] for c in counts.values())/len(counts)})
    return max(rows,key=lambda r:(r['macro_f1'],r['confidence']))

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--data',type=Path,required=True);p.add_argument('--warm-start',type=Path,required=True);p.add_argument('--output',type=Path,required=True)
    p.add_argument('--epochs',type=int,default=8);p.add_argument('--batch',type=int,default=8)
    a=p.parse_args()
    if a.output.exists():p.error('output must be new')
    if not 1<=a.epochs<=40 or a.batch<2:p.error('invalid training parameters')
    torch.set_num_threads(2);random.seed(20261114);np.random.seed(20261114);torch.manual_seed(20261114)
    ck=torch.load(a.warm_start,map_location='cpu',weights_only=True)
    if ck.get('architecture')!='yolox-nano-caries-v1' or ck.get('classes')!=['suspected_caries']:raise ValueError('unexpected warm-start model')
    train=DentalDataset(a.data,'train',ck['size'],check_capacity=False);val=DentalDataset(a.data,'validation',ck['size'],check_capacity=False)
    if train.meta['classes']!=ck['classes']:raise ValueError('class mismatch')
    model=create();model.load_state_dict(ck['state_dict']);a.output.mkdir(parents=True)
    started=time.time();baseline=validation(model,val);best=baseline['macro_f1'];history=[]
    report={'baseline':baseline,'selection':'maximum macro validation F1 across sources; no test-set checkpoint selection','warm_start_sha256':hashlib.file_digest(a.warm_start.open('rb'),'sha256').hexdigest(),'dataset_manifest_sha256':hashlib.sha256(a.data.read_bytes()).hexdigest(),'classes':ck['classes'],'epochs_requested':a.epochs,'clinical_validation':False,'public_deployment_approved':False}
    prior=json.loads((a.warm_start.parent/'training.json').read_text())
    report.update(source=train.meta['rights'],source_code=prior['source_code'],code_license=prior['code_license'],pretrained_sha256=prior['pretrained_sha256'],pretraining='Continued from audited DentalOPG YOLOX Nano checkpoint',prior_dental_training_epochs=len(prior['history']))
    print(json.dumps({'baseline':baseline}),flush=True)
    (a.output/'baseline.json').write_text(json.dumps(report,indent=2))
    loader=DataLoader(train,batch_size=a.batch,shuffle=True,collate_fn=collate,num_workers=0,drop_last=True)
    optimizer=torch.optim.AdamW(model.parameters(),lr=.0001,weight_decay=.0005);stale=0
    for epoch in range(a.epochs):
        model.train();total=0;count=0
        for images,boxes in loader:
            if random.random()<.5:images=images.flip(-1);boxes=[[[c,1-x,y,w,h] for c,x,y,w,h in rows] for rows in boxes]
            images=(images*random.uniform(.9,1.1)).clamp(0,1)[:,[2,1,0]]*255
            loss=model(images,targets_for(boxes,ck['size']))['total_loss']
            if not torch.isfinite(loss):raise RuntimeError('nonfinite loss')
            optimizer.zero_grad();loss.backward();torch.nn.utils.clip_grad_norm_(model.parameters(),10);optimizer.step()
            total+=float(loss.detach())*len(images);count+=len(images)
        metrics=validation(model,val);row={'epoch':epoch+1,'train_loss':total/count,'validation':metrics,'elapsed_seconds':round(time.time()-started,1)}
        history.append(row);print(json.dumps(row),flush=True)
        if metrics['macro_f1']>best:
            stale=0;best=metrics['macro_f1'];state={**ck,'state_dict':model.state_dict(),'epoch':epoch+1,'dataset_manifest_sha256':report['dataset_manifest_sha256'],'selection':metrics,'clinical_validation':False,'public_deployment_approved':False}
            tmp=a.output/'checkpoint.tmp';torch.save(state,tmp);tmp.replace(a.output/'research.pt')
        else:stale+=1
        (a.output/'progress.json').write_text(json.dumps(history,indent=2))
        if epoch>=3 and stale>=3:break
    report.update(history=history,improved_over_baseline=best>baseline['macro_f1'],best_macro_f1=best)
    (a.output/'training.json').write_text(json.dumps(report,indent=2))

if __name__=='__main__':main()

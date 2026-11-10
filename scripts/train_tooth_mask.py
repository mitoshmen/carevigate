# SPDX-License-Identifier: GPL-3.0-only
"""Train only on the pinned CC BY 4.0 radiographs and GPL-3.0 tooth annotations.
No pretrained weights, DENTEX, patient uploads or external AI services are used.
"""
import argparse,hashlib,io,json,random,sys,time
from pathlib import Path
from zipfile import ZipFile
import numpy as np
from PIL import Image
import torch
from torch import nn
from torch.utils.data import Dataset,DataLoader

ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'inference'))
from tooth_mask_network import ToothMaskNet,ExportToothMask
SEED=20261109;HEIGHT=256;WIDTH=512
SOURCE_SHA='4ab6f670428df8052ae04aef82011050cd5ad4805f4d28d32fea523880752cf3'
MASK_SHA='2b90b233a7bf8789d74849bbdfffe971a098e821c4d3495709e791aa7606b669'

def digest(p):
 h=hashlib.sha256()
 with p.open('rb') as f:
  for block in iter(lambda:f.read(1024*1024),b''):h.update(block)
 return h.hexdigest()

def load_data(folder):
 images=folder/'radiographs.zip';masks=folder/'teeth-masks.zip'
 if digest(images)!=SOURCE_SHA or digest(masks)!=MASK_SHA:raise ValueError('Dataset checksum mismatch')
 xs=[];ys=[];ids=[];hashes=[]
 with ZipFile(images) as zi,ZipFile(masks) as zm:
  entries=sorted([x for x in zm.namelist() if x.lower().endswith('.png') and Path(x).stem.isdigit()],key=lambda x:int(Path(x).stem))
  for name in entries:
   item=Path(name).stem;raw=zi.read('Images/'+item+'.png');mask_raw=zm.read(name)
   with Image.open(io.BytesIO(raw)) as im,Image.open(io.BytesIO(mask_raw)) as mask:
    if im.size!=mask.size:raise ValueError('Image and tooth mask are not aligned: '+item)
    xs.append(np.asarray(im.convert('L').resize((WIDTH,HEIGHT),Image.Resampling.BILINEAR),dtype=np.uint8))
    ys.append((np.asarray(mask.convert('L').resize((WIDTH,HEIGHT),Image.Resampling.NEAREST))>127).astype(np.uint8))
   ids.append(item);hashes.append(hashlib.sha256(raw).hexdigest())
 if len(set(hashes))!=len(hashes):raise ValueError('Exact duplicate images require grouped splitting')
 return np.stack(xs),np.stack(ys),ids

class Images(Dataset):
 def __init__(self,x,y,indices,augment=False):self.x=x;self.y=y;self.indices=indices;self.augment=augment
 def __len__(self):return len(self.indices)
 def __getitem__(self,j):
  i=self.indices[j];x=torch.from_numpy(self.x[i].copy()).float().unsqueeze(0)/255;y=torch.from_numpy(self.y[i].copy()).float().unsqueeze(0)
  if self.augment:
   if torch.rand(())<.5:x=x.flip(-1);y=y.flip(-1)
   x=((x-.5)*(0.8+torch.rand(())*.4)+.5+(torch.rand(())-.5)*.12).clamp(0,1)
  return x,y

@torch.inference_mode()
def evaluate(model,loader,thresholds=(.5,)):
 model.eval();tps={t:0. for t in thresholds};preds={t:0. for t in thresholds};truth=0.;per_image={t:[] for t in thresholds};empty=0
 for x,y in loader:
  probs=model(x).sigmoid();truth+=float(y.sum());empty+=int((y.sum((1,2,3))==0).sum())
  for t in thresholds:
   pred=probs>t;tps[t]+=float((pred*y).sum());preds[t]+=float(pred.sum())
   inter=(pred*y).sum((1,2,3));denom=pred.sum((1,2,3))+y.sum((1,2,3));per_image[t].extend(((2*inter+1e-6)/(denom+1e-6)).tolist())
 return {str(t):{'dice':(2*tps[t]+1e-6)/(preds[t]+truth+1e-6),'iou':(tps[t]+1e-6)/(preds[t]+truth-tps[t]+1e-6),'mean_image_dice':float(np.mean(per_image[t])),'empty_ground_truth_images':empty} for t in thresholds}

def main():
 p=argparse.ArgumentParser();p.add_argument('--data',type=Path,default=ROOT/'artifacts/tooth-training');p.add_argument('--epochs',type=int,default=60);p.add_argument('--threads',type=int,default=4);a=p.parse_args()
 torch.set_num_threads(a.threads);torch.manual_seed(SEED);np.random.seed(SEED);random.seed(SEED);torch.use_deterministic_algorithms(True)
 x,y,ids=load_data(a.data);indices=np.random.default_rng(SEED).permutation(len(ids));train=indices[:81].tolist();val=indices[81:98].tolist();test=indices[98:].tolist()
 if len(ids)!=116:raise ValueError('Unexpected dataset size; review the split')
 split={'seed':SEED,'train':[ids[i]for i in train],'validation':[ids[i]for i in val],'test':[ids[i]for i in test]};(a.data/'split.json').write_text(json.dumps(split,indent=2))
 train_loader=DataLoader(Images(x,y,train,True),batch_size=6,shuffle=True,num_workers=0);val_loader=DataLoader(Images(x,y,val),batch_size=4);test_loader=DataLoader(Images(x,y,test),batch_size=4)
 model=ToothMaskNet();opt=torch.optim.AdamW(model.parameters(),lr=.003,weight_decay=.0001);schedule=torch.optim.lr_scheduler.ReduceLROnPlateau(opt,mode='max',factor=.5,patience=6);bce=nn.BCEWithLogitsLoss(pos_weight=torch.tensor([2.]));best=-1.;history=[];best_epoch=0;started=time.monotonic()
 print(json.dumps({'training_started':True,'images':len(ids),'split_sizes':[len(train),len(val),len(test)],'parameters':sum(p.numel()for p in model.parameters()),'initialization':'random','licenses':['CC-BY-4.0','GPL-3.0-only']}),flush=True)
 for epoch in range(a.epochs):
  model.train();losses=[]
  for xx,yy in train_loader:
   opt.zero_grad(set_to_none=True);logits=model(xx);prob=logits.sigmoid();dice=1-(2*(prob*yy).sum((1,2,3))+1)/(prob.sum((1,2,3))+yy.sum((1,2,3))+1);loss=.5*bce(logits,yy)+.5*dice.mean();loss.backward();opt.step();losses.append(float(loss.detach()))
  score=evaluate(model,val_loader)['0.5']['dice'];schedule.step(score);row={'epoch':epoch+1,'train_loss':round(float(np.mean(losses)),5),'validation_dice':round(score,5),'elapsed_seconds':round(time.monotonic()-started,1)};history.append(row);print(json.dumps(row),flush=True)
  if score>best:best=score;best_epoch=epoch+1;torch.save(model.state_dict(),a.data/'best-state.pt')
  if epoch+1-best_epoch>=18:break
 model.load_state_dict(torch.load(a.data/'best-state.pt',map_location='cpu',weights_only=True));scores=evaluate(model,val_loader,(.35,.4,.45,.5,.55,.6,.65));threshold=float(max(scores,key=lambda t:scores[t]['dice']));test_metrics=evaluate(model,test_loader,(threshold,))[str(threshold)]
 report={'model':'Dental X AI ToothMask v1','architecture':'Small U-Net, 8/16/32/64 channels','task':'binary tooth-region segmentation, not disease detection','initialization':'random; no external pretrained weights','license':'GPL-3.0-only','image_license':'CC-BY-4.0','annotation_license':'GPL-3.0-only','source_images':'https://doi.org/10.17632/hxt48yk462.1','source_annotations':'https://github.com/SerdarHelli/Segmentation-of-Teeth-in-Panoramic-X-ray-Image-Using-U-Net/tree/5e654dcf3f7e17b1a020cb0e471536b8bd67d85d/Original_Masks','source_sha256':SOURCE_SHA,'annotation_sha256':MASK_SHA,'input':[1,1,HEIGHT,WIDTH],'threshold':threshold,'seed':SEED,'split':split,'best_epoch':best_epoch,'validation':scores[str(threshold)],'held_out_test':test_metrics,'clinical_validation':False,'training_seconds':round(time.monotonic()-started,1),'history':history}
 (a.data/'training-report.json').write_text(json.dumps(report,indent=2))
 if best<.75 or test_metrics['dice']<.75:print(json.dumps({'exported':False,'reason':'mask overlap below release threshold','validation_dice':best,'test_dice':test_metrics['dice']}),flush=True);return
 model.eval();wrapped=ExportToothMask(model);target=ROOT/'inference/tooth-mask.onnx';torch.onnx.export(wrapped,torch.zeros(1,1,HEIGHT,WIDTH),str(target),input_names=['radiograph'],output_names=['mask_scores'],opset_version=17,dynamo=False)
 report['sha256']=digest(target);report.pop('history');(ROOT/'inference/tooth-mask.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps({'exported':True,'bytes':target.stat().st_size,'validation':report['validation'],'held_out_test':test_metrics,'threshold':threshold,'sha256':report['sha256']}),flush=True)

if __name__=='__main__':main()

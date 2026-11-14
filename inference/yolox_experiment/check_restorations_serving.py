# SPDX-License-Identifier: MIT
"""Held-out metrics of the real five-class ONNX adapter, without importing Torch."""
import argparse,json,sys,time
from pathlib import Path
from PIL import Image
from ..dental_detector import restorations_runtime as runtime
from ..dental_detector.runtime import overlap

def main():
    p=argparse.ArgumentParser(description=__doc__)
    for key in ['data','model','output']:p.add_argument('--'+key,type=Path,required=True)
    a=p.parse_args();d=json.loads(a.data.read_text());runtime.ROOT=a.model.resolve()
    if d['classes']!=runtime.CLASSES or runtime.metadata() is None:raise ValueError('serving model/class mismatch')
    counts={c:{'tp':0,'fp':0,'fn':0} for c in runtime.CLASSES};images=0;started=time.time()
    for row in d['images']:
        if row['split']!='test':continue
        file=(a.data.parent/row['file']).resolve()
        if not file.is_relative_to(a.data.parent.resolve()):raise ValueError('invalid image path')
        with Image.open(file) as im:
            w,h=im.size;preds=runtime.predict(im)
        images+=1;matched=set()
        for pred in sorted(preds,key=lambda x:-x['conf']):
            label=pred['label'];choices=[];box=[pred['x1']/w,pred['y1']/h,pred['x2']/w,pred['y2']/h]
            for i,(c,x,y,bw,bh) in enumerate(row['boxes']):
                if runtime.CLASSES[c]==label and i not in matched:choices.append((overlap(box,[x-bw/2,y-bh/2,x+bw/2,y+bh/2]),i))
            value,index=max(choices,default=(0,-1))
            if value>=.5 and index>=0:counts[label]['tp']+=1;matched.add(index)
            else:counts[label]['fp']+=1
        for i,(c,*_) in enumerate(row['boxes']):
            if i not in matched:counts[runtime.CLASSES[c]]['fn']+=1
    for c in counts.values():
        tp,fp,fn=c['tp'],c['fp'],c['fn'];c.update(precision=tp/(tp+fp) if tp+fp else 0,recall=tp/(tp+fn) if tp+fn else 0,f1=2*tp/(2*tp+fp+fn) if 2*tp+fp+fn else 0)
    report={'images':images,'classes':counts,'iou':.5,'torch_imported':'torch' in sys.modules,'elapsed_seconds':round(time.time()-started,3),'coordinate_rounding':'whole-pixel output on prepared 320x320 test images','clinical_validation':False,'public_deployment_approved':False}
    if report['torch_imported']:raise RuntimeError('Torch imported in serving path')
    a.output.write_text(json.dumps(report,indent=2));print(json.dumps(report))

if __name__=='__main__':main()

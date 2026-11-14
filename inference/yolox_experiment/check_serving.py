# SPDX-License-Identifier: MIT
"""Evaluate actual NumPy/ONNX adapter, including output coordinate rounding."""
import argparse,json,sys,time
from pathlib import Path
from PIL import Image
from ..dental_detector import runtime

def main():
    p=argparse.ArgumentParser(description=__doc__)
    for name in ['data','model','output']:p.add_argument('--'+name,type=Path,required=True)
    a=p.parse_args();manifest=json.loads(a.data.read_text());runtime.ROOT=a.model.resolve()
    if runtime.metadata() is None:raise ValueError('invalid serving model')
    counts={};started=time.time()
    for row in manifest['images']:
        if row['split']!='test':continue
        file=(a.data.parent/row['file']).resolve()
        if not file.is_relative_to(a.data.parent.resolve()):raise ValueError('invalid image path')
        with Image.open(file) as image:
            width,height=image.size;predictions=runtime.predict(image)
        c=counts.setdefault(row['source'],{'images':0,'tp':0,'fp':0,'fn':0});c['images']+=1;matched=set()
        for pred in sorted(predictions,key=lambda r:-r['conf']):
            box=[pred['x1']/width,pred['y1']/height,pred['x2']/width,pred['y2']/height];choices=[]
            for i,(label,x,y,w,h) in enumerate(row['boxes']):
                if label==0 and i not in matched:choices.append((runtime.overlap(box,[x-w/2,y-h/2,x+w/2,y+h/2]),i))
            overlap,index=max(choices,default=(0,-1))
            if overlap>=.5 and index>=0:c['tp']+=1;matched.add(index)
            else:c['fp']+=1
        c['fn']+=len(row['boxes'])-len(matched)
    for c in counts.values():
        tp,fp,fn=c['tp'],c['fp'],c['fn'];c.update(precision=tp/(tp+fp) if tp+fp else 0,recall=tp/(tp+fn) if tp+fn else 0,f1=2*tp/(2*tp+fp+fn) if 2*tp+fp+fn else 0)
    report={'sources':counts,'torch_imported':'torch' in sys.modules,'elapsed_seconds':round(time.time()-started,3),'clinical_validation':False,'coordinate_rounding':'whole-pixel output as served'}
    if report['torch_imported']:raise RuntimeError('Torch unexpectedly imported in serving path')
    a.output.write_text(json.dumps(report,indent=2));print(json.dumps(report))

if __name__=='__main__':main()

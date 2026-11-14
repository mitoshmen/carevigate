# SPDX-License-Identifier: MIT
"""CPU ONNX adapter for the owner-only research preview; never public diagnosis."""
import hashlib,json,threading
from pathlib import Path
import numpy as np
from PIL import Image
from .yolox_postprocess import decode as decode_yolox

ROOT=Path(__file__).resolve().parent.parent/'dental_grid_research'
_session=None
_manifest=None
_lock=threading.Lock()


def metadata():
    try:
        manifest=json.loads((ROOT/'research.json').read_text())
        if manifest.get('architecture') not in ['dental-grid-v0','yolox-nano-caries-v1'] or manifest.get('classes')!=['suspected_caries']:
            return None
        if manifest.get('public_deployment_approved') is not False or manifest.get('owner_research_preview_only') is not True:
            return None
        if not isinstance(manifest.get('input_size'),int) or manifest['input_size'] not in range(64,641,16):return None
        minimum=.001 if manifest.get('architecture')=='yolox-nano-caries-v1' else .05
        if not minimum<=manifest.get('confidence',0)<=1:return None
        if manifest.get('clinical_validation') is not False or manifest.get('max_detections')!=30:return None
        if not isinstance(manifest.get('nms_iou'),(int,float)) or not 0<=manifest['nms_iou']<=1:return None
        if hashlib.sha256((ROOT/'research.onnx').read_bytes()).hexdigest()!=manifest.get('sha256'):return None
        return manifest
    except (OSError,ValueError,TypeError):return None


def available():return metadata() is not None


def overlap(a,b):
    intersection=max(0,min(a[2],b[2])-max(a[0],b[0]))*max(0,min(a[3],b[3])-max(a[1],b[1]))
    area=lambda r:max(0,r[2]-r[0])*max(0,r[3]-r[1])
    return intersection/max(area(a)+area(b)-intersection,1e-9)


def decode_numpy(raw,confidence,nms=.45):
    if raw.ndim!=5 or raw.shape[0]!=1 or raw.shape[3:]!=(2,6):raise ValueError('unexpected detector output')
    sample=raw[0];height,width=sample.shape[:2]
    sigmoid=lambda x:1/(1+np.exp(-np.clip(x,-60,60)))
    objectness=sigmoid(sample[...,4]);candidates=[]
    for y,x,slot in np.argwhere(objectness>=confidence):
        item=sample[y,x,slot]
        if not np.isfinite(item).all():continue
        ox,oy,bw,bh=sigmoid(item[:4]);cx,cy=(x+ox)/width,(y+oy)/height
        box=[max(0,float(cx-bw/2)),max(0,float(cy-bh/2)),min(1,float(cx+bw/2)),min(1,float(cy+bh/2))]
        if box[2]>box[0] and box[3]>box[1]:candidates.append((float(objectness[y,x,slot]),box))
    keep=[]
    for score,box in sorted(candidates,key=lambda x:-x[0]):
        if all(overlap(box,other[1])<=nms for other in keep):keep.append((score,box))
        if len(keep)>=30:break
    return keep


def predict(image):
    global _session,_manifest
    with _lock:
        if _session is None:
            import onnxruntime as ort
            ort.disable_telemetry_events();manifest=metadata()
            if manifest is None:raise ValueError('research_model_unavailable')
            options=ort.SessionOptions();options.intra_op_num_threads=1;options.inter_op_num_threads=1
            _session=ort.InferenceSession(str(ROOT/'research.onnx'),sess_options=options,providers=['CPUExecutionProvider'])
            _manifest=manifest
        size=_manifest['input_size']
        pixels=np.asarray(image.convert('RGB').resize((size,size),Image.Resampling.BILINEAR),dtype=np.float32)
        is_yolox=_manifest['architecture']=='yolox-nano-caries-v1'
        tensor=(pixels[:,:,::-1] if is_yolox else pixels/255).transpose(2,0,1)[None]
        raw=_session.run(None,{'image':np.ascontiguousarray(tensor)})[0]
        if is_yolox:
            rows=[(r['score'],r['box']) for r in decode_yolox(raw,size,_manifest['confidence'],_manifest['nms_iou'])]
        else:
            rows=decode_numpy(raw,_manifest['confidence'],_manifest['nms_iou'])
    width,height=image.size
    return [{'id':str(i+1),'label':'suspected_caries','conf':round(score,4),
             'x1':round(box[0]*width),'y1':round(box[1]*height),'x2':round(box[2]*width),'y2':round(box[3]*height)}
            for i,(score,box) in enumerate(rows)]

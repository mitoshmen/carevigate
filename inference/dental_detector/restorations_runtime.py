# SPDX-License-Identifier: MIT
"""Five actually trained restoration classes; owner research inference only."""
import hashlib,json,threading
from pathlib import Path
import numpy as np
from PIL import Image
from .yolox_postprocess import decode

ROOT=Path(__file__).resolve().parent.parent/'dental_restorations_research'
CLASSES=['crown','filling','impacted_wisdom_tooth','implant','root_canal_treatment']
_session=None
_manifest=None
_lock=threading.Lock()

def metadata():
    try:
        m=json.loads((ROOT/'research.json').read_text())
        if m.get('architecture')!='yolox-nano-restorations-v1' or m.get('classes')!=CLASSES:return None
        if m.get('owner_research_preview_only') is not True or m.get('public_deployment_approved') is not False or m.get('clinical_validation') is not False:return None
        if m.get('input_size')!=320 or m.get('max_detections')!=30:return None
        if not isinstance(m.get('confidence'),(int,float)) or not .001<=m['confidence']<=1:return None
        if not isinstance(m.get('nms_iou'),(int,float)) or not 0<=m['nms_iou']<=1:return None
        if hashlib.sha256((ROOT/'research.onnx').read_bytes()).hexdigest()!=m.get('sha256'):return None
        return m
    except (OSError,ValueError,TypeError):return None

def available():return metadata() is not None

def predict(image):
    global _session,_manifest
    with _lock:
        if _session is None:
            import onnxruntime as ort
            ort.disable_telemetry_events();m=metadata()
            if m is None:raise ValueError('restorations_model_unavailable')
            options=ort.SessionOptions();options.intra_op_num_threads=1;options.inter_op_num_threads=1
            _session=ort.InferenceSession(str(ROOT/'research.onnx'),sess_options=options,providers=['CPUExecutionProvider']);_manifest=m
        pixels=np.asarray(image.convert('RGB').resize((320,320),Image.Resampling.BILINEAR),dtype=np.float32)
        raw=_session.run(None,{'image':np.ascontiguousarray(pixels[:,:,::-1].transpose(2,0,1)[None])})[0]
        if raw.ndim!=3 or raw.shape[-1]!=5+len(CLASSES):raise ValueError('restoration output class mismatch')
        rows=decode(raw,320,_manifest['confidence'],_manifest['nms_iou'])
    w,h=image.size
    return [{'label':CLASSES[r['class']],'conf':round(r['score'],4),'x1':round(r['box'][0]*w),'y1':round(r['box'][1]*h),'x2':round(r['box'][2]*w),'y2':round(r['box'][3]*h)} for r in rows]

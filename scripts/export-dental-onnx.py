"""Offline export of the reviewed, existing best.pt artifact; never downloads weights."""
from pathlib import Path
import hashlib
import json
from ultralytics import YOLO

root = Path(__file__).resolve().parents[1] / 'inference'
source = root / 'best.pt'
expected = 'c160f0ff273932f3e4e94778415ece54291bc7049f87622fbc2522afc904390a'
if hashlib.sha256(source.read_bytes()).hexdigest() != expected:
    raise SystemExit('Source weights changed; review provenance before export.')
model = YOLO(str(source))
result = Path(model.export(format='onnx', imgsz=640, batch=1, dynamic=False, simplify=False, opset=17, device='cpu', half=False, nms=False))
manifest = {'model':'Dental YOLOv8n','format':'ONNX','input':[1,3,640,640], 'names':{str(k):v for k,v in model.names.items()},
            'source':'https://github.com/mitoshmen/dental-ai/tree/81a0a3961f84289549e696bc0134f7ab06798a5c',
            'source_sha256':expected,'sha256':hashlib.sha256(result.read_bytes()).hexdigest(),
            'confidence_threshold':0.35,'nms_iou':0.45,'clinical_validation':False}
(root / 'best-onnx.json').write_text(json.dumps(manifest,indent=2)+'\n')
print(json.dumps({'exported':result.name,'bytes':result.stat().st_size,'names':manifest['names'],'sha256':manifest['sha256']}))

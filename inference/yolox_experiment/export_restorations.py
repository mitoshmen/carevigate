# SPDX-License-Identifier: MIT
"""Freeze the validation-selected five-class model, then test and export ONNX."""
import argparse,hashlib,json
from pathlib import Path
import numpy as np
import torch
import onnxruntime as ort
from ..dental_detector.data import DentalDataset
from .model import create
from .train_restorations import CLASSES,evaluate

def main():
    p=argparse.ArgumentParser(description=__doc__)
    for key in ['data','run','warm-training','output']:p.add_argument('--'+key,type=Path,required=True)
    a=p.parse_args();torch.set_num_threads(2)
    if a.output.exists():p.error('output must be new')
    ck=torch.load(a.run/'research.pt',map_location='cpu',weights_only=True);training=json.loads((a.run/'training.json').read_text())
    if ck['architecture']!='yolox-nano-restorations-v1' or ck['classes']!=CLASSES or ck['dataset_manifest_sha256']!=hashlib.sha256(a.data.read_bytes()).hexdigest():raise ValueError('model/data mismatch')
    ds=DentalDataset(a.data,'test',320,check_capacity=False);model=create(len(CLASSES));model.load_state_dict(ck['state_dict']);model.eval()
    test=evaluate(model,ds,ck['selection']['confidence']);test.update(split='test',selection='epoch and threshold fixed on validation before test',clinical_validation=False)
    (a.run/'test.json').write_text(json.dumps(test,indent=2));print(json.dumps({'test':test}),flush=True)
    if test['classes']['implant']['tp']==0:raise ValueError('no correct implant detections; do not publish as an implant detector')
    a.output.mkdir(parents=True);file=a.output/'research.onnx';sample=torch.rand(1,3,320,320)*255
    torch.onnx.export(model,sample,str(file),input_names=['image'],output_names=['detections'],opset_version=17,dynamo=False)
    ort.disable_telemetry_events();options=ort.SessionOptions();options.intra_op_num_threads=1;options.inter_op_num_threads=1
    session=ort.InferenceSession(str(file),sess_options=options,providers=['CPUExecutionProvider']);worst=0
    with torch.inference_mode():
        for image in [sample]+[ds[i][0][[2,1,0]][None]*255 for i in range(min(12,len(ds)))]:
            ref=model(image).numpy();actual=session.run(None,{'image':image.numpy()})[0]
            if not np.allclose(ref,actual,rtol=1e-3,atol=1e-3):raise ValueError('ONNX numerical parity failed')
            worst=max(worst,float(np.max(np.abs(ref-actual))))
    prior=json.loads(a.warm_training.read_text())
    source={**training['source'],'warm_start_data':prior['source']}
    manifest={'model':'YOLOX Nano — implants and restorations research','architecture':ck['architecture'],'input_size':320,'input_preprocessing':'BGR 0..255 stretch','classes':CLASSES,'sha256':hashlib.sha256(file.read_bytes()).hexdigest(),'confidence':ck['selection']['confidence'],'nms_iou':.45,'max_detections':30,'dataset_manifest_sha256':ck['dataset_manifest_sha256'],'source':source,'code_license':'Apache-2.0','weights_license':'Apache-2.0','training_data_license':'CC-BY-4.0','source_code':'https://github.com/Megvii-BaseDetection/YOLOX/tree/6ddff4824372906469a7fae2dc3206c7aa4bbaee','training_epochs':len(training['history']),'best_epoch':ck['epoch'],'validation':ck['selection'],'held_out_test':test,'onnx_max_absolute_difference':worst,'clinical_validation':False,'public_deployment_approved':False,'owner_research_preview_only':True,'limitations':['Single-source image-level holdout; patient independence cannot be guaranteed.','Archive actually supplies five classes; caries uses the separate existing model.','No diagnosis or clinical readiness; false positives and missed objects remain possible.']}
    manifest['warm_start_checkpoint_sha256']=training['warm_start_sha256']
    (a.output/'research.json').write_text(json.dumps(manifest,indent=2));print(json.dumps({'exported':True,'sha256':manifest['sha256'],'public_enabled':False}))

if __name__=='__main__':main()

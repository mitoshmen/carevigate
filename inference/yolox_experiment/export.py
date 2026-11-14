# SPDX-License-Identifier: MIT
"""ONNX export with held-out numerical parity; owner research preview only."""
import argparse,hashlib,json
from pathlib import Path
import numpy as np
import torch
import onnxruntime as ort
from ..dental_detector.data import DentalDataset
from .model import create


def main():
    p=argparse.ArgumentParser(description=__doc__)
    for name in ['data','weights','training','calibration','test-report','output']:p.add_argument('--'+name,type=Path,required=True)
    args=p.parse_args();torch.set_num_threads(2)
    if args.output.exists():p.error('output must be new')
    ck=torch.load(args.weights,map_location='cpu',weights_only=True)
    if ck.get('architecture')!='yolox-nano-caries-v1' or ck['dataset_manifest_sha256']!=hashlib.sha256(args.data.read_bytes()).hexdigest():raise ValueError('checkpoint mismatch')
    training=json.loads(args.training.read_text());calibration=json.loads(args.calibration.read_text());test=json.loads(args.test_report.read_text())
    if training['dataset_manifest_sha256']!=ck['dataset_manifest_sha256']:raise ValueError('training mismatch')
    threshold=calibration['selected_confidence']
    if calibration['split']!='validation' or test['split']!='test' or test['confidence']!=threshold:raise ValueError('evaluation protocol mismatch')
    dataset=DentalDataset(args.data,'test',ck['size'],check_capacity=False)
    model=create();model.load_state_dict(ck['state_dict']);model.eval();sample=torch.rand(1,3,ck['size'],ck['size'])*255
    args.output.mkdir(parents=True);file=args.output/'research.onnx'
    torch.onnx.export(model,sample,str(file),input_names=['image'],output_names=['detections'],opset_version=17,dynamo=False)
    options=ort.SessionOptions();options.intra_op_num_threads=1;options.inter_op_num_threads=1
    session=ort.InferenceSession(str(file),sess_options=options,providers=['CPUExecutionProvider']);worst=0
    with torch.inference_mode():
        inputs=[sample]+[dataset[i][0][[2,1,0]][None]*255 for i in range(min(12,len(dataset)))]
        for image in inputs:
            expected=model(image).numpy();actual=session.run(None,{'image':image.numpy()})[0]
            if not np.allclose(expected,actual,rtol=1e-3,atol=1e-3):raise ValueError('export parity failed')
            worst=max(worst,float(np.max(np.abs(expected-actual))))
    manifest={'model':'YOLOX Nano — caries research','architecture':'yolox-nano-caries-v1','input_size':ck['size'],'input_preprocessing':'BGR 0..255 stretch','classes':ck['classes'],'sha256':hashlib.sha256(file.read_bytes()).hexdigest(),'confidence':threshold,'nms_iou':.45,'max_detections':30,'source':training['source'],'source_code':training['source_code'],'code_license':'Apache-2.0','weights_license':'Apache-2.0','base_pretrained_sha256':training['pretrained_sha256'],'training_epochs':len(training['history']),'best_epoch':ck['epoch'],'validation':calibration,'held_out_test':test,'onnx_max_absolute_difference':worst,'held_out_export_parity_images':min(12,len(dataset)),'clinical_validation':False,'public_deployment_approved':False,'owner_research_preview_only':True,'limitations':['Caries-only research model; implants are not supported.','Fixed regression images were already used for earlier experiments; not a new external test.','Patient grouping inferred from source metadata; independence not guaranteed.','Score is not a disease probability; false positives and missed lesions are expected.']}
    manifest['dataset_manifest_sha256']=ck['dataset_manifest_sha256']
    if 'baseline' in training:
        manifest.update(model='YOLOX Nano — expanded caries research',prior_dental_training_epochs=training['prior_dental_training_epochs'],training_data_license='CC-BY-4.0',checkpoint_selection=training['selection'],data_expansion='DentalOPG-1550 v3 plus PanoraDent v1')
        manifest['limitations'][1]='Mixed test: DentalOPG images were used in prior experiments; PanoraDent test was held out from this training. Neither establishes patient-independent clinical validation.'
        manifest['limitations'][2]='Patient identity unavailable in PanoraDent; near-duplicate exclusions cannot guarantee patient independence.'
        if 'comparison' in training:manifest['source_comparison']=training['comparison']
    (args.output/'research.json').write_text(json.dumps(manifest,indent=2));print(json.dumps({'exported':True,'bytes':file.stat().st_size,'parity_max_error':worst,'public_enabled':False}))


if __name__=='__main__':main()

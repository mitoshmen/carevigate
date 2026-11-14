# SPDX-License-Identifier: MIT
"""Export a local research checkpoint, checking ONNX parity. No public enablement."""
import argparse,hashlib,json
from pathlib import Path
import numpy as np
import torch
import onnxruntime as ort
from .model import DentalGrid
from .data import DentalDataset


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--weights',type=Path,required=True);p.add_argument('--training',type=Path,required=True)
    p.add_argument('--calibration',type=Path,required=True);p.add_argument('--test-report',type=Path,required=True)
    p.add_argument('--output',type=Path,required=True)
    p.add_argument('--data',type=Path,required=True,help='Same manifest, for held-out export parity')
    args=p.parse_args()
    if args.output.exists():p.error('output must be new')
    torch.set_num_threads(2);torch.manual_seed(19)
    ck=torch.load(args.weights,map_location='cpu',weights_only=True)
    if ck.get('architecture')!='dental-grid-v0':raise ValueError('wrong architecture')
    training=json.loads(args.training.read_text());calibration=json.loads(args.calibration.read_text());test=json.loads(args.test_report.read_text())
    if training['dataset_manifest_sha256']!=ck['dataset_manifest_sha256']:raise ValueError('wrong training report')
    if test.get('split')!='test' or calibration.get('split')!='validation':raise ValueError('wrong evaluation split')
    confidence=calibration['selected_confidence']
    if test['confidence']!=confidence:raise ValueError('test did not use validation-selected threshold')
    if hashlib.sha256(args.data.read_bytes()).hexdigest()!=ck['dataset_manifest_sha256']:raise ValueError('manifest mismatch')
    dataset=DentalDataset(args.data,'test',ck['size'],check_capacity=False)
    model=DentalGrid(len(ck['classes']));model.load_state_dict(ck['state_dict']);model.eval()
    sample=torch.rand(1,3,ck['size'],ck['size'])
    args.output.mkdir(parents=True);file=args.output/'research.onnx'
    torch.onnx.export(model,sample,str(file),input_names=['image'],output_names=['grid'],opset_version=17,dynamo=False)
    options=ort.SessionOptions();options.intra_op_num_threads=1;options.inter_op_num_threads=1
    session=ort.InferenceSession(str(file),sess_options=options,providers=['CPUExecutionProvider'])
    worst=0
    with torch.inference_mode():
        parity_inputs=[torch.rand_like(sample) for _ in range(3)]+[dataset[i][0][None] for i in range(min(12,len(dataset)))]
        for x in parity_inputs:
            expected=model(x).numpy();actual=session.run(None,{'image':x.numpy()})[0]
            if not np.allclose(expected,actual,rtol=1e-4,atol=1e-4):raise ValueError('ONNX parity failed')
            worst=max(worst,float(np.max(np.abs(expected-actual))))
    manifest={'model':training.get('model_name','Dental X Grid — caries research v1'),'architecture':'dental-grid-v0',
              'initialization':'random','uses_ultralytics':False,'classes':ck['classes'],'input_size':ck['size'],
              'sha256':hashlib.sha256(file.read_bytes()).hexdigest(),'confidence':confidence,'nms_iou':.45,'max_detections':30,
              'source':training['rights'],'validation':calibration,'held_out_test':test,
              'training_epochs':training.get('training_epochs_total',len(training['history'])),'best_epoch':ck['epoch'],
              'continued_from':training.get('origin'),'hard_negative_ratio':training.get('hard_negative_ratio',0),
              'weights_license':'CC-BY-4.0','held_out_export_parity_images':min(12,len(dataset)),
              'onnx_max_absolute_difference':worst,'clinical_validation':False,
              'public_deployment_approved':False,'owner_research_preview_only':True,
              'limitations':['Single-source retrospective dataset; not externally or clinically validated.',
                             'Only suspected caries is annotated in this model; implants are not detected.',
                             'Patient grouping inferred from source metadata; independence is not guaranteed.',
                             'False positives and missed lesions are expected. Score is not a disease probability.']}
    (args.output/'research.json').write_text(json.dumps(manifest,indent=2))
    print(json.dumps({'exported':True,'bytes':file.stat().st_size,'parity_max_error':worst,'public_enabled':False}))


if __name__=='__main__':main()

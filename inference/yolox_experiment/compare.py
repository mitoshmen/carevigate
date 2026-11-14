# SPDX-License-Identifier: MIT
"""Compare frozen candidate and incumbent on a mixed, never-trained test split."""
import argparse,hashlib,json
from pathlib import Path
import torch
from ..dental_detector.data import DentalDataset
from ..dental_detector.evaluate import match_counts
from ..dental_detector.yolox_postprocess import decode
from .model import create

def main():
    p=argparse.ArgumentParser(description=__doc__)
    for key in ['data','incumbent','candidate','output']:p.add_argument('--'+key,type=Path,required=True)
    a=p.parse_args();torch.set_num_threads(2)
    ds=DentalDataset(a.data,'test',320,check_capacity=False);reports={}
    for name,path in [('incumbent',a.incumbent),('candidate',a.candidate)]:
        ck=torch.load(path,map_location='cpu',weights_only=True)
        if ck['architecture']!='yolox-nano-caries-v1' or ck['classes']!=ds.meta['classes'] or ck['size']!=320:raise ValueError('model mismatch')
        if name=='candidate' and ck['dataset_manifest_sha256']!=hashlib.sha256(a.data.read_bytes()).hexdigest():raise ValueError('candidate data mismatch')
        confidence=.2 if name=='incumbent' else ck['selection']['confidence']
        model=create();model.load_state_dict(ck['state_dict']);model.eval();counts={}
        with torch.inference_mode():
            for i,(image,boxes) in enumerate(ds):
                source=ds.rows[i]['source'];c=counts.setdefault(source,{'images':0,'tp':0,'fp':0,'fn':0});c['images']+=1
                raw=model(image[[2,1,0]][None]*255).numpy()
                values=match_counts(decode(raw,320,confidence),boxes,1)[0]
                for k in values:c[k]+=values[k]
        for c in counts.values():
            tp,fp,fn=c['tp'],c['fp'],c['fn'];c.update(precision=tp/(tp+fp) if tp+fp else 0,recall=tp/(tp+fn) if tp+fn else 0,f1=2*tp/(2*tp+fp+fn) if 2*tp+fp+fn else 0,false_positives_per_image=fp/c['images'])
        reports[name]={'sha256':hashlib.file_digest(path.open('rb'),'sha256').hexdigest(),'confidence_fixed_before_test':confidence,'sources':counts}
        print(json.dumps({name:reports[name]}),flush=True)
    old,new=reports['incumbent']['sources'],reports['candidate']['sources']
    improved=all(new[s]['f1']>=old[s]['f1'] for s in old) and any(new[s]['f1']>old[s]['f1'] for s in old)
    report={'models':reports,'iou':.5,'research_preview_replacement_eligible':improved,'research_replacement_rule':'F1 must not decrease on either source and must increase on at least one; thresholds fixed before test; this is not clinical approval','clinical_validation':False,'patient_independence_guaranteed':False,'DentalOPG_test_previously_used':True,'PanoraDent_test_not_used_for_training_or_checkpoint_selection':True,'public_release_approved':False}
    a.output.write_text(json.dumps(report,indent=2))

if __name__=='__main__':main()

# SPDX-License-Identifier: MIT
"""Technical evidence review; never a legal opinion or clinical certification."""
import argparse,hashlib,json,math
from pathlib import Path

def review(folder):
    folder=Path(folder);m=json.loads((folder/'research.json').read_text());blockers=[]
    digest=hashlib.sha256((folder/'research.onnx').read_bytes()).hexdigest()
    if digest!=m.get('sha256'):blockers.append('model_digest_mismatch')
    rights=m.get('source',{});sources=rights.get('sources',[rights]);rights_ok=bool(sources) and all(s.get('commercial_training_permission',rights.get('commercial_training_permission')) is True and s.get('license',rights.get('license')) in ['CC-BY-4.0','CC0-1.0'] and bool(s.get('evidence') or rights.get('evidence')) for s in sources)
    if not rights_ok:blockers.append('training_rights_need_documented_review')
    evaluation=m.get('serving_held_out_test') or m.get('held_out_test') or {};raw=evaluation.get('classes',{});classes={}
    for name in m.get('classes',[]):
        c=raw.get(name);valid=isinstance(c,dict) and all(isinstance(c.get(k),int) and not isinstance(c[k],bool) and c[k]>=0 for k in ['tp','fp','fn'])
        if not valid:blockers.append('missing_class_counts:'+name);continue
        tp,fp,fn=(c[k] for k in ['tp','fp','fn']);precision=tp/(tp+fp) if tp+fp else 0;recall=tp/(tp+fn) if tp+fn else 0
        classes[name]={'tp':tp,'fp':fp,'fn':fn,'precision':precision,'recall':recall,'f1':2*tp/(2*tp+fp+fn) if 2*tp+fp+fn else 0}
        if tp+fn==0:blockers.append('no_positive_test_examples:'+name)
        for k,v in [('precision',precision),('recall',recall)]:
            if not isinstance(c.get(k),(float,int)) or not math.isfinite(c[k]) or abs(c[k]-v)>1e-5:blockers.append('inconsistent_metric:'+name+':'+k)
    # Technical benchmark quality alone cannot authorize medical use. The current
    # project has no reviewed patient-independent clinical release evidence.
    if m.get('clinical_validation') is not True:blockers.append('no_clinical_validation')
    if m.get('public_deployment_approved') is not True:blockers.append('no_medical_release_approval')
    evidence=m.get('clinical_release_evidence',{})
    if evidence.get('patient_independence_verified') is not True:blockers.append('patient_independence_not_verified')
    if not evidence.get('external_study_reference'):blockers.append('no_external_clinical_study')
    if not evidence.get('reviewed_intended_use'):blockers.append('intended_use_not_clinically_reviewed')
    return {'model':m.get('model'),'architecture':m.get('architecture'),'model_sha256':digest,'dataset_manifest_sha256':m.get('dataset_manifest_sha256'),'classes':classes,'benchmark_images':evaluation.get('images'),'benchmark_iou':evaluation.get('iou',.5),'technical_evidence_complete':not blockers,'medical_release_ready':False,'requires_professional_release_decision':True,'blockers':blockers,'clinical_validation':m.get('clinical_validation') is True,'legal_guarantee':False,'note':'Benchmark detection metrics are not disease probabilities or an external clinical validation. This review does not prevent claims or lawsuits.'}

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--model',type=Path,required=True);p.add_argument('--output',type=Path,required=True);a=p.parse_args();r=review(a.model);a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(r,indent=2,ensure_ascii=False));print(json.dumps({'medical_release_ready':r['medical_release_ready'],'blockers':r['blockers'],'model_sha256':r['model_sha256']}))
if __name__=='__main__':main()

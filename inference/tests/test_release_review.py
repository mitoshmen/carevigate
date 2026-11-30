import hashlib,json,tempfile,unittest
from pathlib import Path
from inference.dental_detector.release_review import review
class ReleaseReviewTest(unittest.TestCase):
 def test_good_detection_metrics_alone_do_not_allow_medical_release(self):
  with tempfile.TemporaryDirectory() as folder:
   p=Path(folder);(p/'research.onnx').write_bytes(b'fixture')
   meta={'model':'fixture','architecture':'fixture','classes':['implant'],'sha256':hashlib.sha256(b'fixture').hexdigest(),'source':{'commercial_training_permission':True,'license':'CC-BY-4.0','evidence':'primary record'},'held_out_test':{'images':2,'classes':{'implant':{'tp':100,'fp':0,'fn':0,'precision':1.,'recall':1.}}},'clinical_validation':False,'public_deployment_approved':False}
   (p/'research.json').write_text(json.dumps(meta));r=review(p);self.assertFalse(r['medical_release_ready']);self.assertIn('no_clinical_validation',r['blockers']);self.assertFalse(r['legal_guarantee'])
   meta.update(clinical_validation=True,public_deployment_approved=True,clinical_release_evidence={'patient_independence_verified':True,'external_study_reference':'fixture','reviewed_intended_use':'fixture'});(p/'research.json').write_text(json.dumps(meta));self.assertFalse(review(p)['medical_release_ready']);self.assertTrue(review(p)['requires_professional_release_decision'])
 def test_corrupt_weights_or_inconsistent_metrics_are_blocked(self):
  with tempfile.TemporaryDirectory() as folder:
   p=Path(folder);(p/'research.onnx').write_bytes(b'fixture');(p/'research.json').write_text(json.dumps({'classes':['suspected_caries'],'sha256':'wrong','held_out_test':{'classes':{'suspected_caries':{'tp':1,'fp':1,'fn':1,'precision':1.,'recall':1.}}}}));r=review(p);self.assertIn('model_digest_mismatch',r['blockers']);self.assertIn('inconsistent_metric:suspected_caries:recall',r['blockers'])
if __name__=='__main__':unittest.main()

import json,hashlib,sys,tempfile,unittest
from pathlib import Path
from unittest.mock import patch
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from dental_detector import runtime

class GridRuntimeTest(unittest.TestCase):
    def test_numpy_decode_matches_expected_geometry_and_suppresses_duplicates(self):
        raw=np.full((1,1,1,2,6),-20.,dtype=np.float32);raw[...,0:4]=0;raw[...,4]=20
        result=runtime.decode_numpy(raw,.35)
        self.assertEqual(len(result),1)
        self.assertEqual(result[0][1],[.25,.25,.75,.75])
        raw[:]=np.nan;self.assertEqual(runtime.decode_numpy(raw,.35),[])
        with self.assertRaises(ValueError):runtime.decode_numpy(np.zeros((1,2,3)),.35)
    def test_manifest_rejects_corrupt_or_public_enabled_model(self):
        with tempfile.TemporaryDirectory() as folder,patch.object(runtime,'ROOT',Path(folder)):
            root=Path(folder);(root/'research.onnx').write_bytes(b'fixture')
            m={'architecture':'dental-grid-v0','classes':['suspected_caries'],'public_deployment_approved':False,'owner_research_preview_only':True,'input_size':256,'confidence':.35,'clinical_validation':False,'max_detections':30,'nms_iou':.45,'sha256':hashlib.sha256(b'fixture').hexdigest()}
            (root/'research.json').write_text(json.dumps(m));self.assertTrue(runtime.available())
            m['public_deployment_approved']=True;(root/'research.json').write_text(json.dumps(m));self.assertFalse(runtime.available())
            m['public_deployment_approved']=False;m['sha256']='bad';(root/'research.json').write_text(json.dumps(m));self.assertFalse(runtime.available())

if __name__=='__main__':unittest.main()

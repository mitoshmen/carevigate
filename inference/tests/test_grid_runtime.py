import json,hashlib,sys,tempfile,unittest
from pathlib import Path
from unittest.mock import patch
import numpy as np
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from dental_detector import runtime
from dental_detector.yolox_postprocess import decode as decode_yolox

class GridRuntimeTest(unittest.TestCase):
    def test_numpy_decode_matches_expected_geometry_and_suppresses_duplicates(self):
        raw=np.full((1,1,1,2,6),-20.,dtype=np.float32);raw[...,0:4]=0;raw[...,4]=20
        result=runtime.decode_numpy(raw,.35)
        self.assertEqual(len(result),1)
        self.assertEqual(result[0][1],[.25,.25,.75,.75])
        raw[:]=np.nan;self.assertEqual(runtime.decode_numpy(raw,.35),[])
        with self.assertRaises(ValueError):runtime.decode_numpy(np.zeros((1,2,3)),.35)
    def test_yolox_scores_multiply_objectness_and_class_without_torch(self):
        raw=np.array([[[160,160,80,80,.9,.8],[160,160,80,80,.95,.8],[20,20,10,10,.1,.1]]],dtype=np.float32)
        result=decode_yolox(raw,320,.5)
        self.assertEqual(len(result),1)
        self.assertAlmostEqual(result[0]['score'],.76,places=5)
        self.assertEqual(result[0]['box'],[.375,.375,.625,.625])
        self.assertEqual(decode_yolox(np.full((1,2,6),np.nan),320,.1),[])

    def test_yolox_runtime_uses_bgr_255_and_grid_keeps_rgb_normalization(self):
        captured=[]
        class Session:
            def run(self,outputs,feed):
                captured.append(feed['image']);return [np.zeros((1,1,6),dtype=np.float32)]
        meta={'architecture':'yolox-nano-caries-v1','input_size':64,'confidence':.1,'nms_iou':.45}
        with patch.object(runtime,'_session',Session()),patch.object(runtime,'_manifest',meta):
            self.assertEqual(runtime.predict(Image.new('RGB',(100,80),(10,20,30))),[])
        self.assertEqual(captured[0][0,:,0,0].tolist(),[30,20,10])
        self.assertTrue(captured[0].flags['C_CONTIGUOUS'])
        class GridSession:
            def run(self,outputs,feed):
                captured.append(feed['image']);return [np.full((1,1,1,2,6),-20,dtype=np.float32)]
        meta={**meta,'architecture':'dental-grid-v0'}
        with patch.object(runtime,'_session',GridSession()),patch.object(runtime,'_manifest',meta):runtime.predict(Image.new('RGB',(100,80),(10,20,30)))
        self.assertTrue(np.allclose(captured[1][0,:,0,0],[10/255,20/255,30/255]))

    def test_manifest_rejects_corrupt_or_public_enabled_model(self):
        with tempfile.TemporaryDirectory() as folder,patch.object(runtime,'ROOT',Path(folder)):
            root=Path(folder);(root/'research.onnx').write_bytes(b'fixture')
            m={'architecture':'dental-grid-v0','classes':['suspected_caries'],'public_deployment_approved':False,'owner_research_preview_only':True,'input_size':256,'confidence':.35,'clinical_validation':False,'max_detections':30,'nms_iou':.45,'sha256':hashlib.sha256(b'fixture').hexdigest()}
            (root/'research.json').write_text(json.dumps(m));self.assertTrue(runtime.available())
            m['public_deployment_approved']=True;(root/'research.json').write_text(json.dumps(m));self.assertFalse(runtime.available())
            m['public_deployment_approved']=False;m['sha256']='bad';(root/'research.json').write_text(json.dumps(m));self.assertFalse(runtime.available())

if __name__=='__main__':unittest.main()

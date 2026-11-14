import hashlib,json,sys,tempfile,unittest
from pathlib import Path
from unittest.mock import patch
import numpy as np
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from dental_detector import restorations_runtime as runtime
from dental_detector.yolox_postprocess import decode

class RestorationRuntimeTest(unittest.TestCase):
    def test_nms_suppresses_same_class_but_retains_overlapping_different_classes(self):
        raw=np.zeros((1,3,10),dtype=np.float32);raw[0,:,:4]=[160,160,80,80];raw[0,:,4]=.9
        raw[0,0,5]=.9;raw[0,1,5]=.8;raw[0,2,8]=.85
        rows=decode(raw,320,.5);self.assertEqual([r['class'] for r in rows],[0,3]);self.assertEqual(len(rows),2)
        self.assertEqual(decode(np.full((1,2,10),np.nan),320,.1),[])

    def test_declared_classes_and_output_shape_must_match_and_bgr_is_preserved(self):
        feeds=[]
        class Session:
            def run(self,_,feed):
                feeds.append(feed['image']);raw=np.zeros((1,1,10),dtype=np.float32);raw[0,0,:5]=[160,160,64,64,.9];raw[0,0,8]=.9;return [raw]
        with patch.object(runtime,'_session',Session()),patch.object(runtime,'_manifest',{'confidence':.3,'nms_iou':.45}):
            rows=runtime.predict(Image.new('RGB',(640,640),(10,20,30)))
        self.assertEqual(rows[0]['label'],'implant');self.assertEqual((rows[0]['x1'],rows[0]['x2']),(256,384));self.assertEqual(feeds[0][0,:,0,0].tolist(),[30,20,10])
        class Wrong:
            def run(self,*args):return [np.zeros((1,1,6),dtype=np.float32)]
        with patch.object(runtime,'_session',Wrong()),patch.object(runtime,'_manifest',{'confidence':.3,'nms_iou':.45}):
            with self.assertRaises(ValueError):runtime.predict(Image.new('RGB',(320,320)))

    def test_rejects_public_enabled_untrained_or_corrupt_metadata(self):
        with tempfile.TemporaryDirectory() as folder,patch.object(runtime,'ROOT',Path(folder)):
            root=Path(folder);(root/'research.onnx').write_bytes(b'fixture')
            m={'architecture':'yolox-nano-restorations-v1','classes':runtime.CLASSES,'public_deployment_approved':False,'owner_research_preview_only':True,'clinical_validation':False,'input_size':320,'max_detections':30,'confidence':.3,'nms_iou':.45,'sha256':hashlib.sha256(b'fixture').hexdigest()}
            (root/'research.json').write_text(json.dumps(m));self.assertTrue(runtime.available())
            beta={**m,'owner_research_preview_only':False,'deployment_mode':'authenticated_experimental'}
            (root/'research.json').write_text(json.dumps(beta));self.assertTrue(runtime.available())
            (root/'research.json').write_text(json.dumps({**beta,'clinical_validation':True}));self.assertFalse(runtime.available())
            for field,value in [('classes',['implant']),('public_deployment_approved',True),('clinical_validation',True),('sha256','incorrect')]:
                (root/'research.json').write_text(json.dumps({**m,field:value}));self.assertFalse(runtime.available())

if __name__=='__main__':unittest.main()

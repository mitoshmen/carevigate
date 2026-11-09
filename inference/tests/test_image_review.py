import base64
import io
import os
import sys
import unittest
from pathlib import Path
from unittest.mock import patch
from PIL import Image
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app
import onnx_detector


def encoded(image):
    stream=io.BytesIO();image.save(stream,format='PNG');return base64.b64encode(stream.getvalue()).decode()

class ImageReviewTests(unittest.TestCase):
    def setUp(self):
        self.client=app.app.test_client()
        self.body={'consent':True,'imageBase64':encoded(Image.new('RGB',(320,240),'white'))}
    def test_requires_consent_and_real_supported_image(self):
        for body in [{},dict(self.body,consent=False),dict(self.body,imageBase64='not-an-image'),dict(self.body,imageBase64=base64.b64encode(b'<svg></svg>').decode())]:
            self.assertEqual(self.client.post('/review/prepare-photo',json=body).status_code,400)
    def test_reencodes_to_jpeg_without_exif(self):
        image=Image.new('RGB',(1800,1200),'white');exif=Image.Exif();exif[270]='test metadata that must not be transferred';stream=io.BytesIO();image.save(stream,format='JPEG',exif=exif)
        result=self.client.post('/review/prepare-photo',json={'consent':True,'imageBase64':base64.b64encode(stream.getvalue()).decode()})
        self.assertEqual(result.status_code,200);data=result.get_json();self.assertLessEqual(data['width'],1536)
        with Image.open(io.BytesIO(base64.b64decode(data['imageBase64']))) as clean:
            self.assertEqual(clean.format,'JPEG');self.assertEqual(len(clean.getexif()),0)
    def test_rejects_tiny_images_and_gifs(self):
        body=dict(self.body,imageBase64=encoded(Image.new('RGB',(32,32))))
        self.assertEqual(self.client.post('/review/prepare-photo',json=body).status_code,400)
        buf=io.BytesIO();Image.new('RGB',(100,100)).save(buf,format='GIF')
        self.assertEqual(self.client.post('/review/prepare-photo',json=dict(self.body,imageBase64=base64.b64encode(buf.getvalue()).decode())).status_code,400)
    def test_yolo_is_off_unless_explicit_research_flag_enabled(self):
        with patch.dict(os.environ,{'XRAY_RESEARCH_ENABLED':'','PAYMENTS_ENABLED':''}):
            self.assertEqual(self.client.post('/review/xray',json=dict(self.body,kind='panoramic')).status_code,403)
        with patch.dict(os.environ,{'XRAY_RESEARCH_ENABLED':'true','PAYMENTS_ENABLED':'true'}):
            self.assertEqual(self.client.post('/review/xray',json=dict(self.body,kind='panoramic')).status_code,403)
    def test_photo_cannot_enter_panorama_yolo(self):
        self.assertEqual(self.client.post('/review/xray',json=dict(self.body,kind='photo')).status_code,400)
    def test_actual_onnx_runs_without_torch_and_has_pinned_shape(self):
        result=onnx_detector.predict(Image.new('RGB',(1200,600),'white'))
        self.assertIsInstance(result,list);self.assertNotIn('torch',sys.modules)
        model,names=onnx_detector.session();self.assertEqual(model.get_inputs()[0].shape,[1,3,640,640]);self.assertEqual(len(names),4)
        for b in result:
            self.assertTrue(0<=b['x1']<b['x2']<=1200);self.assertTrue(0<=b['y1']<b['y2']<=600);self.assertGreaterEqual(b['conf'],.35)
    def test_nms_suppresses_same_class_overlap_but_keeps_distinct_labels(self):
        import numpy as np
        boxes=np.array([[0.,0.,10.,10.],[1.,1.,10.,10.],[0.,0.,10.,10.]])
        keep=onnx_detector.nms(boxes,np.array([.9,.8,.7]),np.array([0,0,1]))
        self.assertEqual(keep,[0,2])

if __name__=='__main__':unittest.main()

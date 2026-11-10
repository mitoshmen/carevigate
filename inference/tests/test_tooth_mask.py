import base64,io,json,os,sys,tempfile,unittest
from pathlib import Path
from unittest.mock import patch
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import app
import tooth_mask_runtime as runtime

class ToothMaskTests(unittest.TestCase):
 def setUp(self):self.client=app.app.test_client()
 def image(self):
  out=io.BytesIO();Image.linear_gradient('L').resize((640,320)).save(out,format='PNG');return base64.b64encode(out.getvalue()).decode()
 def test_publication_metadata_has_no_noncommercial_weight_source(self):
  manifest=json.loads((runtime.ROOT/'tooth-mask.json').read_text());self.assertEqual(manifest['license'],'GPL-3.0-only');self.assertEqual(manifest['image_license'],'CC-BY-4.0');self.assertIn('random',manifest['initialization']);self.assertFalse(manifest['clinical_validation']);self.assertEqual(manifest['input'],[1,1,256,512]);self.assertGreater(manifest['held_out_test']['dice'],.75)
 def test_photo_and_missing_consent_rejected(self):
  for body in [{'kind':'photo','consent':True,'imageBase64':self.image()},{'kind':'panoramic','consent':False,'imageBase64':self.image()}]:self.assertEqual(self.client.post('/review/teeth',json=body).status_code,400)
 def test_operator_can_disable_local_model(self):
  with patch.dict(os.environ,{'TOOTH_MASK_ENABLED':'false'}):self.assertEqual(self.client.post('/review/teeth',json={'kind':'panoramic','consent':True,'imageBase64':self.image()}).status_code,503)
 def test_actual_onnx_returns_only_mask_without_google_call_or_torch(self):
  with patch.dict(os.environ,{'TOOTH_MASK_ENABLED':'true'}),patch('app.urllib.request.urlopen')as cloud:
   response=self.client.post('/review/teeth',json={'kind':'panoramic','consent':True,'imageBase64':self.image()});self.assertEqual(response.status_code,200,response.json);data=response.json;self.assertEqual(data['engine'],'tooth_mask');self.assertNotIn('imageBase64',data);self.assertNotIn('detections',data);cloud.assert_not_called()
  with Image.open(io.BytesIO(base64.b64decode(data['maskBase64'])))as mask:self.assertEqual(mask.format,'PNG');self.assertEqual(mask.mode,'RGBA');self.assertEqual(mask.size,(512,256))
  self.assertNotIn('torch',sys.modules);self.assertTrue(runtime.loaded())
 def test_flat_input_is_not_presented_as_healthy_or_reliable_mask(self):
  result=runtime.predict(Image.new('RGB',(640,320),'white'));self.assertFalse(result['maskAvailable']);self.assertIn('не диагноз',result['limitations'])
 def test_corrupt_artifact_rejected_before_model_load(self):
  with tempfile.TemporaryDirectory()as d:
   folder=Path(d);(folder/'tooth-mask.onnx').write_bytes(b'corrupt');(folder/'tooth-mask.json').write_text(json.dumps({'license':'GPL-3.0-only','image_license':'CC-BY-4.0','sha256':'0'*64}))
   with patch.object(runtime,'ROOT',folder),patch.object(runtime,'_session',None),patch.object(runtime,'_manifest',None):
    with self.assertRaisesRegex(ValueError,'model_checksum_mismatch'):runtime.session()

if __name__=='__main__':unittest.main()

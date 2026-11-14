import base64,io,sys,unittest
from pathlib import Path
from unittest.mock import patch
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import app

class OwnerGridReviewTest(unittest.TestCase):
    def setUp(self):
        output=io.BytesIO();Image.new('RGB',(320,160),'gray').save(output,format='PNG')
        self.body={'kind':'panoramic','consent':True,'acknowledgeResearch':True,'imageBase64':base64.b64encode(output.getvalue()).decode()}
        self.client=app.app.test_client()
        secondary=patch.object(app.restorations_runtime,'available',return_value=False);secondary.start();self.addCleanup(secondary.stop)
    def test_requires_research_acknowledgment_image_kind_and_consent(self):
        for field,value in [('kind','photo'),('consent',False),('acknowledgeResearch',False),('imageBase64','invalid')]:
            body=dict(self.body);body[field]=value
            self.assertEqual(self.client.post('/review/grid',json=body).status_code,400)
    def test_unprepared_model_is_not_silently_replaced_with_other_model(self):
        with patch.object(app.dental_grid_runtime,'available',return_value=False):
            self.assertEqual(self.client.post('/review/grid',json=self.body).status_code,503)
    def test_research_result_has_explicit_nonclinical_flags_and_no_external_request(self):
        with patch.object(app.dental_grid_runtime,'available',return_value=True),patch.object(app.dental_grid_runtime,'predict',return_value=[]) as predict,patch('urllib.request.urlopen',side_effect=AssertionError('no cloud')):
            r=self.client.post('/review/grid',json=self.body)
            self.assertEqual(r.status_code,200);data=r.get_json()
            self.assertFalse(data['clinicalValidation']);self.assertFalse(data['publicDeploymentApproved']);self.assertEqual(data['detections'],[]);predict.assert_called_once()
            self.assertEqual(r.headers['Cache-Control'],'no-store')

    def test_keeps_caries_and_adds_only_actual_secondary_model_results(self):
        caries={'id':'1','label':'suspected_caries','conf':.5,'x1':10,'y1':10,'x2':30,'y2':30}
        implant={'label':'implant','conf':.8,'x1':80,'y1':20,'x2':100,'y2':70}
        with patch.object(app.dental_grid_runtime,'available',return_value=True),patch.object(app.dental_grid_runtime,'predict',return_value=[caries]),patch.object(app.restorations_runtime,'available',return_value=True),patch.object(app.restorations_runtime,'predict',return_value=[implant]):
            response=self.client.post('/review/grid',json=self.body)
            self.assertEqual(response.status_code,200);rows=response.get_json()['detections']
            self.assertEqual([r['label'] for r in rows],['suspected_caries','implant']);self.assertEqual([r['id'] for r in rows],['1','2'])
            self.assertEqual(len(response.get_json()['models']),2)

if __name__=='__main__':unittest.main()

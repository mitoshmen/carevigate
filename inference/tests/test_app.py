import io
import json
import os
import sys
import unittest
import tempfile
from pathlib import Path
from unittest.mock import patch
from PIL import Image
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app

class ApiTests(unittest.TestCase):
    def setUp(self):
        self.client = app.app.test_client()
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        config = patch.dict(os.environ, {'AI_REPORT_DB': self.temp.name + '/reports.sqlite3'})
        config.start(); self.addCleanup(config.stop)
    def test_invalid_uploads(self):
        self.assertEqual(self.client.post('/detect').status_code,400)
        self.assertEqual(self.client.post('/detect',data={'consent':'true','image_file':(io.BytesIO(b'bad'),'x.png')}).status_code,400)
    def test_no_key_is_explicit(self):
        with patch.dict(os.environ, {'GEMINI_API_KEY':''}), patch('app.urllib.request.urlopen') as upstream:
            response=self.client.post('/chat',json={'message':'hello','ai_consent':True,
                'api_key':'browser-key','client_key':'browser-key','GEMINI_API_KEY':'browser-key'})
            self.assertEqual(response.status_code,503)
            self.assertNotIn('reply',response.json)
            upstream.assert_not_called()
    def test_validation(self):
        for body in [[],{'message':[]},{'message':''},{'message':'x'*4001}]:
            self.assertEqual(self.client.post('/chat',json=body).status_code,400)
    def test_gemini_contract(self):
        payload={'candidates':[{'content':{'parts':[{'text':'Спросите врача.'}]}}]}
        with patch.dict(os.environ, {'GEMINI_API_KEY':'test-only'}), patch('app.urllib.request.urlopen') as upstream:
            upstream.return_value.__enter__.return_value=io.BytesIO(json.dumps(payload).encode())
            response=self.client.post('/chat',json={'message':'Что спросить?','context':'Caries','ai_consent':True})
            self.assertEqual(response.json['source'],'gemini')
            req=upstream.call_args.args[0]
            self.assertIn('Caries',json.loads(req.data)['contents'][-1]['parts'][0]['text'])
            self.assertNotIn('test-only',req.full_url)
            response_id = response.json['response_id']
            self.assertEqual(self.client.post('/report',json={'response_id':response_id,'reason':'unsafe'}).status_code,200)
            self.assertEqual(self.client.post('/report',json={'response_id':response_id,'reason':'unsafe'}).status_code,200)
            with app.report_db() as db:
                self.assertEqual(db.execute('SELECT COUNT(*) FROM ai_reports').fetchone()[0],1)
                self.assertEqual(db.execute('PRAGMA table_info(ai_reports)').fetchall()[1][1],'reason')
    def test_gemini_uses_owner_key_and_ignores_browser_keys(self):
        payload={'candidates':[{'content':{'parts':[{'text':'Technical test reply.'}]}}]}
        with patch.dict(os.environ, {'GEMINI_API_KEY':'test-server-owner-key'}), patch('app.urllib.request.urlopen') as upstream:
            upstream.return_value.__enter__.return_value=io.BytesIO(json.dumps(payload).encode())
            response=self.client.post('/chat',json={'message':'Technical check','ai_consent':True,
                'api_key':'browser-api-key','client_key':'browser-client-key','GEMINI_API_KEY':'browser-env-key'})
            self.assertEqual(response.status_code,200)
            req=upstream.call_args.args[0]
            self.assertEqual(req.get_header('X-goog-api-key'),'test-server-owner-key')
            self.assertTrue(req.full_url.startswith('https://generativelanguage.googleapis.com/v1beta/models/'))
            for key in ['test-server-owner-key','browser-api-key','browser-client-key','browser-env-key']:
                self.assertNotIn(key,req.full_url)
                self.assertNotIn(key,req.data.decode())
                self.assertNotIn(key,response.get_data(as_text=True))
    def test_gemini_language_query_sets_system_instruction(self):
        payload={'candidates':[{'content':{'parts':[{'text':'Technical test reply.'}]}}]}
        for language, instruction in [('ru','Отвечай на русском.'),('kk','Қазақша жауап бер.'),('en','Reply in English.')]:
            with self.subTest(language=language), patch.dict(os.environ, {'GEMINI_API_KEY':'test-only'}), patch('app.urllib.request.urlopen') as upstream:
                upstream.return_value.__enter__.return_value=io.BytesIO(json.dumps(payload).encode())
                response=self.client.post('/chat?lang='+language,json={'message':'Technical check','ai_consent':True})
                self.assertEqual(response.status_code,200)
                sent=json.loads(upstream.call_args.args[0].data)
                self.assertEqual(sent['system_instruction']['parts'][0]['text'],app.SYSTEM+'\n'+instruction)
    def test_explicit_consent(self):
        self.assertEqual(self.client.post('/chat',json={'message':'hello'}).status_code,400)
        self.assertEqual(self.client.post('/detect').status_code,400)
    def test_invalid_report(self):
        self.assertEqual(self.client.post('/report',json={'response_id':'bad','reason':'unsafe'}).status_code,400)
        self.assertEqual(self.client.post('/report',json={'response_id':'0'*36,'reason':'unsafe'}).status_code,404)
    def test_provider_failures_are_distinct_and_do_not_expose_keys(self):
        import urllib.error
        for upstream, expected, code in [(404,502,'model_unavailable'),(429,503,'provider_quota'),(403,502,'provider_auth'),(503,503,'provider_unavailable')]:
            with self.subTest(upstream=upstream), patch.dict(os.environ, {'GEMINI_API_KEY':'test-only'}), patch('app.urllib.request.urlopen',side_effect=urllib.error.HTTPError('https://api.invalid',upstream,'private test body',{},None)):
                response=self.client.post('/chat',json={'message':'hello','ai_consent':True})
                self.assertEqual(response.status_code,expected)
                self.assertEqual(response.json['code'],code)
                self.assertNotIn('private test body',response.get_data(as_text=True))
                self.assertNotIn('test-only',response.get_data(as_text=True))
        with patch.dict(os.environ, {'GEMINI_API_KEY':'test-only'}), patch('app.urllib.request.urlopen',side_effect=TimeoutError()):
            response=self.client.post('/chat',json={'message':'hello','ai_consent':True})
            self.assertEqual(response.status_code,504)
            self.assertEqual(response.json['code'],'provider_timeout')
    def test_real_inference(self):
        image=io.BytesIO();Image.new('RGB',(640,480),'white').save(image,format='PNG');image.seek(0)
        with patch.dict(os.environ, {'XRAY_RESEARCH_ENABLED':'true','PAYMENTS_ENABLED':''}):
            response=self.client.post('/detect',data={'consent':'true','image_kind':'panoramic','image_file':(image,'blank.png')})
        self.assertEqual(response.status_code,200,response.json)
        self.assertIsInstance(response.json['detections'],list)
        self.assertEqual(response.json['width'],640)
        self.assertIn('не диагноз',response.json['disclaimer'])

if __name__=='__main__':unittest.main()

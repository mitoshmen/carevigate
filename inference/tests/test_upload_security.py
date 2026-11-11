import base64
import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import app

class UploadSecurityTests(unittest.TestCase):
    def test_rejects_non_images_disguised_as_photos(self):
        client=app.app.test_client()
        for data in [b'MZ'+b'not-an-executable-fixture'*64,b'%PDF-1.7'+b'not-an-image'*64,b'<svg><script>inert-test-text</script></svg>'*20]:
            with self.subTest(prefix=data[:4]):
                result=client.post('/review/prepare-photo',json={'consent':True,'imageBase64':base64.b64encode(data).decode()})
                self.assertEqual(result.status_code,400)

if __name__=='__main__': unittest.main()

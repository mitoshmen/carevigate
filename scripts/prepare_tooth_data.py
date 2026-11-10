# SPDX-License-Identifier: GPL-3.0-only
"""Download only the pinned, publicly licensed sources used by ToothMask v1."""
import argparse,hashlib,json,urllib.request
from pathlib import Path
SOURCES=[
 ('radiographs.zip','https://data.mendeley.com/public-files/datasets/hxt48yk462/files/c2df1e1e-9939-4197-9bac-1eb697a64094/file_downloaded','4ab6f670428df8052ae04aef82011050cd5ad4805f4d28d32fea523880752cf3'),
 ('teeth-masks.zip','https://raw.githubusercontent.com/SerdarHelli/Segmentation-of-Teeth-in-Panoramic-X-ray-Image-Using-U-Net/5e654dcf3f7e17b1a020cb0e471536b8bd67d85d/Original_Masks/Orig_Masks.zip','2b90b233a7bf8789d74849bbdfffe971a098e821c4d3495709e791aa7606b669')]
def sha(p):
 h=hashlib.sha256()
 with p.open('rb')as f:
  for chunk in iter(lambda:f.read(1024*1024),b''):h.update(chunk)
 return h.hexdigest()
def main():
 parser=argparse.ArgumentParser();parser.add_argument('--data',type=Path,default=Path(__file__).resolve().parents[1]/'artifacts/tooth-training');a=parser.parse_args();a.data.mkdir(parents=True,exist_ok=True)
 for name,url,expected in SOURCES:
  target=a.data/name
  if not target.exists()or sha(target)!=expected:
   temporary=target.with_suffix('.partial');size=0
   with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'DentalX-ToothMask-source'}),timeout=90)as response,temporary.open('wb')as out:
    while True:
     chunk=response.read(1024*1024)
     if not chunk:break
     size+=len(chunk)
     if size>400*1024*1024:raise ValueError('Source archive exceeds size limit')
     out.write(chunk)
   if sha(temporary)!=expected:raise ValueError('Source checksum mismatch')
   temporary.replace(target)
  print(json.dumps({'file':name,'sha256':expected,'verified':True}))
if __name__=='__main__':main()

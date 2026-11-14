# SPDX-License-Identifier: MIT
"""Pinned CC BY 4.0 PanoraDent caries expansion; no patient-upload reuse."""
import argparse,csv,hashlib,io,json,os
from collections import Counter
from pathlib import Path
from zipfile import ZipFile
import numpy as np
from PIL import Image

SHA='2ffed8b586732505a369ab244092e16564ccbe01bde9cf2c0959301103d45236'

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--archive',type=Path,required=True);p.add_argument('--base',type=Path,required=True);p.add_argument('--output',type=Path,required=True)
    a=p.parse_args()
    if a.output.exists():p.error('output must be new')
    if hashlib.file_digest(a.archive.open('rb'),'sha256').hexdigest()!=SHA:raise ValueError('archive checksum mismatch')
    base=json.loads(a.base.read_text())
    if base['classes']!=['suspected_caries']:raise ValueError('unexpected base classes')
    a.output.mkdir(parents=True);(a.output/'images').mkdir()
    def signature(im):
        ar=np.asarray(im.convert('L').resize((17,16),Image.Resampling.BILINEAR))
        return int.from_bytes(np.packbits(ar[:,1:]>ar[:,:-1]).tobytes(),'big')
    rows=[];signatures=[];pixels=set();rejected=Counter()
    for r in base['images']:
        src=a.base.parent/r['file'];dst=a.output/r['file']
        os.link(src,dst);rows.append({**r,'source':'DentalOPG-1550'})
        with Image.open(src) as im:signatures.append(signature(im));pixels.add(hashlib.sha256(im.convert('RGB').tobytes()).hexdigest())
    with ZipFile(a.archive) as z:
        prefix='PanoraDent/'
        license=z.read(prefix+'LICENSE').decode()
        if 'Creative Commons Attribution 4.0' not in license:raise ValueError('unexpected archive license')
        if 'Dental Caries' not in z.read(prefix+'data.yaml').decode():raise ValueError('unexpected classes')
        (a.output/'PANORADENT-LICENSE.txt').write_text(license)
        split_rows=list(csv.DictReader(io.StringIO(z.read(prefix+'splits/split_train_valid_test.csv').decode())))
        splits={r['Image_ID']:r['split'].replace('valid','validation') for r in split_rows}
        parents={n:n for n in splits}
        def find(n):
            while parents[n]!=n:parents[n]=parents[parents[n]];n=parents[n]
            return n
        for pair in csv.DictReader(io.StringIO(z.read(prefix+'splits/near_duplicates.csv').decode())):
            x,y=find(pair['Image_A']),find(pair['Image_B']);parents[x]=y
        priority={'train':0,'validation':1,'test':2}
        group_split={}
        for n,s in splits.items():
            g=find(n)
            if g not in group_split or priority[s]>priority[group_split[g]]:group_split[g]=s
        for n,s in splits.items():
            if s!=group_split[find(n)]:rejected['conservative_near_pair_cross_split']+=1;continue
            with Image.open(io.BytesIO(z.read(prefix+'images/'+n))) as im:
                if im.getexif().get(274,1)!=1:raise ValueError('unexpected orientation')
                im=im.convert('RGB').resize((640,640),Image.Resampling.BILINEAR)
                h=hashlib.sha256(im.tobytes()).hexdigest();sig=signature(im)
                if h in pixels or any((sig^v).bit_count()<=3 for v in signatures):rejected['cross_source_exact_or_close']+=1;continue
                boxes=[]
                for line in z.read(prefix+'labels/'+Path(n).stem+'.txt').decode().splitlines():
                    v=list(map(float,line.split()))
                    if len(v)!=5:raise ValueError('expected bounding boxes')
                    if v[0]!=2:continue
                    _,x,y,w,hb=v
                    if min(w,hb)<=0 or min(x-w/2,y-hb/2)<-.002 or max(x+w/2,y+hb/2)>1.002:raise ValueError('invalid box')
                    x1,y1=max(0,x-w/2),max(0,y-hb/2);x2,y2=min(1,x+w/2),min(1,y+hb/2)
                    b=[0,(x1+x2)/2,(y1+y2)/2,x2-x1,y2-y1]
                    if b not in boxes:boxes.append(b)
                file='images/panora-'+h+'.png';im.save(a.output/file,compress_level=1)
                pixels.add(h);signatures.append(sig)
            rows.append({'file':file,'patient_group':hashlib.sha256(('PanoraDent:'+find(n)).encode()).hexdigest(),'split':s,'boxes':boxes,'source':'PanoraDent'})
    meta={'schema':1,'classes':base['classes'],'rights':{'commercial_training_permission':True,'evidence':'DentalOPG-1550 v3 CC BY 4.0 plus PanoraDent v1 archive LICENSE CC BY 4.0; see sources','license':'CC-BY-4.0','sources':[base['rights'],{'source':'https://doi.org/10.17632/2w8ppb94s4.1','archive_sha256':SHA,'authors':['Nusrat Islam Kohinoor','Mainul Hasan Mohsin','M Shahidur Rahman','S. A. M. Imran Hossain','Shah Safwan Ahmed Sayem'],'license_url':'https://creativecommons.org/licenses/by/4.0/','changes':'Caries class only, resize to 640 square, metadata discarded, conservative near-pair exclusions'}]},'grouping_limitations':'PanoraDent patient identities unavailable; image-level split with conservative connected near-pair exclusions. Cross-source 256-bit dHash <=3 exclusions reduce obvious overlap but cannot prove patient independence. Existing DentalOPG grouping is inferred. Not clinical validation.','images':rows}
    (a.output/'manifest.json').write_text(json.dumps(meta,indent=2))
    report={'images':len(rows),'excluded':dict(rejected),'splits':{src:{s:{'images':sum(r['source']==src and r['split']==s for r in rows),'boxes':sum(len(r['boxes']) for r in rows if r['source']==src and r['split']==s)} for s in ['train','validation','test']} for src in ['DentalOPG-1550','PanoraDent']},'clinical_validation':False}
    (a.output/'preparation.json').write_text(json.dumps(report,indent=2));print(json.dumps(report))

if __name__=='__main__':main()

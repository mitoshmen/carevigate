# SPDX-License-Identifier: MIT
"""Prepare the pinned CC BY 4.0 Başkent five-class release, not its six-class abstract."""
import argparse,hashlib,io,json,os,re
from collections import Counter
from pathlib import Path
from zipfile import ZipFile
import numpy as np
from PIL import Image

SHA='c62325d93da2e9f2f841b482940c88e3ea2c591ce3ddac33de0eddbe3c68f642'
CLASSES=['crown','filling','impacted_wisdom_tooth','implant','root_canal_treatment']

def signature(im):
    a=np.asarray(im.convert('L').resize((17,16),Image.Resampling.BILINEAR));return int.from_bytes(np.packbits(a[:,1:]>a[:,:-1]).tobytes(),'big')

def main():
    p=argparse.ArgumentParser(description=__doc__)
    for name in ['archive','record','output']:p.add_argument('--'+name,type=Path,required=True)
    p.add_argument('--prior-data',type=Path);p.add_argument('--allow-unavailable-prior',action='store_true')
    a=p.parse_args()
    if a.prior_data is None and not a.allow_unavailable_prior:p.error('prior-data required unless explicitly recorded as unavailable')
    if a.output.exists():p.error('output must be new')
    if hashlib.file_digest(a.archive.open('rb'),'sha256').hexdigest()!=SHA:raise ValueError('archive checksum mismatch')
    record=json.loads(a.record.read_text())
    if record['license']['name']!='CC BY 4.0':raise ValueError('unexpected primary licence')
    prior_signatures=[]
    if a.prior_data is not None:
        prior=json.loads(a.prior_data.read_text())
        for row in prior['images']:
            with Image.open(a.prior_data.parent/row['file']) as im:prior_signatures.append(signature(im))
    rows=[];seen={};rejected=Counter();groups={}
    with ZipFile(a.archive) as z:
        if 'License: CC BY 4.0' not in z.read('README.dataset.txt').decode():raise ValueError('archive licence mismatch')
        yaml=z.read('data.yaml').decode()
        if "names: ['covering', 'filling', 'impacted wisdom tooth', 'implant', 'root canal']" not in yaml:raise ValueError('unexpected class ordering')
        for name in sorted(set(z.namelist())):
            if not name.endswith('.jpg') or '/images/' not in name:continue
            source_split=name.split('/')[0];split={'train':'train','valid':'validation','test':'test'}[source_split]
            label=name.replace('/images/','/labels/').rsplit('.',1)[0]+'.txt'
            with Image.open(io.BytesIO(z.read(name))) as im:
                if im.getexif().get(274,1)!=1:raise ValueError('unexpected orientation')
                sig=signature(im)
                if any((sig^v).bit_count()<=3 for v in prior_signatures):rejected['close_to_prior_caries_data']+=1;continue
                image=im.convert('RGB').resize((320,320),Image.Resampling.BILINEAR)
                h=hashlib.sha256(image.tobytes()).hexdigest();out=io.BytesIO();image.save(out,format='PNG',compress_level=1)
            identity=re.sub(r'(?i)(?:_jpg|_jpeg|_png)$','',Path(name).name.split('.rf.')[0])
            group=hashlib.sha256(('Baskent:'+identity).encode()).hexdigest()
            boxes=[]
            for line in z.read(label).decode().splitlines():
                if not line.strip():continue
                v=list(map(float,line.split()))
                if len(v)!=5 or v[0]!=int(v[0]) or not 0<=v[0]<len(CLASSES):raise ValueError('invalid label')
                c,x,y,w,hb=v
                if min(w,hb)<=0 or min(x-w/2,y-hb/2)<-.002 or max(x+w/2,y+hb/2)>1.002:raise ValueError('invalid geometry')
                x1,y1=max(0,x-w/2),max(0,y-hb/2);x2,y2=min(1,x+w/2),min(1,y+hb/2)
                b=[int(c),(x1+x2)/2,(y1+y2)/2,x2-x1,y2-y1]
                if b not in boxes:boxes.append(b)
            rows.append({'pixel_hash':h,'encoded':out.getvalue(),'patient_group':group,'split':split,'boxes':boxes,'sig':sig})
    parents=list(range(len(rows)))
    def find(i):
        while parents[i]!=i:parents[i]=parents[parents[i]];i=parents[i]
        return i
    for i,r in enumerate(rows):
        for j in range(i):
            s=rows[j]
            if r['patient_group']==s['patient_group'] or r['pixel_hash']==s['pixel_hash'] or (r['sig']^s['sig']).bit_count()<=3:parents[find(i)]=find(j)
    priority={'train':0,'validation':1,'test':2};choice={}
    for i,r in enumerate(rows):
        g=find(i)
        if g not in choice or priority[r['split']]>priority[choice[g]]:choice[g]=r['split']
    a.output.mkdir(parents=True);(a.output/'images').mkdir();result=[]
    for i,r in enumerate(rows):
        if r['split']!=choice[find(i)]:rejected['close_pair_cross_split']+=1;continue
        if r['pixel_hash'] in seen:
            if seen[r['pixel_hash']]!=r['boxes']:raise ValueError('duplicate pixels with conflicting annotation')
            rejected['duplicate_pixels']+=1;continue
        seen[r['pixel_hash']]=r['boxes'];file='images/'+r['pixel_hash']+'.png';(a.output/file).write_bytes(r['encoded'])
        result.append({'file':file,'patient_group':hashlib.sha256(('Baskent-component:'+str(find(i))).encode()).hexdigest(),'split':r['split'],'boxes':r['boxes'],'source':'Baskent-v1'})
    rights={'commercial_training_permission':True,'evidence':'Primary figshare article 32846093 v1 CC BY 4.0 and archive README.dataset.txt CC BY 4.0','license':'CC-BY-4.0','license_url':'https://creativecommons.org/licenses/by/4.0/','source':'https://doi.org/10.6084/m9.figshare.32846093.v1','authors':[x['full_name'] for x in record['authors']],'archive_sha256':SHA,'changes':'Five actually supplied classes, resized to 320 square, metadata discarded, pseudonymous groups and conservative overlap exclusions; no source images redistributed'}
    manifest={'schema':1,'classes':CLASSES,'rights':rights,'grouping_limitations':'Patient identifiers unavailable. Source-name and dHash grouping only reduce obvious leakage; they cannot prove patient independence. Source archive has five classes and 70/20/10 splits, differing from six-class abstract.','prior_caries_overlap_checked':a.prior_data is not None,'images':result}
    (a.output/'manifest.json').write_text(json.dumps(manifest,indent=2));report={'prior_caries_overlap_checked':a.prior_data is not None,'images':len(result),'classes':CLASSES,'excluded':dict(rejected),'splits':{s:{'images':sum(r['split']==s for r in result),'boxes_per_class':{name:sum(b[0]==c for r in result if r['split']==s for b in r['boxes']) for c,name in enumerate(CLASSES)}} for s in ['train','validation','test']},'clinical_validation':False};(a.output/'preparation.json').write_text(json.dumps(report,indent=2));print(json.dumps(report))

if __name__=='__main__':main()

# SPDX-License-Identifier: MIT
"""Prepare the pinned CC BY 4.0 DentalOPG subset, without retaining original names.

Source filename patient identifiers are reduced to pseudonymous groups. This is
not proof of patient-independent clinical validation; aliases can be inconsistent.
"""
import argparse,hashlib,io,json,random,re
from pathlib import Path
from zipfile import ZipFile
from PIL import Image

SOURCE_SHA='5a72279c4ff45cb9ef1922097c53e2159a1843dd44358bf453b4c1d1a80369cf'
SOURCE_DOI='10.17632/rtt726b26d.3'


def digest(data):return hashlib.sha256(data).hexdigest()


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--archive',type=Path,required=True);p.add_argument('--output',type=Path,required=True)
    args=p.parse_args()
    if args.output.exists():p.error('output must be new')
    if digest(args.archive.read_bytes())!=SOURCE_SHA:raise ValueError('source archive checksum mismatch')
    rows=[];seen=set();groups={};duplicate=0
    with ZipFile(args.archive) as z:
        # Do not trust paths in the archive or extract arbitrary files.
        names=set(z.namelist())
        if 'License: CC BY 4.0' not in z.read('README.dataset.txt').decode():raise ValueError('unexpected source license')
        classes=z.read('data.yaml').decode()
        if "'Caries'" not in classes:raise ValueError('unexpected source classes')
        for name in sorted(names):
            if not name.endswith('.jpg') or '/images/' not in name:continue
            label_name=name.replace('/images/','/labels/').rsplit('.',1)[0]+'.txt'
            if label_name not in names:raise ValueError('image missing label file')
            with Image.open(io.BytesIO(z.read(name))) as source:
                if source.getexif().get(274,1)!=1:raise ValueError('unexpected orientation')
                image=source.convert('RGB')
                if image.size!=(640,640):raise ValueError('unexpected image size')
                pixels=image.tobytes();image_id=digest(pixels)
                if image_id in seen:duplicate+=1;continue
                seen.add(image_id)
                # New encoding discards EXIF and original patient-bearing filenames.
                encoded=io.BytesIO();image.save(encoded,format='PNG')
            boxes=[]
            for line in z.read(label_name).decode().splitlines():
                if not line.strip():continue
                values=list(map(float,line.split()))
                if values[0]!=3:continue
                if len(values)==5:
                    _,cx,cy,w,h=values
                elif len(values)>=7 and len(values)%2==1:
                    xs,ys=values[1::2],values[2::2]
                    cx,cy=(min(xs)+max(xs))/2,(min(ys)+max(ys))/2
                    w,h=max(xs)-min(xs),max(ys)-min(ys)
                else:raise ValueError('unexpected annotation shape')
                # Clip only source rounding at image borders, not arbitrary invalid boxes.
                if min(cx-w/2,cy-h/2)<-.002 or max(cx+w/2,cy+h/2)>1.002:raise ValueError('box outside image')
                x1,y1=max(0,cx-w/2),max(0,cy-h/2)
                x2,y2=min(1,cx+w/2),min(1,cy+h/2)
                box=[0,(x1+x2)/2,(y1+y2)/2,x2-x1,y2-y1]
                if box not in boxes:boxes.append(box)
            stem=Path(name).name.split('_Panorama')[0].split('_',1)
            # Group same normalized names conservatively, without saving their text.
            identity=stem[-1].lower()
            identity=re.sub(r'\d+\s*(?:years?|yrs?|y)?','',identity)
            identity=re.sub('[^a-z]','',identity)
            if not identity:raise ValueError('cannot infer a conservative source group')
            group=digest(('DentalOPG-group-v1:'+identity).encode())
            groups.setdefault(group,[]).append((image_id,encoded.getvalue(),boxes))
    keys=sorted(groups);random.Random(20261113).shuffle(keys)
    train_end=int(len(keys)*.7);val_end=int(len(keys)*.85)
    args.output.mkdir(parents=True);(args.output/'images').mkdir()
    for index,group in enumerate(keys):
        split='train' if index<train_end else 'validation' if index<val_end else 'test'
        for image_id,pixels,boxes in groups[group]:
            file='images/'+image_id+'.png';(args.output/file).write_bytes(pixels)
            rows.append({'file':file,'patient_group':group,'split':split,'boxes':boxes})
    meta={'schema':1,'classes':['suspected_caries'],
          'rights':{'commercial_training_permission':True,'evidence':'DentalOPG-1550 v3, '+SOURCE_DOI+'; primary Mendeley CC BY 4.0 and archive README.dataset.txt',
                    'license':'CC-BY-4.0','authors':['Sakibul Hasan Chowdhury','Md. Shohel Arman'],
                    'source':'https://doi.org/'+SOURCE_DOI,'archive_sha256':SOURCE_SHA},
          'grouping_limitations':'Groups inferred conservatively from normalized source names, then pseudonymized. Patient identity correctness cannot be guaranteed. Not clinically validated.',
          'images':rows}
    (args.output/'manifest.json').write_text(json.dumps(meta,indent=2))
    report={'images':len(rows),'groups':len(groups),'exact_pixel_duplicates_removed':duplicate,'classes':meta['classes'],
            'splits':{s:{'images':sum(r['split']==s for r in rows),'boxes':sum(len(r['boxes']) for r in rows if r['split']==s)} for s in ['train','validation','test']},
            'original_filenames_retained':False,'clinical_validation':False}
    (args.output/'preparation.json').write_text(json.dumps(report,indent=2));print(json.dumps(report))


if __name__=='__main__':main()

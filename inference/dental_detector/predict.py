# SPDX-License-Identifier: MIT
"""Offline research inference. Output is explicitly unvalidated, never auto-published."""
import argparse
import json
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
import torch
from .model import DentalGrid, decode


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--weights',type=Path,required=True)
    parser.add_argument('--image',type=Path,required=True)
    parser.add_argument('--output',type=Path,required=True,help='New local output folder')
    parser.add_argument('--confidence',type=float,default=.35)
    args=parser.parse_args()
    if args.output.exists():parser.error('output must be a new folder')
    if not 0<args.confidence<=1:parser.error('invalid confidence')
    torch.set_num_threads(2)
    checkpoint=torch.load(args.weights,map_location='cpu',weights_only=True)
    if checkpoint.get('architecture')!='dental-grid-v0':raise ValueError('unsupported checkpoint')
    model=DentalGrid(len(checkpoint['classes']))
    model.load_state_dict(checkpoint['state_dict']);model.eval()
    with Image.open(args.image) as source:
        if source.getexif().get(274,1)!=1:raise ValueError('normalize EXIF orientation first')
        image=source.convert('RGB')
        size=checkpoint['size']
        tensor=torch.from_numpy(np.array(image.resize((size,size),Image.Resampling.BILINEAR),dtype=np.float32).transpose(2,0,1)/255)
    with torch.inference_mode():boxes=decode(model(tensor[None]),args.confidence)[0]
    result={'model':'dental-grid-v0','clinical_validation':False,'deployment_approved':False,
            'notice':'Research output; not a diagnosis. Empty detections do not exclude disease.',
            'coordinate_system':'normalized_xyxy','detections':[
                {**b,'label':checkpoint['classes'][b['class']]} for b in boxes]}
    args.output.mkdir(parents=True)
    (args.output/'research.json').write_text(json.dumps(result,indent=2))
    draw=ImageDraw.Draw(image)
    width,height=image.size
    for b in result['detections']:
        x1,y1,x2,y2=b['box'];rect=(int(x1*width),int(y1*height),int(x2*width),int(y2*height))
        draw.rectangle(rect,outline='#ffb74d',width=max(1,width//400))
        draw.text((rect[0],rect[1]),b['label']+' '+format(b['score'],'.2f'),fill='#ffb74d')
    draw.rectangle((0,0,min(width,520),20),fill='black')
    draw.text((4,4),'RESEARCH ONLY - NOT CLINICALLY VALIDATED',fill='white')
    # New RGB image has no inherited EXIF. Output remains local and is not uploaded.
    image.save(args.output/'research-overlay.png')
    print(json.dumps({'output':str(args.output),'detections':len(boxes),'clinical_validation':False}))


if __name__=='__main__':main()

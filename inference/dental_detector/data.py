# SPDX-License-Identifier: MIT
"""Explicit local dataset; no patient uploads, downloads or synthetic medical labels."""
import hashlib
import json
from pathlib import Path
import numpy as np
import torch
from PIL import Image
from torch.utils.data import Dataset
from .model import encode_targets


def read_manifest(path):
    path = Path(path).resolve()
    data = json.loads(path.read_text())
    if data.get('schema') != 1 or data.get('rights',{}).get('commercial_training_permission') is not True:
        raise ValueError('document permission for commercial training in manifest.rights')
    if not isinstance(data['rights'].get('evidence'),str) or not data['rights']['evidence'].strip():
        raise ValueError('rights.evidence must identify the permission document')
    names = data.get('classes')
    if not isinstance(names,list) or not names or len(set(names))!=len(names) or not all(isinstance(n,str) and n.strip() for n in names):
        raise ValueError('classes must be unique non-empty strings')
    rows = data.get('images')
    if not isinstance(rows,list) or not rows:
        raise ValueError('images must be a non-empty list')
    patients, hashes, seen_paths = {}, {}, set()
    for row in rows:
        split = row.get('split')
        patient = row.get('patient_group')
        if split not in ('train','validation','test') or not isinstance(patient,str) or not patient:
            raise ValueError('each image needs split and pseudonymous patient_group')
        if patient in patients and patients[patient] != split:
            raise ValueError('patient leakage across splits')
        patients[patient] = split
        file = (path.parent / row['file']).resolve()
        if not file.is_relative_to(path.parent) or file in seen_paths or not file.is_file():
            raise ValueError('image path must be unique, local and inside dataset folder')
        seen_paths.add(file)
        digest = hashlib.sha256(file.read_bytes()).hexdigest()
        if digest in hashes:
            raise ValueError('duplicate image content')
        hashes[digest] = split
        if not isinstance(row.get('boxes'),list):
            raise ValueError('boxes required, including [] for reviewed negative images')
        for box in row['boxes']:
            if not isinstance(box,list) or len(box)!=5:
                raise ValueError('each box must be [class,cx,cy,width,height]')
            encode_targets([[box]],1,1,len(names))
    if set(patients.values()) != {'train','validation','test'}:
        raise ValueError('train, validation and held-out test splits are required')
    return data, path.parent


class DentalDataset(Dataset):
    def __init__(self, manifest, split, size=256, check_capacity=True):
        if size < 64 or size > 2048 or size % 16:
            raise ValueError('input size must be 64..2048 and divisible by 16')
        self.meta, self.root = read_manifest(manifest)
        self.rows = [r for r in self.meta['images'] if r['split']==split]
        self.size = size
        # Check collisions at actual training resolution before the first epoch.
        if check_capacity:
            for row in self.rows:
                encode_targets([row['boxes']],size//16,size//16,len(self.meta['classes']))

    def __len__(self):
        return len(self.rows)

    def __getitem__(self, index):
        row = self.rows[index]
        with Image.open(self.root/row['file']) as source:
            # Reject EXIF-rotated images: coordinates must already match stored pixels.
            if source.getexif().get(274,1) != 1:
                raise ValueError('normalize image orientation and annotations before training')
            image = source.convert('RGB').resize((self.size,self.size),Image.Resampling.BILINEAR)
            pixels = np.array(image,dtype=np.float32).transpose(2,0,1)/255
        return torch.from_numpy(pixels),row['boxes']


def collate(batch):
    images, boxes = zip(*batch)
    return torch.stack(images),list(boxes)

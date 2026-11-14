# SPDX-License-Identifier: MIT
"""Tests use geometry and synthetic shapes only; no claims about dental detection."""
import json
from pathlib import Path
import sys
import tempfile
import unittest
import torch
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parents[2]))
from dental_detector.model import DentalGrid, encode_targets, detection_loss, decode, iou
from dental_detector.data import read_manifest, DentalDataset
from dental_detector.evaluate import match_counts


class DetectorTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        torch.set_num_threads(2)

    def test_forward_backward_and_empty_negatives(self):
        model=DentalGrid(2)
        raw=model(torch.rand(2,3,64,64))
        self.assertEqual(tuple(raw.shape),(2,4,4,2,7))
        target=encode_targets([[[1,0.5,0.5,0.2,0.2]],[]],4,4,2)
        loss=detection_loss(raw,target);loss.backward()
        self.assertTrue(torch.isfinite(loss))
        self.assertTrue(torch.isfinite(model.head.weight.grad).all())
        self.assertTrue(torch.isfinite(detection_loss(raw.detach(),torch.zeros_like(target))))
        with self.assertRaises(ValueError):model(torch.zeros(1,3,65,64))

    def test_invalid_boxes_and_collisions_are_not_silently_dropped(self):
        for box in [[0,.1,.1,.8,.8],[2,.5,.5,.1,.1],[.5,.5,.5,.1,.1],[0,float('nan'),.5,.1,.1]]:
            with self.assertRaises(ValueError):encode_targets([[box]],4,4,2)
        box=[0,.5,.5,.1,.1]
        self.assertEqual(int(encode_targets([[box,box]],4,4,2)[...,4].sum()),2)
        with self.assertRaisesRegex(ValueError,'collision'):encode_targets([[box,box,box]],4,4,2)

    def test_decoding_nms_and_class_isolation(self):
        raw=torch.full((1,1,1,2,7),-20.)
        raw[0,0,0,:,0:4]=0
        raw[0,0,0,:,4]=20
        raw[0,0,0,:,5]=20
        result=decode(raw)[0]
        self.assertEqual(len(result),1)
        self.assertEqual(result[0]['box'],[.25,.25,.75,.75])
        raw[0,0,0,1,5]=-20;raw[0,0,0,1,6]=20
        self.assertEqual(len(decode(raw)[0]),2)
        raw.fill_(float('nan'))
        self.assertEqual(decode(raw),[[]])
        self.assertAlmostEqual(iou([0,0,1,1],[0,0,1,1]),1)

    def test_metrics_do_not_match_same_target_twice(self):
        p={'class':0,'box':[.25,.25,.75,.75],'score':.9}
        counts=match_counts([p,p],[[0,.5,.5,.5,.5],[1,.5,.5,.5,.5]],2)
        self.assertEqual(counts,[{'tp':1,'fp':1,'fn':0},{'tp':0,'fp':0,'fn':1}])

    def test_manifest_requires_rights_and_prevents_patient_and_image_leakage(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder)
            for i in range(3):Image.new('RGB',(64,64),(i*50,0,0)).save(root/f'{i}.png')
            data={'schema':1,'classes':['implant','suspected_caries'],
                  'rights':{'commercial_training_permission':True,'evidence':'synthetic test fixture'},
                  'images':[{'file':f'{i}.png','patient_group':f'p{i}','split':s,'boxes':[]}
                            for i,s in enumerate(['train','validation','test'])]}
            path=root/'manifest.json'
            def read():path.write_text(json.dumps(data));return read_manifest(path)
            read()
            data['rights']['commercial_training_permission']=False
            with self.assertRaises(ValueError):read()
            data['rights']['commercial_training_permission']=True
            data['images'][1]['patient_group']='p0'
            with self.assertRaisesRegex(ValueError,'patient leakage'):read()
            data['images'][1]['patient_group']='p1'
            (root/'1.png').write_bytes((root/'0.png').read_bytes())
            with self.assertRaisesRegex(ValueError,'duplicate image'):read()

    def test_hard_negative_mining_focuses_on_highest_background_errors(self):
        raw=torch.full((1,4,4,2,6),-8.,requires_grad=True)
        target=torch.zeros((1,4,4,2,6))
        with torch.no_grad():raw[0,0,0,0,4]=8
        loss=detection_loss(raw,target,hard_negative_ratio=3);loss.backward()
        self.assertTrue(torch.isfinite(loss))
        self.assertGreater(float(raw.grad[0,0,0,0,4]),float(raw.grad[0,3,3,1,4]))

    def test_evaluation_keeps_ground_truth_that_exceeds_grid_capacity(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder)
            rows=[]
            for i,split in enumerate(['train','validation','test']):
                Image.new('RGB',(64,64),(i*30,0,0)).save(root/f'{i}.png')
                rows.append({'file':f'{i}.png','patient_group':f'p{i}','split':split,
                             'boxes':[[0,x,x,.02,.02] for x in [.5,.51,.52]]})
            data={'schema':1,'classes':['fixture'],'rights':{'commercial_training_permission':True,'evidence':'synthetic fixture'},'images':rows}
            path=root/'manifest.json';path.write_text(json.dumps(data))
            with self.assertRaisesRegex(ValueError,'collision'):DentalDataset(path,'train',64)
            dataset=DentalDataset(path,'test',64,check_capacity=False)
            self.assertEqual(len(dataset[0][1]),3)
            self.assertEqual(match_counts([],dataset[0][1],1)[0]['fn'],3)

    def test_learns_synthetic_rectangle_from_random_weights(self):
        torch.manual_seed(19)
        model=DentalGrid(1);optimizer=torch.optim.Adam(model.parameters(),lr=.003)
        image=torch.zeros(1,3,64,64);image[:,:,16:48,16:48]=1
        targets=encode_targets([[[0,.5,.5,.5,.5]]],4,4,1)
        first=float(detection_loss(model(image),targets).detach())
        for _ in range(40):
            optimizer.zero_grad();loss=detection_loss(model(image),targets);loss.backward();optimizer.step()
        final=float(detection_loss(model(image),targets).detach())
        self.assertLess(final,first*.35)
        predicted=decode(model(image),confidence=.3)[0]
        self.assertTrue(any(iou(p['box'],[.25,.25,.75,.75])>.7 for p in predicted))


if __name__=='__main__':unittest.main()

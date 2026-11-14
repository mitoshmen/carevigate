import sys,unittest,tempfile
from pathlib import Path
import torch
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[3]))
from inference.yolox_experiment.model import create
from inference.yolox_experiment.train import targets_for

class YoloXExperimentTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):torch.set_num_threads(2)
    def test_real_yolox_backward_and_decoded_output_with_empty_images(self):
        torch.manual_seed(15);model=create();images=torch.rand(2,3,64,64)*255
        targets=targets_for([[[0,.5,.5,.2,.2]],[]],64)
        loss=model(images,targets)['total_loss'];loss.backward()
        self.assertTrue(torch.isfinite(loss));self.assertTrue(torch.isfinite(model.head.cls_preds[0].weight.grad).all())
        model.eval()
        with torch.no_grad():out=model(images[:1])
        self.assertEqual(tuple(out.shape),(1,84,6));self.assertTrue(torch.isfinite(out).all())
        self.assertTrue(((out[...,4:]>=0)&(out[...,4:]<=1)).all())
    def test_target_padding_retains_all_objects_and_pixel_coordinates(self):
        boxes=[[0,.5,.5,.1,.2]]*35
        result=targets_for([boxes,[]],320)
        self.assertEqual(tuple(result.shape),(2,35,5))
        self.assertEqual(result[0,0].tolist(),[0,160,160,32,64]);self.assertEqual(float(result[1].sum()),0)
    def test_five_class_head_learns_nonzero_class_ids(self):
        torch.manual_seed(15);model=create(5);images=torch.rand(2,3,64,64)*255
        targets=targets_for([[[3,.5,.5,.2,.2]],[[4,.3,.4,.2,.3]]],64)
        loss=model(images,targets)['total_loss'];loss.backward()
        self.assertTrue(torch.isfinite(loss));self.assertEqual(model.head.cls_preds[0].weight.shape[0],5)
        self.assertTrue(torch.isfinite(model.head.cls_preds[0].weight.grad).all());model.eval()
        with torch.no_grad():out=model(images[:1])
        self.assertEqual(tuple(out.shape),(1,84,10))
    def test_actual_onnx_operator_parity_for_upstream_nano(self):
        import onnxruntime as ort
        torch.manual_seed(2);model=create().eval();image=torch.rand(1,3,64,64)*255
        with tempfile.TemporaryDirectory() as folder:
            file=Path(folder)/'nano.onnx'
            torch.onnx.export(model,image,str(file),opset_version=17,input_names=['image'],output_names=['detections'],dynamo=False)
            options=ort.SessionOptions();options.intra_op_num_threads=1;options.inter_op_num_threads=1
            session=ort.InferenceSession(str(file),sess_options=options,providers=['CPUExecutionProvider'])
            with torch.inference_mode():expected=model(image).numpy()
            actual=session.run(None,{'image':image.numpy()})[0]
            self.assertTrue(np.allclose(expected,actual,rtol=1e-3,atol=1e-3))

if __name__=='__main__':unittest.main()

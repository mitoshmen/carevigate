import unittest
from inference.yolox_experiment.restore_export import module_path
class ModulePathTest(unittest.TestCase):
 def test_preserves_repeated_backbone_and_numeric_scopes(self):
  self.assertEqual(module_path('/backbone/backbone/stem/conv/conv/Conv'),'backbone.backbone.stem.conv.conv')
  self.assertEqual(module_path('/backbone/backbone/dark2/dark2.0/dconv/conv/Conv'),'backbone.backbone.dark2.0.dconv.conv')
  self.assertEqual(module_path('/head/cls_convs.0/cls_convs.0.0/dconv/conv/Conv'),'head.cls_convs.0.0.dconv.conv')
  self.assertEqual(module_path('/head/reg_preds.2/Conv'),'head.reg_preds.2')
if __name__=='__main__':unittest.main()

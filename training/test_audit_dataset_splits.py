import unittest
from audit_dataset_splits import audit
class Tests(unittest.TestCase):
 def test_balanced(self):
  rows=[{"id":x,"split":x,"model":"Classic","sourceGroupId":x} for x in ("train","validation","test")]
  self.assertEqual(audit({"samples":rows})["status"],"pass")
 def test_leakage(self):
  rows=[{"id":"a","split":"train","sourceGroupId":"same"},{"id":"b","split":"test","sourceGroupId":"same"}]
  self.assertTrue(any("crosses splits" in x for x in audit({"samples":rows})["errors"]))
 def test_synthetic_ignored(self):
  self.assertEqual(audit({"samples":[{"split":"train","metadata":{"sourceType":"synthetic"}}]})["real_world_samples"],0)
if __name__=="__main__": unittest.main()

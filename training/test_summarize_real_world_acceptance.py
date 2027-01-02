import json,tempfile,unittest
from pathlib import Path
from summarize_real_world_acceptance import build
class Tests(unittest.TestCase):
 def test_blocked(self):
  with tempfile.TemporaryDirectory() as d:
   paths={}
   data={"readiness":{"status":"not_ready"},"annotations":{"status":"fail"},"splits":{"status":"pass"},"evaluation":{"split":"test","metrics":{}},"browser":{"status":"pass"}}
   for k,v in data.items():
    p=Path(d)/(k+".json"); p.write_text(json.dumps(v)); paths[k]=p
   self.assertEqual(build(paths)["status"],"blocked")
 def test_browser_must_pass(self):
  with tempfile.TemporaryDirectory() as d:
   paths={}
   data={"readiness":{"status":"ready_for_real_world_evaluation"},"annotations":{"status":"pass"},"splits":{"status":"pass"},"evaluation":{"split":"test","mean_iou":.7},"browser":{"status":"failed"}}
   for k,v in data.items():
    p=Path(d)/(k+".json"); p.write_text(json.dumps(v)); paths[k]=p
   self.assertEqual(build(paths)["status"],"blocked")
 def test_pass(self):
  with tempfile.TemporaryDirectory() as d:
   paths={}
   data={"readiness":{"status":"ready_for_real_world_evaluation"},"annotations":{"status":"pass"},"splits":{"status":"pass"},"evaluation":{"split":"test","metrics":{"mean_iou":.7}},"browser":{"status":"pass"}}
   for k,v in data.items():
    p=Path(d)/(k+".json"); p.write_text(json.dumps(v)); paths[k]=p
   self.assertEqual(build(paths)["status"],"pass")
if __name__=="__main__": unittest.main()

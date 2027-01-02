import tempfile,unittest
from pathlib import Path
import numpy as np
from PIL import Image
from validate_dataset_annotations import validate
class Tests(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory(); self.root=Path(self.tmp.name)
  Image.new("RGB",(24,32),(120,80,60)).save(self.root/"ref.png")
  Image.new("RGBA",(64,64)).save(self.root/"skin.png")
  m=np.zeros((32,24),dtype=np.uint8); m[5:20,5:15]=1; Image.fromarray(m).save(self.root/"mask.png")
  self.cfg={"classes":[{"id":0,"label":"background"},{"id":1,"label":"foreground"}],"palette":[]}
  self.s={"id":"s-01","sourceGroupId":"person-a","image":{"path":"ref.png"},"skin":{"path":"skin.png"},"model":"Classic","split":"train","annotations":{"status":"approved","segmentation":{"path":"mask.png"},"reviewer":"reviewer-b","annotator":"artist-a"}}
 def tearDown(self): self.tmp.cleanup()
 def audit(self): return validate({"samples":[self.s]},self.cfg,self.root)
 def test_valid(self): self.assertEqual(self.audit()["status"],"pass")
 def test_skin_size(self):
  Image.new("RGBA",(32,32)).save(self.root/"skin.png"); self.assertTrue(any("64x64" in x for x in self.audit()["errors"]))
 def test_dimensions(self):
  Image.new("L",(12,12)).save(self.root/"mask.png"); self.assertTrue(any("dimensions differ" in x for x in self.audit()["errors"]))
 def test_unknown_class(self):
  Image.new("L",(24,32),9).save(self.root/"mask.png"); self.assertTrue(any("unknown mask IDs" in x for x in self.audit()["errors"]))
 def test_reviewer(self):
  self.s["annotations"]["reviewer"]="artist-a"; self.assertTrue(any("differ from annotator" in x for x in self.audit()["errors"]))
 def test_traversal(self):
  self.s["image"]["path"]="../bad.png"; self.assertTrue(any("unsafe relative path" in x for x in self.audit()["errors"]))
 def test_unapproved(self):
  self.s["annotations"]["status"]="in_progress"; self.assertTrue(any("must be approved" in x for x in self.audit()["errors"]))
if __name__=="__main__": unittest.main()

import hashlib, json, tempfile, unittest, zipfile
from pathlib import Path
from install_web_model import inspect_bundle

class WebModelInstallerTests(unittest.TestCase):
    def test_synthetic_bundle_is_rejected_before_install(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory)
            model=b"not-an-onnx-model"
            manifest=json.dumps({"id":"pictale-test","version":"0.1.0","classes":[{"id":0,"label":"background"},{"id":1,"label":"hair"}],"input":{"width":256,"height":256,"layout":"NCHW"},"output":{"layout":"NCHW","kind":"logits"}}).encode()
            card=json.dumps({"model_id":"pictale-test","version":"0.1.0","training_data":{"profile":"synthetic"},"files":{
                "pictale-segmentation.onnx":{"sha256":hashlib.sha256(model).hexdigest()},
                "pictale-model-manifest.json":{"sha256":hashlib.sha256(manifest).hexdigest()}
            }}).encode()
            bundle=root/"model.zip"
            with zipfile.ZipFile(bundle,"w") as archive:
                archive.writestr("pictale-segmentation.onnx",model)
                archive.writestr("pictale-model-manifest.json",manifest)
                archive.writestr("pictale-model-card.json",card)
            with self.assertRaisesRegex(ValueError,"Synthetic or unknown-profile"):
                inspect_bundle(bundle)

if __name__=="__main__":
    unittest.main()

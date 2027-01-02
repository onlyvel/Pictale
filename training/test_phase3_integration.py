import hashlib, json, tempfile, unittest
from pathlib import Path
from model_registry import build_entry, validate_registry
from phase3_release_gate import verify_evidence

class Phase3IntegrationTests(unittest.TestCase):
    def test_synthetic_model_is_registered_but_release_remains_blocked(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            model, manifest, card = root/"model.onnx", root/"manifest.json", root/"card.json"
            model.write_bytes(b"onnx-fixture")
            manifest.write_text(json.dumps({"id":"pictale-segmentation","version":"0.1.0"}))
            card.write_text(json.dumps({"model_id":"pictale-segmentation","version":"0.1.0",
                "training_data":{"profile":"synthetic"},
                "files":{"model.onnx":{"sha256":hashlib.sha256(model.read_bytes()).hexdigest()},
                         "manifest.json":{"sha256":hashlib.sha256(manifest.read_bytes()).hexdigest()}}}))
            entry = build_entry(model, manifest, card, root)
            self.assertFalse(entry["production_eligible"])
            registry = root/"registry.json"
            registry.write_text(json.dumps({"schema_version":1,"models":[entry]}))
            self.assertEqual(validate_registry(registry)["status"],"pass")
            evidence = root/"evidence.json"
            evidence.write_text(json.dumps({"schema_version":1,"evidence":{}}))
            self.assertEqual(verify_evidence(evidence)["status"],"blocked")

    def test_all_hash_verified_evidence_closes_gate(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            evidence = {}
            keys = ("real_world_dataset_report","real_world_training_report","real_world_test_benchmark","browser_device_benchmark","model_card")
            for key in keys:
                path = root/(key+".json")
                path.write_text(json.dumps({"status":"pass"}))
                evidence[key] = {"path":path.name,"sha256":hashlib.sha256(path.read_bytes()).hexdigest()}
            manifest = root/"evidence.json"
            manifest.write_text(json.dumps({"schema_version":1,"evidence":evidence}))
            self.assertEqual(verify_evidence(manifest)["status"],"pass")

if __name__ == "__main__":
    unittest.main()

import hashlib
import json
import tempfile
import unittest
from pathlib import Path

from model_registry import build_entry, validate_registry


class ModelRegistryTests(unittest.TestCase):
    def test_build_and_validate_synthetic_entry_not_production_eligible(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            model, manifest, card = root / "model.onnx", root / "manifest.json", root / "card.json"
            model.write_bytes(b"onnx-placeholder")
            manifest.write_text(json.dumps({"id": "pictale-segmentation", "version": "0.1.0"}))
            card.write_text(json.dumps({
                "model_id": "pictale-segmentation", "version": "0.1.0",
                "training_data": {"profile": "synthetic"},
                "files": {
                    "model.onnx": {"sha256": hashlib.sha256(model.read_bytes()).hexdigest()},
                    "manifest.json": {"sha256": hashlib.sha256(manifest.read_bytes()).hexdigest()}
                }
            }))
            entry = build_entry(model, manifest, card, root)
            self.assertFalse(entry["production_eligible"])
            registry = root / "registry.json"
            registry.write_text(json.dumps({"schema_version": 1, "models": [entry]}))
            self.assertEqual(validate_registry(registry)["status"], "pass")

    def test_hash_mismatch_fails(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            asset = root / "model.onnx"
            asset.write_bytes(b"model")
            registry = root / "registry.json"
            registry.write_text(json.dumps({"schema_version": 1, "models": [{
                "model_id": "x", "version": "1",
                "model": {"path": "model.onnx", "sha256": "0" * 64},
                "manifest": {"path": "model.onnx", "sha256": hashlib.sha256(b"model").hexdigest()},
                "model_card": {"path": "model.onnx", "sha256": hashlib.sha256(b"model").hexdigest()},
                "data_profile": "synthetic", "production_eligible": False
            }]}))
            self.assertEqual(validate_registry(registry)["status"], "failed")


if __name__ == "__main__":
    unittest.main()

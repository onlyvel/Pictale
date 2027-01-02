import hashlib
import json
import tempfile
import unittest
from pathlib import Path

from phase3_release_gate import verify_evidence


class ReleaseGateTests(unittest.TestCase):
    def test_missing_evidence_is_blocked(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            manifest = root / "evidence.json"
            manifest.write_text(json.dumps({"schema_version": 1, "evidence": {}}))
            result = verify_evidence(manifest)
            self.assertEqual(result["status"], "blocked")
            self.assertEqual(len(result["missing"]), 5)

    def test_hash_verified_pass_evidence(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            evidence = {}
            keys = ("real_world_dataset_report", "real_world_training_report",
                    "real_world_test_benchmark", "browser_device_benchmark", "model_card")
            for key in keys:
                path = root / f"{key}.json"
                path.write_text(json.dumps({"status": "pass"}))
                evidence[key] = {"path": path.name, "sha256": hashlib.sha256(path.read_bytes()).hexdigest()}
            manifest = root / "evidence.json"
            manifest.write_text(json.dumps({"schema_version": 1, "evidence": evidence}))
            self.assertEqual(verify_evidence(manifest)["status"], "pass")

    def test_tampered_evidence_is_blocked(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            path = root / "dataset.json"
            path.write_text(json.dumps({"status": "pass"}))
            evidence = {key: {"path": path.name, "sha256": hashlib.sha256(path.read_bytes()).hexdigest()}
                        for key in ("real_world_dataset_report", "real_world_training_report",
                                    "real_world_test_benchmark", "browser_device_benchmark", "model_card")}
            manifest = root / "evidence.json"
            manifest.write_text(json.dumps({"schema_version": 1, "evidence": evidence}))
            path.write_text(json.dumps({"status": "failed"}))
            self.assertEqual(verify_evidence(manifest)["status"], "blocked")


if __name__ == "__main__":
    unittest.main()

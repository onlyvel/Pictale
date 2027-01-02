import tempfile
import unittest
from pathlib import Path

from validate_real_world_readiness import audit


class RealWorldReadinessTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        for name in ("image.png", "skin.png", "mask.png"):
            (self.root / name).write_bytes(b"test asset")
        self.thresholds = {"train": 1, "validation": 1, "test": 1}

    def tearDown(self):
        self.temp.cleanup()

    def sample(self, sample_id, split, group=None):
        return {
            "id": sample_id,
            "sourceGroupId": group or sample_id,
            "split": split,
            "model": "Classic",
            "image": {"path": "image.png"},
            "skin": {"path": "skin.png"},
            "license": {"permission": "created_by_contributor", "source": "contributor-created"},
            "annotations": {
                "status": "approved",
                "segmentation": {"path": "mask.png"},
                "reviewer": "reviewer-" + sample_id,
            },
            "metadata": {"sourceType": "contributor"},
        }

    def complete_manifest(self):
        return {"samples": [
            self.sample("train-1", "train"),
            self.sample("validation-1", "validation"),
            self.sample("test-1", "test"),
        ]}

    def test_complete_real_world_dataset_passes(self):
        report = audit(self.complete_manifest(), self.root, self.thresholds)
        self.assertEqual(report["status"], "ready_for_real_world_evaluation")
        self.assertEqual(report["real_world_samples"], 3)

    def test_synthetic_only_dataset_fails(self):
        sample = self.sample("synthetic-1", "train")
        sample["metadata"] = {"generator": "synthetic-v1"}
        report = audit({"samples": [sample]}, self.root, {"train": 0, "validation": 0, "test": 0})
        self.assertEqual(report["status"], "not_ready")
        self.assertTrue(any("no real-world samples" in error for error in report["errors"]))

    def test_missing_asset_fails(self):
        manifest = self.complete_manifest()
        manifest["samples"][0]["skin"]["path"] = "missing.png"
        report = audit(manifest, self.root, self.thresholds)
        self.assertTrue(any("skin.path does not exist" in error for error in report["errors"]))

    def test_path_traversal_fails(self):
        manifest = self.complete_manifest()
        manifest["samples"][0]["image"]["path"] = "../outside.png"
        report = audit(manifest, self.root, self.thresholds)
        self.assertTrue(any("must stay inside" in error for error in report["errors"]))

    def test_source_group_cannot_cross_splits(self):
        manifest = self.complete_manifest()
        manifest["samples"][1]["sourceGroupId"] = manifest["samples"][0]["sourceGroupId"]
        report = audit(manifest, self.root, self.thresholds)
        self.assertTrue(any("appears in train and validation" in error for error in report["errors"]))

    def test_malformed_metadata_and_license_fail_cleanly(self):
        manifest = self.complete_manifest()
        manifest["samples"][0]["metadata"] = "not-an-object"
        manifest["samples"][0]["license"] = "not-an-object"
        report = audit(manifest, self.root, self.thresholds)
        self.assertTrue(any("metadata must be an object" in error for error in report["errors"]))
        self.assertTrue(any("license must be an object" in error for error in report["errors"]))


if __name__ == "__main__":
    unittest.main()

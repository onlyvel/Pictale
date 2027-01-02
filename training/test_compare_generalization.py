#!/usr/bin/env python3
"""Dependency-free tests for PICTALE generalization report comparison."""
from __future__ import annotations

import unittest

from compare_generalization import compare


def report(*, real: bool, score: float = 0.9) -> dict:
    return {
        "split": "test",
        "real_world_acceptance_requested": real,
        "synthetic_samples": 0 if real else 50,
        "real_world_samples": 20 if real else 0,
        "models": [{
            "model_id": "pictale-segmentation",
            "model_version": "0.1.0",
            "mean_foreground_iou": score,
            "acceptance": "pass",
            "evaluated_samples": 20 if real else 50,
            "failed_classes": [],
        }],
    }


class GeneralizationComparisonTests(unittest.TestCase):
    def test_reports_gap(self) -> None:
        result = compare(report(real=False, score=0.95), report(real=True, score=0.75))
        self.assertAlmostEqual(result["models"][0]["generalization_gap"], 0.20)
        self.assertEqual(result["real_world_samples"], 20)

    def test_rejects_synthetic_data_in_real_report(self) -> None:
        invalid = report(real=True)
        invalid["synthetic_samples"] = 1
        with self.assertRaisesRegex(ValueError, "real-world samples only"):
            compare(report(real=False), invalid)

    def test_requires_same_split(self) -> None:
        invalid = report(real=True)
        invalid["split"] = "validation"
        with self.assertRaisesRegex(ValueError, "same held-out split"):
            compare(report(real=False), invalid)

    def test_requires_matching_model_identity(self) -> None:
        invalid = report(real=True)
        invalid["models"][0]["model_version"] = "0.2.0"
        with self.assertRaisesRegex(ValueError, "same model IDs"):
            compare(report(real=False), invalid)


if __name__ == "__main__":
    unittest.main()

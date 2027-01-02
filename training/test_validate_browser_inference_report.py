import unittest

from validate_browser_inference_report import validate_report


def sample_report():
    return {
        "schemaVersion": 1,
        "generatedAt": "2027-01-02T02:00:00.000Z",
        "model": {"id": "pictale-test", "version": "0.1.0"},
        "backend": "wasm",
        "browser": {"userAgent": "test browser", "hardwareConcurrency": 4, "crossOriginIsolated": False},
        "sourceImage": {"width": 2, "height": 2},
        "diagnostics": {
            "confidenceKind": "softmax",
            "meanConfidence": 0.9,
            "lowConfidenceFraction": 0.1,
            "classPixelCounts": {"background": 2, "hair": 1, "clothing": 1},
            "performance": {
                "sessionCreationMs": 1.0, "preprocessingMs": 2.0, "inferenceMs": 3.0,
                "postprocessMs": 1.0, "totalMs": 7.0, "wasmThreads": 2,
            },
        },
        "reviewRequired": True,
        "note": "Review masks against source image.",
    }


class BrowserInferenceReportTests(unittest.TestCase):
    def test_valid_softmax_report(self):
        result = validate_report(sample_report())
        self.assertEqual(result["status"], "valid")
        self.assertTrue(result["review_required"])
        self.assertFalse(result["accuracy_claim"])

    def test_unavailable_confidence_must_be_null(self):
        report = sample_report()
        report["diagnostics"]["confidenceKind"] = "unavailable"
        report["diagnostics"]["meanConfidence"] = None
        report["diagnostics"]["lowConfidenceFraction"] = None
        self.assertEqual(validate_report(report)["status"], "valid")

    def test_rejects_pixel_count_mismatch(self):
        report = sample_report()
        report["diagnostics"]["classPixelCounts"]["background"] = 1
        with self.assertRaisesRegex(ValueError, "pixel count"):
            validate_report(report)

    def test_rejects_false_review_flag(self):
        report = sample_report()
        report["reviewRequired"] = False
        with self.assertRaisesRegex(ValueError, "reviewRequired"):
            validate_report(report)

    def test_rejects_non_finite_timing(self):
        report = sample_report()
        report["diagnostics"]["performance"]["totalMs"] = float("nan")
        with self.assertRaisesRegex(ValueError, "totalMs"):
            validate_report(report)


if __name__ == "__main__":
    unittest.main()

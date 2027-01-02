import unittest

from benchmark_browser_inference import benchmark


def report(backend="wasm", agent="Android Chrome", cores=8, inference=100, total=180,
           model_id="pictale-demo", version="1.0", width=2, height=2):
    return {
        "schemaVersion": 1,
        "generatedAt": "2027-01-02T02:00:00.000Z",
        "model": {"id": model_id, "version": version},
        "backend": backend,
        "browser": {"userAgent": agent, "hardwareConcurrency": cores, "crossOriginIsolated": True},
        "sourceImage": {"width": width, "height": height},
        "diagnostics": {
            "confidenceKind": "softmax", "meanConfidence": 0.9, "lowConfidenceFraction": 0.1,
            "classPixelCounts": {"background": 2, "hair": 1, "clothing": 1},
            "performance": {
                "sessionCreationMs": 10, "preprocessingMs": 20, "inferenceMs": inference,
                "postprocessMs": 10, "totalMs": total, "wasmThreads": 4,
            },
        },
        "reviewRequired": True, "note": "Review required.",
    }


class BrowserBenchmarkTests(unittest.TestCase):
    def test_passes_repeated_runs_under_threshold(self):
        result = benchmark([(str(i), report(inference=100 + i, total=180 + i)) for i in range(5)],
                           5, 1500, 2500)
        self.assertEqual(result["status"], "pass")
        self.assertEqual(result["groups"][0]["run_count"], 5)

    def test_fails_when_too_few_runs(self):
        result = benchmark([("one", report())], 5, 1500, 2500)
        self.assertEqual(result["status"], "fail")
        self.assertFalse(result["groups"][0]["gates"]["minimum_runs"]["pass"])

    def test_fails_p95_latency_gate(self):
        runs = [(str(i), report(inference=2000, total=3000)) for i in range(5)]
        result = benchmark(runs, 5, 1500, 2500)
        self.assertEqual(result["status"], "fail")
        self.assertFalse(result["groups"][0]["gates"]["inference_p95_ms"]["pass"])

    def test_separates_backends_and_devices(self):
        runs = [(f"wasm{i}", report(backend="wasm")) for i in range(5)]
        runs += [(f"gpu{i}", report(backend="webgpu")) for i in range(5)]
        runs += [(f"other{i}", report(agent="Other browser")) for i in range(5)]
        result = benchmark(runs, 5, 1500, 2500)
        self.assertEqual(result["group_count"], 3)

    def test_separates_source_dimensions(self):
        runs = [(f"small{i}", report(width=2, height=2)) for i in range(5)]
        runs += [(f"large{i}", report(width=4, height=4)) for i in range(5)]
        result = benchmark(runs, 5, 1500, 2500)
        self.assertEqual(result["group_count"], 2)
        self.assertEqual({(g["source_image"]["width"], g["source_image"]["height"]) for g in result["groups"]}, {(2, 2), (4, 4)})

    def test_rejects_zero_min_runs(self):
        with self.assertRaisesRegex(ValueError, "min_runs"):
            benchmark([("one", report())], 0, 1500, 2500)


if __name__ == "__main__":
    unittest.main()

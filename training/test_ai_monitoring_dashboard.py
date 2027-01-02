import json, tempfile, unittest
from pathlib import Path
from ai_monitoring_dashboard import load_report, summarize, render_html

class MonitoringDashboardTests(unittest.TestCase):
    def test_aggregates_only_supplied_metrics(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "profile.json"
            path.write_text(json.dumps({"status":"profiled","provider":"CPUExecutionProvider","latency_ms":{"mean":12.5,"p95":15.0}}))
            data = summarize([load_report("cpu=" + str(path))])
            self.assertEqual(data["report_count"], 1)
            self.assertEqual(data["reports"][0]["mean_latency_ms"], 12.5)
            self.assertIsNone(data["reports"][0]["mean_iou"])
            self.assertIn("Synthetic metrics", data["notice"])
            self.assertIn("12.5", render_html(data))

    def test_rejects_non_object_report(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "bad.json"
            path.write_text("[]")
            with self.assertRaises(ValueError):
                load_report("bad=" + str(path))

if __name__ == "__main__":
    unittest.main()

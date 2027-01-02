import json, tempfile, unittest, zipfile
from pathlib import Path
from package_browser_qa_evidence import package, validate_bundle

def sample_report(backend="wasm", inference=30):
    return {"schemaVersion":1,"generatedAt":"2027-01-02T02:00:00Z",
      "model":{"id":"pictale-test","version":"1.0"},"backend":backend,
      "browser":{"userAgent":"Android Chrome QA","hardwareConcurrency":8,"crossOriginIsolated":True},
      "sourceImage":{"width":2,"height":2},
      "diagnostics":{"confidenceKind":"softmax","meanConfidence":0.9,"lowConfidenceFraction":0.1,
        "classPixelCounts":{"background":2,"hair":1,"clothing":1},
        "performance":{"sessionCreationMs":2,"preprocessingMs":3,"inferenceMs":inference,
          "postprocessMs":2,"totalMs":inference+7,"wasmThreads":4}},
      "reviewRequired":True,"note":"Human mask review required."}

def benchmark_json():
    return {"schema_version":1,"report_count":1,"group_count":1,"status":"pass","accuracy_claim":False,
      "groups":[{"status":"pass"}],"thresholds":{"minimum_runs_per_device_backend_model":1,
      "maximum_p95_inference_ms":1500,"maximum_p95_total_ms":2500}}

class BrowserEvidenceTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(); self.root=Path(self.tmp.name)
        self.report=self.root/"run.json"; self.report.write_text(json.dumps(sample_report()))
        self.bench=self.root/"bench.json"; self.bench.write_text(json.dumps(benchmark_json()))
        self.bundle=self.root/"evidence.zip"
        package([("android-wasm-1",self.report)],self.bench,self.bundle)
    def tearDown(self): self.tmp.cleanup()
    def test_valid_bundle(self):
        result=validate_bundle(self.bundle)
        self.assertEqual(result["status"],"valid")
        self.assertFalse(result["accuracy_claim"])
    def test_rejects_tampered_report(self):
        changed=self.root/"tampered.zip"
        with zipfile.ZipFile(self.bundle) as src, zipfile.ZipFile(changed,"w") as dst:
            for item in src.infolist():
                data=src.read(item.filename)
                if item.filename.startswith("reports/"): data+=b" "
                dst.writestr(item.filename,data)
        with self.assertRaisesRegex(ValueError,"SHA-256"):
            validate_bundle(changed)
    def test_rejects_missing_benchmark(self):
        changed=self.root/"missing.zip"
        with zipfile.ZipFile(self.bundle) as src, zipfile.ZipFile(changed,"w") as dst:
            for item in src.infolist():
                if item.filename!="benchmark/browser-inference-benchmark.json":
                    dst.writestr(item.filename,src.read(item.filename))
        with self.assertRaisesRegex(ValueError,"Benchmark"):
            validate_bundle(changed)
    def test_rejects_unmanifested_file(self):
        changed=self.root/"extra.zip"
        with zipfile.ZipFile(self.bundle) as src, zipfile.ZipFile(changed,"w") as dst:
            for item in src.infolist(): dst.writestr(item.filename,src.read(item.filename))
            dst.writestr("private/source-image.png",b"not allowed")
        with self.assertRaisesRegex(ValueError,"unmanifested"):
            validate_bundle(changed)
    def test_rejects_unsafe_archive_path(self):
        changed=self.root/"unsafe.zip"
        with zipfile.ZipFile(changed,"w") as dst: dst.writestr("../escape",b"x")
        with self.assertRaisesRegex(ValueError,"Unsafe"):
            validate_bundle(changed)
    def test_rejects_invalid_report_during_packaging(self):
        bad=self.root/"bad.json"; value=sample_report(); value["reviewRequired"]=False
        bad.write_text(json.dumps(value))
        with self.assertRaisesRegex(ValueError,"reviewRequired"):
            package([("bad",bad)],self.bench,self.root/"bad.zip")

if __name__=="__main__": unittest.main()

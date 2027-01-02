import json,tempfile,unittest,zipfile
from pathlib import Path
from accept_browser_qa_evidence import accept

def report(i):
 return {"schemaVersion":1,"generatedAt":"2027-01-02T02:00:00Z","model":{"id":"pictale-test","version":"1.0"},"backend":"wasm",
 "browser":{"userAgent":"Mozilla/5.0 Android Chrome","hardwareConcurrency":8,"crossOriginIsolated":True},
 "sourceImage":{"width":2,"height":2},"diagnostics":{"confidenceKind":"softmax","meanConfidence":.9,"lowConfidenceFraction":.1,
 "classPixelCounts":{"background":2,"hair":1,"clothing":1},"performance":{"sessionCreationMs":2,"preprocessingMs":3,"inferenceMs":30+i,"postprocessMs":2,"totalMs":37+i,"wasmThreads":4}},
 "reviewRequired":True,"note":"Manual review required."}

class BrowserAcceptanceTests(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory(); self.root=Path(self.tmp.name); self.bundle=self.root/"qa.zip"
  labels=[f"run-{i}" for i in range(5)]; reports={label:report(i) for i,label in enumerate(labels)}
  manifest={"schema_version":1,"evidence_type":"pictale-browser-qa","report_count":5,"review_required":True,"accuracy_claim":False,
   "reports":[{"label":label,"path":f"reports/{label}.json","sha256":"placeholder","model":reports[label]["model"],"backend":reports[label]["backend"],"source_width":2,"source_height":2} for label in labels],
   "benchmark":{"path":"benchmark/bench.json","sha256":"placeholder","status":"pass"}}
  groups=[{"model":{"id":"pictale-test","version":"1.0"},"backend":"wasm","device":reports[labels[0]]["browser"],
   "source_image":{"width":2,"height":2},"run_count":5,"run_labels":labels,
   "latency_ms":{"inference_p95":34,"total_p95":41},"status":"pass"}]
  benchmark={"schema_version":1,"report_count":5,"group_count":1,"status":"pass","accuracy_claim":False,"groups":groups}
  # Build a correctly hashed fixture archive using the same public bundle contract.
  import hashlib
  entries=[]
  for label in labels:
   raw=json.dumps(reports[label]).encode()
   entries.append((f"reports/{label}.json",raw))
   manifest["reports"][labels.index(label)]["sha256"]=hashlib.sha256(raw).hexdigest()
  bench_raw=json.dumps(benchmark).encode()
  manifest["benchmark"]["sha256"]=hashlib.sha256(bench_raw).hexdigest()
  with zipfile.ZipFile(self.bundle,"w") as z:
   for path,raw in entries:z.writestr(path,raw)
   z.writestr("benchmark/bench.json",bench_raw)
   z.writestr("evidence-manifest.json",json.dumps(manifest))
 def tearDown(self):self.tmp.cleanup()
 def test_accepts_passing_five_run_group(self):
  self.assertEqual(accept(self.bundle)["status"],"pass")
 def test_blocks_failed_benchmark(self):
  self._change_benchmark(lambda b:b.update(status="fail"))
  self.assertEqual(accept(self.bundle)["status"],"blocked")
 def test_blocks_too_few_runs(self):
  self.assertEqual(accept(self.bundle,min_runs=6)["status"],"blocked")
 def test_blocks_latency(self):
  self._change_benchmark(lambda b:b["groups"][0]["latency_ms"].update(inference_p95=1600))
  self.assertEqual(accept(self.bundle)["status"],"blocked")
 def test_blocks_headless(self):
  self._change_report(lambda r:r["browser"].update(userAgent="HeadlessChrome"))
  self.assertEqual(accept(self.bundle)["status"],"blocked")
 def _rewrite(self,change):
  temp=self.root/"new.zip"
  with zipfile.ZipFile(self.bundle) as src:
   manifest=json.loads(src.read("evidence-manifest.json")); data={n:src.read(n) for n in src.namelist() if n!="evidence-manifest.json"}
  change(manifest,data)
  import hashlib
  for item in manifest["reports"]:item["sha256"]=hashlib.sha256(data[item["path"]]).hexdigest()
  bench_path=manifest["benchmark"]["path"]; manifest["benchmark"]["sha256"]=hashlib.sha256(data[bench_path]).hexdigest()
  with zipfile.ZipFile(temp,"w") as dst:
   for n,raw in data.items():dst.writestr(n,raw)
   dst.writestr("evidence-manifest.json",json.dumps(manifest))
  temp.replace(self.bundle)
 def _change_benchmark(self,fn):
  def change(m,d):
   b=json.loads(d[m["benchmark"]["path"]]);fn(b);d[m["benchmark"]["path"]]=json.dumps(b).encode();m["benchmark"]["status"]=b["status"]
  self._rewrite(change)
 def _change_report(self,fn):
  def change(m,d):
   item=m["reports"][0];r=json.loads(d[item["path"]]);fn(r);d[item["path"]]=json.dumps(r).encode()
  self._rewrite(change)
if __name__=="__main__":unittest.main()

#!/usr/bin/env python3
"""Combine real-world readiness, annotation QA, split, test and browser evidence."""
import argparse,hashlib,json
from pathlib import Path
def build(paths):
 evidence={}; hashes={}; errors=[]
 for name,path in paths.items():
  try:
   data=json.loads(path.read_text(encoding="utf-8"))
   if not isinstance(data,dict): raise ValueError("expected JSON object")
   evidence[name]=data; hashes[name]={"path":str(path),"sha256":hashlib.sha256(path.read_bytes()).hexdigest()}
  except Exception as exc: errors.append(f"{name}: {exc}")
 expected={"readiness":"ready_for_real_world_evaluation","annotations":"pass","splits":"pass"}
 for name,status in expected.items():
  if name in evidence and evidence[name].get("status")!=status: errors.append(f"{name} status must be {status}")
 if "evaluation" in evidence:
  ev=evidence["evaluation"]
  if ev.get("split") not in (None,"test"): errors.append("evaluation must use held-out test split")
  if not ev.get("metrics") and not ev.get("per_class") and not ev.get("class_metrics") and ev.get("mean_iou") is None: errors.append("evaluation lacks metrics")
 else: errors.append("missing evaluation evidence")
 if "browser" not in evidence: errors.append("missing target-browser benchmark evidence")
 elif evidence["browser"].get("status") not in ("pass","passed","valid","validated"):
  errors.append("browser benchmark status is not accepted")
 return {"status":"pass" if not errors else "blocked","evidence_hashes":hashes,"checks":{k:v.get("status","present") for k,v in evidence.items()},"errors":errors,"limitations":["Presence and declared statuses are checked; consent, reviewer honesty, semantic truth and device identity are not independently verified.","A pass is not automatic production deployment approval."]}
def main():
 p=argparse.ArgumentParser(description=__doc__)
 for key in ("readiness","annotations","splits","evaluation","browser"): p.add_argument("--"+key,type=Path,required=True)
 p.add_argument("--output",type=Path,default=Path("artifacts/real-world-acceptance-summary.json")); a=p.parse_args()
 r=build({k:getattr(a,k) for k in ("readiness","annotations","splits","evaluation","browser")}); a.output.parent.mkdir(parents=True,exist_ok=True); a.output.write_text(json.dumps(r,indent=2)+"\\n"); print(json.dumps(r,indent=2)); raise SystemExit(0 if r["status"]=="pass" else 2)
if __name__=="__main__": main()

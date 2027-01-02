#!/usr/bin/env python3
"""Apply a fail-closed acceptance policy to a packaged PICTALE browser QA evidence ZIP."""
from __future__ import annotations
import argparse, json, zipfile
from pathlib import Path
from package_browser_qa_evidence import validate_bundle

def accept(bundle: Path, min_runs: int = 5, max_inference_p95_ms: float = 1500,
           max_total_p95_ms: float = 2500, reject_headless: bool = True) -> dict:
    if min_runs < 1 or max_inference_p95_ms < 0 or max_total_p95_ms < 0:
        raise ValueError("Acceptance thresholds must be non-negative and min_runs >= 1.")
    integrity=validate_bundle(bundle)
    with zipfile.ZipFile(bundle) as archive:
        manifest=json.loads(archive.read("evidence-manifest.json"))
        reports={}
        for item in manifest["reports"]:
            reports[item["label"]]=json.loads(archive.read(item["path"]))
        bench=json.loads(archive.read(manifest["benchmark"]["path"]))
    failures=[]
    if bench.get("status")!="pass": failures.append("Benchmark overall status is not pass.")
    groups=bench.get("groups")
    if not isinstance(groups,list) or not groups: failures.append("Benchmark contains no device/backend groups.")
    seen=[]
    for index,group in enumerate(groups if isinstance(groups,list) else []):
        prefix=f"group[{index}]"
        labels=group.get("run_labels")
        if not isinstance(labels,list) or not labels: failures.append(f"{prefix}: run_labels missing.")
        else:
            for label in labels:
                if label in seen: failures.append(f"{prefix}: duplicate report label {label}.")
                seen.append(label)
                report=reports.get(label)
                if report is None:
                    failures.append(f"{prefix}: report {label} is not in evidence package.")
                    continue
                model=group.get("model",{})
                browser=report.get("browser",{})
                source=report.get("sourceImage",{})
                if report.get("model")!={"id":model.get("id"),"version":model.get("version")}:
                    failures.append(f"{prefix}: model identity mismatch for {label}.")
                if report.get("backend")!=group.get("backend"):
                    failures.append(f"{prefix}: backend mismatch for {label}.")
                device=group.get("device",{})
                if browser.get("userAgent")!=device.get("userAgent") or browser.get("hardwareConcurrency")!=device.get("hardwareConcurrency") or browser.get("crossOriginIsolated")!=device.get("crossOriginIsolated"):
                    failures.append(f"{prefix}: browser metadata mismatch for {label}.")
                dimensions=group.get("source_image",{})
                if source.get("width")!=dimensions.get("width") or source.get("height")!=dimensions.get("height"):
                    failures.append(f"{prefix}: source dimensions mismatch for {label}.")
                if reject_headless and any(token in str(browser.get("userAgent","")).lower() for token in ("headless","jsdom","happy-dom")):
                    failures.append(f"{prefix}: automated headless browser is not accepted as target-device evidence.")
        run_count=group.get("run_count",0)
        if not isinstance(run_count,int) or isinstance(run_count,bool) or run_count<min_runs:
            failures.append(f"{prefix}: requires at least {min_runs} runs.")
        latency=group.get("latency_ms",{})
        if not isinstance(latency,dict):
            failures.append(f"{prefix}: latency metrics missing.")
        else:
            for key,limit in (("inference_p95",max_inference_p95_ms),("total_p95",max_total_p95_ms)):
                value=latency.get(key)
                if not isinstance(value,(int,float)) or isinstance(value,bool) or value>limit:
                    failures.append(f"{prefix}: {key} exceeds {limit} ms or is invalid.")
        if group.get("status")!="pass": failures.append(f"{prefix}: benchmark group status is not pass.")
    if sorted(seen)!=sorted(reports): failures.append("Benchmark run labels do not exactly cover packaged reports.")
    return {"status":"pass" if not failures else "blocked","integrity":integrity,
            "report_count":len(reports),"group_count":len(groups) if isinstance(groups,list) else 0,
            "policy":{"minimum_runs_per_group":min_runs,"maximum_inference_p95_ms":max_inference_p95_ms,
                      "maximum_total_p95_ms":max_total_p95_ms,"headless_rejected":reject_headless},
            "failures":failures,"accuracy_claim":False,
            "message":"Browser runtime acceptance passed for supplied evidence only; segmentation accuracy and device provenance are not proven." if not failures else "Browser QA acceptance blocked; resolve every failure and rerun target-device tests."}

def main()->int:
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("bundle",type=Path)
    parser.add_argument("--min-runs",type=int,default=5)
    parser.add_argument("--max-inference-p95-ms",type=float,default=1500)
    parser.add_argument("--max-total-p95-ms",type=float,default=2500)
    parser.add_argument("--allow-headless",action="store_true")
    parser.add_argument("--output",type=Path)
    args=parser.parse_args()
    try: result=accept(args.bundle,args.min_runs,args.max_inference_p95_ms,args.max_total_p95_ms,not args.allow_headless)
    except (OSError,ValueError,KeyError,TypeError,json.JSONDecodeError,zipfile.BadZipFile) as exc:
        parser.exit(2,f"Browser QA acceptance error: {exc}\n")
    rendered=json.dumps(result,indent=2)
    if args.output:
        args.output.parent.mkdir(parents=True,exist_ok=True); args.output.write_text(rendered+"\n",encoding="utf-8")
    print(rendered)
    return 0 if result["status"]=="pass" else 2
if __name__=="__main__": raise SystemExit(main())

#!/usr/bin/env python3
"""Package validated browser QA reports and benchmark with SHA-256 integrity metadata."""
from __future__ import annotations
import argparse, hashlib, json, zipfile
from pathlib import Path, PurePosixPath
from validate_browser_inference_report import validate_report

def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()

def package(reports: list[tuple[str, Path]], benchmark_path: Path, output: Path) -> dict:
    if not reports:
        raise ValueError("At least one browser report is required.")
    names=set()
    payloads={}
    entries=[]
    for label,path in reports:
        if not label or label in names or "/" in label or "\\" in label:
            raise ValueError(f"Invalid or duplicate report label: {label}")
        names.add(label)
        raw=path.read_bytes()
        report=json.loads(raw.decode("utf-8"))
        summary=validate_report(report)
        arc=f"reports/{label}.json"
        payloads[arc]=raw
        entries.append({"label":label,"path":arc,"sha256":digest(raw),"model":summary["model"],
                        "backend":summary["backend"],"source_width":summary["source_width"],
                        "source_height":summary["source_height"]})
    bench_raw=benchmark_path.read_bytes()
    bench=json.loads(bench_raw.decode("utf-8"))
    if bench.get("schema_version") != 1 or not isinstance(bench.get("groups"),list):
        raise ValueError("Benchmark JSON schema is invalid.")
    if bench.get("report_count") != len(reports):
        raise ValueError("Benchmark report_count does not match supplied reports.")
    if bench.get("status") not in ("pass","fail") or bench.get("accuracy_claim") is not False:
        raise ValueError("Benchmark must include an explicit status and accuracy_claim=false.")
    bench_path="benchmark/browser-inference-benchmark.json"
    payloads[bench_path]=bench_raw
    manifest={"schema_version":1,"evidence_type":"pictale-browser-qa","report_count":len(entries),
              "benchmark":{"path":bench_path,"sha256":digest(bench_raw),"status":bench["status"]},
              "reports":entries,"review_required":True,"accuracy_claim":False,
              "limitations":["Evidence integrity does not establish model accuracy.",
                             "Browser reports must originate from documented real target-device runs.",
                             "Do not include source images, personal data, or private consent documents."]}
    payloads["evidence-manifest.json"]=(json.dumps(manifest,indent=2)+"\n").encode()
    output.parent.mkdir(parents=True,exist_ok=True)
    with zipfile.ZipFile(output,"w",compression=zipfile.ZIP_DEFLATED) as archive:
        for name,data in sorted(payloads.items()):
            archive.writestr(name,data)
    return {"status":"packaged","output":str(output),"files":len(payloads),"report_count":len(entries),
            "benchmark_status":bench["status"]}

def validate_bundle(bundle: Path) -> dict:
    with zipfile.ZipFile(bundle) as archive:
        infos=archive.infolist()
        names=[i.filename for i in infos]
        if len(names)!=len(set(names)):
            raise ValueError("Bundle contains duplicate paths.")
        for name in names:
            p=PurePosixPath(name)
            if p.is_absolute() or ".." in p.parts or "\\" in name or name.endswith("/"):
                raise ValueError(f"Unsafe archive path: {name}")
        if "evidence-manifest.json" not in names:
            raise ValueError("Evidence manifest is missing.")
        manifest=json.loads(archive.read("evidence-manifest.json"))
        if manifest.get("schema_version")!=1 or manifest.get("evidence_type")!="pictale-browser-qa":
            raise ValueError("Unsupported evidence manifest.")
        if manifest.get("review_required") is not True or manifest.get("accuracy_claim") is not False:
            raise ValueError("Evidence must remain review-required and make no accuracy claim.")
        expected={"evidence-manifest.json"}
        for item in manifest.get("reports",[]):
            path=item.get("path","")
            if path not in names or not path.startswith("reports/") or path in expected:
                raise ValueError("Missing, invalid, or duplicate report path.")
            raw=archive.read(path)
            if digest(raw)!=item.get("sha256"):
                raise ValueError(f"SHA-256 mismatch: {path}")
            summary=validate_report(json.loads(raw.decode("utf-8")))
            if summary["model"]!=item.get("model") or summary["backend"]!=item.get("backend"):
                raise ValueError(f"Report metadata mismatch: {path}")
            expected.add(path)
        bench=manifest.get("benchmark",{})
        path=bench.get("path","")
        if path not in names or path in expected or not path.startswith("benchmark/"):
            raise ValueError("Benchmark file is missing or invalid.")
        raw=archive.read(path)
        if digest(raw)!=bench.get("sha256"):
            raise ValueError("Benchmark SHA-256 mismatch.")
        data=json.loads(raw.decode("utf-8"))
        if data.get("schema_version")!=1 or data.get("status")!=bench.get("status"):
            raise ValueError("Benchmark metadata mismatch.")
        if data.get("accuracy_claim") is not False:
            raise ValueError("Benchmark must not claim accuracy.")
        expected.add(path)
        if set(names)!=expected:
            raise ValueError("Bundle contains unmanifested files.")
        if manifest.get("report_count")!=len(manifest.get("reports",[])) or data.get("report_count")!=len(manifest.get("reports",[])):
            raise ValueError("Report count mismatch.")
    return {"status":"valid","report_count":len(manifest["reports"]),
            "benchmark_status":data["status"],"files":len(names),"accuracy_claim":False}

def main()->int:
    parser=argparse.ArgumentParser(description=__doc__)
    sub=parser.add_subparsers(dest="command",required=True)
    pack=sub.add_parser("package")
    pack.add_argument("--report",action="append",required=True,metavar="LABEL=PATH")
    pack.add_argument("--benchmark",type=Path,required=True)
    pack.add_argument("--output",type=Path,required=True)
    check=sub.add_parser("validate")
    check.add_argument("bundle",type=Path)
    args=parser.parse_args()
    try:
        if args.command=="package":
            specs=[]
            for spec in args.report:
                if "=" not in spec: raise ValueError("Reports must use LABEL=PATH.")
                label,path=spec.split("=",1)
                specs.append((label.strip(),Path(path)))
            result=package(specs,args.benchmark,args.output)
        else: result=validate_bundle(args.bundle)
    except (OSError,ValueError,KeyError,TypeError,json.JSONDecodeError,zipfile.BadZipFile) as exc:
        parser.exit(2,f"Browser QA evidence error: {exc}\n")
    print(json.dumps(result,indent=2))
    return 0
if __name__=="__main__": raise SystemExit(main())

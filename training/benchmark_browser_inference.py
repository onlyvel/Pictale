#!/usr/bin/env python3
"""Aggregate repeated PICTALE browser inference reports and apply explicit QA gates."""
from __future__ import annotations

import argparse
import json
import math
import statistics
from collections import defaultdict
from pathlib import Path
from typing import Any

from validate_browser_inference_report import validate_report


def percentile(values: list[float], quantile: float) -> float:
    ordered = sorted(values)
    if not ordered:
        raise ValueError("Cannot calculate a percentile without measurements.")
    if len(ordered) == 1:
        return ordered[0]
    position = (len(ordered) - 1) * quantile
    lower = math.floor(position)
    upper = math.ceil(position)
    if lower == upper:
        return ordered[lower]
    return ordered[lower] * (upper - position) + ordered[upper] * (position - lower)


def load_spec(spec: str) -> tuple[str, dict[str, Any]]:
    if "=" not in spec:
        raise ValueError(f"Report must use LABEL=PATH syntax: {spec}")
    label, raw_path = spec.split("=", 1)
    if not label.strip() or not raw_path.strip():
        raise ValueError(f"Report label and path must be non-empty: {spec}")
    path = Path(raw_path)
    report = json.loads(path.read_text(encoding="utf-8"))
    validate_report(report)
    return label.strip(), report


def benchmark(reports: list[tuple[str, dict[str, Any]]], min_runs: int,
              max_p95_inference_ms: float, max_p95_total_ms: float) -> dict[str, Any]:
    require_min = min_runs >= 1
    if not require_min:
        raise ValueError("min_runs must be at least 1.")
    groups: dict[tuple[Any, ...], list[tuple[str, dict[str, Any]]]] = defaultdict(list)
    for label, report in reports:
        browser = report["browser"]
        key = (
            report["model"]["id"], report["model"]["version"], report["backend"],
            browser["userAgent"], browser["hardwareConcurrency"], browser["crossOriginIsolated"],
            report["sourceImage"]["width"], report["sourceImage"]["height"],
        )
        groups[key].append((label, report))

    results = []
    for key, entries in sorted(groups.items(), key=lambda item: str(item[0])):
        model_id, model_version, backend, user_agent, cores, isolated, source_width, source_height = key
        inference = [float(report["diagnostics"]["performance"]["inferenceMs"]) for _, report in entries]
        total = [float(report["diagnostics"]["performance"]["totalMs"]) for _, report in entries]
        enough = len(entries) >= min_runs
        p95_inference = percentile(inference, .95)
        p95_total = percentile(total, .95)
        inference_pass = p95_inference <= max_p95_inference_ms
        total_pass = p95_total <= max_p95_total_ms
        results.append({
            "model": {"id": model_id, "version": model_version},
            "backend": backend,
            "device": {"userAgent": user_agent, "hardwareConcurrency": cores, "crossOriginIsolated": isolated},
            "source_image": {"width": source_width, "height": source_height},
            "run_count": len(entries),
            "run_labels": [label for label, _ in entries],
            "latency_ms": {
                "inference_mean": statistics.mean(inference),
                "inference_p50": percentile(inference, .50),
                "inference_p95": p95_inference,
                "total_mean": statistics.mean(total),
                "total_p50": percentile(total, .50),
                "total_p95": p95_total,
            },
            "gates": {
                "minimum_runs": {"required": min_runs, "actual": len(entries), "pass": enough},
                "inference_p95_ms": {"maximum": max_p95_inference_ms, "actual": p95_inference, "pass": inference_pass},
                "total_p95_ms": {"maximum": max_p95_total_ms, "actual": p95_total, "pass": total_pass},
            },
            "status": "pass" if enough and inference_pass and total_pass else "fail",
        })
    return {
        "schema_version": 1,
        "report_count": len(reports),
        "group_count": len(results),
        "thresholds": {
            "minimum_runs_per_device_backend_model": min_runs,
            "maximum_p95_inference_ms": max_p95_inference_ms,
            "maximum_p95_total_ms": max_p95_total_ms,
        },
        "groups": results,
        "status": "pass" if results and all(item["status"] == "pass" for item in results) else "fail",
        "accuracy_claim": False,
        "limitations": [
            "Only supplied browser runs are measured; results do not generalize to untested devices or browsers.",
            "Runtime timing gates do not measure segmentation accuracy.",
            "Use identical, permission-cleared test inputs and repeat runs under documented device conditions.",
            "WASM and WebGPU are evaluated as separate groups and must not be pooled.",
        ],
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--report", action="append", required=True, metavar="LABEL=PATH")
    parser.add_argument("--min-runs", type=int, default=5)
    parser.add_argument("--max-p95-inference-ms", type=float, default=1500.0)
    parser.add_argument("--max-p95-total-ms", type=float, default=2500.0)
    parser.add_argument("--output", type=Path, default=Path("artifacts/browser-inference-benchmark.json"))
    args = parser.parse_args()
    if not math.isfinite(args.max_p95_inference_ms) or args.max_p95_inference_ms < 0:
        parser.error("--max-p95-inference-ms must be finite and non-negative.")
    if not math.isfinite(args.max_p95_total_ms) or args.max_p95_total_ms < 0:
        parser.error("--max-p95-total-ms must be finite and non-negative.")
    try:
        reports = [load_spec(spec) for spec in args.report]
        result = benchmark(reports, args.min_runs, args.max_p95_inference_ms, args.max_p95_total_ms)
    except (OSError, json.JSONDecodeError, ValueError) as exc:
        parser.exit(2, f"Cannot benchmark browser reports: {exc}\n")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"status": result["status"], "report_count": result["report_count"],
                      "group_count": result["group_count"], "output": str(args.output)}, indent=2))
    return 0 if result["status"] == "pass" else 2


if __name__ == "__main__":
    raise SystemExit(main())

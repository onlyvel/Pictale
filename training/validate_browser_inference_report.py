#!/usr/bin/env python3
"""Validate PICTALE browser inference QA reports without treating them as accuracy evidence."""
from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
from typing import Any


def require(condition: bool, message: str) -> None:
    if not condition:
        raise ValueError(message)


def finite_nonnegative(value: Any, field: str) -> None:
    require(isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value) and value >= 0,
            f"{field} must be a finite non-negative number.")


def validate_report(report: dict[str, Any]) -> dict[str, Any]:
    require(isinstance(report, dict), "Report must be a JSON object.")
    require(report.get("schemaVersion") == 1, "Unsupported browser report schemaVersion.")
    require(isinstance(report.get("generatedAt"), str) and bool(report["generatedAt"].strip()),
            "generatedAt must be a non-empty ISO timestamp string.")
    model = report.get("model")
    require(isinstance(model, dict) and all(isinstance(model.get(k), str) and model[k].strip() for k in ("id", "version")),
            "model must contain non-empty id and version.")
    require(report.get("backend") in ("wasm", "webgpu"), "backend must be wasm or webgpu.")
    browser = report.get("browser")
    require(isinstance(browser, dict), "browser metadata is missing.")
    require(isinstance(browser.get("userAgent"), str) and bool(browser["userAgent"].strip()),
            "browser.userAgent must be a non-empty string.")
    threads = browser.get("hardwareConcurrency")
    require(threads is None or (isinstance(threads, int) and not isinstance(threads, bool) and threads >= 1),
            "browser.hardwareConcurrency must be null or a positive integer.")
    require(isinstance(browser.get("crossOriginIsolated"), bool), "browser.crossOriginIsolated must be boolean.")
    source = report.get("sourceImage")
    require(isinstance(source, dict), "sourceImage metadata is missing.")
    width, height = source.get("width"), source.get("height")
    require(all(isinstance(v, int) and not isinstance(v, bool) and 1 <= v <= 16384 for v in (width, height)),
            "sourceImage width and height must be integers in [1, 16384].")
    diagnostics = report.get("diagnostics")
    require(isinstance(diagnostics, dict), "diagnostics is missing.")
    require(diagnostics.get("confidenceKind") in ("softmax", "unavailable"), "Invalid confidenceKind.")
    confidence = diagnostics.get("meanConfidence")
    low = diagnostics.get("lowConfidenceFraction")
    if diagnostics["confidenceKind"] == "softmax":
        require(isinstance(confidence, (int, float)) and not isinstance(confidence, bool) and math.isfinite(confidence) and 0 <= confidence <= 1,
                "meanConfidence must be between 0 and 1 for softmax output.")
        require(isinstance(low, (int, float)) and not isinstance(low, bool) and math.isfinite(low) and 0 <= low <= 1,
                "lowConfidenceFraction must be between 0 and 1 for softmax output.")
    else:
        require(confidence is None and low is None, "Confidence values must be null when unavailable.")
    counts = diagnostics.get("classPixelCounts")
    require(isinstance(counts, dict) and counts, "classPixelCounts must be a non-empty object.")
    for label, count in counts.items():
        require(isinstance(label, str) and isinstance(count, int) and not isinstance(count, bool) and count >= 0,
                "classPixelCounts must contain non-negative integer counts.")
    require(sum(counts.values()) == width * height, "classPixelCounts total must equal source image pixel count.")
    performance = diagnostics.get("performance")
    require(isinstance(performance, dict), "performance diagnostics are missing.")
    for field in ("sessionCreationMs", "preprocessingMs", "inferenceMs", "postprocessMs", "totalMs"):
        finite_nonnegative(performance.get(field), f"performance.{field}")
    wasm_threads = performance.get("wasmThreads")
    require(wasm_threads is None or (isinstance(wasm_threads, int) and not isinstance(wasm_threads, bool) and wasm_threads >= 1),
            "performance.wasmThreads must be null or a positive integer.")
    require(report.get("reviewRequired") is True, "reviewRequired must remain true; inference is not an accuracy approval.")
    require(isinstance(report.get("note"), str) and bool(report["note"].strip()), "A review note is required.")
    return {
        "status": "valid",
        "model": model,
        "backend": report["backend"],
        "source_width": width,
        "source_height": height,
        "total_ms": performance["totalMs"],
        "review_required": True,
        "accuracy_claim": False,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("report", type=Path, help="Browser inference report JSON exported by PICTALE.")
    parser.add_argument("--output", type=Path, help="Optional path for a validation summary JSON.")
    args = parser.parse_args()
    try:
        report = json.loads(args.report.read_text(encoding="utf-8"))
        result = validate_report(report)
    except (OSError, json.JSONDecodeError, ValueError) as exc:
        parser.exit(2, f"INVALID browser inference report: {exc}\n")
    rendered = json.dumps(result, indent=2) + "\n"
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(rendered, encoding="utf-8")
    print(rendered, end="")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

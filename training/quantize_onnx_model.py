#!/usr/bin/env python3
"""Create and validate an INT8 dynamic-quantized ONNX model."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
import onnx
import onnxruntime as ort
from onnxruntime.quantization import QuantType, quantize_dynamic


def digest(path: Path) -> str:
    value = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            value.update(chunk)
    return value.hexdigest()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", type=Path, required=True)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--output", type=Path, default=Path("artifacts/pictale-segmentation-int8.onnx"))
    parser.add_argument("--max-mean-absolute-error", type=float, default=0.08)
    args = parser.parse_args()
    if not args.model.is_file() or not args.manifest.is_file():
        raise FileNotFoundError("Input ONNX model and matching manifest are required.")
    if args.max_mean_absolute_error < 0:
        raise ValueError("Error tolerance must be non-negative.")

    source_manifest = json.loads(args.manifest.read_text(encoding="utf-8"))
    args.output.parent.mkdir(parents=True, exist_ok=True)
    quantize_dynamic(
        model_input=str(args.model),
        model_output=str(args.output),
        weight_type=QuantType.QInt8,
        per_channel=True,
        reduce_range=False,
    )
    onnx.checker.check_model(str(args.output))

    options = ort.SessionOptions()
    original = ort.InferenceSession(str(args.model), sess_options=options, providers=["CPUExecutionProvider"])
    quantized = ort.InferenceSession(str(args.output), sess_options=options, providers=["CPUExecutionProvider"])
    input_meta = original.get_inputs()[0]
    shape = [int(dim) if isinstance(dim, int) else 1 for dim in input_meta.shape]
    rng = np.random.default_rng(42)
    sample = rng.random(shape, dtype=np.float32)
    baseline = np.asarray(original.run(None, {input_meta.name: sample})[0], dtype=np.float32)
    candidate_meta = quantized.get_inputs()[0]
    candidate = np.asarray(quantized.run(None, {candidate_meta.name: sample})[0], dtype=np.float32)
    if baseline.shape != candidate.shape:
        raise RuntimeError(f"Quantized output shape changed: {baseline.shape} != {candidate.shape}")
    if not np.isfinite(candidate).all():
        raise RuntimeError("Quantized model output contains NaN or Infinity.")
    mae = float(np.mean(np.abs(baseline - candidate)))
    max_error = float(np.max(np.abs(baseline - candidate)))
    if mae > args.max_mean_absolute_error:
        raise RuntimeError(f"Quantization parity failed: MAE {mae:.6f} exceeds {args.max_mean_absolute_error:.6f}.")

    original_size, quantized_size = args.model.stat().st_size, args.output.stat().st_size
    report = {
        "status": "validated",
        "quantization": "dynamic-int8",
        "source_model": str(args.model),
        "source_sha256": digest(args.model),
        "quantized_model": str(args.output),
        "quantized_sha256": digest(args.output),
        "model_id": source_manifest.get("id", source_manifest.get("model_id")),
        "model_version": source_manifest.get("version", source_manifest.get("model_version")),
        "class_count": len(source_manifest.get("classes", [])),
        "input_contract": source_manifest.get("input"),
        "output_contract": source_manifest.get("output"),
        "source_size_bytes": original_size,
        "quantized_size_bytes": quantized_size,
        "size_reduction_percent": float((1 - quantized_size / original_size) * 100) if original_size else 0,
        "output_shape": list(candidate.shape),
        "parity": {"mean_absolute_error": mae, "max_absolute_error": max_error, "threshold": args.max_mean_absolute_error},
        "limitations": [
            "Dynamic INT8 quantization is weight quantization; actual browser speedup depends on execution provider and operator support.",
            "Numerical parity on one random input is a smoke test, not a semantic accuracy benchmark.",
            "Run the held-out dataset benchmark before considering this artifact for use."
        ]
    }
    report_path = args.output.with_suffix(".quantization-report.json")
    report_path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"status": report["status"], "source_size_bytes": original_size, "quantized_size_bytes": quantized_size, "size_reduction_percent": report["size_reduction_percent"], "mean_absolute_error": mae, "report": str(report_path)}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

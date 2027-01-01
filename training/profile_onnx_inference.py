#!/usr/bin/env python3
"""Profile ONNX model latency, throughput, output stability, and artifact size."""
from __future__ import annotations

import argparse
import hashlib
import json
import statistics
import time
from pathlib import Path

import numpy as np
import onnxruntime as ort


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", type=Path, required=True)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--provider", choices=("cpu", "wasm-not-supported-here"), default="cpu")
    parser.add_argument("--warmup", type=int, default=10)
    parser.add_argument("--iterations", type=int, default=100)
    parser.add_argument("--output", type=Path, default=Path("artifacts/inference-profile.json"))
    args = parser.parse_args()
    if not args.model.is_file() or not args.manifest.is_file():
        raise FileNotFoundError("Model and matching manifest must both exist.")
    if args.warmup < 0 or args.iterations < 1:
        raise ValueError("warmup must be >= 0 and iterations must be >= 1.")

    manifest = json.loads(args.manifest.read_text(encoding="utf-8"))
    if manifest.get("input", {}).get("shape") != [1, 3, 256, 256]:
        raise ValueError("Profiler currently expects PICTALE's [1,3,256,256] input contract.")
    options = ort.SessionOptions()
    options.enable_profiling = True
    session = ort.InferenceSession(str(args.model), sess_options=options, providers=["CPUExecutionProvider"])
    input_meta = session.get_inputs()[0]
    tensor = np.zeros((1, 3, 256, 256), dtype=np.float32)
    feed = {input_meta.name: tensor}

    for _ in range(args.warmup):
        session.run(None, feed)
    timings = []
    first_output = None
    for _ in range(args.iterations):
        start = time.perf_counter()
        outputs = session.run(None, feed)
        timings.append((time.perf_counter() - start) * 1000)
        if first_output is None:
            first_output = np.asarray(outputs[0]).copy()
        elif not np.allclose(first_output, outputs[0], rtol=1e-5, atol=1e-6):
            raise RuntimeError("Inference output is not deterministic for identical inputs.")

    profile_path = session.end_profiling()
    values = np.asarray(timings)
    report = {
        "profile_version": "1.0.0",
        "model_id": manifest.get("id"),
        "model_version": manifest.get("version"),
        "model_path": str(args.model),
        "model_sha256": sha256(args.model),
        "model_size_bytes": args.model.stat().st_size,
        "provider": "CPUExecutionProvider",
        "input_shape": list(tensor.shape),
        "output_shape": list(first_output.shape),
        "warmup_iterations": args.warmup,
        "measured_iterations": args.iterations,
        "latency_ms": {
            "mean": float(statistics.mean(timings)),
            "median": float(statistics.median(timings)),
            "p90": float(np.percentile(values, 90)),
            "p95": float(np.percentile(values, 95)),
            "min": float(np.min(values)),
            "max": float(np.max(values)),
        },
        "throughput_inferences_per_second": float(1000.0 / statistics.mean(timings)),
        "deterministic_output": True,
        "onnxruntime_profile": str(profile_path),
        "limitations": ["CPU measurements do not predict browser WASM or WebGPU latency.", "Zero-valued input is a runtime workload check, not an accuracy test."]
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"status": "profiled", "model_size_bytes": report["model_size_bytes"], "latency_ms": report["latency_ms"], "output": str(args.output)}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

#!/usr/bin/env python3
"""Validate that a PICTALE ONNX model and runtime manifest form a usable bundle."""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
import onnxruntime as ort


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", type=Path, required=True)
    parser.add_argument("--manifest", type=Path, required=True)
    args = parser.parse_args()

    manifest = json.loads(args.manifest.read_text(encoding="utf-8"))
    input_spec = manifest["input"]
    output_spec = manifest["output"]
    classes = manifest["classes"]

    if not isinstance(classes, list) or len(classes) < 2:
        raise ValueError("Manifest must define at least background and one semantic class.")
    ids = [item["id"] for item in classes]
    if ids != list(range(len(classes))) or classes[0]["label"] != "background":
        raise ValueError("Class IDs must be contiguous from zero and class zero must be background.")
    if input_spec["layout"] not in ("NCHW", "NHWC") or output_spec["layout"] not in ("NCHW", "NHWC"):
        raise ValueError("Unsupported tensor layout.")
    if output_spec["kind"] not in ("logits", "class-map"):
        raise ValueError("Unsupported output kind.")

    width, height = int(input_spec["width"]), int(input_spec["height"])
    if width < 1 or height < 1:
        raise ValueError("Input dimensions must be positive.")
    providers = ["CPUExecutionProvider"]
    session = ort.InferenceSession(str(args.model), providers=providers)
    input_name = input_spec.get("name") or session.get_inputs()[0].name
    output_name = output_spec.get("name") or session.get_outputs()[0].name

    inputs = {item.name: item for item in session.get_inputs()}
    outputs = {item.name: item for item in session.get_outputs()}
    if input_name not in inputs:
        raise ValueError(f"Input tensor '{input_name}' not found; available: {list(inputs)}")
    if output_name not in outputs:
        raise ValueError(f"Output tensor '{output_name}' not found; available: {list(outputs)}")

    expected_input = [1, 3, height, width] if input_spec["layout"] == "NCHW" else [1, height, width, 3]
    actual_input = inputs[input_name].shape
    for index, expected in enumerate(expected_input):
        actual = actual_input[index]
        if isinstance(actual, int) and actual > 0 and actual != expected:
            raise ValueError(f"Input shape mismatch: manifest {expected_input}, ONNX {actual_input}")

    tensor = np.zeros(expected_input, dtype=np.float32)
    result = session.run([output_name], {input_name: tensor})[0]
    if result.ndim != 4 or result.shape[0] != 1:
        raise ValueError(f"Expected batch-1 4D segmentation output, received {result.shape}")
    if not np.isfinite(result).all():
        raise ValueError("ONNX smoke inference returned NaN or infinite values.")

    if output_spec["kind"] == "logits":
        channel_axis = 1 if output_spec["layout"] == "NCHW" else 3
        if result.shape[channel_axis] != len(classes):
            raise ValueError(f"Output has {result.shape[channel_axis]} classes; manifest defines {len(classes)}.")
    else:
        channel_axis = 1 if output_spec["layout"] == "NCHW" else 3
        if result.shape[channel_axis] != 1:
            raise ValueError("Class-map output must have exactly one channel.")

    report = {
        "status": "valid",
        "model": str(args.model),
        "model_id": manifest.get("id"),
        "model_version": manifest.get("version"),
        "provider": "CPUExecutionProvider",
        "input": {"name": input_name, "shape": expected_input},
        "output": {"name": output_name, "shape": list(result.shape), "kind": output_spec["kind"]},
        "classes": len(classes),
        "output_finite": True,
    }
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()

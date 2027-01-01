#!/usr/bin/env python3
"""Compare synthetic and real-world PICTALE benchmark reports without mixing splits."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any


def load_report(path: Path) -> dict[str, Any]:
    value = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(value, dict) or not isinstance(value.get("models"), list):
        raise ValueError(f"{path}: expected a benchmark report with a models array")
    return value


def model_index(report: dict[str, Any], label: str) -> dict[tuple[str, str], dict[str, Any]]:
    result: dict[tuple[str, str], dict[str, Any]] = {}
    for item in report["models"]:
        if not isinstance(item, dict):
            raise ValueError(f"{label}: malformed model summary")
        key = (str(item.get("model_id", "")), str(item.get("model_version", "")))
        if not all(key) or key in result:
            raise ValueError(f"{label}: missing or duplicate model identity {key}")
        result[key] = item
    return result


def compare(synthetic: dict[str, Any], real: dict[str, Any]) -> dict[str, Any]:
    if synthetic.get("real_world_acceptance_requested"):
        raise ValueError("Synthetic comparison input must be a synthetic benchmark, not a real-world acceptance run.")
    if int(synthetic.get("real_world_samples", 0)) != 0 or int(synthetic.get("synthetic_samples", -1)) < 1:
        raise ValueError("Synthetic benchmark must contain synthetic samples only.")
    if not real.get("real_world_acceptance_requested"):
        raise ValueError("Real-world benchmark must set real_world_acceptance_requested=true.")
    if int(real.get("synthetic_samples", -1)) != 0 or int(real.get("real_world_samples", 0)) < 1:
        raise ValueError("Real-world benchmark must contain real-world samples only.")
    if synthetic.get("split") != real.get("split"):
        raise ValueError("Benchmark reports must use the same held-out split.")

    left, right = model_index(synthetic, "synthetic"), model_index(real, "real-world")
    if left.keys() != right.keys():
        raise ValueError("Synthetic and real-world reports must contain the same model IDs and versions.")

    models = []
    for key in sorted(left):
        a, b = left[key], right[key]
        synthetic_iou = a.get("mean_foreground_iou")
        real_iou = b.get("mean_foreground_iou")
        if not isinstance(synthetic_iou, (int, float)) or not isinstance(real_iou, (int, float)):
            raise ValueError(f"{key}: missing numeric mean_foreground_iou")
        models.append({
            "model_id": key[0], "model_version": key[1],
            "synthetic_mean_foreground_iou": float(synthetic_iou),
            "real_world_mean_foreground_iou": float(real_iou),
            "generalization_gap": float(synthetic_iou - real_iou),
            "synthetic_acceptance": a.get("acceptance", "unknown"),
            "real_world_acceptance": b.get("acceptance", "unknown"),
            "real_world_evaluated_samples": int(b.get("evaluated_samples", 0)),
            "failed_real_world_classes": b.get("failed_classes", []),
        })
    return {
        "comparison_version": "1.0.0",
        "split": synthetic.get("split"),
        "synthetic_samples": int(synthetic["synthetic_samples"]),
        "real_world_samples": int(real["real_world_samples"]),
        "models": models,
        "limitations": [
            "The generalization gap is descriptive and depends on dataset composition and annotation quality.",
            "A passing benchmark gate is not a universal guarantee of performance.",
            "Review class-level metrics and low-scoring samples before any production decision."
        ]
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--synthetic-report", type=Path, required=True)
    parser.add_argument("--real-world-report", type=Path, required=True)
    parser.add_argument("--output", type=Path, default=Path("artifacts/generalization-comparison.json"))
    args = parser.parse_args()
    report = compare(load_report(args.synthetic_report), load_report(args.real_world_report))
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"status": "compared", "models": len(report["models"]), "output": str(args.output)}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

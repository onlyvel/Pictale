#!/usr/bin/env python3
"""Compare PICTALE ONNX segmentation models on one fixed dataset split."""
from __future__ import annotations

import argparse
import csv
import json
from pathlib import Path
from typing import Any

import numpy as np
import onnxruntime as ort
from PIL import Image


def is_synthetic(sample: dict[str, Any]) -> bool:
    metadata = sample.get("metadata") or {}
    return str(metadata.get("origin", "")).lower() == "synthetic" or "synthetic" in str(metadata.get("generator", "")).lower() or str((sample.get("license") or {}).get("permission", "")).lower() == "synthetic"


def read_mask(path: Path, class_count: int, palette: list[dict[str, Any]]) -> np.ndarray:
    image = Image.open(path)
    if palette:
        rgb = np.asarray(image.convert("RGB"), dtype=np.uint8)
        mask = np.full(rgb.shape[:2], 255, dtype=np.uint8)
        for item in palette:
            color = np.asarray(item["color"], dtype=np.uint8)
            mask[np.all(rgb == color, axis=2)] = int(item["id"])
    else:
        if image.mode not in ("L", "P", "1"):
            raise ValueError(f"{path}: expected grayscale class-ID mask or configured RGB palette")
        mask = np.asarray(image.convert("L"), dtype=np.uint8)
    valid = np.isin(mask, np.arange(class_count)) | (mask == 255)
    if not valid.all():
        raise ValueError(f"{path}: unknown mask values {np.unique(mask[~valid])[:16].tolist()}")
    return mask


def preprocess(path: Path, spec: dict[str, Any]) -> np.ndarray:
    width, height = int(spec["width"]), int(spec["height"])
    if width < 1 or height < 1:
        raise ValueError("Model input dimensions must be positive.")
    image = Image.open(path).convert("RGB").resize((width, height), Image.Resampling.BILINEAR)
    array = np.asarray(image, dtype=np.float32)
    if spec["channelOrder"] == "BGR":
        array = array[:, :, ::-1].copy()
    elif spec["channelOrder"] != "RGB":
        raise ValueError(f"Unsupported channel order: {spec['channelOrder']}")
    mean = np.asarray(spec["mean"], dtype=np.float32)
    std = np.asarray(spec["std"], dtype=np.float32)
    if mean.shape != (3,) or std.shape != (3,) or np.any(std == 0):
        raise ValueError("Input mean/std must each contain three values and std cannot be zero.")
    array = (array * float(spec["scale"]) - mean) / std
    if spec["layout"] == "NCHW":
        array = array.transpose(2, 0, 1)
    elif spec["layout"] != "NHWC":
        raise ValueError(f"Unsupported input layout: {spec['layout']}")
    return np.ascontiguousarray(array[None], dtype=np.float32)


def predict(session: ort.InferenceSession, manifest: dict[str, Any], image_path: Path) -> np.ndarray:
    input_spec, output_spec = manifest["input"], manifest["output"]
    input_name = input_spec.get("name") or session.get_inputs()[0].name
    output_name = output_spec.get("name") or session.get_outputs()[0].name
    raw = session.run([output_name], {input_name: preprocess(image_path, input_spec)})[0]
    if raw.ndim != 4 or raw.shape[0] != 1:
        raise ValueError(f"Expected batch-1 4D output, got {raw.shape}")
    if output_spec["kind"] == "class-map":
        prediction = raw[0, 0] if output_spec["layout"] == "NCHW" else raw[0, :, :, 0]
        return np.rint(prediction).astype(np.int64)
    if output_spec["kind"] != "logits":
        raise ValueError(f"Unsupported output kind: {output_spec['kind']}")
    logits = raw[0] if output_spec["layout"] == "NCHW" else raw[0].transpose(2, 0, 1)
    if logits.shape[0] != len(manifest["classes"]):
        raise ValueError("Model output channel count does not match manifest classes.")
    return logits.argmax(axis=0).astype(np.int64)


def evaluate_model(model_path: Path, manifest_path: Path, samples: list[dict[str, Any]],
                   dataset_root: Path, class_config: dict[str, Any]) -> dict[str, Any]:
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    classes = manifest["classes"]
    if classes != class_config["classes"]:
        raise ValueError(f"{manifest_path}: model classes do not match dataset class config")
    class_count = len(classes)
    session = ort.InferenceSession(str(model_path), providers=["CPUExecutionProvider"])
    confusion = np.zeros((class_count, class_count), dtype=np.int64)
    per_sample: list[dict[str, Any]] = []

    for sample in samples:
        image_path = dataset_root / sample["image"]["path"]
        mask_path = dataset_root / sample["annotations"]["segmentation"]["path"]
        prediction = predict(session, manifest, image_path)
        target = read_mask(mask_path, class_count, class_config.get("palette", []))
        target = np.asarray(Image.fromarray(target).resize((prediction.shape[1], prediction.shape[0]), Image.Resampling.NEAREST))
        if np.any((prediction < 0) | (prediction >= class_count)):
            raise ValueError(f"{sample.get('id')}: prediction contains out-of-range class IDs")
        valid = (target != 255) & (target < class_count)
        encoded = target[valid].astype(np.int64) * class_count + prediction[valid]
        local = np.bincount(encoded, minlength=class_count * class_count).reshape(class_count, class_count)
        confusion += local
        intersection = np.diag(local).astype(np.float64)
        union = local.sum(1) + local.sum(0) - intersection
        present = [i for i in range(1, class_count) if union[i] > 0]
        sample_iou = float(np.mean([intersection[i] / union[i] for i in present])) if present else None
        per_sample.append({"sample_id": sample.get("id"), "source_group_id": sample.get("sourceGroupId"), "foreground_mean_iou": sample_iou})

    intersection = np.diag(confusion).astype(np.float64)
    target_count, predicted_count = confusion.sum(1), confusion.sum(0)
    union = target_count + predicted_count - intersection
    dice_den = target_count + predicted_count
    class_metrics = {}
    present_fg = []
    for index, item in enumerate(classes):
        iou = float(intersection[index] / union[index]) if union[index] else None
        dice = float(2 * intersection[index] / dice_den[index]) if dice_den[index] else None
        class_metrics[item["label"]] = {"class_id": index, "iou": iou, "dice": dice, "target_pixels": int(target_count[index]), "predicted_pixels": int(predicted_count[index]), "union_pixels": int(union[index])}
        if index and iou is not None:
            present_fg.append(iou)
    sample_failures = sorted((item for item in per_sample if item["foreground_mean_iou"] is not None), key=lambda item: item["foreground_mean_iou"])[:10]
    return {
        "model_id": manifest.get("id"), "model_version": manifest.get("version"),
        "model_path": str(model_path), "model_manifest": str(manifest_path),
        "samples": len(samples), "mean_foreground_iou": float(np.mean(present_fg)) if present_fg else None,
        "class_metrics": class_metrics, "confusion_matrix": confusion.tolist(),
        "lowest_scoring_samples": sample_failures,
        "per_sample": per_sample
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dataset-manifest", type=Path, required=True)
    parser.add_argument("--classes", type=Path, required=True)
    parser.add_argument("--model", action="append", nargs=2, metavar=("ONNX", "MODEL_MANIFEST"), required=True,
                        help="Repeat once per model to compare multiple bundles.")
    parser.add_argument("--split", choices=("validation", "test"), default="test")
    parser.add_argument("--real-world-only", action="store_true", help="Exclude procedural synthetic samples.")
    parser.add_argument("--require-real-world", action="store_true", help="Fail unless every evaluated sample is non-synthetic.")
    parser.add_argument("--min-samples", type=int, default=20)
    parser.add_argument("--min-mean-iou", type=float, default=0.75)
    parser.add_argument("--min-class-iou", type=float, default=0.50)
    parser.add_argument("--output", type=Path, default=Path("artifacts/model-benchmark.json"))
    args = parser.parse_args()

    if args.min_samples < 1 or not 0 <= args.min_mean_iou <= 1 or not 0 <= args.min_class_iou <= 1:
        raise ValueError("Thresholds must be positive sample count and IoU values between 0 and 1.")
    dataset = json.loads(args.dataset_manifest.read_text(encoding="utf-8"))
    class_config = json.loads(args.classes.read_text(encoding="utf-8"))
    candidates = [sample for sample in dataset.get("samples", [])
                  if sample.get("split") == args.split
                  and sample.get("annotations", {}).get("status") == "approved"
                  and sample.get("annotations", {}).get("segmentation")]
    if args.real_world_only:
        candidates = [sample for sample in candidates if not is_synthetic(sample)]
    if not candidates:
        raise ValueError(f"No approved samples available for split {args.split!r}.")
    synthetic_count = sum(is_synthetic(sample) for sample in candidates)
    if args.require_real_world and synthetic_count:
        raise ValueError("Real-world acceptance requested, but synthetic samples are present.")
    root = args.dataset_manifest.parent
    results = []
    for model_path, manifest_path in args.model:
        results.append(evaluate_model(Path(model_path), Path(manifest_path), candidates, root, class_config))

    model_summaries = []
    for result in results:
        class_ious = [metric["iou"] for label, metric in result["class_metrics"].items()
                      if label != "background" and metric["iou"] is not None]
        mean_iou = result["mean_foreground_iou"]
        failed_classes = [label for label, metric in result["class_metrics"].items()
                          if label != "background" and (metric["iou"] is None or metric["iou"] < args.min_class_iou)]
        passed = (len(candidates) >= args.min_samples and mean_iou is not None
                  and mean_iou >= args.min_mean_iou and not failed_classes
                  and (not args.require_real_world or (synthetic_count == 0 and len(candidates) >= args.min_samples)))
        model_summaries.append({
            "model_id": result["model_id"], "model_version": result["model_version"],
            "mean_foreground_iou": mean_iou, "evaluated_samples": len(candidates),
            "failed_classes": failed_classes, "acceptance": "pass" if passed else "fail",
            "acceptance_thresholds": {"min_samples": args.min_samples, "min_mean_iou": args.min_mean_iou, "min_class_iou": args.min_class_iou}
        })
    report = {
        "benchmark_version": "1.0.0", "split": args.split,
        "dataset": dataset.get("dataset"), "dataset_samples": len(candidates),
        "synthetic_samples": synthetic_count, "real_world_samples": len(candidates) - synthetic_count,
        "real_world_acceptance_requested": args.require_real_world,
        "models": model_summaries, "results": results,
        "limitations": [
            "Metrics are valid only for the evaluated dataset, annotation protocol, and split.",
            "A synthetic-only benchmark cannot establish real-world generalization.",
            "Acceptance thresholds are project gates, not universal quality standards.",
            "Review lowest-scoring samples manually before making model changes."
        ]
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2), encoding="utf-8")
    csv_path = args.output.with_suffix(".csv")
    with csv_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=["model_id", "model_version", "mean_foreground_iou", "evaluated_samples", "acceptance", "failed_classes"])
        writer.writeheader()
        for summary in model_summaries:
            writer.writerow({**summary, "failed_classes": ";".join(summary["failed_classes"])})
    print(json.dumps({"status": "completed", "split": args.split, "samples": len(candidates), "synthetic_samples": synthetic_count, "real_world_samples": len(candidates)-synthetic_count, "models": model_summaries, "report": str(args.output), "csv": str(csv_path)}, indent=2))
    return 0 if all(item["acceptance"] == "pass" for item in model_summaries) else 2


if __name__ == "__main__":
    raise SystemExit(main())

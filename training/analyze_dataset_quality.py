#!/usr/bin/env python3
"""Create a class-balance and annotation-quality report for a PICTALE dataset."""
from __future__ import annotations

import argparse
import json
from collections import Counter
from pathlib import Path

import numpy as np
from PIL import Image


def read_mask(path: Path, class_config: dict) -> np.ndarray:
    classes = class_config["classes"]
    count = len(classes)
    palette = class_config.get("palette", [])
    image = Image.open(path)
    if palette:
        rgb = np.asarray(image.convert("RGB"), dtype=np.uint8)
        mask = np.full(rgb.shape[:2], 255, dtype=np.uint8)
        for entry in palette:
            color = np.asarray(entry["color"], dtype=np.uint8)
            mask[np.all(rgb == color, axis=2)] = int(entry["id"])
    else:
        if image.mode not in ("L", "P", "1"):
            raise ValueError("Expected grayscale class-ID mask or configured RGB palette")
        mask = np.asarray(image.convert("L"), dtype=np.uint8)
    valid = np.isin(mask, np.arange(count)) | (mask == 255)
    if not valid.all():
        values = np.unique(mask[~valid]).tolist()
        raise ValueError(f"Unknown mask values: {values[:16]}")
    return mask


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--classes", type=Path, required=True)
    parser.add_argument("--output", type=Path, default=Path("dataset-quality-report.json"))
    parser.add_argument("--rare-threshold", type=float, default=0.001,
                        help="Warn when a present class occupies less than this share of labelled pixels.")
    args = parser.parse_args()

    manifest = json.loads(args.manifest.read_text(encoding="utf-8"))
    config = json.loads(args.classes.read_text(encoding="utf-8"))
    classes = config["classes"]
    class_count = len(classes)
    if [item["id"] for item in classes] != list(range(class_count)):
        raise ValueError("Class IDs must be contiguous and start at 0.")
    root = args.manifest.parent
    splits = ("train", "validation", "test")
    totals = {split: np.zeros(class_count, dtype=np.int64) for split in splits}
    samples_report = []
    warnings = []
    errors = []

    samples = manifest.get("samples", [])
    approved = [s for s in samples if s.get("annotations", {}).get("status") == "approved"
                and s.get("annotations", {}).get("segmentation")]
    for sample in approved:
        split = sample.get("split")
        if split not in splits:
            warnings.append(f"{sample.get('id', '<unknown>')}: invalid split {split!r}; skipped")
            continue
        sample_id = sample.get("id", "<unknown>")
        image_path = root / sample["image"]["path"]
        mask_path = root / sample["annotations"]["segmentation"]["path"]
        try:
            with Image.open(image_path) as source:
                image_size = list(source.size)
            mask = read_mask(mask_path, config)
            mask_size = [int(mask.shape[1]), int(mask.shape[0])]
            counts = np.bincount(mask[mask != 255].astype(np.int64), minlength=class_count)
            labelled = int(counts.sum())
            ignored = int(np.count_nonzero(mask == 255))
            if labelled == 0:
                errors.append(f"{sample_id}: mask contains no labelled pixels")
            if image_size != mask_size:
                warnings.append(f"{sample_id}: reference size {image_size} differs from mask size {mask_size}")
            missing = [classes[i]["label"] for i in range(class_count) if counts[i] == 0]
            if missing:
                warnings.append(f"{sample_id}: no labelled pixels for {', '.join(missing)}")
            totals[split] += counts
            samples_report.append({
                "id": sample_id,
                "split": split,
                "image_size": image_size,
                "mask_size": mask_size,
                "labelled_pixels": labelled,
                "ignored_pixels": ignored,
                "ignored_fraction": float(ignored / max(1, mask.size)),
                "class_pixels": {classes[i]["label"]: int(counts[i]) for i in range(class_count)}
            })
        except Exception as exc:
            errors.append(f"{sample_id}: {exc}")

    split_reports = {}
    for split in splits:
        counts = totals[split]
        total = int(counts.sum())
        present = [i for i in range(class_count) if counts[i] > 0]
        absent = [classes[i]["label"] for i in range(class_count) if counts[i] == 0]
        fractions = {classes[i]["label"]: float(counts[i] / max(1, total)) for i in range(class_count)}
        split_reports[split] = {
            "approved_samples": sum(1 for item in samples_report if item["split"] == split),
            "labelled_pixels": total,
            "class_pixels": {classes[i]["label"]: int(counts[i]) for i in range(class_count)},
            "class_fraction": fractions,
            "absent_classes": absent
        }
        if total and absent:
            warnings.append(f"{split}: classes absent from this split: {', '.join(absent)}")
        for i in present:
            if fractions[classes[i]["label"]] < args.rare_threshold:
                warnings.append(f"{split}: class {classes[i]['label']} is rare ({fractions[classes[i]['label']]:.6%} of labelled pixels)")

    report = {
        "dataset": manifest.get("dataset"),
        "total_manifest_samples": len(samples),
        "approved_segmentation_samples": len(approved),
        "class_order": [item["label"] for item in classes],
        "rare_threshold": args.rare_threshold,
        "splits": split_reports,
        "samples": samples_report,
        "warnings": warnings,
        "errors": errors,
        "interpretation": "Pixel balance and file consistency diagnostics only; this report does not establish annotation correctness or real-world model generalization."
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps({
        "approved_segmentation_samples": len(approved),
        "split_counts": {split: split_reports[split]["approved_samples"] for split in splits},
        "warnings": len(warnings),
        "errors": len(errors),
        "output": str(args.output)
    }, indent=2))
    if errors:
        raise SystemExit(1)


if __name__ == "__main__":
    main()

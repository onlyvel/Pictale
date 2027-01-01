#!/usr/bin/env python3
"""Audit PICTALE segmentation datasets for consistency, boundaries and leakage."""
from __future__ import annotations

import argparse
import hashlib
import json
from collections import Counter, defaultdict, deque
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image


def load_mask(path: Path, class_count: int, palette: list[dict[str, Any]]) -> np.ndarray:
    image = Image.open(path)
    if palette:
        rgb = np.asarray(image.convert("RGB"), dtype=np.uint8)
        mask = np.full(rgb.shape[:2], 255, dtype=np.uint8)
        for item in palette:
            color = np.asarray(item["color"], dtype=np.uint8)
            mask[np.all(rgb == color, axis=2)] = int(item["id"])
    else:
        if image.mode not in ("L", "P", "1"):
            raise ValueError("mask must be grayscale class IDs or use an explicit RGB palette")
        mask = np.asarray(image.convert("L"), dtype=np.uint8)
    valid = np.isin(mask, np.arange(class_count)) | (mask == 255)
    if not valid.all():
        raise ValueError(f"unknown class IDs/colors: {np.unique(mask[~valid])[:12].tolist()}")
    return mask


def component_sizes(binary: np.ndarray) -> list[int]:
    height, width = binary.shape
    seen = np.zeros(binary.shape, dtype=bool)
    sizes: list[int] = []
    for y, x in zip(*np.where(binary)):
        if seen[y, x]:
            continue
        queue = deque([(int(y), int(x))])
        seen[y, x] = True
        size = 0
        while queue:
            cy, cx = queue.popleft()
            size += 1
            for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                if 0 <= ny < height and 0 <= nx < width and binary[ny, nx] and not seen[ny, nx]:
                    seen[ny, nx] = True
                    queue.append((ny, nx))
        sizes.append(size)
    return sizes


def boundary_stats(mask: np.ndarray, valid: np.ndarray) -> dict[str, float]:
    horizontal = (mask[:, 1:] != mask[:, :-1]) & valid[:, 1:] & valid[:, :-1]
    vertical = (mask[1:, :] != mask[:-1, :]) & valid[1:, :] & valid[:-1, :]
    labelled = max(1, int(valid.sum()))
    edges = int(horizontal.sum() + vertical.sum())
    return {"boundary_edges": edges, "boundary_edges_per_1000_pixels": float(edges / labelled * 1000)}


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--classes", type=Path, required=True)
    parser.add_argument("--output", type=Path, default=Path("artifacts/dataset-intelligence.json"))
    parser.add_argument("--min-approved", type=int, default=1)
    parser.add_argument("--max-ignored-fraction", type=float, default=0.35)
    parser.add_argument("--tiny-component-pixels", type=int, default=3)
    parser.add_argument("--fail-on-warnings", action="store_true")
    args = parser.parse_args()
    if args.min_approved < 1 or not 0 <= args.max_ignored_fraction <= 1 or args.tiny_component_pixels < 1:
        raise ValueError("Invalid thresholds.")

    manifest = json.loads(args.manifest.read_text(encoding="utf-8"))
    config = json.loads(args.classes.read_text(encoding="utf-8"))
    classes = config["classes"]
    class_count = len(classes)
    if [item["id"] for item in classes] != list(range(class_count)):
        raise ValueError("Class IDs must be contiguous and start at zero.")
    labels = [item["label"] for item in classes]
    root = args.manifest.parent
    samples = manifest.get("samples", [])
    warnings: list[str] = []
    errors: list[str] = []
    per_sample: list[dict[str, Any]] = []
    split_totals = {name: np.zeros(class_count, dtype=np.int64) for name in ("train", "validation", "test")}
    model_counts: dict[str, Counter] = defaultdict(Counter)
    source_splits: dict[str, set[str]] = defaultdict(set)
    asset_splits: dict[str, set[str]] = defaultdict(set)
    approved = [s for s in samples if s.get("annotations", {}).get("status") == "approved" and s.get("annotations", {}).get("segmentation")]

    for sample in samples:
        if sample.get("sourceGroupId"):
            source_splits[str(sample["sourceGroupId"])].add(str(sample.get("split")))
        for key in ("image", "skin", "annotations"):
            asset = sample.get(key) if key != "annotations" else sample.get("annotations", {}).get("segmentation")
            if isinstance(asset, dict) and asset.get("path"):
                path = root / asset["path"]
                if path.is_file():
                    asset_splits[sha256(path)].add(str(sample.get("split")))

    for group, splits in source_splits.items():
        if len(splits) > 1:
            errors.append(f"sourceGroupId {group!r} crosses splits: {sorted(splits)}")
    duplicate_cross_split = sum(1 for splits in asset_splits.values() if len(splits) > 1)
    if duplicate_cross_split:
        errors.append(f"{duplicate_cross_split} identical asset hash(es) occur across splits")

    for sample in approved:
        sid = str(sample.get("id", "<unknown>"))
        split = sample.get("split")
        model = sample.get("model")
        if split not in split_totals:
            errors.append(f"{sid}: invalid split {split!r}")
            continue
        model_counts[split][str(model)] += 1
        mask_asset = sample["annotations"]["segmentation"]
        try:
            mask_path = root / mask_asset["path"]
            mask = load_mask(mask_path, class_count, config.get("palette", []))
            valid = mask != 255
            counts = np.bincount(mask[valid].astype(np.int64), minlength=class_count)
            total = int(counts.sum())
            ignored_fraction = float((~valid).mean())
            if total == 0:
                errors.append(f"{sid}: mask has no labelled pixels")
            if ignored_fraction > args.max_ignored_fraction:
                warnings.append(f"{sid}: ignored pixel fraction {ignored_fraction:.3f} exceeds threshold")
            split_totals[split] += counts
            components = {}
            tiny_components = {}
            for class_id in range(1, class_count):
                sizes = component_sizes((mask == class_id) & valid)
                components[labels[class_id]] = len(sizes)
                tiny_components[labels[class_id]] = sum(size <= args.tiny_component_pixels for size in sizes)
            tiny_total = sum(tiny_components.values())
            if tiny_total:
                warnings.append(f"{sid}: {tiny_total} small foreground component(s); inspect possible annotation noise")
            boundary = boundary_stats(mask, valid)
            per_sample.append({
                "id": sid, "split": split, "model": model,
                "width": int(mask.shape[1]), "height": int(mask.shape[0]),
                "labelled_pixels": total, "ignored_fraction": ignored_fraction,
                "class_pixels": {labels[i]: int(counts[i]) for i in range(class_count)},
                "class_components": components, "tiny_components": tiny_components,
                **boundary,
            })
        except Exception as exc:
            errors.append(f"{sid}: {exc}")

    split_report = {}
    for split, counts in split_totals.items():
        total = int(counts.sum())
        fractions = {labels[i]: float(counts[i] / max(1, total)) for i in range(class_count)}
        absent = [labels[i] for i in range(class_count) if counts[i] == 0]
        split_report[split] = {
            "approved_samples": sum(1 for item in per_sample if item["split"] == split),
            "model_counts": dict(model_counts[split]),
            "class_pixels": {labels[i]: int(counts[i]) for i in range(class_count)},
            "class_fraction": fractions, "absent_classes": absent,
        }
        if total and absent:
            warnings.append(f"{split}: absent classes: {', '.join(absent)}")
        if split_report[split]["approved_samples"] < args.min_approved:
            errors.append(f"{split}: approved sample count below minimum {args.min_approved}")

    if per_sample:
        ignored_values = [item["ignored_fraction"] for item in per_sample]
        boundary_values = [item["boundary_edges_per_1000_pixels"] for item in per_sample]
        quality_summary = {
            "mean_ignored_fraction": float(np.mean(ignored_values)),
            "max_ignored_fraction": float(np.max(ignored_values)),
            "mean_boundary_edges_per_1000_pixels": float(np.mean(boundary_values)),
            "samples_with_tiny_components": sum(any(v for v in item["tiny_components"].values()) for item in per_sample),
        }
    else:
        quality_summary = {}

    report = {
        "report_version": "1.0.0", "dataset": manifest.get("dataset"),
        "manifest_samples": len(samples), "approved_segmentation_samples": len(approved),
        "analyzed_samples": len(per_sample), "splits": split_report,
        "quality_summary": quality_summary, "samples": per_sample,
        "warnings": warnings, "errors": errors,
        "acceptance": "pass" if not errors and (not args.fail_on_warnings or not warnings) else "fail",
        "interpretation": [
            "Boundary density and connected-component counts are review signals, not proof of correct annotations.",
            "Automated checks cannot establish semantic correctness or legal permission.",
            "Confidence is not inferred from pixel statistics; all flagged samples require human review.",
        ],
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps({
        "status": report["acceptance"], "manifest_samples": len(samples),
        "approved_segmentation_samples": len(approved), "analyzed_samples": len(per_sample),
        "warnings": len(warnings), "errors": len(errors), "output": str(args.output),
    }, indent=2))
    return 0 if report["acceptance"] == "pass" else 2


if __name__ == "__main__":
    raise SystemExit(main())

#!/usr/bin/env python3
"""Audit whether a PICTALE dataset is ready for real-world training.

This is a fail-closed provenance and file-completeness gate, not a semantic
mask-quality certificate or a legal verification of contributor permissions.
"""
from __future__ import annotations

import argparse
import json
from collections import Counter
from pathlib import Path

REAL_PERMISSIONS = {"created_by_contributor", "explicit_permission", "public_domain", "approved_license"}
SPLITS = ("train", "validation", "test")


def resolve_asset(root: Path, asset: object, label: str, errors: list[str]) -> None:
    if not isinstance(asset, dict):
        errors.append(f"{label} must be an asset object")
        return
    relative = asset.get("path")
    if not isinstance(relative, str) or not relative.strip():
        errors.append(f"{label}.path is required")
        return
    candidate = Path(relative)
    if candidate.is_absolute() or ".." in candidate.parts:
        errors.append(f"{label}.path must stay inside the dataset directory")
        return
    try:
        root_real = root.resolve(strict=True)
        target = (root_real / candidate).resolve(strict=True)
        if target != root_real and root_real not in target.parents:
            errors.append(f"{label}.path resolves outside the dataset directory")
        elif not target.is_file():
            errors.append(f"{label}.path is not a file")
    except OSError:
        errors.append(f"{label}.path does not exist or cannot be read: {relative}")


def audit(manifest: object, root: Path, thresholds: dict[str, int]) -> dict:
    errors: list[str] = []
    warnings: list[str] = []
    counts: Counter[str] = Counter()
    groups: dict[str, str] = {}
    reviewers: set[str] = set()
    seen_ids: set[str] = set()
    real_samples = 0

    if not isinstance(manifest, dict):
        manifest = {}
        errors.append("manifest must be a JSON object")
    samples = manifest.get("samples", [])
    if not isinstance(samples, list):
        errors.append("manifest.samples must be an array")
        samples = []

    for index, sample in enumerate(samples):
        label = f"samples[{index}]"
        if not isinstance(sample, dict):
            errors.append(f"{label} must be an object")
            continue
        sample_id = sample.get("id")
        if not isinstance(sample_id, str) or not sample_id.strip():
            errors.append(f"{label}.id is required")
        elif sample_id in seen_ids:
            errors.append(f"{label}.id duplicates {sample_id!r}")
        else:
            seen_ids.add(sample_id)

        split = sample.get("split")
        if split not in SPLITS:
            errors.append(f"{label}.split is invalid")
            continue

        metadata = sample.get("metadata")
        if metadata is not None and not isinstance(metadata, dict):
            errors.append(f"{label}.metadata must be an object")
            metadata = {}
        metadata = metadata or {}
        generator = str(metadata.get("generator", "")).lower()
        source_type = str(metadata.get("sourceType", "")).lower()
        if "synthetic" in generator or source_type == "synthetic":
            continue

        real_samples += 1
        counts[split] += 1
        resolve_asset(root, sample.get("image"), f"{label}.image", errors)
        resolve_asset(root, sample.get("skin"), f"{label}.skin", errors)

        license_info = sample.get("license")
        if not isinstance(license_info, dict):
            errors.append(f"{label}.license must be an object")
            license_info = {}
        if license_info.get("permission") not in REAL_PERMISSIONS:
            errors.append(f"{label} has no recognized training permission")
        if not isinstance(license_info.get("source"), str) or not license_info["source"].strip():
            errors.append(f"{label}.license.source must identify provenance")

        group = sample.get("sourceGroupId")
        if not isinstance(group, str) or not group.strip():
            errors.append(f"{label}.sourceGroupId is required to prevent identity leakage")
        else:
            previous = groups.get(group)
            if previous and previous != split:
                errors.append(f"sourceGroupId {group!r} appears in {previous} and {split}")
            groups[group] = split

        annotations = sample.get("annotations")
        if not isinstance(annotations, dict):
            errors.append(f"{label}.annotations must be an object")
            annotations = {}
        if annotations.get("status") != "approved":
            errors.append(f"{label} annotations are not approved")
        resolve_asset(root, annotations.get("segmentation"), f"{label}.annotations.segmentation", errors)
        reviewer = annotations.get("reviewer")
        if not isinstance(reviewer, str) or not reviewer.strip():
            errors.append(f"{label} approved mask has no reviewer")
        else:
            reviewers.add(reviewer.strip())

    if real_samples == 0:
        errors.append("no real-world samples found; synthetic-only data cannot pass this gate")
    for split, minimum in thresholds.items():
        if counts[split] < minimum:
            errors.append(f"{split} has {counts[split]} real-world sample(s); minimum is {minimum}")
    if len(reviewers) < 2 and real_samples:
        warnings.append("Only one distinct reviewer recorded; independent second-person review is recommended.")

    return {
        "status": "ready_for_real_world_evaluation" if not errors else "not_ready",
        "real_world_samples": real_samples,
        "split_counts": {split: counts[split] for split in SPLITS},
        "distinct_reviewers": len(reviewers),
        "source_groups": len(groups),
        "thresholds": thresholds,
        "errors": errors,
        "warnings": warnings,
        "limitations": [
            "This gate checks manifest provenance and asset-file completeness only.",
            "It does not verify consent documents, license interpretation, or semantic correctness of masks.",
            "A passing report is not a model-quality or deployment certification."
        ],
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", default="dataset/manifest.json")
    parser.add_argument("--output", default="artifacts/real-world-readiness.json")
    parser.add_argument("--min-train", type=int, default=50)
    parser.add_argument("--min-validation", type=int, default=10)
    parser.add_argument("--min-test", type=int, default=10)
    args = parser.parse_args()
    thresholds = {"train": args.min_train, "validation": args.min_validation, "test": args.min_test}
    if any(value < 0 for value in thresholds.values()):
        parser.error("minimum split thresholds cannot be negative")

    manifest_path = Path(args.manifest)
    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        print(json.dumps({"status": "error", "error": str(exc)}, indent=2))
        return 1

    report = audit(manifest, manifest_path.parent, thresholds)
    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=2))
    return 0 if not report["errors"] else 1


if __name__ == "__main__":
    raise SystemExit(main())

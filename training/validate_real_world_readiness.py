#!/usr/bin/env python3
"""Audit whether a PICTALE dataset is ready for real-world generalization work.

This is a provenance/readiness gate, not a semantic mask-quality certificate.
"""
from __future__ import annotations

import argparse
import json
from collections import Counter
from pathlib import Path

REAL_PERMISSIONS = {"created_by_contributor", "explicit_permission", "public_domain", "approved_license"}
SPLITS = ("train", "validation", "test")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", default="dataset/manifest.json")
    parser.add_argument("--output", default="artifacts/real-world-readiness.json")
    parser.add_argument("--min-train", type=int, default=50)
    parser.add_argument("--min-validation", type=int, default=10)
    parser.add_argument("--min-test", type=int, default=10)
    args = parser.parse_args()

    manifest_path = Path(args.manifest)
    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        print(json.dumps({"status": "error", "error": str(exc)}, indent=2))
        return 1

    errors: list[str] = []
    warnings: list[str] = []
    counts: Counter[str] = Counter()
    groups: dict[str, str] = {}
    reviewers: set[str] = set()
    real_samples = 0
    samples = manifest.get("samples", [])
    if not isinstance(samples, list):
        errors.append("manifest.samples must be an array")
        samples = []

    for index, sample in enumerate(samples):
        label = f"samples[{index}]"
        if not isinstance(sample, dict):
            errors.append(f"{label} must be an object")
            continue
        split = sample.get("split")
        if split not in SPLITS:
            errors.append(f"{label}.split is invalid")
            continue

        metadata = sample.get("metadata") or {}
        generator = str(metadata.get("generator", "")).lower()
        source_type = str(metadata.get("sourceType", "")).lower()
        if "synthetic" in generator or source_type == "synthetic":
            continue
        real_samples += 1
        counts[split] += 1

        permission = (sample.get("license") or {}).get("permission")
        if permission not in REAL_PERMISSIONS:
            errors.append(f"{label} has no recognized training permission")
        if not (sample.get("license") or {}).get("source"):
            errors.append(f"{label}.license.source must identify provenance")
        if not sample.get("sourceGroupId"):
            errors.append(f"{label}.sourceGroupId is required to prevent identity leakage")
        else:
            group = sample["sourceGroupId"]
            previous = groups.get(group)
            if previous and previous != split:
                errors.append(f"sourceGroupId {group!r} appears in {previous} and {split}")
            groups[group] = split

        annotations = sample.get("annotations") or {}
        if annotations.get("status") != "approved":
            errors.append(f"{label} annotations are not approved")
        if not annotations.get("segmentation"):
            errors.append(f"{label} has no segmentation mask")
        reviewer = str(annotations.get("reviewer", "")).strip()
        if not reviewer:
            errors.append(f"{label} approved mask has no reviewer")
        else:
            reviewers.add(reviewer)

    if real_samples == 0:
        errors.append("no real-world samples found; synthetic-only data cannot pass this gate")
    thresholds = {
        "train": args.min_train,
        "validation": args.min_validation,
        "test": args.min_test,
    }
    for split, minimum in thresholds.items():
        if counts[split] < minimum:
            errors.append(f"{split} has {counts[split]} real-world sample(s); minimum is {minimum}")
    if len(reviewers) < 2 and real_samples:
        warnings.append("Only one distinct reviewer recorded; independent second-person review is recommended.")

    report = {
        "status": "ready_for_real_world_evaluation" if not errors else "not_ready",
        "real_world_samples": real_samples,
        "split_counts": {split: counts[split] for split in SPLITS},
        "distinct_reviewers": len(reviewers),
        "source_groups": len(groups),
        "thresholds": thresholds,
        "errors": errors,
        "warnings": warnings,
        "limitations": [
            "This gate checks manifest provenance and workflow completeness only.",
            "It does not verify consent documents, license interpretation, or semantic correctness of masks.",
            "A passing report is not a model-quality or deployment certification."
        ],
    }
    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=2))
    return 0 if not errors else 1


if __name__ == "__main__":
    raise SystemExit(main())

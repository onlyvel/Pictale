#!/usr/bin/env python3
"""Create a reproducible PICTALE ONNX release bundle with hashes and model card."""
from __future__ import annotations

import argparse
import hashlib
import json
import zipfile
from datetime import datetime, timezone
from pathlib import Path


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", type=Path, required=True)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--dataset-summary", type=Path)
    parser.add_argument("--data-profile", choices=("synthetic", "real-world"), default="synthetic")
    args = parser.parse_args()

    for path in (args.model, args.manifest):
        if not path.is_file():
            raise FileNotFoundError(path)
    manifest = json.loads(args.manifest.read_text(encoding="utf-8"))
    summary = {}
    if args.dataset_summary:
        summary = json.loads(args.dataset_summary.read_text(encoding="utf-8"))

    split_counts = summary.get("split_counts") or {\n        name: details.get("approved_samples", 0)\n        for name, details in summary.get("splits", {}).items()\n    }\n\n    model_card = {
        "name": "PICTALE Semantic Segmentation",
        "model_id": manifest.get("id"),
        "version": manifest.get("version"),
        "task": "semantic segmentation",
        "format": "ONNX",
        "classes": manifest.get("classes", []),
        "training_data": {\n            "profile": args.data_profile,
            "type": ("permission-cleared real-world dataset (manifest-gated; rights still require human verification)" if args.data_profile == "real-world" else "procedurally generated synthetic dataset"),
            "samples": summary.get("approved_segmentation_samples"),
            "split_counts": split_counts,
            "limitations": ("Real-world data profile selected. Performance claims still require inspection of provenance, independent annotations, and held-out test results." if args.data_profile == "real-world" else "Synthetic-only training data. Performance on real character photographs has not been established.")
        },
        "intended_use": "Experimental local semantic-mask assistance in PICTALE Image-to-Skin.",
        "limitations": [
            "Not validated on a representative real-world dataset.",
            "Segmentation output is an assistive signal and may require user correction.",
            "Does not directly generate a complete Minecraft skin texture."
        ],
        "created_at_utc": datetime.now(timezone.utc).isoformat(),
        "files": {
            args.model.name: {"bytes": args.model.stat().st_size, "sha256": sha256(args.model)},
            args.manifest.name: {"bytes": args.manifest.stat().st_size, "sha256": sha256(args.manifest)}
        }
    }

    args.output.parent.mkdir(parents=True, exist_ok=True)
    card_path = args.output.parent / "pictale-model-card.json"
    card_path.write_text(json.dumps(model_card, indent=2), encoding="utf-8")

    with zipfile.ZipFile(args.output, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        archive.write(args.model, args.model.name)
        archive.write(args.manifest, args.manifest.name)
        archive.write(card_path, "pictale-model-card.json")

    print(json.dumps({
        "status": "packaged",
        "output": str(args.output),
        "files": model_card["files"],
        "model_card": str(card_path),
        "warning": ("Real-world profile selected; independently inspect data provenance and held-out results." if args.data_profile == "real-world" else "Synthetic-only model; not validated for real-world generalization.")
    }, indent=2))


if __name__ == "__main__":
    main()

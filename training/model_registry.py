#!/usr/bin/env python3
"""Build and validate a hash-pinned PICTALE ONNX model registry."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
from typing import Any


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def load_json(path: Path) -> dict[str, Any]:
    value = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(value, dict):
        raise ValueError(f"Expected JSON object: {path}")
    return value


def build_entry(model: Path, manifest_path: Path, card_path: Path, base_dir: Path) -> dict[str, Any]:
    for path in (model, manifest_path, card_path):
        if not path.is_file():
            raise FileNotFoundError(path)
    manifest, card = load_json(manifest_path), load_json(card_path)
    model_id = manifest.get("id") or manifest.get("model_id")
    version = manifest.get("version") or manifest.get("model_version")
    if not isinstance(model_id, str) or not model_id.strip():
        raise ValueError("Model manifest is missing a non-empty id.")
    if not isinstance(version, str) or not version.strip():
        raise ValueError("Model manifest is missing a non-empty version.")
    if card.get("model_id") != model_id or card.get("version") != version:
        raise ValueError("Model card identity does not match runtime manifest.")
    files = card.get("files")
    if not isinstance(files, dict):
        raise ValueError("Model card has no files hash inventory.")
    expected = files.get(model.name)
    if not isinstance(expected, dict) or expected.get("sha256") != sha256(model):
        raise ValueError("Model card hash does not match ONNX model.")
    manifest_expected = files.get(manifest_path.name)
    if not isinstance(manifest_expected, dict) or manifest_expected.get("sha256") != sha256(manifest_path):
        raise ValueError("Model card hash does not match runtime manifest.")
    profile = card.get("training_data", {}).get("profile", "unknown")
    return {
        "model_id": model_id,
        "version": version,
        "format": "onnx",
        "model": {"path": str(model.relative_to(base_dir)), "sha256": sha256(model), "size_bytes": model.stat().st_size},
        "manifest": {"path": str(manifest_path.relative_to(base_dir)), "sha256": sha256(manifest_path)},
        "model_card": {"path": str(card_path.relative_to(base_dir)), "sha256": sha256(card_path)},
        "data_profile": profile,
        "production_eligible": profile == "real-world",
        "validation_status": "requires-real-world-acceptance" if profile != "real-world" else "requires-release-gate",
    }


def validate_registry(registry_path: Path) -> dict[str, Any]:
    registry = load_json(registry_path)
    entries = registry.get("models")
    if registry.get("schema_version") != 1 or not isinstance(entries, list):
        raise ValueError("Registry must use schema_version 1 and a models array.")
    seen: set[tuple[str, str]] = set()
    errors: list[str] = []
    checked = 0
    for index, entry in enumerate(entries):
        if not isinstance(entry, dict):
            errors.append(f"models[{index}] must be an object")
            continue
        identity = (str(entry.get("model_id", "")), str(entry.get("version", "")))
        if not all(identity) or identity in seen:
            errors.append(f"models[{index}] has missing or duplicate model identity")
        seen.add(identity)
        for key in ("model", "manifest", "model_card"):
            asset = entry.get(key)
            if not isinstance(asset, dict) or not asset.get("path"):
                errors.append(f"models[{index}].{key} is missing")
                continue
            registry_root = registry_path.parent.resolve()
            path = (registry_root / str(asset["path"])).resolve()
            if path != registry_root and registry_root not in path.parents:
                errors.append(f"models[{index}].{key} path escapes registry directory")
                continue
            if not path.is_file():
                errors.append(f"models[{index}].{key} file not found: {path}")
                continue
            if sha256(path) != asset.get("sha256"):
                errors.append(f"models[{index}].{key} SHA-256 mismatch")
                continue
            checked += 1
        if entry.get("production_eligible") is True and entry.get("data_profile") != "real-world":
            errors.append(f"models[{index}] cannot be production eligible with non-real-world data")
    return {"status": "pass" if not errors else "failed", "models": len(entries), "assets_verified": checked, "errors": errors}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    build = sub.add_parser("build", help="Create a registry entry from a model bundle.")
    build.add_argument("--model", type=Path, required=True)
    build.add_argument("--manifest", type=Path, required=True)
    build.add_argument("--model-card", type=Path, required=True)
    build.add_argument("--registry", type=Path, required=True)
    check = sub.add_parser("validate", help="Verify all registry asset hashes.")
    check.add_argument("--registry", type=Path, required=True)
    args = parser.parse_args()
    if args.command == "build":
        root = args.registry.parent.resolve()
        entry = build_entry(args.model.resolve(), args.manifest.resolve(), args.model_card.resolve(), root)
        data = load_json(args.registry) if args.registry.exists() else {"schema_version": 1, "models": []}
        models = data.setdefault("models", [])
        models[:] = [item for item in models if not (item.get("model_id") == entry["model_id"] and item.get("version") == entry["version"])]
        models.append(entry)
        args.registry.parent.mkdir(parents=True, exist_ok=True)
        args.registry.write_text(json.dumps(data, indent=2) + "\\n", encoding="utf-8")
        print(json.dumps({"status": "registered", "entry": entry}, indent=2))
        return 0
    result = validate_registry(args.registry)
    print(json.dumps(result, indent=2))
    return 0 if result["status"] == "pass" else 2


if __name__ == "__main__":
    raise SystemExit(main())

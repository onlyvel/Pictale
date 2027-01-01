#!/usr/bin/env python3
"""Validate explicit evidence required to close the PICTALE Phase 3 release gate."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
from typing import Any


REQUIRED_EVIDENCE = (
    "real_world_dataset_report",
    "real_world_training_report",
    "real_world_test_benchmark",
    "browser_device_benchmark",
    "model_card",
)


def load_json(path: Path) -> dict[str, Any]:
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise ValueError(f"Cannot read valid JSON evidence: {path}: {exc}") from exc
    if not isinstance(value, dict):
        raise ValueError(f"Evidence must be a JSON object: {path}")
    return value


def verify_evidence(manifest_path: Path) -> dict[str, Any]:
    manifest = load_json(manifest_path)
    if manifest.get("schema_version") != 1:
        raise ValueError("Evidence manifest schema_version must be 1.")
    evidence = manifest.get("evidence")
    if not isinstance(evidence, dict):
        raise ValueError("Evidence manifest must contain an evidence object.")

    missing: list[str] = []
    invalid: list[str] = []
    verified: dict[str, dict[str, Any]] = {}
    for key in REQUIRED_EVIDENCE:
        item = evidence.get(key)
        if not isinstance(item, dict) or not item.get("path"):
            missing.append(key)
            continue
        path = (manifest_path.parent / str(item["path"])).resolve()
        if not path.is_file():
            missing.append(key)
            continue
        expected = str(item.get("sha256", "")).lower()
        actual = hashlib.sha256(path.read_bytes()).hexdigest()
        if len(expected) != 64 or actual != expected:
            invalid.append(f"{key}: SHA-256 missing or mismatched")
            continue
        try:
            payload = load_json(path)
        except ValueError as exc:
            invalid.append(f"{key}: {exc}")
            continue
        if payload.get("status") not in {"pass", "passed", "valid", "validated"}:
            invalid.append(f"{key}: status must explicitly indicate pass (got {payload.get('status')!r})")
            continue
        verified[key] = {"path": str(path), "sha256": actual, "status": payload["status"]}

    if missing or invalid:
        return {"status": "blocked", "missing": missing, "invalid": invalid, "verified": verified,
                "message": "Phase 3 production acceptance is blocked until every evidence artifact is present and hash-verified."}
    return {"status": "pass", "missing": [], "invalid": [], "verified": verified,
            "message": "All required Phase 3 production evidence is present and hash-verified."}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--evidence", type=Path, default=Path("artifacts/phase3-release-evidence.json"))
    parser.add_argument("--output", type=Path, help="Optional JSON report output.")
    args = parser.parse_args()
    result = verify_evidence(args.evidence)
    rendered = json.dumps(result, indent=2)
    print(rendered)
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(rendered + "\n", encoding="utf-8")
    return 0 if result["status"] == "pass" else 2


if __name__ == "__main__":
    raise SystemExit(main())

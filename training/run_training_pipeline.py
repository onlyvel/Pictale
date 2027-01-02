#!/usr/bin/env python3
"""Run the complete PICTALE dataset-to-ONNX pipeline with fail-fast stage reports."""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Any


def command_for(script: Path, *args: object) -> list[str]:
    return [sys.executable, str(script), *(str(value) for value in args)]


def run_stage(name: str, command: list[str], root: Path, records: list[dict[str, Any]]) -> None:
    started = time.monotonic()
    print(f"\n=== {name} ===", flush=True)
    print("$ " + " ".join(command), flush=True)
    completed = subprocess.run(command, cwd=root, text=True, stdout=subprocess.PIPE,
                               stderr=subprocess.STDOUT, check=False)
    output = completed.stdout or ""
    if output:
        print(output, end="" if output.endswith("\n") else "\n", flush=True)
    records.append({
        "stage": name,
        "command": command,
        "exit_code": completed.returncode,
        "duration_seconds": round(time.monotonic() - started, 3),
        "output_tail": output[-12000:],
    })
    if completed.returncode:
        raise RuntimeError(f"Stage '{name}' failed with exit code {completed.returncode}.")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--profile", choices=("synthetic", "real-world"), required=True,
                        help="Explicitly choose synthetic pipeline validation or permission-cleared real-world training.")
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--classes", type=Path, required=True)
    parser.add_argument("--output", type=Path, default=Path("artifacts/pipeline"))
    parser.add_argument("--epochs", type=int, default=30)
    parser.add_argument("--batch-size", type=int, default=8)
    parser.add_argument("--size", type=int, default=256)
    parser.add_argument("--base-channels", type=int, default=16)
    parser.add_argument("--workers", type=int, default=2)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--min-real-train", type=int, default=50)
    parser.add_argument("--min-real-validation", type=int, default=10)
    parser.add_argument("--min-real-test", type=int, default=10)
    args = parser.parse_args()

    manifest_path = args.manifest.resolve()
    classes_path = args.classes.resolve()
    output = args.output.resolve()
    root = manifest_path.parent
    script_dir = Path(__file__).resolve().parent
    if not manifest_path.is_file():
        parser.error(f"Dataset manifest does not exist: {manifest_path}")
    if not classes_path.is_file():
        parser.error(f"Class configuration does not exist: {classes_path}")
    if args.epochs < 1 or args.batch_size < 1 or args.workers < 0:
        parser.error("epochs/batch-size must be positive and workers cannot be negative.")
    if min(args.min_real_train, args.min_real_validation, args.min_real_test) < 1:
        parser.error("Real-world split minimums must be positive.")

    output.mkdir(parents=True, exist_ok=True)
    records: list[dict[str, Any]] = []
    active_manifest = manifest_path
    temporary_manifest: Path | None = None
    report_path = output / "pipeline-report.json"
    started = time.monotonic()
    status = "failed"
    error: str | None = None

    try:
        if args.profile == "real-world":
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            if not isinstance(manifest.get("samples"), list):
                raise ValueError("Dataset manifest must contain a samples array.")
            def synthetic(sample: dict[str, Any]) -> bool:
                metadata = sample.get("metadata") or {}
                return ("synthetic" in str(metadata.get("generator", "")).lower()
                        or str(metadata.get("sourceType", "")).lower() == "synthetic")
            filtered = dict(manifest)
            filtered["samples"] = [sample for sample in manifest["samples"]
                                   if isinstance(sample, dict) and not synthetic(sample)]
            fd, temp_name = tempfile.mkstemp(prefix=".pictale-real-world-", suffix=".json", dir=root)
            os.close(fd)
            temporary_manifest = Path(temp_name)
            temporary_manifest.write_text(json.dumps(filtered, indent=2), encoding="utf-8")
            active_manifest = temporary_manifest

        quality_report = output / "dataset-quality-report.json"
        intelligence_report = output / "dataset-intelligence.json"
        model_dir = output / "model"
        model_path = model_dir / "pictale-segmentation.onnx"
        runtime_manifest = model_dir / "pictale-model-manifest.json"
        evaluation_report = output / "onnx-test-evaluation.json"
        release_path = output / "pictale-ai-model-release.zip"

        if args.profile == "real-world":
            run_stage("real-world readiness gate", command_for(
                script_dir / "validate_real_world_readiness.py",
                "--manifest", active_manifest, "--output", output / "real-world-readiness.json",
                "--min-train", args.min_real_train, "--min-validation", args.min_real_validation,
                "--min-test", args.min_real_test), root, records)

            run_stage("paired annotation and taxonomy QA", command_for(
                script_dir / "validate_dataset_annotations.py",
                "--manifest", active_manifest, "--classes", classes_path,
                "--output", output / "annotation-validation.json"), root, records)
            run_stage("real-world split balance and leakage audit", command_for(
                script_dir / "audit_dataset_splits.py",
                "--manifest", active_manifest, "--min-per-split", 1,
                "--output", output / "split-audit.json"), root, records)

        run_stage("dataset quality audit", command_for(
            script_dir / "analyze_dataset_quality.py",
            "--manifest", active_manifest, "--classes", classes_path, "--output", quality_report),
            root, records)
        run_stage("dataset intelligence audit", command_for(
            script_dir / "analyze_dataset_intelligence.py",
            "--manifest", active_manifest, "--classes", classes_path,
            "--min-approved", 1, "--output", intelligence_report), root, records)

        train_args: list[object] = [
            "--manifest", active_manifest, "--classes", classes_path, "--output", model_dir,
            "--size", args.size, "--epochs", args.epochs, "--batch-size", args.batch_size,
            "--base-channels", args.base_channels, "--workers", args.workers, "--seed", args.seed,
        ]
        if args.profile == "real-world":
            train_args += ["--require-real-world", "--min-real-train", args.min_real_train,
                           "--min-real-validation", args.min_real_validation,
                           "--min-real-test", args.min_real_test]
        run_stage("model training and ONNX export",
                  command_for(script_dir / "train_segmentation.py", *train_args),
                  root, records)
        run_stage("ONNX bundle validation", command_for(
            script_dir / "validate_model_bundle.py",
            "--model", model_path, "--manifest", runtime_manifest), root, records)
        run_stage("held-out test evaluation", command_for(
            script_dir / "evaluate_onnx.py",
            "--model", model_path, "--model-manifest", runtime_manifest,
            "--dataset-manifest", active_manifest, "--classes", classes_path,
            "--split", "test", "--output", evaluation_report), root, records)
        run_stage("release packaging", command_for(
            script_dir / "package_model.py",
            "--model", model_path, "--manifest", runtime_manifest,
            "--dataset-summary", quality_report, "--data-profile", args.profile,
            "--output", release_path), root, records)
        status = "completed"
    except Exception as exc:
        error = str(exc)
        print(f"PIPELINE FAILED: {error}", file=sys.stderr)
    finally:
        if temporary_manifest and temporary_manifest.exists():
            temporary_manifest.unlink()
        report = {
            "pipeline_version": "1.0.0",
            "status": status,
            "profile": args.profile,
            "dataset_manifest": str(manifest_path),
            "classes": str(classes_path),
            "output_directory": str(output),
            "duration_seconds": round(time.monotonic() - started, 3),
            "stages": records,
            "error": error,
            "limitations": [
                "Synthetic profile measures pipeline behavior and agreement with generated masks only.",
                "Real-world profile requires permission-cleared, independently reviewed samples and does not itself certify legal rights.",
                "A passing run is not a deployment approval; inspect masks, metrics, model card, and held-out data.",
            ],
        }
        report_path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
        print(f"Pipeline report: {report_path}")
    return 0 if status == "completed" else 1


if __name__ == "__main__":
    raise SystemExit(main())

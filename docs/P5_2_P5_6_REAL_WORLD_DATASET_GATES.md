# P5.2–P5.6 — Real-world dataset gates

## P5.2 — Paired asset validation
Run `python training/validate_dataset_annotations.py --manifest dataset/manifest.json --classes training/classes.real-world.example.json`. It checks safe paths, optional SHA-256, reference/mask dimensions, 64×64 skin atlas, taxonomy, non-empty masks, and approval state.

## P5.3 — Annotation QA
Per-sample dimensions and class pixel counts are reported. Unknown labels fail. Reviewer/annotator separation is enforced when annotator identity is present. This is structural QA; humans must still inspect semantic correctness.

## P5.4 — Split audit
Run `python training/audit_dataset_splits.py --manifest dataset/manifest.json`. Reports ratios, Classic/Slim coverage and sourceGroupId leakage. It never moves samples automatically; suggested ratios are advisory.

## P5.5 — Orchestration
Real-world orchestration runs annotation and split audits before model training. Synthetic profile remains supported and cannot become real-world evidence.

## P5.6 — Acceptance summary
Run `python training/summarize_real_world_acceptance.py --readiness artifacts/real-world-readiness.json --annotations artifacts/annotation-validation.json --splits artifacts/split-audit.json --evaluation artifacts/onnx-test-evaluation.json --browser artifacts/browser-inference-benchmark.json`. It hashes evidence reports and blocks when any required evidence is missing or rejected.

**Status:** tooling is implemented; real-world data and physical-device browser evidence are not present, so real-world training and production acceptance remain blocked.

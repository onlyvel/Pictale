# P3.24 — Synthetic vs Real-World Generalization Comparison

PICTALE now has a report comparator for measuring the difference between synthetic and real-world held-out benchmarks.

## Files

- `training/compare_generalization.py` — compares two benchmark JSON reports for the same model versions and same held-out split.
- `training/test_compare_generalization.py` — dependency-free tests for split matching, model identity, and synthetic/real-world separation.

## Workflow

First produce a synthetic-only test benchmark:

```bash
python training/benchmark_models.py \
  --dataset-manifest dataset/manifest.json \
  --classes dataset/classes.json \
  --model artifacts/pictale-pipeline/model/pictale-segmentation.onnx artifacts/pictale-pipeline/model/pictale-model-manifest.json \
  --split test \
  --output artifacts/synthetic-test-benchmark.json
```

Then, once a permission-cleared real-world dataset has passed readiness and annotation review, run a real-world-only test benchmark:

```bash
python training/benchmark_models.py \
  --dataset-manifest dataset/real-world/manifest.json \
  --classes dataset/real-world/classes.json \
  --model artifacts/pictale-pipeline/model/pictale-segmentation.onnx artifacts/pictale-pipeline/model/pictale-model-manifest.json \
  --split test \
  --real-world-only \
  --require-real-world \
  --min-samples 10 \
  --min-mean-iou 0.75 \
  --min-class-iou 0.50 \
  --output artifacts/real-world-test-benchmark.json
```

Finally compare both reports:

```bash
python training/compare_generalization.py \
  --synthetic-report artifacts/synthetic-test-benchmark.json \
  --real-world-report artifacts/real-world-test-benchmark.json \
  --output artifacts/generalization-comparison.json
```

The comparator rejects reports with mixed synthetic/real-world samples, mismatched held-out splits, or different model IDs/versions. The output includes synthetic IoU, real-world IoU, and the descriptive generalization gap.

## Current status

The comparator and CI tests are implemented. A real-world benchmark cannot be produced yet because the repository does not contain an approved, permission-cleared real-world dataset. Synthetic benchmark scores must not be substituted for real-world evidence. This phase adds the evaluation workflow; it does not claim that the current synthetic-only model has passed real-world acceptance.

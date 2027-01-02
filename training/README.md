# PICTALE — Colab training pipeline (P3.3)

This is a reproducible semantic-segmentation starter pipeline, not a trained model. PICTALE includes an original procedural synthetic dataset generator for pipeline smoke tests and synthetic pretraining. Real-world training still requires permission-cleared reference images and human-reviewed masks.

## Files

- `train_segmentation.py`: compact PyTorch U-Net, training, validation, test evaluation, checkpointing and ONNX export.
- `classes.example.json`: grayscale class-ID or optional RGB palette contract.
- `requirements.txt`: Colab dependencies.
- `PICTALE_Colab_Training.ipynb`: Google Colab workflow with Google Drive persistence.

## Synthetic dataset generation

The Colab notebook generates 1,000 paired synthetic samples by default using `scripts/generate-synthetic-dataset.py`, validates the manifest, saves a ZIP archive to Google Drive, and can run segmentation training. The generator creates original pixel-art reference images, paired 64×64 skin atlases, and exact semantic masks. It does not scrape community skins. Synthetic annotations are programmatic ground truth, not human-reviewed real-world examples.

## Annotation tool

Use **Dataset Lab** in PICTALE's top bar to paint masks locally in the browser. Upload the reference image and matching 64×64 skin PNG, choose Classic/Slim, then export. The tool downloads the reference image, skin, grayscale class-ID mask PNG, and sample JSON. Move the three image files to the folders referenced by the JSON and append the JSON object to the manifest `samples` array. The tool intentionally marks exports as `in_progress`; a reviewer must approve the annotation before training.

## Dataset requirements

Each training sample must have an image, paired skin, `annotations.status: approved`, a segmentation mask asset, and a split. Keep source identities in one split using `sourceGroupId`. Class IDs must be contiguous from 0. The synthetic generator uses background, hair, clothing, accessory, skin, and face. Contributor annotations use the Dataset Lab label contract and must be paired with the matching class configuration.

By default masks are grayscale PNGs whose pixel values equal class IDs. Pixel value `255` means unlabelled/ignored, so annotators do not have to guess hidden or ambiguous regions. If `palette` is configured in classes JSON, masks are interpreted as RGB and exact colors map to class IDs. Other unknown values fail training instead of silently becoming background.

## Run

```bash
pip install -r training/requirements.txt
python training/train_segmentation.py --manifest dataset/manifest.json --classes training/classes.example.json --output artifacts --size 256 --epochs 30 --batch-size 8
```

## Outputs

- `best.pt`: best validation mean-IoU checkpoint.
- `metrics.json`: epoch history, validation and optional test metrics.
- `pictale-segmentation.onnx`: fixed batch-1 ONNX logits model.
- `pictale-model-manifest.json`: manifest for PICTALE's current browser ONNX adapter.

The ONNX model and JSON manifest are a pair. Keep artifacts private until dataset rights, quality, and model security are reviewed.

## Limitations

This first pipeline learns semantic segmentation only. It does not learn conversion from a reference image into a complete 64×64 skin. Small or biased datasets produce misleading metrics; preserve the test split for final evaluation.

## Evaluate an exported ONNX model

After training/export, evaluate the ONNX file against an approved dataset split. The evaluator uses the preprocessing and class order recorded in the exported runtime manifest and reports a confusion matrix, per-class IoU/Dice, and foreground macro averages.

```bash
python training/evaluate_onnx.py \
  --model artifacts/pictale-segmentation.onnx \
  --model-manifest artifacts/pictale-model-manifest.json \
  --dataset-manifest dataset/manifest.json \
  --classes training/classes.example.json \
  --split test \
  --output artifacts/onnx-test-evaluation.json
```

Run this on the held-out `test` split only after model choices are finalized. A synthetic test split measures agreement with generated masks; it is not evidence of real-photo generalization. For real-world evaluation, build a separate permission-cleared test set with independently reviewed masks and keep source identities isolated from training.

## Dataset quality report (P3.8)

Before retraining, inspect approved masks and class balance:

```bash
python training/analyze_dataset_quality.py \
  --manifest dataset/manifest.json \
  --classes training/classes.example.json \
  --output artifacts/dataset-quality-report.json
```

The report summarizes approved segmentation samples by split, per-class pixel counts/fractions, missing classes, ignored-pixel ratios, and reference-versus-mask dimensions. It exits with a non-zero status for unreadable/invalid masks or masks with no labelled pixels. Warnings flag missing or rare classes. Review warnings manually: class imbalance can be legitimate, and pixel counts do not verify semantic annotation correctness. Use the exact class configuration paired with the dataset.


## ONNX bundle validation (P3.9)

After exporting the ONNX model and its matching runtime manifest, run a CPU smoke test before importing them into the browser editor:

```bash
python training/validate_model_bundle.py \
  --model artifacts/pictale-segmentation.onnx \
  --manifest artifacts/pictale-model-manifest.json
```

The validator checks class IDs, tensor names, manifest/model input dimensions, output layout and class count, then performs a zero-input inference and rejects non-finite output. This confirms structural compatibility and basic runtime execution; it does not measure segmentation accuracy or real-image quality.


## Reproducible model release package (P3.10)

Create a release ZIP containing the ONNX model, matching runtime manifest, and a model card with SHA-256 hashes:

```bash
python training/package_model.py \
  --model artifacts/pictale-segmentation.onnx \
  --manifest artifacts/pictale-model-manifest.json \
  --dataset-summary artifacts/dataset-quality-report.json \
  --output artifacts/pictale-ai-model-release.zip
```

The optional dataset summary adds approved sample and split counts to the model card. The package records model and manifest byte sizes and SHA-256 digests so files can be checked after transfer. The model card explicitly records synthetic-data limitations. Packaging does not certify licensing, accuracy, safety, or real-world generalization.


## Real-world dataset readiness gate (P3.11)

Before claiming real-photo generalization, collect contributor-created or permission-cleared samples, record the permission source, pair each reference with a skin and reviewed segmentation mask, and keep each source identity in one split. Synthetic samples are excluded from this gate.

```bash
python training/validate_real_world_readiness.py \
  --manifest dataset/manifest.json \
  --output artifacts/real-world-readiness.json \
  --min-train 50 --min-validation 10 --min-test 10
```

The gate checks provenance fields, recognized permission categories, approved masks, reviewer records, source-group split isolation, and minimum real-sample counts. It returns a non-zero exit code when the dataset is not ready. The defaults are minimum workflow thresholds, not statistically sufficient sample sizes. A passing report does not validate the actual consent documents, interpret licenses, or prove mask correctness; independent human review and a separately held-out real-world test remain necessary.


See [Real-World Dataset Collection Protocol](../docs/REAL_WORLD_DATA_COLLECTION.md) for contributor data intake, permission handling, annotation review, and split-isolation requirements. A checklist template is available at dataset/annotation-review.example.json.


## Multi-model benchmark and acceptance gate (P3.13)

Compare one or more ONNX model/manifest pairs against the same approved validation or held-out test samples:

```bash
python training/benchmark_models.py \
  --dataset-manifest dataset/manifest.json \
  --classes training/classes.example.json \
  --model artifacts/pictale-segmentation.onnx artifacts/pictale-model-manifest.json \
  --split test \
  --output artifacts/model-benchmark.json
```

Repeat `--model ONNX_PATH MANIFEST_PATH` to compare additional models. The report contains dataset origin counts, confusion matrices, per-class IoU/Dice, lowest-scoring sample IDs, and a CSV summary. Use `--real-world-only --require-real-world` for a real-only acceptance run. Acceptance checks sample count, foreground macro IoU, and every foreground class IoU; thresholds are configurable with `--min-samples`, `--min-mean-iou`, and `--min-class-iou`. Exit code 2 means one or more model acceptance gates failed. Do not treat synthetic-only scores as evidence of real-world generalization. Keep the test split locked until model selection is complete.


## Dataset intelligence audit (P3.14)

Run the deeper annotation and split audit after the manifest validator and dataset-quality report:

```bash
python training/analyze_dataset_intelligence.py \
  --manifest dataset/manifest.json \
  --classes training/classes.example.json \
  --output artifacts/dataset-intelligence.json
```

The report checks source-group and exact-asset split leakage, per-split Classic/Slim counts, class coverage, ignored-pixel ratios, connected foreground components, tiny components, and mask boundary density. It emits per-sample review signals and a dataset acceptance status. Use `--fail-on-warnings` to make warnings block acceptance, or tune `--min-approved`, `--max-ignored-fraction`, and `--tiny-component-pixels` for a documented project policy. Boundary density and tiny components are diagnostics only; they do not prove an annotation is wrong. Human review remains mandatory. The script does not claim to calculate annotator confidence from pixel statistics.

## Browser inference quality diagnostics (P3.15)

The browser ONNX runtime now returns per-inference diagnostics alongside the segmentation masks:

- Mean per-pixel maximum-softmax confidence for logits models.
- Fraction of pixels below the current 0.60 confidence review threshold.
- Predicted pixel counts for each semantic class.
- A review warning when more than 25% of pixels fall below the threshold.
- Explicitly reports confidence as unavailable for class-map outputs; it does not fabricate a confidence score.

These values are review signals, not calibrated probabilities or proof of correctness. Softmax confidence can be overconfident, especially when the model is evaluated outside its training distribution. Always inspect the generated masks and use the held-out real-world benchmark gate before considering a model suitable for real inputs.


## Production browser model integration (P3.16)

The Image-to-Skin AI panel automatically checks for a same-origin model bundle at:

- `public/models/pictale-segmentation.onnx`
- `public/models/pictale-model-manifest.json`

Vite serves these files at `/models/pictale-segmentation.onnx` and `/models/pictale-model-manifest.json`. Add only a reviewed, compatible release pair. The browser checks HTTP availability and the 250 MB model-size ceiling before enabling inference. If the files are absent, the existing manual ONNX + manifest picker remains available. The model is fetched from the deployed app's own origin; no third-party model URL is silently contacted. Model weights and reference images are not uploaded to a PICTALE backend.

The current synthetic-only checkpoint is not automatically installed as a production default. Do not copy it into `public/models` and label it production-ready: real-world validation and licensing review remain outstanding. This integration provides the automatic loading path and safe manual fallback, not a claim that a vetted production checkpoint exists.


## Real-world-only training (P3.19)

Use PICTALE_RealWorld_Training.ipynb in Google Colab after P3.18 annotation and independent review have produced a permission-cleared dataset. This notebook does not generate synthetic samples. Store the dataset in Google Drive at pictale/real-world-dataset/, with manifest.json, classes.json, and every referenced image, skin, and approved mask. Copy classes.real-world.example.json to that folder as classes.json; its seven IDs match the Dataset Lab contract (0 background, 1 foreground, 2 hair, 3 clothing, 4 accessory, 5 skin, 6 face).

The notebook performs the real-world readiness gate, dataset-quality audit, dataset-intelligence audit, real-only training, ONNX bundle validation, and held-out test evaluation. It saves artifacts to pictale/real-world-training-artifacts/.

The training command supports:
- --real-world-only: exclude samples marked synthetic.
- --require-real-world: implies real-world-only and requires the minimum counts below.
- --min-real-train, --min-real-validation, --min-real-test: default minimums 50 / 10 / 10.

When the real-world gate is enabled, training additionally checks recognized permission/provenance fields, reviewer records, and sourceGroupId split isolation. It fails closed when the real-world sample counts are insufficient. These thresholds are workflow safeguards, not statistically justified sample-size guarantees. Do not lower them merely to force training to start. The model must be evaluated on the untouched real-world test split before any promotion; synthetic-only metrics are not acceptable evidence of real-world generalization.


## End-to-end training orchestration (P3.22)

Run the complete dataset-to-release workflow with one command. The orchestrator stops on the first failed gate and writes a stage-by-stage JSON report, including command, exit code, duration, and the last output lines.

Synthetic pipeline smoke/training:

```bash
python training/run_training_pipeline.py \
  --profile synthetic \
  --manifest dataset/manifest.json \
  --classes training/classes.example.json \
  --output artifacts/synthetic-pipeline \
  --epochs 30
```

Permission-cleared real-world training:

```bash
python training/run_training_pipeline.py \
  --profile real-world \
  --manifest /content/drive/MyDrive/pictale/real-world-dataset/manifest.json \
  --classes /content/drive/MyDrive/pictale/real-world-dataset/classes.json \
  --output /content/drive/MyDrive/pictale/real-world-training-artifacts \
  --epochs 30 \
  --min-real-train 50 --min-real-validation 10 --min-real-test 10
```

The real-world profile first filters synthetic records into a temporary manifest beside the source manifest (asset-relative paths remain intact), then enforces readiness, audits, real-only training, ONNX smoke validation, held-out test evaluation, and release packaging. The source manifest is never rewritten. The package model card records the selected data profile; selecting real-world does not independently prove consent, license validity, annotation correctness, or representative generalization. Review the reports and model card before using a checkpoint.

## Mobile inference optimization (P3.27)

The browser runtime uses a conservative adaptive WASM thread count, enables multiple workers only when the page is cross-origin isolated, and reports model setup, preprocessing, inference, postprocessing, and total timing. WebGPU remains opt-in with WASM fallback. See [mobile inference QA](../docs/P3_27_MOBILE_INFERENCE_OPTIMIZATION.md). Runtime instrumentation does not prove a speedup; collect repeated measurements on actual target devices.


## Compression and release gates (P3.28–P3.29)

Dynamic INT8 quantization is available through `training/quantize_onnx_model.py`. Compare FP32 and INT8 on the same held-out split with `training/benchmark_models.py`; a random-input parity smoke test alone is not sufficient. See [compression benchmark](../docs/P3_28_MODEL_COMPRESSION_BENCHMARK.md) and the [Phase 3 release gate](../docs/P3_29_PHASE3_RELEASE_GATE.md). Real-world approval remains blocked until permission-cleared data, independently reviewed masks, real-only training, and target-device browser evidence are available.


## Browser inference QA reports and benchmark (P4.4–P4.5)

After running the browser ONNX panel on a target device, export a JSON inference report. Validate each report before aggregation:

```bash
python training/validate_browser_inference_report.py qa/browser-run-01.json
```

Aggregate repeated runs by model, backend, and browser/device capability fingerprint:

```bash
python training/benchmark_browser_inference.py \
  --report android-wasm-1=qa/android-wasm-1.json \
  --report android-wasm-2=qa/android-wasm-2.json \
  --report android-wasm-3=qa/android-wasm-3.json \
  --report android-wasm-4=qa/android-wasm-4.json \
  --report android-wasm-5=qa/android-wasm-5.json \
  --min-runs 5 \
  --max-p95-inference-ms 1500 \
  --max-p95-total-ms 2500 \
  --output artifacts/browser-inference-benchmark.json
```

The benchmark keeps WASM and WebGPU separate, calculates mean/P50/P95 inference and total latency, and fails when the run count or P95 latency gates are not met. Default limits are initial QA targets and should be tuned only against documented product requirements. CI tests use synthetic fixtures; no real-device performance is claimed until reports from actual target devices have been collected. See [P4.4 report validation](../docs/P4_4_BROWSER_INFERENCE_REPORT_VALIDATION.md) and [P4.5 browser benchmark](../docs/P4_5_BROWSER_INFERENCE_BENCHMARK.md).


## Browser QA evidence package (P4.6)

Package P4.4 validated browser reports and the P4.5 benchmark into a SHA-256 verified evidence archive:

```bash
python training/package_browser_qa_evidence.py package \
  --report android-wasm-1=qa/android-wasm-1.json \
  --report android-wasm-2=qa/android-wasm-2.json \
  --report android-wasm-3=qa/android-wasm-3.json \
  --report android-wasm-4=qa/android-wasm-4.json \
  --report android-wasm-5=qa/android-wasm-5.json \
  --benchmark artifacts/browser-inference-benchmark.json \
  --output artifacts/pictale-browser-qa-evidence.zip
python training/package_browser_qa_evidence.py validate artifacts/pictale-browser-qa-evidence.zip
```

The package contains reports, benchmark, and an evidence manifest with SHA-256 hashes. Validation rejects altered, missing, unsafe, or unmanifested files. It does not prove model accuracy or physical-device provenance; actual browser reports must be collected from target devices and reviewed by a person. See [P4.6 evidence documentation](../docs/P4_6_BROWSER_QA_EVIDENCE.md).


## Browser QA acceptance gate (P4.7)

After packaging P4.6 evidence, apply the fail-closed acceptance policy:

```bash
python training/accept_browser_qa_evidence.py artifacts/pictale-browser-qa-evidence.zip
```

Default policy requires at least five repeated runs per group, inference P95 <= 1500 ms, total P95 <= 2500 ms, and rejects headless browser user agents. Passing proves only report consistency and runtime thresholds, not model accuracy or physical-device provenance. See [P4.7 acceptance documentation](../docs/P4_7_BROWSER_QA_ACCEPTANCE_GATE.md).


## Exact browser inference backend reporting (P4.8)

WASM and WebGPU are now requested as separate ONNX Runtime execution-provider configurations. WebGPU does not silently fall back to WASM, so exported reports identify the backend that actually completed inference. If WebGPU initialization fails, select WASM explicitly and rerun. This avoids mixing fallback measurements into WebGPU benchmark groups. See [P4.8 backend reporting](../docs/P4_8_BACKEND_ACCURACY_AND_QA_REPORTS.md).


## Hosted model integrity gate (P4.9)

The browser only auto-loads a hosted model when the model card, runtime manifest, and ONNX file are all present; the model card declares a real-world data profile; model identity matches; and browser-computed SHA-256 hashes and byte sizes match the card. Synthetic-only or incomplete bundles remain blocked from hosted production loading. Manual loading is still experimental. See [P4.9 hosted model integrity](../docs/P4_9_HOSTED_MODEL_INTEGRITY.md).

## Browser inference hardening (P4.10)

The ONNX browser adapter validates source image buffer dimensions, limits model input dimensions, checks output tensor rank/spatial bounds, and rejects non-integer or unknown class-map IDs. See [P4.10 browser inference hardening](../docs/P4_10_BROWSER_INFERENCE_INPUT_HARDENING.md).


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

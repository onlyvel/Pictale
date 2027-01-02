# PICTALE — AI Training Foundations (P3.1–P3.2)

This document describes the shipped integration, synthetic training experiment, and dataset foundations. The current checkpoint is not a production-ready model.

## P3.1 — ONNX inference integration

PICTALE now has a browser-side ONNX segmentation adapter in `src/lib/aiModelRuntime.ts`.

### What it provides

- Loads a user-selected ONNX model from a local `File`.
- Runs inference in the browser through ONNX Runtime Web.
- Supports WASM CPU inference and an optional WebGPU execution provider with WASM fallback.
- Configurable input tensor name, width, height, NCHW/NHWC layout, RGB/BGR channel order, scale, mean, and standard deviation.
- Configurable output tensor name, NCHW/NHWC layout, logits or class-map output.
- Converts semantic class IDs into foreground, hair, clothing, and accessory masks at the source image dimensions.
- Releases the inference session after each run.
- Does not upload the reference image or model file to a PICTALE server.

### Model manifest

Start from `src/lib/aiModelManifest.example.json`. The manifest must match the actual model's exported tensor names, dimensions, normalization, output layout, and class IDs. The example is a structural template—not a claim that an arbitrary model uses those tensor names or labels.

The runtime expects a batch-1, four-dimensional segmentation output. Classification models, detection models, multi-output models, and models with custom preprocessing/postprocessing need a dedicated adapter.

### Loading policy

PICTALE does not bundle third-party model weights yet. A checkpoint must be reviewed for:
- model card and source provenance;
- commercial and redistribution permissions;
- training-data and output restrictions;
- expected preprocessing and class taxonomy;
- mobile-browser memory, latency, and file-size constraints.

A model that is research-only or non-commercial must not be treated as a production dependency. No model is automatically downloaded from an unknown URL.

### Current boundary

The ONNX runtime adapter is implemented, but no vetted pretrained segmentation checkpoint is bundled or selected as the default. The existing heuristic analyzer remains the fallback. A compatible ONNX file and matching manifest are required to obtain learned segmentation output.

## P3.2 — Dataset engineering

### Sample structure

Each sample pairs:
- a character reference image;
- a 64×64 Minecraft skin texture;
- the target model (Classic or Slim);
- a dataset split;
- license/provenance information;
- annotation status and optional segmentation/region annotations.

See:
- `dataset/schema/pictale-sample.schema.json`
- `dataset/manifest.example.json`

### Directory convention

```text
dataset/
  images/
  skins/
  masks/
  manifest.json
  schema/
    pictale-sample.schema.json
```

Paths in the manifest are relative to the manifest file. Keep contributor/source permissions with every sample. Do not add images or skins unless the contributor created them, granted explicit permission, or the material has a verified license that permits the intended dataset use.

### Splits and leakage

Assign each character/source identity to exactly one split. Do not put near-duplicates, alternate crops, or the paired skin from the same source identity across train, validation, and test. This prevents evaluation leakage.

Recommended initial split target after enough approved samples exist:
- train: 80%;
- validation: 10%;
- test: 10%.

These are targets, not minimum dataset requirements. Keep the test split untouched during model iteration.

### Annotation workflow

PICTALE now includes a local browser annotator under **Dataset Lab** in the editor header. Upload a character reference and its matching 64×64 skin PNG, select Classic/Slim, and paint the labels. Export downloads four files: reference image, paired skin, grayscale class-ID mask, and sample JSON. Put the three image files in the dataset folders named by the JSON, then append that JSON object to the manifest. The exported annotation status is `in_progress` by design. A human reviewer must inspect it, set status to `approved`, and add the reviewer before the training script will consume it. The annotator is manual; it does not generate labels automatically.

### Annotation rules

- Use normalized coordinates from 0 to 1 for region boxes.
- Use consistent labels from the schema.
- Mark annotations `approved` only after human review.
- Record a reviewer for approved annotations.
- Store segmentation masks as image assets and record their MIME type and dimensions.
- Keep ambiguous/occluded regions unannotated rather than guessing; the annotator exports these pixels as class ID `255`, which the training pipeline ignores.


### Validation

Run:

```bash
npm run validate:dataset -- dataset/manifest.json
```

The validator checks required metadata, unique sample IDs, allowed splits and permissions, path traversal including symlink escapes, file signatures against declared MIME types, optional SHA-256 checksums, cross-split duplicate assets, source-group split leakage, normalized region bounds, and reviewer presence for approved annotations. Add `sourceGroupId` to every related character/reference/skin family so the validator can detect identity leakage.

The example manifest intentionally references placeholder files. Copy it to `dataset/manifest.json` and replace the sample with real, permission-cleared files before running validation.

## P3.3 — Colab training pipeline

A PyTorch U-Net segmentation training starter is available in `training/`. It reads only samples with `annotations.status: approved` and a segmentation mask, supports grayscale class-ID masks or an explicit RGB palette, trains with a validation split, reports foreground macro IoU/Dice and per-class IoU, evaluates the held-out test split when supplied, saves the best checkpoint, and exports ONNX plus a matching browser runtime manifest.

Open `training/PICTALE_Colab_Training.ipynb` in Google Colab and run the cells in order. It generates the default 1,000-sample synthetic dataset, validates it, stores a ZIP archive on Drive, and trains the segmentation starter model. Store output artifacts on Drive so checkpoints and metrics survive Colab session resets. The default notebook settings are starting points, not guaranteed optimal settings; reduce batch size if GPU memory is limited.

The pipeline currently trains semantic segmentation only. It does not yet train the image-to-64×64-skin transformation. A synthetic 1,000-sample training run was completed in Google Colab. The exported ONNX model passed runtime validation and evaluation on 100 synthetic test samples. These results do not establish performance on real character images. See `training/README.md` for the data contract and run instructions.

## Phase completion status

| Workstream | Status |
| --- | --- |
| ONNX browser inference adapter | Implemented |
| Model manifest contract | Implemented |
| Semantic mask output contract | Implemented |
| Vetted pretrained checkpoint | Not bundled; licensing/model evaluation remains |
| Dataset schema and example manifest | Implemented |
| Dataset validation script | Implemented |
| Local browser mask annotator and sample export | Implemented; manual annotations still required |
| PyTorch/Colab segmentation training pipeline | Implemented; not executed |
| Procedural synthetic paired dataset generator | Implemented; generated on demand (1,000 default) |\n| Actual curated contributor dataset | Not populated |
| Human-reviewed annotations | Not populated |

P3.3 training must wait until a legally usable model/checkpoint strategy and a sufficiently curated dataset are selected. The next practical user action is to collect permission-cleared samples and create reviewed masks in Dataset Lab.


## P3.7 — ONNX model evaluation

`training/evaluate_onnx.py` evaluates an exported ONNX segmentation model against approved masks and reports a confusion matrix, per-class IoU/Dice, and foreground macro averages. The synthetic test run evaluated 100 samples with mean IoU 0.9947389 and mean Dice 0.9973500. These are synthetic-data agreement metrics only.

## P3.8 — Dataset quality analysis

`training/analyze_dataset_quality.py` reports approved sample counts per split, per-class pixel distribution, missing/rare classes, ignored-pixel ratios, and reference/mask dimension mismatches. It checks file readability and class IDs but cannot establish semantic annotation correctness. Run it before retraining with the exact class configuration used by the dataset.


## P3.8 — Dataset quality validation

The synthetic dataset quality report completed with 1,000 approved segmentation samples: 800 train, 100 validation, and 100 test; zero warnings and zero errors. This confirms file and annotation-structure checks for the generated dataset, not semantic correctness on real photographs.

## P3.9 — ONNX bundle validation

`training/validate_model_bundle.py` checks that an exported ONNX file and its runtime manifest agree on tensor names, input dimensions, class order, output layout, and channel count. It also performs a CPU smoke inference and rejects non-finite output. This is a structural/runtime check, not an accuracy benchmark. Run it against the files in the Colab training-artifacts directory before importing them into PICTALE.


## P3.10 — Reproducible model packaging

`training/package_model.py` creates a release ZIP with the ONNX file, matching runtime manifest, and a model card containing SHA-256 hashes, file sizes, model classes, intended use, and synthetic-data limitations. The optional dataset-quality report adds sample and split counts. Packaging is a transfer/integrity aid, not a model-quality certification.


## P3.13 — Model benchmarking and acceptance

`training/benchmark_models.py` compares multiple ONNX bundles on an identical approved split and records per-class IoU/Dice, confusion matrices, per-sample foreground IoU, low-scoring sample IDs, and JSON/CSV reports. It supports real-only filtering and a strict real-world acceptance mode. Acceptance requires a minimum sample count, foreground mean IoU, and coverage/threshold compliance for every foreground class. Thresholds are project gates and must be justified for the target use case. Synthetic metrics remain synthetic-only evidence. Use validation for iteration and preserve the held-out test split for final evaluation.


## P3.14 — Dataset Lab Intelligence

`training/analyze_dataset_intelligence.py` adds a pre-training audit for split leakage, duplicate asset hashes across splits, Classic/Slim distribution, per-class coverage, ignored-pixel ratio, connected components, tiny foreground islands, and boundary density. It exports per-sample diagnostics and a machine-readable acceptance result. These are review signals, not semantic truth or annotator confidence; flagged samples must be checked by a human. CI runs the audit against a small generated synthetic fixture as a smoke test only.

## Browser inference quality diagnostics (P3.15)

The browser ONNX runtime now returns per-inference diagnostics alongside the segmentation masks:

- Mean per-pixel maximum-softmax confidence for logits models.
- Fraction of pixels below the current 0.60 confidence review threshold.
- Predicted pixel counts for each semantic class.
- A review warning when more than 25% of pixels fall below the threshold.
- Explicitly reports confidence as unavailable for class-map outputs; it does not fabricate a confidence score.

These values are review signals, not calibrated probabilities or proof of correctness. Softmax confidence can be overconfident, especially when the model is evaluated outside its training distribution. Always inspect the generated masks and use the held-out real-world benchmark gate before considering a model suitable for real inputs.


## P3.16 — Production model loading integration

The browser inference panel now probes only same-origin static assets at `/models/pictale-segmentation.onnx` and `/models/pictale-model-manifest.json`. Place a reviewed model/manifest pair in `public/models/` to enable automatic loading after deployment. When the pair is absent or cannot be fetched, users can still select local files manually. The runtime accepts a Blob, enforces the 250 MB limit, and checks model tensor metadata against the manifest before inference. No external model host is contacted automatically.

No production checkpoint is bundled in this change. The existing ONNX checkpoint was trained and evaluated on synthetic data only, so it must not be promoted as a real-world-ready default. Model licensing, independent real-world evaluation, and performance testing are still release gates.

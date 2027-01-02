# P3.29 — Phase 3 release gate

Phase 3 is complete as an engineering and reproducibility foundation only when the gates below are reviewed. Infrastructure completion must not be confused with production-model approval.

## Automated gates

- [ ] TypeScript typecheck and Vite production build pass.
- [ ] Dataset manifest and asset validator pass.
- [ ] Annotation intake and review workflow tests pass.
- [ ] Python training, evaluation, profiling, quantization, and orchestration scripts compile and expose CLI help.
- [ ] Synthetic dataset smoke test and training pipeline pass.
- [ ] ONNX model bundle passes structural validation and CPU smoke inference.
- [ ] Held-out benchmark reports are retained with model and dataset hashes.
- [ ] Quantized candidate is compared with FP32 on the same held-out split before any promotion.

## Data and model gates

- [ ] Real-world images have documented permission/provenance.
- [ ] Annotation masks are independently reviewed and approved.
- [ ] Source groups are isolated across train, validation, and test.
- [ ] Real-world readiness thresholds are met without weakening the gate.
- [ ] A real-only model is trained and evaluated on a locked, representative real-world test set.
- [ ] Per-class metrics and failure cases meet documented acceptance thresholds.
- [ ] Browser WASM and supported WebGPU configurations are tested on actual target devices.
- [ ] Model card, hashes, data profile, limitations, and rollback artifact are published with the release.

## Current status

The synthetic pipeline, browser ONNX integration infrastructure, dataset tooling, training orchestration, evaluation, profiling, and quantization tooling exist. Synthetic training metrics only measure agreement with procedurally generated masks. The real-world dataset, real-only training run, target-device browser measurements, and production model approval remain external gates; they must not be marked complete until their evidence exists.

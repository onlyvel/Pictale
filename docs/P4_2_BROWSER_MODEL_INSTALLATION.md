# P4.2 — Browser model bundle installation

The browser runtime already supports same-origin loading from `/models/pictale-segmentation.onnx` and `/models/pictale-model-manifest.json`. This installer adds a fail-closed promotion step:

```bash
python training/install_web_model.py --bundle artifacts/pictale-ai-model-release.zip --release-evidence artifacts/phase3-release-evidence.json --output-dir public/models
```

It refuses synthetic/unknown data profiles, invalid model-card hashes, incompatible tensor contracts, failed ONNX CPU smoke inference, and any release evidence manifest that does not pass all five Phase 3 acceptance checks. The ZIP must contain exactly the ONNX model, its matching runtime manifest, and model card.

Do not run this with the existing synthetic-only release. Real-world evidence must be produced and reviewed first. The installer writes only approved model assets to `public/models`, which Vite serves at `/models`.

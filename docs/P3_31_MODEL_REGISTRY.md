# P3.31 — Versioned model registry

The registry records immutable model identity, runtime-manifest identity, model-card identity, artifact SHA-256 values, byte size, and training-data profile.

Build an entry from a packaged model:
```bash
python training/model_registry.py build \
  --model artifacts/pictale-segmentation.onnx \
  --manifest artifacts/pictale-model-manifest.json \
  --model-card artifacts/pictale-model-card.json \
  --registry artifacts/model-registry.json
```

Validate the registry and every referenced asset:
```bash
python training/model_registry.py validate --registry artifacts/model-registry.json
```

Synthetic models are always recorded as not production eligible. A real-world profile is only a prerequisite, not automatic approval; the Phase 3 release evidence gate must still pass. The registry does not upload, deploy, or promote models.

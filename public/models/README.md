# PICTALE browser model assets

Place a reviewed ONNX segmentation release and its exact matching runtime manifest here:

- `pictale-segmentation.onnx`
- `pictale-model-manifest.json`

The application auto-loads these same-origin assets from `/models/`. Keep the pair version-matched and verify it with `training/validate_model_bundle.py` before adding it.

Do not publish the current synthetic-only checkpoint as a production-ready model. A real-world permission-cleared benchmark and licensing review are still required. This directory intentionally contains no model weights until those gates pass.

# P4.9 — Hosted Model Integrity & Production Profile Gate

PICTALE's browser no longer treats the mere presence of ONNX and manifest files as a production model.

## Required same-origin assets

- `/models/pictale-segmentation.onnx`
- `/models/pictale-model-manifest.json`
- `/models/pictale-model-card.json`

Before enabling hosted inference, the browser verifies:
- The model card declares `training_data.profile: real-world`.
- Model ID and version match the runtime manifest.
- The card contains SHA-256 hashes and byte sizes for the ONNX and manifest files.
- Browser-computed SHA-256 values and byte sizes match the card.
- The ONNX file remains within the 250 MB browser limit.

A synthetic-only or incomplete bundle is not auto-loaded as a production model. Manual ONNX + manifest selection remains available for explicitly experimental use and does not bypass the production acceptance gate.

## Security boundary

The checks detect accidental file mismatch and prevent the known synthetic-only release profile from being treated as production. A same-origin model card is not a signed publisher identity; a party able to replace all deployed assets can replace the card and hashes too. Deployment access control and trusted release provenance remain necessary.

## Verification

CI runs the TypeScript typecheck and production build. Actual browser fetch, Web Crypto availability, and inference must still be tested in the deployed target browser. No production model is currently bundled by this change.

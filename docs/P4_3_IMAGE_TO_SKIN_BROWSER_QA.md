# P4.3 — Image-to-Skin browser QA

## Automated safeguards
- Manual ONNX model and manifest selections must be supplied as a pair. A manual model can no longer accidentally run against a previously hosted manifest.
- The UI can export a JSON inference report containing model identity, selected backend, browser/device capability information, source dimensions, runtime timings, and confidence diagnostics.
- The report explicitly marks visual review as required. It is not an accuracy benchmark by itself.

## Device test procedure
1. Open PICTALE in the target Android browser.
2. Open Image-to-Skin and load a permission-cleared character reference image.
3. Select the matching ONNX file and manifest from the same model bundle.
4. Run WASM inference first. Inspect silhouette, hair, clothing, and accessory masks against the source image.
5. Generate the skin and inspect the 64×64 result before applying.
6. Export the browser inference report.
7. Repeat with WebGPU only if the browser supports it; compare masks and runtime.
8. Record visible segmentation mistakes separately. A successful run is not an accuracy pass.

## Current limitation
No real-world-approved model bundle is currently included in the repository. The existing ONNX checkpoint was trained on synthetic data and is unsuitable for production promotion. Browser/device QA using that checkpoint is useful only as an experimental integration test. Real-world accuracy requires a permission-cleared, independently annotated held-out dataset and a real-world-only model.

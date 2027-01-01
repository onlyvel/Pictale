# P3.23 — Browser AI Inference & Model Compatibility

## Goal

Verify that a trained ONNX segmentation bundle can be loaded and executed by PICTALE in the browser, and that its semantic masks are passed into Image-to-Skin generation correctly. This phase hardens runtime input/output validation and defines a repeatable browser QA procedure.

## Runtime hardening

The browser runtime now rejects:
- Unsupported semantic labels or output layout/kind values in a manifest.
- Output tensors with an unexpected element count.
- NaN or infinite output values.
- Class-map tensors with more than one channel.
- Class-map predictions that reference class IDs absent from the manifest.

These checks detect malformed or incompatible bundles; they do not establish model accuracy.

## Test the Colab release in PICTALE

1. In Colab, confirm that this file exists:
   `/content/Pictale/artifacts/pictale-pipeline/pictale-ai-model-release.zip`.
2. Download the ZIP to the device. Keep the ONNX file and its matching manifest together.
3. Extract the ZIP. It should contain:
   - `pictale-segmentation.onnx`
   - `pictale-model-manifest.json`
   - `pictale-model-card.json`
4. Open PICTALE's Image-to-Skin Studio and upload a front-facing character reference.
5. In **Pretrained AI · ONNX**, select the extracted ONNX file and its matching JSON manifest.
6. Leave the inference backend on WASM for the baseline test, then choose **Run pretrained AI analysis**.
7. Inspect the class-pixel counts, confidence diagnostics, and character analysis. Generate a texture and visually inspect it before applying it.
8. Repeat with WebGPU only on a browser/device that supports it. Compare the result with WASM.

The current model was trained on procedural synthetic samples. Use manual loading for QA only. Do not copy this synthetic-only model into `public/models/` or describe it as production-ready.

## Expected model contract

The current Colab export uses:
- Input: `[1, 3, 256, 256]`, float32, NCHW, RGB, values scaled by `1/255`.
- Output: `[1, 6, 256, 256]`, NCHW logits.
- Class IDs: 0 background, 1 hair, 2 clothing, 3 accessory, 4 skin, 5 face.

The runtime manifest exported beside the ONNX file is the source of truth. Always load that exact manifest; do not substitute `training/classes.example.json` or hand-edit class IDs.

## QA checklist

- [ ] ONNX and matching manifest load without a compatibility error.
- [ ] Inference completes on WASM.
- [ ] Output contains no runtime validation errors.
- [ ] Predicted class counts are displayed.
- [ ] Confidence diagnostics are displayed for logits output.
- [ ] Hair, clothing, and accessory masks are inspected against the source image.
- [ ] Generated 64×64 texture is inspected before applying.
- [ ] WASM and WebGPU results are compared when WebGPU is available.
- [ ] Browser/device, model version, inference duration, and observed issues are recorded.

## Interpretation

A successful browser inference confirms that the bundle executes and produces masks. It does not establish real-world segmentation quality. The current model's high held-out score measures agreement with generated synthetic masks only. Real-world suitability requires permission-cleared real reference images, independently reviewed masks, and a separate real-world held-out benchmark.

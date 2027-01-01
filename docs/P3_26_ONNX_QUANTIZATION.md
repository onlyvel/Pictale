# P3.26 — ONNX Dynamic INT8 Quantization

Create a separately named quantized artifact. The original FP32 model is never overwritten.

```bash
python training/quantize_onnx_model.py \
  --model artifacts/pictale-pipeline/model/pictale-segmentation.onnx \
  --manifest artifacts/pictale-pipeline/model/pictale-model-manifest.json \
  --output artifacts/pictale-pipeline/model/pictale-segmentation-int8.onnx \
  --max-mean-absolute-error 0.08
```

The tool applies ONNX Runtime dynamic INT8 weight quantization, checks the ONNX graph, compares original and quantized output on a deterministic input, validates shape and finite values, and writes a SHA-256, file-size, size-reduction, and parity report.

## Important limitations

This is dynamic weight quantization, not calibrated full-integer activation quantization. Convolution operator coverage and performance gains vary by runtime and provider. A successful parity smoke test is not proof of segmentation quality. Run the held-out dataset benchmark for the quantized model, then test the exact artifact in browser WASM/WebGPU before selecting it.

Keep the FP32 artifact as baseline and fallback. Do not replace the production runtime model with an INT8 artifact until real-world evaluation and browser compatibility gates pass.

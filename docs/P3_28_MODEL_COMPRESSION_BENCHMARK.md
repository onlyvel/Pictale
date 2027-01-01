# P3.28 — Model compression benchmark

## Quantization workflow

Create a dynamic INT8 candidate from a validated FP32 ONNX model:

```bash
python training/quantize_onnx_model.py \
  --model artifacts/pictale-segmentation.onnx \
  --manifest artifacts/pictale-model-manifest.json \
  --output artifacts/pictale-segmentation-int8.onnx
```

The script runs ONNX structural validation and a deterministic numerical parity smoke test, then writes a JSON report with source and candidate hashes, file sizes, reduction percentage, output shape, and parity error.

## Required acceptance comparison

Numerical parity on a random tensor is not an accuracy test. Evaluate FP32 and INT8 on the exact same held-out dataset and split:

```bash
python training/benchmark_models.py \
  --dataset-manifest dataset/manifest.json \
  --classes training/classes.example.json \
  --model artifacts/pictale-segmentation.onnx artifacts/pictale-model-manifest.json \
  --model artifacts/pictale-segmentation-int8.onnx artifacts/pictale-model-manifest.json \
  --split test \
  --output artifacts/fp32-int8-benchmark.json
```

Use a real-world-only test split for real-world release decisions. Do not promote a candidate if per-class quality regresses beyond the project's documented threshold, if output contracts differ, or if browser inference fails. Keep the FP32 model as rollback.

## Limitations

Dynamic weight quantization may not reduce a convolution-heavy model or improve browser latency. The current quantizer's parity test is a smoke test; the held-out segmentation benchmark and device-level browser profiling are separate required gates. No INT8 artifact is promoted automatically.

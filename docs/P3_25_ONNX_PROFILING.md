# P3.25 — ONNX Runtime Profiling

Run a reproducible CPU baseline against a trained ONNX bundle:

```bash
python training/profile_onnx_inference.py \
  --model artifacts/pictale-pipeline/model/pictale-segmentation.onnx \
  --manifest artifacts/pictale-pipeline/model/pictale-model-manifest.json \
  --warmup 10 \
  --iterations 100 \
  --output artifacts/pictale-pipeline/inference-profile.json
```

The report records model SHA-256 and size, output shape, mean/median/p90/p95 latency, throughput, and deterministic-output check. ONNX Runtime's detailed profiling trace is also generated.

This script measures CPU inference only. It is not a substitute for browser-device profiling: WASM and WebGPU timings must be measured in the actual browser and device. A zero tensor is used for repeatable runtime profiling, not for accuracy evaluation. Do not compare these timings with browser timings as if they were equivalent workloads.

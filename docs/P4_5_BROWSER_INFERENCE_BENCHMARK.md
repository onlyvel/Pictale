# P4.5 — Browser inference benchmark and acceptance gate

The benchmark aggregates repeated JSON reports exported by PICTALE's ONNX panel. It groups measurements by model ID/version, backend, browser user-agent, hardware concurrency, and cross-origin isolation state. WASM and WebGPU are never pooled together.

## Collect reports

On each target browser/device, use the same permission-cleared test images and the same model/manifest pair. Run inference repeatedly, export each report, and keep the files together in a QA folder. Collect at least five runs per model/backend/device group. Record device model, OS version, browser version, power mode, and test conditions separately in the QA log.

## Run the benchmark

```bash
python training/benchmark_browser_inference.py \
  --report android-wasm-1=qa/android-wasm-1.json \
  --report android-wasm-2=qa/android-wasm-2.json \
  --report android-wasm-3=qa/android-wasm-3.json \
  --report android-wasm-4=qa/android-wasm-4.json \
  --report android-wasm-5=qa/android-wasm-5.json \
  --min-runs 5 \
  --max-p95-inference-ms 1500 \
  --max-p95-total-ms 2500 \
  --output artifacts/browser-inference-benchmark.json
```

Add separate report arguments for WebGPU and additional devices. The tool produces a JSON report with mean, P50 and P95 latency, run counts, per-group gate outcomes, and an overall pass/fail result. Exit code 2 indicates that at least one group did not meet its run-count or latency threshold.

## Gate interpretation

The default latency limits are initial project targets, not universal performance guarantees. Tune them only with a documented product requirement and representative low-end Android devices. A group passes only when it has the minimum number of measurements and both P95 limits pass. A report with too few runs fails closed.

## Limitations

- This measures only the reports supplied; it does not infer performance on untested hardware.
- Runtime latency is not segmentation accuracy.
- Browser user-agent is not a reliable device model identifier; maintain a separate QA log with exact device/OS/browser details.
- Compare WASM and WebGPU as separate groups.
- Use identical test images, model versions, and repeatable conditions. Avoid comparing reports captured with different image sizes or different model assets.
- Keep exported reports private when their browser metadata may reveal environment information.

No benchmark is marked as passed until actual device reports are collected. CI tests validate the aggregation and gate logic using synthetic test fixtures, not real device performance.

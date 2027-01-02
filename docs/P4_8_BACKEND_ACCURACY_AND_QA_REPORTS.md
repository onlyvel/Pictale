# P4.8 — Accurate Browser Backend Reporting

Browser QA evidence must record the execution backend actually selected for a successful inference, not silently label a fallback as WebGPU.

## Runtime behavior

- WASM requests create a WASM-only ONNX Runtime session.
- WebGPU requests create a WebGPU-only session. If WebGPU cannot initialize or execute, the run fails with an error instead of silently falling back to WASM.
- Successful inference returns the backend used, and the report exporter writes that value.
- WASM thread count is recorded only for WASM runs.

This makes WASM and WebGPU benchmark groups meaningful. Users can switch to WASM after a WebGPU failure and rerun explicitly. No performance or compatibility claim is made without actual target-browser measurements.

## Validation

CI typechecks and builds the browser application. Real WebGPU availability and inference still require a supported physical browser/device. See P4.3 and P4.5 QA procedures.

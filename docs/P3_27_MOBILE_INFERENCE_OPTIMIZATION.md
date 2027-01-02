# P3.27 — Mobile inference optimization

## Implemented

- The browser runtime selects a conservative WASM worker count from `navigator.hardwareConcurrency`.
- WASM uses one thread unless the page is cross-origin isolated; isolated pages use a capped adaptive count.
- WebGPU remains opt-in and keeps WASM as the configured fallback provider.
- Inference diagnostics now report session setup, preprocessing, inference, postprocessing, and total elapsed time.
- Model files remain local to the browser; no upload endpoint is introduced.

## Mobile validation

1. Open the editor on a real Android device and a desktop browser.
2. Run the same reviewed model and image with WASM.
3. Record total time, inference time, device/browser, model hash, and memory pressure.
4. If WebGPU is available, run it separately and compare output masks visually and numerically.
5. Repeat each configuration at least five times after one warm-up run; compare median and P95, not a single best run.
6. Confirm changing the model file and manifest does not reuse stale results.

## Constraints

This phase adds adaptive runtime settings and instrumentation. It does not claim a measured speedup: browser/device measurements have not been collected in CI. WASM multithreading depends on cross-origin isolation and browser support. WebGPU availability and provider fallback behavior vary by browser and device. Keep WASM as the compatibility baseline.

# ONNX Segmentation Adapter Contract

The browser runtime is exposed from `src/lib/aiModelRuntime.ts`.

```ts
import { runOnnxSegmentation, type OnnxSegmentationManifest } from "./aiModelRuntime";

const result = await runOnnxSegmentation(modelFile, sourceImageData, manifest, "wasm");
// result.foreground, result.hair, result.clothing, result.accessories are Uint8Array masks.
// Each mask has sourceImageData.width * sourceImageData.height entries.
```

The manifest must describe the exact exported ONNX model. Do not copy the example class IDs unless the checkpoint uses that same taxonomy. For logits, the adapter selects the maximum-scoring class per pixel and calculates its softmax confidence. For class-map output, each pixel value is treated as its class ID.

Supported tensor contract:
- input: float32, batch size 1, three image channels;
- output: batch size 1, four-dimensional class logits or class map;
- output class IDs are mapped to PICTALE semantic labels in the manifest.

The runtime uses WASM by default. WebGPU can be requested, with WASM fallback. Device/browser support and memory availability vary; keep the model compact and test on target Android browsers.

# P4.10 — Browser Inference Input & Tensor Hardening

The browser runtime now rejects invalid source image buffers, manifest input dimensions outside 16–1024 pixels, output tensors with invalid ranks/dimensions or excessive spatial size, and class-map values that are not valid integer class IDs.

These checks reduce accidental resource exhaustion and catch malformed model contracts before masks are allocated or applied. They do not make untrusted ONNX files risk-free; only load models from sources you trust.

CI verifies TypeScript types and the production build. Device-specific memory/performance behavior still needs real browser testing.

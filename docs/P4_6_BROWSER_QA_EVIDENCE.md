# P4.6 — Browser QA Evidence & Reproducibility

P4.6 packages the P4.4 validated inference reports and P4.5 benchmark into one integrity-checked ZIP. It records SHA-256 hashes and validates the archive before evidence is shared or submitted.

## Package

First export browser inference JSON reports from PICTALE on the target browser/device. Generate a P4.5 benchmark from the same reports. Then run:

```bash
python training/package_browser_qa_evidence.py package \
  --report android-wasm-1=qa/android-wasm-1.json \
  --report android-wasm-2=qa/android-wasm-2.json \
  --report android-wasm-3=qa/android-wasm-3.json \
  --report android-wasm-4=qa/android-wasm-4.json \
  --report android-wasm-5=qa/android-wasm-5.json \
  --benchmark artifacts/browser-inference-benchmark.json \
  --output artifacts/pictale-browser-qa-evidence.zip
```

## Validate

```bash
python training/package_browser_qa_evidence.py validate \
  artifacts/pictale-browser-qa-evidence.zip
```

The validator checks archive paths, duplicate and unmanifested files, report schema, model/backend metadata, report counts, and SHA-256 integrity for each report and benchmark.

## Evidence handling

- Export reports from actual target-device browser sessions; CI fixtures are only software tests.
- Use the same approved test input and document the device/browser conditions.
- Do not include source images, personal data, credentials, or private consent documents.
- Keep WASM and WebGPU groups separate.
- A valid package proves file integrity and schema consistency only. It does not prove segmentation accuracy, real-world generalization, or that reports came from a particular physical device.
- Human review remains required. No accuracy claim is made by this package.

## Completion boundary

P4.6 implementation and automated integrity tests can be completed in CI. Actual Android browser evidence must be collected by running PICTALE on the device; this repository workflow does not fabricate device results.

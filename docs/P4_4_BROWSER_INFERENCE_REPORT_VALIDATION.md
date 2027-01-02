# P4.4 — Browser inference QA report validation

PICTALE can export a JSON report after an ONNX inference run. This validator checks that the report is structurally complete and internally consistent before it is archived or used in a QA review.

## Run

```bash
python training/validate_browser_inference_report.py pictale-browser-inference-report.json
```

Optionally save a compact validation summary:

```bash
python training/validate_browser_inference_report.py report.json --output artifacts/browser-report-validation.json
```

## Checks

- Schema version, model identity, backend and browser capability metadata.
- Valid source image dimensions.
- Confidence values are finite and within [0, 1], or explicitly unavailable.
- Predicted class pixel counts sum to the source image pixel count.
- Runtime timings are finite and non-negative.
- Review remains explicitly required.

## Important interpretation

A valid report proves only that its fields are structurally consistent. It does not prove the browser output is accurate, that the model generalizes to real character images, or that a device performance target was met. Human visual review and a permission-cleared held-out benchmark remain necessary.

## Privacy

The report includes the browser user-agent string and device capability count. Review the report before sharing it publicly; remove identifying or environment-specific details where appropriate.

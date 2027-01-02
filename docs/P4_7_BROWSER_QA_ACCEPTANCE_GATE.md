# P4.7 — Browser QA Acceptance Gate

The P4.7 gate applies a fail-closed policy to a P4.6 evidence ZIP. It verifies bundle integrity, report-to-benchmark group consistency, model/backend/browser/source identity, minimum repetitions, P95 latency thresholds, and explicit passing status.

## Run

```bash
python training/accept_browser_qa_evidence.py artifacts/pictale-browser-qa-evidence.zip
```

Defaults:
- At least 5 runs per model/browser/backend/source-dimension group.
- Inference P95 <= 1500 ms.
- Total pipeline P95 <= 2500 ms.
- Headless browser user agents rejected.

Threshold overrides are available through CLI flags. Headless runs can be permitted for engineering diagnostics with `--allow-headless`, but they must not be presented as physical-device evidence.

## What passing means

A pass means only that the supplied reports are structurally consistent and meet the selected runtime thresholds. It does not establish segmentation accuracy, real-world model generalization, or cryptographic proof of physical-device provenance. The report user-agent and hardware metadata are self-reported browser fields. Human visual mask review is still required.

# P3.32 — AI model monitoring dashboard

Generate a static dashboard from actual JSON reports produced by the PICTALE evaluation and profiling tools:

    python training/ai_monitoring_dashboard.py --report cpu=artifacts/inference-profile.json --report quantization=artifacts/pictale-segmentation-int8.quantization-report.json --report benchmark=artifacts/model-benchmark.json --json-output artifacts/ai-monitoring.json --html-output artifacts/ai-monitoring.html

The dashboard reports only values present in supplied files. Missing values are displayed as unavailable; no metrics are synthesized. Add a real-world benchmark report only after the held-out real-world evaluation exists. Synthetic scores must not be interpreted as real-world performance. The output is static and local; it does not transmit model data or images.

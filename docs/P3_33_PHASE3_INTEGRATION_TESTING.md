# P3.33 — Phase 3 integration verification

This integration suite verifies that model registry integrity and the production evidence gate work together.

Run:

    python -m unittest discover -s training -p 'test_phase3_integration.py' -v

The suite proves two safety properties:
- A synthetic model can be registered for traceability but is not marked production eligible, and an empty production evidence manifest remains blocked.
- A release evidence manifest with all five passing JSON artifacts and matching SHA-256 values passes the gate.

This is an automated integration test of the release tooling. It is not a substitute for real-world dataset collection, actual GPU training, browser execution, or Android device benchmarking.

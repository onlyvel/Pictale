# P3.20 — Dataset Ingestion & Integration

The Annotation Studio exports a four-file bundle per sample: reference image, paired skin, grayscale semantic mask, and a JSON sample record. This phase adds a deterministic local importer so those bundles can be assembled into the training dataset without manually editing the manifest.

## Import

1. Export samples from Dataset Lab. Keep each export's four files together.
2. Put one or more export batches in separate folders.
3. From the repository root, run:

```bash
npm run import:annotations -- --root dataset ./exports/batch-a ./exports/batch-b
```

4. The importer verifies sample IDs, model/split values, permission metadata, annotation status, and the presence of all three image assets. It copies assets into the paths declared by the exported JSON, computes SHA-256 digests, and appends records to `dataset/manifest.json`.
5. Validate the resulting dataset:

```bash
npm run validate:dataset -- dataset/manifest.json
```

## Safety and review guarantees

- Import is local; no images or masks are uploaded.
- Duplicate sample IDs are rejected.
- Unsafe asset paths and conflicting destination files are rejected.
- Missing assets are rejected before manifest changes are written.
- SHA-256 digests are recorded for imported assets.
- Exported samples must remain `in_progress`; the importer never approves annotations.
- A separate reviewer must inspect pairing, mask quality, permissions, and split isolation before a sample is marked `approved`.
- The importer does not independently verify legal permission or semantic correctness.

## Scope

P3.20 automates bundle ingestion, not contributor consent, annotation review, or model training. The current repository still does not contain a real-world contributor dataset.

# P3.21 — Dataset Review & Approval Workflow

P3.21 adds a local review gate between annotation export and model training.

## Review file format

Create one JSON review record per sample using the structure in `dataset/annotation-review.example.json`. Save each file as:

```text
dataset/reviews/sample-<sample-id>.review.json
```

Replace the example IDs with opaque sample and pseudonymous reviewer IDs. The reviewer must be a different person from the annotator. Do not put names, contact details, account handles, or private permission documents in the repository.

Set every checklist field to `true` only after the corresponding item has actually been checked. Use one of these decisions:

- `pending`: no manifest change.
- `approved`: all checklist items must be true; sample becomes `annotations.status: approved`.
- `rejected`: sample becomes `annotations.status: reviewed`, not trainable as approved.

## Apply reviews

Preview changes without writing:

```bash
node scripts/apply-annotation-reviews.mjs --manifest dataset/manifest.json --reviews dataset/reviews --dry-run
```

Apply valid decisions:

```bash
npm run review:annotations
```

The script rejects missing samples, mismatched filenames, duplicate reviews, same-person annotator/reviewer, incomplete approval checklists, and invalid decisions. It aborts the entire batch on validation errors so the manifest is not partially updated.

## After review

Run the dataset validator and real-world readiness audit before training:

```bash
npm run validate:dataset -- dataset/manifest.json
python training/validate_real_world_readiness.py --manifest dataset/manifest.json
```

Approval is a workflow record, not a legal determination or guarantee of annotation correctness. Reviewers must independently confirm permission scope, paired assets, mask alignment, class semantics, and split isolation. Keep sensitive evidence outside Git.

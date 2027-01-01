# PICTALE Dataset

This folder defines the data contract for future PICTALE training. It does not contain a real training dataset yet.

## Quick start

1. Copy `manifest.example.json` to `manifest.json`.
2. Add approved reference images under `images/`.
3. Add their paired 64×64 skin textures under `skins/`.
4. Replace the example sample and record provenance, permission, model, and split.
5. Add reviewed masks/regions when available.
6. Run `npm run validate:dataset -- dataset/manifest.json`. Add SHA-256 digests to assets for reproducibility; when supplied, the validator verifies them against file contents. Declared PNG/JPEG/WebP MIME types are checked against file signatures.

## Consent and licensing

Only contribute data you created or have explicit permission to use for model training, or data whose license clearly permits that use. Record attribution and source. Do not assume that publicly viewable images or downloadable skins are automatically training-safe.

## Split integrity

Keep all examples from one character/source identity in a single split. Never distribute crops or paired skins from one source identity across train, validation, and test. Set the same `sourceGroupId` on related samples; the validator rejects a group assigned to multiple splits and also detects identical asset bytes reused across splits.

## Files

- `schema/pictale-sample.schema.json`: JSON Schema for a training sample.
- `manifest.example.json`: starter manifest with placeholder asset paths.
- `../scripts/validate-dataset.mjs`: local manifest and file validator.

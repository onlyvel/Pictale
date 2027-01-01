# PICTALE Dataset

This folder defines the data contract for PICTALE training. Real contributor-provided samples are not populated yet. An original synthetic dataset can be generated locally with `scripts/generate-synthetic-dataset.py` (default 1,000 paired samples); see the synthetic workflow below.

## Quick start

1. Copy `manifest.example.json` to `manifest.json`.
2. Add approved reference images under `images/`.
3. Add their paired 64×64 skin textures under `skins/`.
4. Replace the example sample and record provenance, permission, model, and split.
5. Add reviewed masks/regions when available.
6. Run `npm run validate:dataset -- dataset/manifest.json`. Add SHA-256 digests to assets for reproducibility; when supplied, the validator verifies them against file contents. Declared PNG/JPEG/WebP MIME types are checked against file signatures.

## Browser annotation workflow

1. Open PICTALE and choose **Dataset Lab** in the top bar.
2. Load a permission-cleared character reference image.
3. Upload the matching 64×64 Minecraft skin PNG and choose Classic or Slim.
4. Paint the semantic classes (hair, clothing, accessory, skin, face) over the source. Use Background/Eraser to clear mistakes; Undo restores the previous stroke.
5. Enter a unique sample ID and a stable `sourceGroupId`. Keep related images and skins in the same split.
6. Choose the split and record the real permission source and attribution.
7. Export the sample. The browser downloads four files: reference image, paired skin, grayscale mask, and sample JSON.
8. Move the three image files into `dataset/images/`, `dataset/skins/`, and `dataset/masks/` using their downloaded filenames. Append the JSON object to `manifest.json`'s `samples` array.
9. Have another person review the mask. Only then set `annotations.status` to `approved` and add a reviewer. Training ignores masks that are not approved.

The annotator stores class IDs as grayscale pixel values: 0 background, 1 foreground, 2 hair, 3 clothing, 4 accessory, 5 skin, 6 face, and 255 for unlabelled/ignored pixels. The synthetic generator uses a separate six-class contract (0 background, 1 hair, 2 clothing, 3 accessory, 4 skin, 5 face); its generated `classes.json` must be used with its dataset. Do not mix masks from the two contracts in one training run unless they are converted to a shared taxonomy. Unlabelled areas remain transparent in the preview and are ignored by the training loss, so ambiguous regions do not need to be guessed. Annotation happens locally in the browser; images and masks are not uploaded by the tool. The first version is a manual brush annotator, not automatic labeling.

## Consent and licensing

Only contribute data you created or have explicit permission to use for model training, or data whose license clearly permits that use. Record attribution and source. Do not assume that publicly viewable images or downloadable skins are automatically training-safe.

## Split integrity

Keep all examples from one character/source identity in a single split. Never distribute crops or paired skins from one source identity across train, validation, and test. Set the same `sourceGroupId` on related samples; the validator rejects a group assigned to multiple splits and also detects identical asset bytes reused across splits.

## Files

- `schema/pictale-sample.schema.json`: JSON Schema for a training sample.
- `manifest.example.json`: starter manifest with placeholder asset paths.
- `../scripts/validate-dataset.mjs`: local manifest and file validator.\n- `../scripts/import-annotation-bundles.mjs`: imports Annotation Studio export folders without auto-approving samples.
- `../scripts/apply-annotation-reviews.mjs`: applies independent review decisions; approval requires a complete checklist and a different reviewer.


## Real-world collection and review (P3.12)

Follow [docs/REAL_WORLD_DATA_COLLECTION.md](../docs/REAL_WORLD_DATA_COLLECTION.md) before adding contributor data. Use [annotation-review.example.json](annotation-review.example.json) as a per-sample review record. Never commit personal contact details or private permission documents. Samples require a second-person review before approval and training.


See [Dataset Review Workflow](../docs/DATASET_REVIEW_WORKFLOW.md) for the review gate.

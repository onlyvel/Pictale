# PICTALE Dataset

This folder defines the data contract for future PICTALE training. It does not contain a real training dataset yet.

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
3. Paint the semantic classes (hair, clothing, accessory, skin, face) over the source. Use Background/Eraser to clear mistakes; Undo restores the previous stroke.
4. Enter a unique sample ID and a stable `sourceGroupId`. Keep related images and skins in the same split.
5. Choose the split and record the real permission source and attribution.
6. Export the grayscale mask PNG and sample JSON. Copy the original reference image into `dataset/images/` and the mask into `dataset/masks/` using the filenames in the JSON.
7. Add the paired 64×64 skin into `dataset/skins/`, then append the exported JSON object to `manifest.json`'s `samples` array. Update the `model` field if the sample is Slim.
8. Have another person review the mask. Only then set `annotations.status` to `approved` and add a reviewer. Training ignores masks that are not approved.

The annotator stores class IDs as grayscale pixel values: 0 background, 1 foreground, 2 hair, 3 clothing, 4 accessory, 5 skin, 6 face. Annotation happens locally in the browser; images and masks are not uploaded by the tool. The first version is a manual brush annotator, not automatic labeling.

## Consent and licensing

Only contribute data you created or have explicit permission to use for model training, or data whose license clearly permits that use. Record attribution and source. Do not assume that publicly viewable images or downloadable skins are automatically training-safe.

## Split integrity

Keep all examples from one character/source identity in a single split. Never distribute crops or paired skins from one source identity across train, validation, and test. Set the same `sourceGroupId` on related samples; the validator rejects a group assigned to multiple splits and also detects identical asset bytes reused across splits.

## Files

- `schema/pictale-sample.schema.json`: JSON Schema for a training sample.
- `manifest.example.json`: starter manifest with placeholder asset paths.
- `../scripts/validate-dataset.mjs`: local manifest and file validator.

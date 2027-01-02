# PICTALE Real-World Dataset Collection Protocol (P3.12)

## Goal

Build a small, permission-cleared evaluation set for character-reference segmentation. This phase is data operations only: it does not claim that the current synthetic model generalizes to real images.

## Accepted sample package

Each sample must contain:

- One reference image the contributor created or is explicitly allowed to submit for model training.
- Its paired 64×64 Minecraft skin PNG, with Classic or Slim recorded accurately.
- A Dataset Lab semantic mask exported from the reference image.
- A unique opaque sample ID and stable sourceGroupId. Do not put a person's real name, account handle, email, or other identifying information in either field.
- A permission category and a concise provenance description in the manifest.
- A second-person annotation review record before training.

Use only images that are necessary for the task. Prefer original fictional character artwork or non-identifying character renders. Do not collect portraits, faces of real people, private screenshots, account pages, chat logs, or personal documents. Do not include personal contact details in the repository.

## Permission and provenance

1. The contributor must own the image/skin or have explicit permission that covers model training and evaluation.
2. Record the actual source and permission category. Never mark a sample approved merely because it is publicly viewable or downloadable.
3. Keep any permission evidence outside the public repository in an appropriately access-controlled location. The manifest should contain a non-sensitive reference code only if needed; never commit consent forms or private messages.
4. If permission is unclear, exclude the sample.
5. Do not scrape Minecraft skin galleries, social profiles, or image search results for this dataset.

## Annotation and review

1. Import the reference and paired skin into PICTALE Dataset Lab.
2. Paint the supported semantic classes using the class contract shown in Dataset Lab. Use the matching classes.json; do not mix masks from different class-ID contracts.
3. Export the sample. Keep ambiguous/hidden pixels unlabelled rather than guessing.
4. A reviewer other than the annotator checks mask alignment, class boundaries, missing regions, and the paired skin/model metadata.
5. The reviewer records a pseudonymous reviewer ID and review checklist result.
6. Only after the review is complete may annotations.status become approved.

## Split policy

- Keep every sample from one character/source identity in exactly one split using sourceGroupId.
- Do not split crops, alternate views, recolors, or paired assets from the same identity across train, validation, and test.
- Use validation for model selection. Keep test locked until final evaluation.
- The readiness script's default minimums (50 train, 10 validation, 10 test) are workflow gates, not proof of statistical sufficiency.

## Commands

First validate files, hashes, MIME signatures, manifest fields, and split leakage:

```bash
npm run validate:dataset -- dataset/manifest.json
```

Then check whether enough real-world samples have been collected:

```bash
python training/validate_real_world_readiness.py \
  --manifest dataset/manifest.json \
  --output artifacts/real-world-readiness.json
```

The second command must return ready_for_real_world_evaluation before a real-world evaluation run is considered. It is a metadata gate, not a license lawyer, consent verifier, or semantic mask auditor.

## Reviewer checklist

For each sample, verify:

- [ ] Reference image is within the permitted scope and contains no personal information.
- [ ] Paired skin is the intended 64×64 texture and model type is correct.
- [ ] Mask dimensions align with the reference image.
- [ ] Background and each visible semantic class are labeled consistently.
- [ ] Uncertain/occluded pixels are ignored rather than guessed.
- [ ] No accidental class-ID contract mismatch.
- [ ] Sample ID and sourceGroupId contain no personal identifiers.
- [ ] Permission source is documented and independently checked.
- [ ] Sample identity appears in only one split.
- [ ] Reviewer is not the original annotator.

A checked list is a human process record; the automated scripts cannot prove that the reviewer performed these checks.

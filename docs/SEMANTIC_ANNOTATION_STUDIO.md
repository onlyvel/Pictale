# P3.18 — Semantic Annotation Studio

The Dataset Lab in the PICTALE editor provides a local, browser-based semantic-mask authoring workflow. It is designed to produce reviewed segmentation labels for the P3 training pipeline; it does not train a model or certify source permissions.

## Workflow

1. Open Dataset Lab from the editor.
2. Load a permission-cleared PNG, JPG, or WebP character reference (10 MB maximum; 4096 px per side and 12 megapixels maximum).
3. Paint semantic classes over the reference. Brush strokes are interpolated so fast pointer movement does not leave gaps.
4. Use Unlabel to return pixels to the ignore value, Undo/Redo to revise strokes, and Import mask to continue an existing grayscale mask.
5. Upload the matching 64×64 Minecraft skin PNG and enter sample/source-group IDs, model, split, permission basis, source/license, and attribution when required.
6. Confirm that rights for training and evaluation have been verified, then export the four-file sample bundle.
7. Run dataset validation, then conduct a separate human review. Only approved samples are eligible for training.

All image processing and mask editing occur in the browser. The studio does not upload reference images, skins, or masks to a server.

## Mask encoding

The mask is a single-channel grayscale PNG. Pixel intensity is the exact integer class ID. The training loader reads these values directly.

| ID | Class | Overlay color |
|---:|---|---|
| 0 | Background | #000000 |
| 1 | Foreground | #7c7c7c |
| 2 | Hair | #a855f7 |
| 3 | Clothing | #3b82f6 |
| 4 | Accessory | #eab308 |
| 5 | Skin | #22c55e |
| 6 | Face | #f97316 |
| 255 | Unlabelled / ignore | Transparent |

Important:
- Background (0) is an explicit annotation and is not the same as unlabelled.
- Unlabelled (255) is ignored by the training loss.
- Erasing a stroke writes 255; it does not paint background.
- Import accepts grayscale PNG masks containing only IDs 0–6 and 255.
- Overlay colors are only for editing display. Exported mask values remain the numeric IDs above.

## Export layout

The browser downloads four files:

- reference-<sample-id>.<ext> — original reference image.
- skin-<sample-id>.png — paired 64×64 skin texture.
- mask-<sample-id>.png — grayscale semantic mask.
- sample-<sample-id>.json — manifest record with dimensions, model, split, license metadata, and annotations.status set to in_progress.

Place the files in the dataset directory structure and update the dataset manifest paths as described in dataset/README.md. Compute SHA-256 values with the dataset tooling before adding the sample to a manifest.

## Review and dataset integrity

Export never marks a sample as approved. A qualified reviewer must verify:
- the reference/skin pairing and Classic/Slim model;
- class boundaries and missing regions;
- correct use of background versus unlabelled pixels;
- source provenance, license, attribution, and explicit permission scope;
- split assignment and sourceGroupId isolation.

Do not put private permission evidence, contributor contact details, or other personal data in the repository. Do not scrape images or skins from galleries, social profiles, search results, or community sites. A selected permission basis and the in-app confirmation checkbox are contributor attestations, not automated legal verification.

The studio currently provides pixel-level brush annotation, erasing to ignore, undo/redo, overlay opacity, per-class pixel counts, grayscale-mask import, and four-file export. Polygon tools, automatic pre-labeling, multi-frame review queues, and collaborative review are outside P3.18.
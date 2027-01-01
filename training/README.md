# PICTALE — Colab training pipeline (P3.3)

This is a reproducible semantic-segmentation starter pipeline, not a trained model. Training requires permission-cleared reference images and human-approved segmentation masks.

## Files

- `train_segmentation.py`: compact PyTorch U-Net, training, validation, test evaluation, checkpointing and ONNX export.
- `classes.example.json`: grayscale class-ID or optional RGB palette contract.
- `requirements.txt`: Colab dependencies.
- `PICTALE_Colab_Training.ipynb`: Google Colab workflow with Google Drive persistence.

## Annotation tool

Use **Dataset Lab** in PICTALE's top bar to paint masks locally in the browser. The tool exports a grayscale class-ID mask PNG and a sample JSON template. Copy the original image and mask into the paths referenced by that JSON, add the paired 64×64 skin, append the JSON object to the manifest `samples` array, and change the model field if needed. The tool intentionally marks exports as `in_progress`; a reviewer must approve the annotation before training.

## Dataset requirements

Each sample must have an image, paired skin, `annotations.status: approved`, a segmentation mask asset, and a split. Keep source identities in one split using `sourceGroupId`. Class ID 0 is background; IDs must be contiguous from 0. Supported semantic labels: background, foreground, hair, clothing, accessory, skin, face, other.

By default masks are grayscale PNGs whose pixel values equal class IDs. If `palette` is configured in classes JSON, masks are interpreted as RGB and exact colors map to class IDs. Unknown values fail training instead of silently becoming background.

## Run

```bash
pip install -r training/requirements.txt
python training/train_segmentation.py --manifest dataset/manifest.json --classes training/classes.example.json --output artifacts --size 256 --epochs 30 --batch-size 8
```

## Outputs

- `best.pt`: best validation mean-IoU checkpoint.
- `metrics.json`: epoch history, validation and optional test metrics.
- `pictale-segmentation.onnx`: fixed batch-1 ONNX logits model.
- `pictale-model-manifest.json`: manifest for PICTALE's current browser ONNX adapter.

The ONNX model and JSON manifest are a pair. Keep artifacts private until dataset rights, quality, and model security are reviewed.

## Limitations

This first pipeline learns semantic segmentation only. It does not learn conversion from a reference image into a complete 64×64 skin. Small or biased datasets produce misleading metrics; preserve the test split for final evaluation.

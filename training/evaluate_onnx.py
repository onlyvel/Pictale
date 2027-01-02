#!/usr/bin/env python3
"""Evaluate an exported PICTALE ONNX segmentation model against approved masks."""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
import onnxruntime as ort
from PIL import Image


def load_mask(path: Path, class_count: int, palette: list[dict]) -> np.ndarray:
    image = Image.open(path)
    if palette:
        rgb = np.asarray(image.convert("RGB"), dtype=np.uint8)
        mask = np.full(rgb.shape[:2], 255, dtype=np.uint8)
        for item in palette:
            color = np.asarray(item["color"], dtype=np.uint8)
            mask[np.all(rgb == color, axis=2)] = int(item["id"])
    else:
        mask = np.asarray(image.convert("L"), dtype=np.uint8)
    valid = np.isin(mask, np.arange(class_count)) | (mask == 255)
    if not valid.all():
        raise ValueError(f"{path}: unknown mask values {np.unique(mask[~valid]).tolist()}")
    return mask


def preprocess(path: Path, spec: dict) -> np.ndarray:
    width, height = int(spec["width"]), int(spec["height"])
    image = Image.open(path).convert("RGB").resize((width, height), Image.Resampling.BILINEAR)
    array = np.asarray(image, dtype=np.float32)
    if spec["channelOrder"] == "BGR":
        array = array[:, :, ::-1].copy()
    array = (array * float(spec["scale"]) - np.asarray(spec["mean"], dtype=np.float32)) / np.asarray(spec["std"], dtype=np.float32)
    if spec["layout"] == "NCHW":
        array = array.transpose(2, 0, 1)
    return np.ascontiguousarray(array[None], dtype=np.float32)


def decode(output: np.ndarray, spec: dict) -> np.ndarray:
    if output.ndim != 4 or output.shape[0] != 1:
        raise ValueError(f"Expected batch-1 4D output, received {output.shape}")
    if spec["kind"] == "class-map":
        return np.rint(output[0, 0] if spec["layout"] == "NCHW" else output[0, :, :, 0]).astype(np.int64)
    logits = output[0]
    if spec["layout"] == "NHWC":
        logits = logits.transpose(2, 0, 1)
    return logits.argmax(axis=0).astype(np.int64)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", type=Path, required=True)
    parser.add_argument("--model-manifest", type=Path, required=True)
    parser.add_argument("--dataset-manifest", type=Path, required=True)
    parser.add_argument("--classes", type=Path, required=True)
    parser.add_argument("--split", choices=("train", "validation", "test"), default="test")
    parser.add_argument("--output", type=Path, default=Path("onnx-evaluation.json"))
    args = parser.parse_args()

    runtime = json.loads(args.model_manifest.read_text(encoding="utf-8"))
    dataset = json.loads(args.dataset_manifest.read_text(encoding="utf-8"))
    class_config = json.loads(args.classes.read_text(encoding="utf-8"))
    classes = runtime["classes"]
    if classes != class_config["classes"]:
        raise ValueError("Runtime manifest classes do not match dataset class configuration.")
    class_count = len(classes)
    samples = [
        sample for sample in dataset.get("samples", [])
        if sample.get("split") == args.split
        and sample.get("annotations", {}).get("status") == "approved"
        and sample.get("annotations", {}).get("segmentation")
    ]
    if not samples:
        raise ValueError(f"No approved segmentation samples found in split '{args.split}'.")

    providers = ["CPUExecutionProvider"]
    session = ort.InferenceSession(str(args.model), providers=providers)
    input_name = runtime["input"].get("name") or session.get_inputs()[0].name
    output_name = runtime["output"].get("name") or session.get_outputs()[0].name
    confusion = np.zeros((class_count, class_count), dtype=np.int64)
    root = args.dataset_manifest.parent

    for index, sample in enumerate(samples, start=1):
        image_path = root / sample["image"]["path"]
        mask_path = root / sample["annotations"]["segmentation"]["path"]
        input_tensor = preprocess(image_path, runtime["input"])
        raw = session.run([output_name], {input_name: input_tensor})[0]
        prediction = decode(raw, runtime["output"])
        target = load_mask(mask_path, class_count, class_config.get("palette", []))
        target_image = Image.fromarray(target.astype(np.uint8), mode="L")
        target = np.asarray(target_image.resize((prediction.shape[1], prediction.shape[0]), Image.Resampling.NEAREST))
        valid = (target != 255) & (target < class_count) & (prediction < class_count)
        encoded = target[valid].astype(np.int64) * class_count + prediction[valid].astype(np.int64)
        confusion += np.bincount(encoded, minlength=class_count * class_count).reshape(class_count, class_count)
        if index % 25 == 0 or index == len(samples):
            print(f"Evaluated {index}/{len(samples)}")

    intersection = np.diag(confusion).astype(np.float64)
    target_count = confusion.sum(axis=1).astype(np.float64)
    predicted_count = confusion.sum(axis=0).astype(np.float64)
    union = target_count + predicted_count - intersection
    iou = np.divide(intersection, union, out=np.zeros_like(intersection), where=union > 0)
    dice_denominator = target_count + predicted_count
    dice = np.divide(2 * intersection, dice_denominator, out=np.zeros_like(intersection), where=dice_denominator > 0)
    evaluated = [index for index in range(class_count) if union[index] > 0]
    foreground = [index for index in evaluated if index != 0]
    report = {
        "model_id": runtime.get("id"),
        "model_version": runtime.get("version"),
        "split": args.split,
        "samples": len(samples),
        "class_metrics": {
            str(index): {"label": classes[index]["label"], "iou": float(iou[index]), "dice": float(dice[index]), "support": int(target_count[index])}
            for index in evaluated
        },
        "mean_iou": float(iou[foreground].mean()) if foreground else None,
        "mean_dice": float(dice[foreground].mean()) if foreground else None,
        "confusion_matrix": confusion.tolist(),
        "warning": "Synthetic-test metrics measure agreement with generated masks, not generalization to real character images."
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps({key: report[key] for key in ("split", "samples", "mean_iou", "mean_dice", "warning")}, indent=2))
    print("Saved evaluation report to", args.output)


if __name__ == "__main__":
    main()

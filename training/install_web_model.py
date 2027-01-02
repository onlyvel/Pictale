#!/usr/bin/env python3
"""Install a hash-verified, release-gate-approved ONNX bundle for browser inference."""
from __future__ import annotations
import argparse, hashlib, json, os, tempfile, zipfile
from pathlib import Path
import numpy as np
import onnxruntime as ort
from phase3_release_gate import verify_evidence

MODEL_NAME = "pictale-segmentation.onnx"
MANIFEST_NAME = "pictale-model-manifest.json"
CARD_NAME = "pictale-model-card.json"

def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()

def inspect_bundle(bundle: Path) -> dict[str, bytes]:
    with zipfile.ZipFile(bundle) as archive:
        names = archive.namelist()
        if len(names) != len(set(names)):
            raise ValueError("Bundle contains duplicate file names.")
        required = {MODEL_NAME, MANIFEST_NAME, CARD_NAME}
        if set(names) != required:
            raise ValueError(f"Bundle must contain exactly: {', '.join(sorted(required))}.")
        files = {}
        for name in required:
            info = archive.getinfo(name)
            if info.file_size <= 0 or info.file_size > 250 * 1024 * 1024:
                raise ValueError(f"Invalid bundle asset size: {name}.")
            files[name] = archive.read(name)
    manifest = json.loads(files[MANIFEST_NAME])
    card = json.loads(files[CARD_NAME])
    if card.get("model_id") != manifest.get("id") or card.get("version") != manifest.get("version"):
        raise ValueError("Model card identity does not match runtime manifest.")
    if card.get("training_data", {}).get("profile") != "real-world":
        raise ValueError("Synthetic or unknown-profile models cannot be installed as a production browser model.")
    for name in (MODEL_NAME, MANIFEST_NAME):
        expected = card.get("files", {}).get(name, {}).get("sha256")
        if not isinstance(expected, str) or digest(files[name]) != expected:
            raise ValueError(f"Model card SHA-256 mismatch for {name}.")
    classes = manifest.get("classes")
    if not isinstance(classes, list) or len(classes) < 2 or classes[0].get("label") != "background":
        raise ValueError("Runtime manifest class definitions are invalid.")
    if [item.get("id") for item in classes] != list(range(len(classes))):
        raise ValueError("Runtime manifest class IDs must be contiguous from zero.")
    spec = manifest.get("input", {})
    output = manifest.get("output", {})
    if spec.get("layout") != "NCHW" or output.get("layout") != "NCHW" or output.get("kind") != "logits":
        raise ValueError("Production browser installer currently supports NCHW logits models only.")
    width, height = int(spec["width"]), int(spec["height"])
    session = ort.InferenceSession(files[MODEL_NAME], providers=["CPUExecutionProvider"])
    input_name = spec.get("name") or session.get_inputs()[0].name
    output_name = output.get("name") or session.get_outputs()[0].name
    if input_name not in [item.name for item in session.get_inputs()] or output_name not in [item.name for item in session.get_outputs()]:
        raise ValueError("Manifest tensor names do not match ONNX graph.")
    result = session.run([output_name], {input_name: np.zeros((1, 3, height, width), dtype=np.float32)})[0]
    if result.ndim != 4 or result.shape[0] != 1 or result.shape[1] != len(classes) or not np.isfinite(result).all():
        raise ValueError("ONNX CPU smoke inference failed the manifest output contract.")
    return files

def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bundle", type=Path, required=True)
    parser.add_argument("--release-evidence", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path, default=Path("public/models"))
    args = parser.parse_args()
    gate = verify_evidence(args.release_evidence)
    if gate["status"] != "pass":
        raise ValueError("Production release gate is blocked; refusing to install browser model.")
    files = inspect_bundle(args.bundle)
    args.output_dir.mkdir(parents=True, exist_ok=True)
    for name, content in files.items():
        destination = args.output_dir / name
        with tempfile.NamedTemporaryFile(dir=args.output_dir, delete=False) as handle:
            temporary = Path(handle.name)
            handle.write(content)
        os.replace(temporary, destination)
    print(json.dumps({"status":"installed","model_id":json.loads(files[MANIFEST_NAME])["id"],"version":json.loads(files[MANIFEST_NAME])["version"],"output_dir":str(args.output_dir),"files":{name:{"bytes":len(data),"sha256":digest(data)} for name,data in files.items()}},indent=2))
    return 0

if __name__ == "__main__":
    raise SystemExit(main())

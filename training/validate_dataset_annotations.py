#!/usr/bin/env python3
"""Validate paired images, skin atlases and approved semantic masks."""
import argparse, hashlib, json
from collections import Counter
from pathlib import Path
import numpy as np
from PIL import Image

def asset_file(root, asset, label, errors):
    if not isinstance(asset,dict) or not isinstance(asset.get("path"),str) or not asset["path"].strip():
        errors.append(f"{label}: missing asset path"); return None
    rel=Path(asset["path"])
    if rel.is_absolute() or ".." in rel.parts:
        errors.append(f"{label}: unsafe relative path"); return None
    try:
        base=root.resolve(strict=True); path=(base/rel).resolve(strict=True)
        if base not in path.parents or not path.is_file():
            errors.append(f"{label}: asset must be a file inside dataset root"); return None
        if asset.get("sha256") and hashlib.sha256(path.read_bytes()).hexdigest()!=asset["sha256"]:
            errors.append(f"{label}: SHA-256 mismatch")
        return path
    except OSError:
        errors.append(f"{label}: file missing or unreadable"); return None

def decode_mask(path, config):
    classes=config["classes"]; count=len(classes); palette=config.get("palette",[])
    with Image.open(path) as im:
        if palette:
            rgb=np.asarray(im.convert("RGB"),dtype=np.uint8); mask=np.full(rgb.shape[:2],255,dtype=np.uint8)
            for entry in palette:
                mask[np.all(rgb==np.asarray(entry["color"],dtype=np.uint8),axis=2)]=int(entry["id"])
        else:
            if im.mode not in ("L","P","1"): raise ValueError("mask must be grayscale class IDs or use RGB palette")
            mask=np.asarray(im.convert("L"),dtype=np.uint8)
    valid=np.isin(mask,np.arange(count)) | (mask==255)
    if not valid.all(): raise ValueError(f"unknown mask IDs: {np.unique(mask[~valid])[:12].tolist()}")
    return mask

def validate(manifest, config, root):
    errors=[]; warnings=[]; rows=[]; ids=set(); groups={}; splits=Counter(); pixels=Counter()
    classes=config.get("classes",[])
    if len(classes)<2 or [c.get("id") for c in classes]!=list(range(len(classes))): errors.append("class IDs must be contiguous from 0 and include at least two classes")
    if not classes or classes[0].get("label")!="background": errors.append("class ID 0 must be background")
    samples=manifest.get("samples",[]) if isinstance(manifest,dict) else []
    if not isinstance(samples,list): errors.append("manifest.samples must be an array"); samples=[]
    for i,s in enumerate(samples):
        label=f"samples[{i}]"
        if not isinstance(s,dict): errors.append(f"{label}: expected object"); continue
        sid=s.get("id")
        if not isinstance(sid,str) or not sid.strip(): errors.append(f"{label}: missing id")
        elif sid in ids: errors.append(f"{label}: duplicate id {sid}")
        else: ids.add(sid)
        split=s.get("split")
        if split not in ("train","validation","test"): errors.append(f"{label}: invalid split"); continue
        meta=s.get("metadata") or {}
        if "synthetic" in str(meta.get("generator","")).lower() or str(meta.get("sourceType","")).lower()=="synthetic": continue
        splits[split]+=1
        group=s.get("sourceGroupId")
        if not isinstance(group,str) or not group.strip(): errors.append(f"{label}: sourceGroupId required")
        elif group in groups and groups[group]!=split: errors.append(f"{label}: sourceGroupId crosses splits")
        else: groups[group]=split
        img=asset_file(root,s.get("image"),label+".image",errors)
        skin=asset_file(root,s.get("skin"),label+".skin",errors)
        maskpath=asset_file(root,(s.get("annotations") or {}).get("segmentation"),label+".mask",errors)
        sizes={}
        for name,path in (("image",img),("skin",skin),("mask",maskpath)):
            if path:
                try:
                    with Image.open(path) as im: sizes[name]=list(im.size)
                except Exception as exc: errors.append(f"{label}.{name}: decode failed: {exc}")
        if "skin" in sizes and sizes["skin"]!=[64,64]: errors.append(f"{label}: skin atlas must be 64x64")
        if "image" in sizes and "mask" in sizes and sizes["image"]!=sizes["mask"]: errors.append(f"{label}: reference and mask dimensions differ")
        class_pixels={}
        if maskpath:
            try:
                mask=decode_mask(maskpath,config); counts=np.bincount(mask[mask!=255].astype(np.int64),minlength=len(classes))
                if int(counts.sum())==0: errors.append(f"{label}: mask contains no labelled pixels")
                for cid,n in enumerate(counts):
                    class_pixels[classes[cid]["label"]]=int(n); pixels[(split,classes[cid]["label"])]+=int(n)
                if float(np.mean(mask==255))>.5: warnings.append(f"{sid}: over half of mask pixels are unlabelled")
            except Exception as exc: errors.append(f"{label}.mask: {exc}")
        ann=s.get("annotations") or {}
        if ann.get("status")!="approved": errors.append(f"{label}: annotation must be approved")
        reviewer=str(ann.get("reviewer","")).strip(); annotator=str(ann.get("annotator","")).strip()
        if not reviewer: errors.append(f"{label}: approved annotation requires reviewer")
        if reviewer and annotator and reviewer.casefold()==annotator.casefold(): errors.append(f"{label}: reviewer must differ from annotator")
        rows.append({"id":sid,"split":split,"model":s.get("model"),"sizes":sizes,"class_pixels":class_pixels})
    return {"status":"pass" if not errors else "fail","real_world_samples":len(rows),
      "split_counts":{x:splits[x] for x in ("train","validation","test")},
      "class_pixel_totals":{f"{sp}:{cl}":n for (sp,cl),n in pixels.items()},
      "samples":rows,"warnings":warnings,"errors":errors,
      "limitations":["Structural checks cannot prove semantic annotation correctness or legal permission validity."]}

def main():
    p=argparse.ArgumentParser(description=__doc__); p.add_argument("--manifest",type=Path,required=True); p.add_argument("--classes",type=Path,required=True); p.add_argument("--output",type=Path,default=Path("artifacts/annotation-validation.json")); a=p.parse_args()
    report=validate(json.loads(a.manifest.read_text()),json.loads(a.classes.read_text()),a.manifest.parent)
    a.output.parent.mkdir(parents=True,exist_ok=True); a.output.write_text(json.dumps(report,indent=2)+"\\n")
    print(json.dumps({k:report[k] for k in ("status","real_world_samples","split_counts","warnings","errors")},indent=2))
    raise SystemExit(0 if report["status"]=="pass" else 1)
if __name__=="__main__": main()

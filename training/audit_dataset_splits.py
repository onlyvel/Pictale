#!/usr/bin/env python3
"""Report split/model balance and source-group leakage without moving samples."""
import argparse,json
from collections import Counter,defaultdict
from pathlib import Path
def audit(manifest,min_per_split=1,target_train=.8,target_validation=.1):
 errors=[]; warnings=[]; counts=Counter(); models=defaultdict(Counter); groups=defaultdict(set)
 samples=manifest.get("samples",[])
 if not isinstance(samples,list): return {"status":"fail","errors":["samples must be an array"],"warnings":[]}
 for i,s in enumerate(samples):
  if not isinstance(s,dict): errors.append(f"samples[{i}] must be an object"); continue
  meta=s.get("metadata") or {}
  if "synthetic" in str(meta.get("generator","")).lower() or str(meta.get("sourceType","")).lower()=="synthetic": continue
  sp=s.get("split")
  if sp not in ("train","validation","test"): errors.append(f"{s.get('id',i)}: invalid split"); continue
  counts[sp]+=1; models[sp][str(s.get("model"))]+=1
  if s.get("sourceGroupId"): groups[s["sourceGroupId"]].add(sp)
  else: warnings.append(f"{s.get('id',i)}: missing sourceGroupId")
 for g,ss in groups.items():
  if len(ss)>1: errors.append(f"sourceGroupId {g!r} crosses splits")
 total=sum(counts.values())
 for sp in ("train","validation","test"):
  if counts[sp]<min_per_split: errors.append(f"{sp} has {counts[sp]} samples; minimum {min_per_split}")
 ratios={sp:counts[sp]/max(1,total) for sp in ("train","validation","test")}
 desired={"train":target_train,"validation":target_validation,"test":1-target_train-target_validation}
 for sp in desired:
  if total and abs(ratios[sp]-desired[sp])>.15: warnings.append(f"{sp} ratio {ratios[sp]:.1%} differs from target {desired[sp]:.1%}")
 allmodels=sorted({m for c in models.values() for m in c})
 for model in allmodels:
  if sum(bool(models[sp][model]) for sp in ("train","validation","test"))<3: warnings.append(f"{model} absent from one or more splits")
 return {"status":"pass" if not errors else "fail","real_world_samples":total,"split_counts":{sp:counts[sp] for sp in ("train","validation","test")},"split_ratios":ratios,"target_ratios":desired,"model_counts":{sp:dict(models[sp]) for sp in ("train","validation","test")},"source_groups":len(groups),"errors":errors,"warnings":warnings,"policy":"Advisory ratios only; source groups are never automatically reassigned."}
def main():
 p=argparse.ArgumentParser(description=__doc__); p.add_argument("--manifest",type=Path,required=True); p.add_argument("--output",type=Path,default=Path("artifacts/split-audit.json")); p.add_argument("--min-per-split",type=int,default=1); p.add_argument("--target-train",type=float,default=.8); p.add_argument("--target-validation",type=float,default=.1); a=p.parse_args()
 if a.min_per_split<1 or not 0<a.target_train<1 or not 0<a.target_validation<1 or a.target_train+a.target_validation>=1: p.error("invalid split thresholds")
 r=audit(json.loads(a.manifest.read_text()),a.min_per_split,a.target_train,a.target_validation); a.output.parent.mkdir(parents=True,exist_ok=True); a.output.write_text(json.dumps(r,indent=2)+"\\n"); print(json.dumps(r,indent=2)); raise SystemExit(0 if r["status"]=="pass" else 1)
if __name__=="__main__": main()

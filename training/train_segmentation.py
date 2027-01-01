#!/usr/bin/env python3
"""Train a compact PICTALE semantic segmentation U-Net and export ONNX."""
from __future__ import annotations
import argparse, json, random
from pathlib import Path
import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
from PIL import Image
from torch.utils.data import DataLoader, Dataset

def seed_everything(seed):
    random.seed(seed); np.random.seed(seed); torch.manual_seed(seed)
    if torch.cuda.is_available(): torch.cuda.manual_seed_all(seed)

def load_config(path):
    config=json.loads(path.read_text(encoding="utf-8")); classes=config.get("classes",[])
    if len(classes)<2: raise ValueError("Define background and at least one foreground class.")
    ids=[x["id"] for x in classes]
    if ids!=list(range(len(ids))): raise ValueError("Class IDs must be contiguous and start at 0.")
    if classes[0]["label"]!="background": raise ValueError("Class ID 0 must be background.")
    allowed={"background","foreground","hair","clothing","accessory","skin","face","other"}
    if any(x["label"] not in allowed for x in classes): raise ValueError(f"Labels must be one of {sorted(allowed)}")
    return config

class PairedMaskDataset(Dataset):
    def __init__(self, root, samples, config, size, augment):
        self.root=root; self.samples=samples; self.config=config; self.size=size; self.augment=augment
        self.palette={tuple(x["color"]):int(x["id"]) for x in config.get("palette",[])}
        self.class_count=len(config["classes"])
    def __len__(self): return len(self.samples)
    def read_mask(self,path):
        image=Image.open(path)
        if self.palette:
            rgb=np.asarray(image.convert("RGB"),dtype=np.uint8)
            mask=np.full(rgb.shape[:2],255,dtype=np.uint8)
            for color,class_id in self.palette.items():
                mask[np.all(rgb==np.asarray(color,dtype=np.uint8),axis=2)]=class_id
        else: mask=np.asarray(image.convert("L"),dtype=np.uint8)
        known=np.isin(mask,np.arange(self.class_count)) | (mask==255)
        if not known.all(): raise ValueError(f"Mask {path} has unknown class IDs/colors: {np.unique(mask[~known])[:12].tolist()}")
        if not np.any(mask!=255): raise ValueError(f"Mask {path} contains no annotated pixels.")
        return mask
    def __getitem__(self,index):
        sample=self.samples[index]
        image=Image.open(self.root/sample["image"]["path"]).convert("RGB").resize((self.size,self.size),Image.Resampling.BILINEAR)
        mask=Image.fromarray(self.read_mask(self.root/sample["annotations"]["segmentation"]["path"])).resize((self.size,self.size),Image.Resampling.NEAREST)
        image_array=np.asarray(image,dtype=np.float32)/255.0
        mask_array=np.asarray(mask,dtype=np.int64)
        if self.augment and random.random()<0.5:
            image_array=np.ascontiguousarray(image_array[:,::-1]); mask_array=np.ascontiguousarray(mask_array[:,::-1])
        return torch.from_numpy(image_array.transpose(2,0,1).copy()),torch.from_numpy(mask_array.copy())

class ConvBlock(nn.Module):
    def __init__(self,inc,outc):
        super().__init__(); groups=8 if outc>=8 else 1
        self.layers=nn.Sequential(nn.Conv2d(inc,outc,3,padding=1,bias=False),nn.GroupNorm(groups,outc),nn.SiLU(inplace=True),nn.Conv2d(outc,outc,3,padding=1,bias=False),nn.GroupNorm(groups,outc),nn.SiLU(inplace=True))
    def forward(self,x): return self.layers(x)

class PictaleUNet(nn.Module):
    def __init__(self,classes,base=16):
        super().__init__(); self.pool=nn.MaxPool2d(2)
        self.enc1=ConvBlock(3,base); self.enc2=ConvBlock(base,base*2); self.enc3=ConvBlock(base*2,base*4); self.enc4=ConvBlock(base*4,base*8)
        self.bottleneck=ConvBlock(base*8,base*16)
        self.up4=ConvBlock(base*24,base*8); self.up3=ConvBlock(base*12,base*4); self.up2=ConvBlock(base*6,base*2); self.up1=ConvBlock(base*3,base)
        self.head=nn.Conv2d(base,classes,1)
    def forward(self,x):
        e1=self.enc1(x); e2=self.enc2(self.pool(e1)); e3=self.enc3(self.pool(e2)); e4=self.enc4(self.pool(e3)); b=self.bottleneck(self.pool(e4))
        d4=self.up4(torch.cat([F.interpolate(b,size=e4.shape[-2:],mode="bilinear",align_corners=False),e4],1))
        d3=self.up3(torch.cat([F.interpolate(d4,size=e3.shape[-2:],mode="bilinear",align_corners=False),e3],1))
        d2=self.up2(torch.cat([F.interpolate(d3,size=e2.shape[-2:],mode="bilinear",align_corners=False),e2],1))
        d1=self.up1(torch.cat([F.interpolate(d2,size=e1.shape[-2:],mode="bilinear",align_corners=False),e1],1))
        return self.head(d1)

@torch.no_grad()
def evaluate(model,loader,device,class_count):
    model.eval(); inter=torch.zeros(class_count,dtype=torch.float64,device=device); union=torch.zeros_like(inter); loss_sum=0; batches=0
    for images,masks in loader:
        images,masks=images.to(device),masks.to(device); logits=model(images); loss_sum+=F.cross_entropy(logits,masks,ignore_index=255).item(); pred=logits.argmax(1); valid=masks!=255
        for cid in range(class_count):
            p=(pred==cid)&valid; t=(masks==cid)&valid; inter[cid]+=(p&t).sum(); union[cid]+=(p|t).sum()
        batches+=1
    iou=inter/union.clamp_min(1); dice=2*inter/(2*inter+(union-inter)).clamp_min(1)
    return {"loss":loss_sum/max(1,batches),"mean_iou":iou[1:].mean().item(),"mean_dice":dice[1:].mean().item(),"per_class_iou":{str(i):iou[i].item() for i in range(1,class_count)}}

def main():
    p=argparse.ArgumentParser()
    p.add_argument("--manifest",type=Path,required=True); p.add_argument("--classes",type=Path,required=True); p.add_argument("--output",type=Path,default=Path("artifacts"))
    p.add_argument("--size",type=int,default=256); p.add_argument("--epochs",type=int,default=30); p.add_argument("--batch-size",type=int,default=8)
    p.add_argument("--learning-rate",type=float,default=.001); p.add_argument("--base-channels",type=int,default=16); p.add_argument("--seed",type=int,default=42); p.add_argument("--workers",type=int,default=2)
    p.add_argument("--real-world-only",action="store_true",help="Exclude synthetic samples from every split.")
    p.add_argument("--require-real-world",action="store_true",help="Require a provenance-reviewed real-world dataset and minimum split counts.")
    p.add_argument("--min-real-train",type=int,default=50); p.add_argument("--min-real-validation",type=int,default=10); p.add_argument("--min-real-test",type=int,default=10)
    a=p.parse_args()
    if a.size<64 or a.size%16: raise ValueError("--size must be >=64 and divisible by 16.")
    if a.epochs<1 or a.batch_size<1: raise ValueError("epochs and batch size must be positive.")
    if a.min_real_train < 1 or a.min_real_validation < 1 or a.min_real_test < 1: raise ValueError("Real-world minimum split counts must be positive.")
    seed_everything(a.seed); manifest=json.loads(a.manifest.read_text(encoding="utf-8")); config=load_config(a.classes); root=a.manifest.parent
    if not isinstance(manifest.get("samples"),list): raise ValueError("Dataset manifest must contain a samples array.")
    approved=[s for s in manifest.get("samples",[]) if isinstance(s,dict) and s.get("annotations",{}).get("status")=="approved" and s.get("annotations",{}).get("segmentation")]
    def is_synthetic(sample):
        metadata=sample.get("metadata") or {}
        return "synthetic" in str(metadata.get("generator","")).lower() or str(metadata.get("sourceType","")).lower()=="synthetic"
    real_approved=[sample for sample in approved if not is_synthetic(sample)]
    if a.require_real_world: a.real_world_only=True
    if a.real_world_only:
        approved=real_approved
        real_counts={name:sum(sample.get("split")==name for sample in approved) for name in ("train","validation","test")}
        minimums={"train":a.min_real_train,"validation":a.min_real_validation,"test":a.min_real_test}
        if not real_approved: raise ValueError("No approved real-world samples found. Synthetic samples cannot satisfy the real-world training gate.")
        failures=[f"{name}: {real_counts[name]} < {minimums[name]}" for name in minimums if real_counts[name]<minimums[name]]
        if failures: raise ValueError("Real-world dataset minimums not met: "+", ".join(failures))
        groups={}
        for index,sample in enumerate(approved):
            group=sample.get("sourceGroupId")
            if not group: raise ValueError(f"Real-world sample {sample.get('id',index)} is missing sourceGroupId.")
            previous=groups.setdefault(group,sample.get("split"))
            if previous!=sample.get("split"): raise ValueError(f"sourceGroupId {group!r} leaks across dataset splits.")
            license_info=sample.get("license") or {}
            if license_info.get("permission") not in {"created_by_contributor","explicit_permission","public_domain","approved_license"} or not license_info.get("source"):
                raise ValueError(f"Real-world sample {sample.get('id',index)} lacks recognized permission/provenance.")
            if not str(sample.get("annotations",{}).get("reviewer","")).strip():
                raise ValueError(f"Real-world sample {sample.get('id',index)} has no reviewer record.")
    splits={name:[sample for sample in approved if sample.get("split")==name] for name in ("train","validation","test")}
    if not splits["train"] or not splits["validation"]: raise ValueError("Need approved segmentation masks in both train and validation.")
    print("Approved real-world samples:",len(real_approved))
    print("Approved synthetic samples:",len(approved)-len(real_approved) if not a.real_world_only else len(approved)-len(real_approved))
    print(f"Approved masks — train {len(splits['train'])}, validation {len(splits['validation'])}, test {len(splits['test'])}")
    device=torch.device("cuda" if torch.cuda.is_available() else "cpu"); print("Device:",device)
    train=DataLoader(PairedMaskDataset(root,splits["train"],config,a.size,True),batch_size=a.batch_size,shuffle=True,num_workers=a.workers,pin_memory=device.type=="cuda")
    val=DataLoader(PairedMaskDataset(root,splits["validation"],config,a.size,False),batch_size=a.batch_size,shuffle=False,num_workers=a.workers)
    model=PictaleUNet(len(config["classes"]),a.base_channels).to(device); optimizer=torch.optim.AdamW(model.parameters(),lr=a.learning_rate,weight_decay=1e-4)
    scaler=torch.amp.GradScaler("cuda",enabled=device.type=="cuda"); a.output.mkdir(parents=True,exist_ok=True); best=-1; history=[]
    for epoch in range(1,a.epochs+1):
        model.train(); total=0
        for images,masks in train:
            images,masks=images.to(device),masks.to(device); optimizer.zero_grad(set_to_none=True)
            with torch.autocast(device_type=device.type,enabled=device.type=="cuda"): loss=F.cross_entropy(model(images),masks,ignore_index=255)
            scaler.scale(loss).backward(); scaler.step(optimizer); scaler.update(); total+=loss.item()
        metrics=evaluate(model,val,device,len(config["classes"])); row={"epoch":epoch,"train_loss":total/max(1,len(train)),**metrics}; history.append(row); print(json.dumps(row))
        if metrics["mean_iou"]>best:
            best=metrics["mean_iou"]; torch.save({"state_dict":model.state_dict(),"classes":config["classes"],"input_size":a.size,"base_channels":a.base_channels,"epoch":epoch,"validation":metrics},a.output/"best.pt")
    checkpoint=torch.load(a.output/"best.pt",map_location=device,weights_only=False); model.load_state_dict(checkpoint["state_dict"]); model.eval()
    test_metrics=evaluate(model,DataLoader(PairedMaskDataset(root,splits["test"],config,a.size,False),batch_size=a.batch_size),device,len(config["classes"])) if splits["test"] else None
    report={"approved_samples":{k:len(v) for k,v in splits.items()},"real_world_only":a.real_world_only,"approved_real_world_samples":len(real_approved),"approved_synthetic_samples":len(approved)-len(real_approved) if not a.real_world_only else 0,"best_epoch":checkpoint["epoch"],"best_validation":checkpoint["validation"],"test":test_metrics,"history":history,"warning":"Scores are not production evidence without a representative, independently reviewed test set."}
    (a.output/"metrics.json").write_text(json.dumps(report,indent=2),encoding="utf-8")
    dummy=torch.zeros(1,3,a.size,a.size,device=device)
    torch.onnx.export(model,dummy,a.output/"pictale-segmentation.onnx",input_names=["input"],output_names=["logits"],opset_version=17,do_constant_folding=True)
    runtime={"id":"pictale-semantic-segmentation","version":"0.1.0","input":{"name":"input","width":a.size,"height":a.size,"layout":"NCHW","channelOrder":"RGB","scale":1/255,"mean":[0,0,0],"std":[1,1,1]},"output":{"name":"logits","layout":"NCHW","kind":"logits"},"classes":config["classes"]}
    (a.output/"pictale-model-manifest.json").write_text(json.dumps(runtime,indent=2),encoding="utf-8")
    print("Exported ONNX and runtime manifest to",a.output)

if __name__=="__main__": main()

#!/usr/bin/env python3
"""Generate original, paired PICTALE synthetic character/skin/mask samples.

These are procedural pixel-art references, not scraped player skins or photographs.
They are useful for segmentation pipeline smoke tests and synthetic pretraining only.
"""
from __future__ import annotations
import argparse, hashlib, json, random
from pathlib import Path
from PIL import Image, ImageDraw

CLASSES = {"background": 0, "foreground": 1, "hair": 2, "clothing": 3, "accessory": 4, "skin": 5, "face": 6}
SKIN = [(224,176,137),(191,137,99),(133,88,62),(239,204,170),(94,62,48),(214,164,126)]
HAIR = [(35,29,39),(75,48,39),(26,39,54),(112,71,43),(174,133,68),(42,58,45)]
CLOTH = [(39,72,112),(132,49,62),(45,105,83),(91,65,130),(185,119,48),(55,57,67),(190,190,185)]
ACCENT = [(235,190,65),(72,195,202),(215,90,142),(205,205,215)]
BG = [(25,27,39),(31,35,48),(37,31,48),(26,40,44),(44,35,31)]

def pick(rng, values): return rng.choice(values)
def rgb(c): return tuple(int(x) for x in c)

def make_part(kind: str, w: int, h: int, rng: random.Random):
    pixels = [[(0,0,0,0) for _ in range(w)] for _ in range(h)]
    labels = [[0 for _ in range(w)] for _ in range(h)]
    def put(x,y,color,label):
        if 0 <= x < w and 0 <= y < h:
            pixels[y][x] = (*rgb(color),255); labels[y][x] = label
    if kind == "head":
        skin = pick(rng, SKIN); hair = pick(rng, HAIR); eye = pick(rng, [(25,25,32),(40,67,88),(70,45,36)])
        for y in range(h):
            for x in range(w):
                is_hair = y < rng.choice([2,2,3]) or (x in (0,w-1) and y < rng.choice([5,6,7]))
                put(x,y,hair if is_hair else skin,CLASSES["hair"] if is_hair else CLASSES["face"])
        for x in (2,5):
            put(x,4,eye,CLASSES["face"])
            if rng.random()<.35: put(x,3,hair,CLASSES["hair"])
        put(3,6,(112, sixty:=70, 65),CLASSES["face"])
        if rng.random()<.5:
            for x in range(w):
                if rng.random()<.12: put(x,0,pick(rng,ACCENT),CLASSES["accessory"])
    elif kind == "body":
        base = pick(rng,CLOTH); trim = pick(rng,ACCENT)
        for y in range(h):
            for x in range(w):
                color = base
                if rng.random()<.06: color = trim
                put(x,y,color,CLASSES["clothing"])
        # collar and seams
        for x in (3,4): put(x,0,trim,CLASSES["accessory"])
        for y in range(2,h-1):
            if rng.random()<.55: put(0,y,trim,CLASSES["accessory"])
            if rng.random()<.55: put(w-1,y,trim,CLASSES["accessory"])
        # emblem / buttons
        for y in range(3,min(h,9)):
            if rng.random()<.55: put(w//2,y,pick(rng,ACCENT),CLASSES["accessory"])
    elif kind == "arm":
        base=pick(rng,CLOTH); skin=pick(rng,SKIN); trim=pick(rng,ACCENT)
        for y in range(h):
            for x in range(w):
                if y >= h-3: put(x,y,skin,CLASSES["skin"])
                else: put(x,y,base,CLASSES["clothing"])
        if rng.random()<.75:
            for x in range(w): put(x,h-4,trim,CLASSES["accessory"])
    elif kind == "leg":
        base=pick(rng,CLOTH); shoe=pick(rng,[(31,31,38),(67,48,39),(90,93,102),(47,59,67)]); trim=pick(rng,ACCENT)
        for y in range(h):
            for x in range(w):
                put(x,y,shoe if y>=h-3 else base,CLASSES["accessory"] if y>=h-3 else CLASSES["clothing"])
        if rng.random()<.5:
            for x in range(w): put(x,2,trim,CLASSES["accessory"])
    return pixels,labels

def paste_part(canvas, mask, part, label, x, y):
    for py,row in enumerate(part):
        for px,color in enumerate(row):
            if color[3]:
                canvas.putpixel((x+px,y+py),color)
                mask.putpixel((x+px,y+py),label[py][px])

def write_uv(skin, part, x, y):
    for py,row in enumerate(part):
        for px,color in enumerate(row):
            if y+py < 64 and x+px < 64: skin.putpixel((x+px,y+py),color)

def save_sample(root: Path, index: int, split: str, rng: random.Random, model: str):
    sid=f"synthetic-{index:06d}"
    skin=Image.new("RGBA",(64,64),(0,0,0,0))
    # 32x40 front orthographic sprite: same source pixels are copied into UV front faces.
    small=Image.new("RGBA",(32,40),(0,0,0,0))
    labels=Image.new("L",(32,40),0)
    specs=[
      ("head",8,8,12,1,0,0),
      ("body",8,12,12,11,0,0),
      ("arm",4,12,8,11,44,20),
      ("arm",4,12,20,11,36,52),
      ("leg",4,12,12,23,4,20),
      ("leg",4,12,16,23,20,52),
    ]
    generated=[]
    for kind,w,h,x,y,uvx,uvy in specs:
        if model=="Slim" and kind=="arm": w=3
        part,lab=make_part(kind,w,h,rng)
        paste_part(small,labels,part,lab,x,y)
        write_uv(skin,part,uvx,uvy)
        generated.append((kind,part,lab,uvx,uvy))
    # Add deterministic outer-layer details and mirror them into the rendered reference.
    outer_uv={"head":(40,8),"body":(20,36),"arm_r":(44,36),"arm_l":(52,52),"leg_r":(4,36),"leg_l":(4,52)}
    outer_specs=[
      ("head",12,1,0),("body",12,11,0),("arm_r",8,11,0),("arm_l",20,11,0),("leg_r",12,23,0),("leg_l",16,23,0)
    ]
    for name,x,y,_ in outer_specs:
        w=8 if name in ("head","body") else (3 if model=="Slim" and name.startswith("arm") else 4)
        h=8 if name=="head" else (12 if name=="body" else 12)
        # Sparse accessory pixels form hats, badges, cuffs and shoe trim.
        overlay=Image.new("RGBA",(w,h),(0,0,0,0))
        draw=ImageDraw.Draw(overlay)
        color=pick(rng,ACCENT)
        if name=="head":
            draw.rectangle((0,0,w-1,0),fill=(*color,255))
            if rng.random()<.45: draw.rectangle((0,1,w-1,1),fill=(*color,255))
        elif rng.random()<.55:
            px=rng.randrange(w); py=rng.randrange(2,max(3,h-2))
            draw.point((px,py),fill=(*color,255))
        if overlay.getbbox():
            small.alpha_composite(overlay,(x,y))
            for oy in range(h):
                for ox in range(w):
                    c=overlay.getpixel((ox,oy))
                    if c[3]: labels.putpixel((x+ox,y+oy),CLASSES["accessory"])
            skin.alpha_composite(overlay,outer_uv[name])
    # Opaque, varied background; background class remains zero.
    bg=pick(rng,BG)
    ref=Image.new("RGB",(32,40),bg)
    ref.paste(small,(0,0),small)
    # Pixel-art texture is enlarged with nearest-neighbour, preserving exact labels.
    ref=ref.resize((128,160),Image.Resampling.NEAREST)
    mask=labels.resize((128,160),Image.Resampling.NEAREST)
    # Skin atlas is saved as a transparent RGBA PNG; source reference is RGB.
    for folder in ("images","skins","masks"): (root/folder).mkdir(parents=True,exist_ok=True)
    ref_path=root/"images"/f"{sid}.png"; skin_path=root/"skins"/f"{sid}.png"; mask_path=root/"masks"/f"{sid}.png"
    ref.save(ref_path,optimize=True); skin.save(skin_path,optimize=True); mask.save(mask_path,optimize=True)
    def asset(path,mime,w,h):
        data=path.read_bytes()
        return {"path":path.relative_to(root).as_posix(),"mimeType":mime,"width":w,"height":h,"sha256":hashlib.sha256(data).hexdigest()}
    return {
      "id":sid,"sourceGroupId":sid,"image":asset(ref_path,"image/png",128,160),
      "skin":asset(skin_path,"image/png",64,64),"model":model,"split":split,
      "license":{"name":"PICTALE original procedural synthetic data","source":"Generated locally by scripts/generate-synthetic-dataset.py; no third-party assets","permission":"created_by_contributor"},
      "annotations":{"status":"approved","segmentation":asset(mask_path,"image/png",128,160),"regions":[],"reviewer":"PICTALE synthetic ground-truth generator v1","notes":"Programmatic ground-truth mask; synthetic pixel-art character. Not a human-reviewed real-world annotation."},
      "metadata":{"origin":"synthetic","generator":"pictale-synthetic-v1","seeded":True,"reference_style":"front_orthographic_pixel_art"}
    }

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--output",type=Path,default=Path("dataset"))
    parser.add_argument("--samples",type=int,default=1000)
    parser.add_argument("--seed",type=int,default=20270101)
    args=parser.parse_args()
    if args.samples<30: raise SystemExit("--samples must be at least 30 to populate all splits.")
    root=args.output.resolve(); root.mkdir(parents=True,exist_ok=True)
    rng=random.Random(args.seed); samples=[]
    n_train=int(args.samples*.8); n_val=int(args.samples*.1)
    for i in range(args.samples):
        split="train" if i<n_train else ("validation" if i<n_train+n_val else "test")
        model="Slim" if rng.random()<.35 else "Classic"
        samples.append(save_sample(root,i+1,split,rng,model))
        if (i+1)%100==0: print(f"Generated {i+1}/{args.samples}")
    manifest={"dataset":"pictale-synthetic-segmentation","version":"1.0.0","description":"Original procedurally generated paired front-view pixel characters, Minecraft skin atlases and exact semantic masks. Synthetic pretraining/smoke-test data only; not a substitute for contributor-approved real reference images.","samples":samples}
    (root/"manifest.json").write_text(json.dumps(manifest,indent=2),encoding="utf-8")
    (root/"classes.json").write_text(json.dumps({"classes":[{"id":v,"label":k} for k,v in CLASSES.items()],"palette":[]},indent=2),encoding="utf-8")
    print(json.dumps({"output":str(root),"samples":len(samples),"splits":{"train":n_train,"validation":n_val,"test":args.samples-n_train-n_val},"skin_model_counts":{"Classic":sum(s["model"]=="Classic" for s in samples),"Slim":sum(s["model"]=="Slim" for s in samples)}},indent=2))

if __name__=="__main__": main()

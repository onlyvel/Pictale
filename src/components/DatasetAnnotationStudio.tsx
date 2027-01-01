import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Download, Eraser, Paintbrush, Undo2, X } from "lucide-react";
type Label = { id: number; name: string; color: string };
const LABELS: Label[] = [
  { id: 0, name: "Background", color: "#000000" }, { id: 1, name: "Foreground", color: "#7c7c7c" },
  { id: 2, name: "Hair", color: "#a855f7" }, { id: 3, name: "Clothing", color: "#3b82f6" },
  { id: 4, name: "Accessory", color: "#eab308" }, { id: 5, name: "Skin", color: "#22c55e" }, { id: 6, name: "Face", color: "#f97316" },
];
type Props = { onClose: () => void };
export default function DatasetAnnotationStudio({ onClose }: Props) {
  const fileRef=useRef<HTMLInputElement>(null), skinRef=useRef<HTMLInputElement>(null), canvasRef=useRef<HTMLCanvasElement>(null);
  const imageRef=useRef<HTMLImageElement|null>(null), maskRef=useRef<Uint8Array|null>(null), historyRef=useRef<Uint8Array[]>([]);
  const drawingRef=useRef(false), changedRef=useRef(false);
  const [sourceName,setSourceName]=useState(""), [sourceFile,setSourceFile]=useState<File|null>(null), [skinFile,setSkinFile]=useState<File|null>(null), [model,setModel]=useState<"Classic"|"Slim">("Classic"), [dimensions,setDimensions]=useState({width:0,height:0});
  const [activeLabel,setActiveLabel]=useState(2), [brushSize,setBrushSize]=useState(18), [tool,setTool]=useState<"brush"|"eraser">("brush");
  const [undoCount,setUndoCount]=useState(0), [labelCoverage,setLabelCoverage]=useState(0), [sampleId,setSampleId]=useState("character-0001"), [sourceGroupId,setSourceGroupId]=useState("character-group-0001");
  const [split,setSplit]=useState<"train"|"validation"|"test">("train"), [permission,setPermission]=useState("created_by_contributor");
  const [source,setSource]=useState(""), [attribution,setAttribution]=useState("");
  const redraw=()=>{
    const canvas=canvasRef.current,image=imageRef.current,mask=maskRef.current;
    if(!canvas||!image||!mask||!dimensions.width||!dimensions.height)return;
    const context=canvas.getContext("2d"); if(!context)return;
    const width=dimensions.width,height=dimensions.height;
    context.clearRect(0,0,width,height); context.drawImage(image,0,0,width,height);
    const overlay=context.createImageData(width,height);
    for(let i=0;i<mask.length;i++){
      if(mask[i]===255)continue;
      const hex=(LABELS[mask[i]]??LABELS[0]).color.slice(1),p=i*4;
      overlay.data[p]=parseInt(hex.slice(0,2),16); overlay.data[p+1]=parseInt(hex.slice(2,4),16); overlay.data[p+2]=parseInt(hex.slice(4,6),16);
      overlay.data[p+3]=mask[i]===0?0:112;
    }
    context.putImageData(overlay,0,0);
  };
  useEffect(()=>{redraw();},[dimensions,activeLabel,sourceName]);
  const loadImage=(file?:File)=>{
    if(!file||!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>10*1024*1024)return;
    const url=URL.createObjectURL(file),image=new Image();
    image.onload=()=>{const width=image.naturalWidth,height=image.naturalHeight;if(width>4096||height>4096||width*height>12000000){URL.revokeObjectURL(url);return;}imageRef.current=image;maskRef.current=new Uint8Array(width*height);maskRef.current.fill(255);historyRef.current=[];setUndoCount(0);setLabelCoverage(0);setDimensions({width,height});setSourceName(file.name);setSourceFile(file);URL.revokeObjectURL(url);};
    image.onerror=()=>URL.revokeObjectURL(url); image.src=url;
  };
  const stamp=(event:PointerEvent<HTMLCanvasElement>)=>{
    const canvas=canvasRef.current,mask=maskRef.current;if(!canvas||!mask||!dimensions.width)return;
    const rect=canvas.getBoundingClientRect(),x=Math.max(0,Math.min(dimensions.width-1,Math.floor((event.clientX-rect.left)*dimensions.width/rect.width))),y=Math.max(0,Math.min(dimensions.height-1,Math.floor((event.clientY-rect.top)*dimensions.height/rect.height)));
    const radius=Math.max(1,Math.round(brushSize*dimensions.width/rect.width/2)),value=tool==="eraser"?0:activeLabel,before=mask.slice();let didChange=false;
    for(let py=Math.max(0,y-radius);py<=Math.min(dimensions.height-1,y+radius);py++)for(let px=Math.max(0,x-radius);px<=Math.min(dimensions.width-1,x+radius);px++){
      if((px-x)**2+(py-y)**2>radius**2)continue;const index=py*dimensions.width+px;if(mask[index]!==value){mask[index]=value;didChange=true;}
    }
    if(didChange&&!changedRef.current){historyRef.current=[...historyRef.current.slice(-29),before];setUndoCount(historyRef.current.length);changedRef.current=true;}
    redraw();
  };
  const onPointerDown=(event:PointerEvent<HTMLCanvasElement>)=>{if(!maskRef.current)return;drawingRef.current=true;changedRef.current=false;event.currentTarget.setPointerCapture(event.pointerId);stamp(event);};
  const onPointerMove=(event:PointerEvent<HTMLCanvasElement>)=>{if(drawingRef.current)stamp(event);};
  const onPointerUp=()=>{drawingRef.current=false;changedRef.current=false;const mask=maskRef.current;if(mask?.length){let count=0;for(let i=0;i<mask.length;i++)if(mask[i]!==255)count++;setLabelCoverage(Math.round(count/mask.length*100));}};
  const undo=()=>{const previous=historyRef.current.pop();if(!previous)return;maskRef.current=previous;setUndoCount(historyRef.current.length);let count=0;for(let i=0;i<previous.length;i++)if(previous[i]!==255)count++;setLabelCoverage(Math.round(count/previous.length*100));redraw();};
  const loadSkin=(file?:File)=>{
    setSkinFile(null);if(!file||file.type!=="image/png"||file.size>2*1024*1024)return;
    const url=URL.createObjectURL(file),image=new Image();
    image.onload=()=>{const valid=image.naturalWidth===64&&image.naturalHeight===64;setSkinFile(valid?file:null);URL.revokeObjectURL(url);};
    image.onerror=()=>{setSkinFile(null);URL.revokeObjectURL(url);};image.src=url;
  };
  const exportMask=()=>{
    const width=dimensions.width,height=dimensions.height,mask=maskRef.current;if(!mask||!width||!height||!sourceFile||!skinFile)return;
    const output=document.createElement("canvas");output.width=width;output.height=height;const context=output.getContext("2d");if(!context)return;
    const pixels=context.createImageData(width,height);
    for(let i=0;i<mask.length;i++){const p=i*4,v=mask[i];pixels.data[p]=v;pixels.data[p+1]=v;pixels.data[p+2]=v;pixels.data[p+3]=255;}
    context.putImageData(pixels,0,0);
    const download=(blob:Blob,name:string)=>{const url=URL.createObjectURL(blob),link=document.createElement("a");link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1500);};
    output.toBlob(blob=>{if(blob)download(blob,"mask-"+sampleId+".png");},"image/png");
    download(sourceFile,"reference-"+sampleId+(sourceFile.type==="image/webp"?".webp":sourceFile.type==="image/jpeg"?".jpg":".png"));
    download(skinFile,"skin-"+sampleId+".png");
    const record={
      id:sampleId.trim(),sourceGroupId:sourceGroupId.trim(),
      image:{path:"images/reference-"+sampleId+(sourceFile?.type==="image/webp"?".webp":sourceFile?.type==="image/jpeg"?".jpg":".png"),mimeType:sourceFile?.type??"image/png",width,height},
      skin:{path:"skins/skin-"+sampleId.trim()+".png",mimeType:"image/png",width:64,height:64},
      model,split,
      license:{name:permission,source:source.trim(),permission,...(attribution.trim()?{attribution:attribution.trim()}:{})},
      annotations:{status:"in_progress",segmentation:{path:"masks/mask-"+sampleId.trim()+".png",mimeType:"image/png",width,height},regions:[],notes:"Mask class IDs: 0 background, 1 foreground, 2 hair, 3 clothing, 4 accessory, 5 skin, 6 face, 255 unlabelled."}
    };
    const json=new Blob([JSON.stringify(record,null,2)],{type:"application/json"}),jsonUrl=URL.createObjectURL(json),jsonLink=document.createElement("a");
    jsonLink.href=jsonUrl;jsonLink.download="sample-"+sampleId+".json";jsonLink.click();setTimeout(()=>URL.revokeObjectURL(jsonUrl),1000);
  };
  return <div className="dataset-annotation-backdrop" role="dialog" aria-modal="true" aria-label="Dataset annotation studio">
    <section className="dataset-annotation-modal">
      <header className="dataset-annotation-header"><div><span className="eyebrow">PICTALE · DATASET WORKSHOP</span><h2>Segmentation Annotator</h2><p>Paint semantic labels over a character reference. The mask stays on this device.</p></div><button className="icon-button" onClick={onClose} aria-label="Close annotation studio"><X size={20}/></button></header>
      <div className="dataset-annotation-layout">
        <div className="dataset-annotation-workspace">
          <input ref={fileRef} className="visually-hidden" type="file" accept="image/png,image/jpeg,image/webp" onChange={event=>loadImage(event.target.files?.[0])}/>
          {!sourceName?<button className="dataset-annotation-empty" onClick={()=>fileRef.current?.click()}><span>Choose character reference</span><small>PNG, JPG, WebP · up to 10 MB</small></button>:<>
            <div className="dataset-annotation-toolbar"><button className={tool==="brush"?"uv-toggle active":"uv-toggle"} onClick={()=>setTool("brush")}><Paintbrush size={14}/> Brush</button><button className={tool==="eraser"?"uv-toggle active":"uv-toggle"} onClick={()=>setTool("eraser")}><Eraser size={14}/> Eraser</button><button className="uv-toggle" onClick={undo} disabled={!undoCount}><Undo2 size={14}/> Undo</button><label className="dataset-brush-size">Size <input type="range" min="4" max="64" value={brushSize} onChange={event=>setBrushSize(Number(event.target.value))}/> {brushSize}</label></div>
            <div className="dataset-annotation-canvas-wrap"><canvas ref={canvasRef} width={dimensions.width||1} height={dimensions.height||1} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}/></div>
            <span className="dataset-file-meta">{sourceName} · {dimensions.width} × {dimensions.height} · {labelCoverage}% labelled</span>
          </>}
        </div>
        <aside className="dataset-annotation-controls">
          <div className="dataset-label-list"><strong>Semantic labels</strong>{LABELS.map(label=><button key={label.id} className={activeLabel===label.id?"dataset-label active":"dataset-label"} onClick={()=>{setActiveLabel(label.id);setTool(label.id===0?"eraser":"brush");}}><i style={{background:label.color}}/><span>{label.name}</span><small>ID {label.id}</small></button>)}</div>
          <div className="dataset-meta-fields"><strong>Sample metadata</strong>
            <label>Paired 64×64 skin (PNG)<input ref={skinRef} type="file" accept="image/png" onChange={event=>loadSkin(event.target.files?.[0])}/></label>
            <small className="dataset-skin-status">{skinFile?"Paired skin ready · 64 × 64":"Required: upload the matching Minecraft skin PNG."}</small>
            <label>Skin model<select value={model} onChange={event=>setModel(event.target.value as "Classic"|"Slim")}><option value="Classic">Classic</option><option value="Slim">Slim</option></select></label>
            <label>Sample ID<input value={sampleId} onChange={event=>setSampleId(event.target.value.replace(/[^a-zA-Z0-9._-]/g,"-").replace(/^[^a-zA-Z0-9]+/,"").slice(0,80))}/></label>
            <label>Source group ID<input value={sourceGroupId} onChange={event=>setSourceGroupId(event.target.value.replace(/[^a-zA-Z0-9._-]/g,"-"))}/></label>
            <label>Split<select value={split} onChange={event=>setSplit(event.target.value as typeof split)}><option value="train">Train</option><option value="validation">Validation</option><option value="test">Test</option></select></label>
            <label>Permission<select value={permission} onChange={event=>setPermission(event.target.value)}><option value="created_by_contributor">Created by contributor</option><option value="explicit_permission">Explicit permission</option><option value="public_domain">Public domain</option><option value="approved_license">Approved license</option></select></label>
            <label>Source / license<input value={source} onChange={event=>setSource(event.target.value)} placeholder="Where the asset came from"/></label>
            <label>Attribution<input value={attribution} onChange={event=>setAttribution(event.target.value)} placeholder="Creator or required credit"/></label>
          </div>
          <button className="button primary full" disabled={!sourceName||!skinFile||labelCoverage===0||!sampleId.trim()||!sourceGroupId.trim()||!source.trim()} onClick={exportMask}><Download size={15}/> Export complete sample · 4 files</button>
          <p className="dataset-annotation-note">Mask pixels store class IDs 0–6 as grayscale values. Upload a matching 64×64 skin PNG first. Export saves the reference image, skin, mask, and JSON separately. The sample starts as <b>in_progress</b>; it must be reviewed before training.</p>
        </aside>
      </div>
    </section>
  </div>;
}

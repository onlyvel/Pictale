import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { ImagePlus, WandSparkles, X, Check, RotateCcw } from "lucide-react";
import { generateSkinFromImage, type ImageToSkinOptions } from "../lib/imageToSkin";
import type { ShadingStyle } from "../lib/shadingEngine";
import { analyzeCharacterReference, type CharacterAnalysis } from "../lib/imageToSkinAnalysis";
import { getSkinUvFaces, SKIN_PARTS, type SkinPart } from "../lib/skinUv";

type Props = {
  onApply: (pixels: string[], model: "Classic" | "Slim") => void;
  onClose: () => void;
};

const SHADING_STYLES: ShadingStyle[] = ["Overshading", "Hive-inspired", "Hue Shifting", "Pillow Shading", "Light Source"];

export default function ImageToSkinStudio({ onApply, onClose }: Props) {
  const [source, setSource] = useState<ImageData | null>(null);
  const [sourceUrl, setSourceUrl] = useState("");
  const [fileName, setFileName] = useState("");
  const [model, setModel] = useState<"Classic" | "Slim">("Classic");
  const [shading, setShading] = useState<ShadingStyle>("Overshading");
  const [outerLayer, setOuterLayer] = useState(true);
  const [detail, setDetail] = useState<"Low" | "Medium" | "High">("High");
  const [generated, setGenerated] = useState<string[] | null>(null);
  const [analysis, setAnalysis] = useState<CharacterAnalysis | null>(null);
  const [enabledParts, setEnabledParts] = useState<SkinPart[]>([...SKIN_PARTS]);
  const [error, setError] = useState("");
  const previewRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => () => { if (sourceUrl) URL.revokeObjectURL(sourceUrl); }, [sourceUrl]);

  const loadImage = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 10 * 1024 * 1024) {
      setError("Choose a PNG, JPG, or WebP image up to 10 MB.");
      event.currentTarget.value = "";
      return;
    }
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 256;
      canvas.height = 256;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) { setError("Could not read this image."); URL.revokeObjectURL(url); return; }
      context.clearRect(0, 0, 256, 256);
      const scale = Math.min(256 / image.naturalWidth, 256 / image.naturalHeight);
      const width = Math.max(1, Math.round(image.naturalWidth * scale));
      const height = Math.max(1, Math.round(image.naturalHeight * scale));
      context.drawImage(image, Math.round((256 - width) / 2), Math.round((256 - height) / 2), width, height);
      const imageData = context.getImageData(0, 0, 256, 256);
      setSource(imageData);
      try { setAnalysis(analyzeCharacterReference(imageData)); } catch { setAnalysis(null); }
      setSourceUrl(current => { if (current) URL.revokeObjectURL(current); return url; });
      setFileName(file.name);
      setGenerated(null);
      setError("");
    };
    image.onerror = () => { setError("The selected image could not be decoded."); URL.revokeObjectURL(url); };
    image.src = url;
    event.currentTarget.value = "";
  };

  const generate = () => {
    if (!source) { setError("Upload a character image first."); return; }
    try {
      const options: ImageToSkinOptions = { model, shading, outerLayer, detail, sourceBounds: analysis ? { left: analysis.bounds.left / source.width, top: analysis.bounds.top / source.height, right: (analysis.bounds.right + 1) / source.width, bottom: (analysis.bounds.bottom + 1) / source.height } : undefined, foregroundMask: analysis?.masks.foreground, hairMask: analysis?.masks.hair, clothingMask: analysis?.masks.clothing, accessoryMask: analysis?.masks.accessories };
      const result = generateSkinFromImage(source, options);
      setGenerated(result);
      setError("");
      requestAnimationFrame(() => {
        const canvas = previewRef.current;
        const context = canvas?.getContext("2d");
        if (!canvas || !context) return;
        context.clearRect(0, 0, 64, 64);
        result.forEach((value, index) => {
          if (value === "transparent") return;
          context.fillStyle = value;
          context.fillRect(index % 64, Math.floor(index / 64), 1, 1);
        });
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Generation failed.");
    }
  };

  return (
    <div className="image-skin-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="image-skin-modal" role="dialog" aria-modal="true" aria-labelledby="image-skin-title">
        <header className="image-skin-header">
          <div><span className="eyebrow">PICTALE GENERATION LAB</span><h2 id="image-skin-title">Image to Skin</h2><p>Turn a character reference into an editable Minecraft skin texture.</p></div>
          <button className="icon-button" onClick={onClose} aria-label="Close Image to Skin"><X size={19}/></button>
        </header>
        <div className="image-skin-content">
          <div className="image-skin-source">
            <label className="eyebrow">01 · CHARACTER REFERENCE</label>
            <label className="image-skin-upload">
              {sourceUrl ? <img src={sourceUrl} alt="Uploaded character reference"/> : <span><ImagePlus size={26}/><strong>Upload character image</strong><small>Front-facing full body works best</small></span>}
              <input type="file" accept="image/png,image/jpeg,image/webp" onChange={loadImage}/>
            </label>
            <span className="image-skin-filename">{fileName || "PNG · JPG · WebP · Max 10 MB"}</span>
            <p className="helper-copy">Local analysis estimates the silhouette and color regions. It is a heuristic assistant, not a trained semantic AI model; hair, clothing, and accessories need visual review.</p>
            {analysis && <div className="image-skin-diagnostics"><strong>Character analysis</strong>{analysis.detections.map(item=><div className="image-skin-detection" key={item.label}><span>{item.label}<small>{item.detail}</small></span><b>{Math.round(item.confidence*100)}%</b></div>)}</div>}
          </div>
          <div className="image-skin-config">
            <label className="eyebrow">02 · GENERATION CONFIGURATION</label>
            <div className="image-skin-field"><span>Skin model</span><div className="segmented"><button className={model==="Classic"?"chosen":""} onClick={()=>setModel("Classic")}>Classic</button><button className={model==="Slim"?"chosen":""} onClick={()=>setModel("Slim")}>Slim</button></div></div>
            <div className="image-skin-field"><span>Shading style</span><select value={shading} onChange={event=>setShading(event.target.value as ShadingStyle)}>{SHADING_STYLES.map(style=><option key={style} value={style}>{style}</option>)}</select></div>
            <div className="image-skin-field"><span>Outer layer</span><button className={outerLayer?"uv-toggle active":"uv-toggle"} onClick={()=>setOuterLayer(value=>!value)}>{outerLayer?"Enabled":"Disabled"}</button></div>
            <div className="image-skin-field"><span>Detail level</span><div className="segmented">{(["Low","Medium","High"] as const).map(value=><button key={value} className={detail===value?"chosen":""} onClick={()=>setDetail(value)}>{value}</button>)}</div></div>
            <button className="button primary full image-skin-generate" onClick={generate} disabled={!source}><WandSparkles size={16}/> Generate skin</button>
          </div>
          <div className="image-skin-result">
            <label className="eyebrow">03 · GENERATED TEXTURE</label>
            <div className="image-skin-preview"><canvas ref={previewRef} width={64} height={64}/>{!generated&&<span>Texture preview appears here</span>}</div>
            {generated ? <>
              <div className="image-skin-result-meta"><span><Check size={14}/> 64 × 64 texture ready</span><button className="text-action" onClick={()=>setGenerated(null)}><RotateCcw size={13}/> Reset</button></div>
              <div className="image-skin-part-editor"><strong>Reconstruction parts</strong><p className="helper-copy">Toggle parts before applying. Disabled parts become transparent. Regenerate uses the current configuration and replaces the selected parts only.</p>{SKIN_PARTS.map(part=><label key={part}><input type="checkbox" checked={enabledParts.includes(part)} onChange={event=>setEnabledParts(current=>event.target.checked?[...current,part]:current.filter(value=>value!==part))}/>{part}<small>{Math.round((analysis?.parts.find(item=>item.part===part)?.confidence ?? 0)*100)}% map confidence</small></label>)}</div>
            </> : <p className="helper-copy">Generate to inspect the UV texture before applying it to the editor.</p>}
            <button className="button secondary full" disabled={!source||!generated||enabledParts.length===0} onClick={()=>{if(!source||!generated)return;try{const refined=generateSkinFromImage(source,{model,shading,outerLayer,detail,sourceBounds:analysis?{left:analysis.bounds.left/source.width,top:analysis.bounds.top/source.height,right:(analysis.bounds.right+1)/source.width,bottom:(analysis.bounds.bottom+1)/source.height}:undefined,foregroundMask:analysis?.masks.foreground,hairMask:analysis?.masks.hair,clothingMask:analysis?.masks.clothing,accessoryMask:analysis?.masks.accessories});const allowed=new Set(enabledParts);const result=[...generated];for(const face of getSkinUvFaces(model)){if(allowed.has(face.part))for(let y=face.y;y<face.y+face.height;y++)for(let x=face.x;x<face.x+face.width;x++)result[y*64+x]=refined[y*64+x];}setGenerated(result);const canvas=previewRef.current;const context=canvas?.getContext("2d");if(canvas&&context){context.clearRect(0,0,64,64);result.forEach((value,index)=>{if(value==="transparent")return;context.fillStyle=value;context.fillRect(index%64,Math.floor(index/64),1,1);});}}catch(reason){setError(reason instanceof Error?reason.message:"Refinement failed.");}}}>Regenerate selected parts</button><button className="button primary full" disabled={!generated||enabledParts.length===0} onClick={()=>{if(!generated)return;const allowed=new Set(enabledParts);const result=[...generated];for(const face of getSkinUvFaces(model)){if(!allowed.has(face.part))for(let y=face.y;y<face.y+face.height;y++)for(let x=face.x;x<face.x+face.width;x++)result[y*64+x]="transparent";}onApply(result,model);}}>Apply selected parts</button>
          </div>
        </div>
        {error && <p className="image-skin-error" role="alert">{error}</p>}
        <footer className="image-skin-footer"><span>Runs locally in your browser · No image upload to a server</span><button className="button secondary" onClick={onClose}>Close</button></footer>
      </section>
    </div>
  );
}

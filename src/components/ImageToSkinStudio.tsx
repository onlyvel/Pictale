import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { ImagePlus, WandSparkles, X, Check, RotateCcw } from "lucide-react";
import { generateSkinFromImage, type ImageToSkinOptions } from "../lib/imageToSkin";
import type { ShadingStyle } from "../lib/shadingEngine";
import { analyzeCharacterReference, type CharacterAnalysis } from "../lib/imageToSkinAnalysis";
import { getSkinUvFaces, SKIN_PARTS, type SkinPart } from "../lib/skinUv";
import { analyzeGeneratedTexture, type GeneratedTextureReport, type MaskRefinement } from "../lib/imageToSkinPipeline";
import OnnxModelPanel from "./OnnxModelPanel";

type Props = {
  onApply: (pixels: string[], model: "Classic" | "Slim", parts: SkinPart[]) => void;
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
  const [generatedModel,setGeneratedModel]=useState<"Classic"|"Slim">("Classic");
  const [analysis, setAnalysis] = useState<CharacterAnalysis | null>(null);
  const [enabledParts, setEnabledParts] = useState<SkinPart[]>([...SKIN_PARTS]);
  const [error, setError] = useState("");
  const [paletteSize,setPaletteSize]=useState(24);
  const [contrast,setContrast]=useState(100);
  const [saturation,setSaturation]=useState(100);
  const [cropPadding,setCropPadding]=useState(4);
  const [maskRefinement,setMaskRefinement]=useState<MaskRefinement>("Balanced");
  const [useSegmentation,setUseSegmentation]=useState(true);
  const [edgeAwareSampling,setEdgeAwareSampling]=useState(true);
  const [report,setReport]=useState<GeneratedTextureReport|null>(null);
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
      setReport(null);
      setError("");
    };
    image.onerror = () => { setError("The selected image could not be decoded."); URL.revokeObjectURL(url); };
    image.src = url;
    event.currentTarget.value = "";
  };

  const buildOptions = ():ImageToSkinOptions => {
    const pad=cropPadding/100;
    const bounds=analysis&&useSegmentation?{
      left:Math.max(0,analysis.bounds.left/source!.width-pad),
      top:Math.max(0,analysis.bounds.top/source!.height-pad),
      right:Math.min(1,(analysis.bounds.right+1)/source!.width+pad),
      bottom:Math.min(1,(analysis.bounds.bottom+1)/source!.height+pad),
    }:undefined;
    return {model,shading,outerLayer,detail,sourceBounds:bounds,
      foregroundMask:useSegmentation?analysis?.masks.foreground:undefined,
      hairMask:useSegmentation?analysis?.masks.hair:undefined,
      clothingMask:useSegmentation?analysis?.masks.clothing:undefined,
      accessoryMask:useSegmentation?analysis?.masks.accessories:undefined,
      paletteSize,contrast,saturation,maskRefinement,edgeAwareSampling};
  };
  const paintPreview = (pixels:string[]) => {
    requestAnimationFrame(()=>{const canvas=previewRef.current,context=canvas?.getContext("2d");if(!canvas||!context)return;context.clearRect(0,0,64,64);pixels.forEach((value,index)=>{if(value==="transparent")return;context.fillStyle=value;context.fillRect(index%64,Math.floor(index/64),1,1);});});
  };

  const generate = () => {
    if (!source) { setError("Upload a character image first."); return; }
    try {
      const result = generateSkinFromImage(source,buildOptions());
      setGenerated(result);
      setReport(analyzeGeneratedTexture(result,model,getSkinUvFaces(model)));
      setError("");
      paintPreview(result);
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
            <OnnxModelPanel source={source} onAnalysis={setAnalysis}/>
            {analysis && <div className="image-skin-diagnostics"><strong>Character analysis</strong>{analysis.detections.map(item=><div className="image-skin-detection" key={item.label}><span>{item.label}<small>{item.detail}</small></span><b>{Math.round(item.confidence*100)}%</b></div>)}</div>}
          </div>
          <div className="image-skin-config">
            <label className="eyebrow">02 · GENERATION CONFIGURATION</label>
            <div className="image-skin-field"><span>Skin model</span><div className="segmented"><button className={model==="Classic"?"chosen":""} onClick={()=>setModel("Classic")}>Classic</button><button className={model==="Slim"?"chosen":""} onClick={()=>setModel("Slim")}>Slim</button></div></div>
            <div className="image-skin-field"><span>Shading style</span><select value={shading} onChange={event=>setShading(event.target.value as ShadingStyle)}>{SHADING_STYLES.map(style=><option key={style} value={style}>{style}</option>)}</select></div>
            <div className="image-skin-field"><span>Outer layer</span><button className={outerLayer?"uv-toggle active":"uv-toggle"} onClick={()=>setOuterLayer(value=>!value)}>{outerLayer?"Enabled":"Disabled"}</button></div>
            <div className="image-skin-field"><span>Detail level</span><div className="segmented">{(["Low","Medium","High"] as const).map(value=><button key={value} className={detail===value?"chosen":""} onClick={()=>setDetail(value)}>{value}</button>)}</div></div>
            <div className="image-skin-field"><span>Segmentation assistance</span><button className={useSegmentation?"uv-toggle active":"uv-toggle"} onClick={()=>setUseSegmentation(value=>!value)}>{useSegmentation?"Enabled":"Disabled"}</button></div>
            <div className="image-skin-field"><span>Edge-aware sampling</span><button className={edgeAwareSampling?"uv-toggle active":"uv-toggle"} onClick={()=>setEdgeAwareSampling(value=>!value)}>{edgeAwareSampling?"Enabled":"Disabled"}</button></div>
            <div className="image-skin-field"><span>Mask refinement</span><select value={maskRefinement} onChange={event=>setMaskRefinement(event.target.value as MaskRefinement)}><option>Balanced</option><option>Keep details</option><option>Clean silhouette</option></select></div>
            <div className="image-skin-field"><span>Crop padding · {cropPadding}%</span><input type="range" min="0" max="20" value={cropPadding} onChange={event=>setCropPadding(Number(event.target.value))}/></div>
            <div className="image-skin-field"><span>Palette colors · {paletteSize}</span><input type="range" min="4" max="48" step="4" value={paletteSize} onChange={event=>setPaletteSize(Number(event.target.value))}/></div>
            <div className="image-skin-field"><span>Contrast · {contrast}%</span><input type="range" min="70" max="140" value={contrast} onChange={event=>setContrast(Number(event.target.value))}/></div>
            <div className="image-skin-field"><span>Saturation · {saturation}%</span><input type="range" min="0" max="160" value={saturation} onChange={event=>setSaturation(Number(event.target.value))}/></div>
            <button className="button primary full image-skin-generate" onClick={generate} disabled={!source}><WandSparkles size={16}/> Generate skin</button>
          </div>
          <div className="image-skin-result">
            <label className="eyebrow">03 · GENERATED TEXTURE</label>
            <div className="image-skin-preview"><canvas ref={previewRef} width={64} height={64}/>{!generated&&<span>Texture preview appears here</span>}</div>
            {generated ? <>
              <div className="image-skin-result-meta"><span><Check size={14}/> 64 × 64 texture ready</span><button className="text-action" onClick={()=>{setGenerated(null);setReport(null);}}><RotateCcw size={13}/> Reset</button></div>
              {report&&<div className="image-skin-generation-report"><strong>Generation diagnostics</strong><span>{report.occupiedPixels} visible pixels · {report.paletteColors} colors</span><span>{report.mappedPixels} mapped UV pixels</span>{report.partCoverage.map(item=><div key={item.part}><span>{item.part}</span><b>{Math.round(item.coverage*100)}%</b></div>)}{report.warnings.map((warning,index)=><small key={index}>{warning}</small>)}</div>}
              {generatedModel!==model&&<p className="image-skin-error">Model changed. Regenerate selected parts before applying this texture.</p>}
              <div className="image-skin-part-editor"><strong>Reconstruction parts</strong><p className="helper-copy">Choose which generated body parts to merge into your current skin. Unselected parts remain unchanged. Regenerate updates selected parts in the preview.</p>{SKIN_PARTS.map(part=><label key={part}><input type="checkbox" checked={enabledParts.includes(part)} onChange={event=>setEnabledParts(current=>event.target.checked?[...current,part]:current.filter(value=>value!==part))}/>{part}<small>{Math.round((analysis?.parts.find(item=>item.part===part)?.confidence ?? 0)*100)}% map confidence</small></label>)}</div>
            </> : <p className="helper-copy">Generate to inspect the UV texture before applying it to the editor.</p>}
            <button className="button secondary full" disabled={!source||!generated||enabledParts.length===0} onClick={()=>{if(!source||!generated)return;try{const refined=generateSkinFromImage(source,buildOptions());const allowed=new Set(enabledParts);const result=[...generated];for(const face of getSkinUvFaces(model)){if(allowed.has(face.part))for(let y=face.y;y<face.y+face.height;y++)for(let x=face.x;x<face.x+face.width;x++)result[y*64+x]=refined[y*64+x];}setGenerated(result);setGeneratedModel(model);setReport(analyzeGeneratedTexture(result,model,getSkinUvFaces(model)));paintPreview(result);}catch(reason){setError(reason instanceof Error?reason.message:"Refinement failed.");}}}>Regenerate selected parts</button><button className="button primary full" disabled={!generated||enabledParts.length===0||generatedModel!==model} onClick={()=>{if(!generated)return;onApply(generated,generatedModel,enabledParts);}}>Apply selected parts</button>
          </div>
        </div>
        {error && <p className="image-skin-error" role="alert">{error}</p>}
        <footer className="image-skin-footer"><span>Runs locally in your browser · No image upload to a server</span><button className="button secondary" onClick={onClose}>Close</button></footer>
      </section>
    </div>
  );
}

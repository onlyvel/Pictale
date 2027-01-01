import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Download, Eraser, Paintbrush, Undo2, Redo2, X, Upload, Trash2 } from "lucide-react";

type Label = { id: number; name: string; color: string };
const LABELS: Label[] = [
  { id: 0, name: "Background", color: "#000000" },
  { id: 1, name: "Foreground", color: "#7c7c7c" },
  { id: 2, name: "Hair", color: "#a855f7" },
  { id: 3, name: "Clothing", color: "#3b82f6" },
  { id: 4, name: "Accessory", color: "#eab308" },
  { id: 5, name: "Skin", color: "#22c55e" },
  { id: 6, name: "Face", color: "#f97316" },
];
const UNLABELLED = 255;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const SAFE_ID = /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,79}$/;
type Props = { onClose: () => void };
type Counts = { [key: number]: number; unlabelled?: number };

const countLabels = (mask: Uint8Array): Counts => {
  const counts: Counts = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, unlabelled: 0 };
  for (const value of mask) {
    if (value === UNLABELLED) counts.unlabelled = (counts.unlabelled ?? 0) + 1;
    else counts[value] = (counts[value] ?? 0) + 1;
  }
  return counts;
};

export default function DatasetAnnotationStudio({ onClose }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const skinRef = useRef<HTMLInputElement>(null);
  const maskFileRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const maskRef = useRef<Uint8Array | null>(null);
  const historyRef = useRef<Uint8Array[]>([]);
  const futureRef = useRef<Uint8Array[]>([]);
  const drawingRef = useRef(false);
  const strokeSnapshotRef = useRef<Uint8Array | null>(null);
  const changedRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const sourceUrlRef = useRef("");

  const [sourceName, setSourceName] = useState("");
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [skinFile, setSkinFile] = useState<File | null>(null);
  const [model, setModel] = useState<"Classic" | "Slim">("Classic");
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });
  const [activeLabel, setActiveLabel] = useState(2);
  const [brushSize, setBrushSize] = useState(12);
  const [tool, setTool] = useState<"brush" | "eraser">("brush");
  const [undoCount, setUndoCount] = useState(0);
  const [redoCount, setRedoCount] = useState(0);
  const [counts, setCounts] = useState<Counts>({});
  const [overlayOpacity, setOverlayOpacity] = useState(48);
  const [sampleId, setSampleId] = useState("character-0001");
  const [sourceGroupId, setSourceGroupId] = useState("character-group-0001");
  const [split, setSplit] = useState<"train" | "validation" | "test">("train");
  const [permission, setPermission] = useState("created_by_contributor");
  const [source, setSource] = useState("");
  const [attribution, setAttribution] = useState("");
  const [permissionConfirmed, setPermissionConfirmed] = useState(false);
  const [error, setError] = useState("");

  const redraw = () => {
    const canvas = canvasRef.current;
    const image = imageRef.current;
    const mask = maskRef.current;
    if (!canvas || !image || !mask || !dimensions.width || !dimensions.height) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    const { width, height } = dimensions;
    context.clearRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);
    const overlay = context.createImageData(width, height);
    for (let i = 0; i < mask.length; i++) {
      const classId = mask[i];
      if (classId === UNLABELLED) continue;
      const hex = (LABELS[classId] ?? LABELS[0]).color.slice(1);
      const pixel = i * 4;
      overlay.data[pixel] = parseInt(hex.slice(0, 2), 16);
      overlay.data[pixel + 1] = parseInt(hex.slice(2, 4), 16);
      overlay.data[pixel + 2] = parseInt(hex.slice(4, 6), 16);
      overlay.data[pixel + 3] = Math.round(overlayOpacity * 2.55);
    }
    context.putImageData(overlay, 0, 0);
  };

  useEffect(() => { redraw(); }, [dimensions, sourceName, overlayOpacity]);
  useEffect(() => () => {
    if (sourceUrlRef.current) URL.revokeObjectURL(sourceUrlRef.current);
  }, []);

  const refreshCounts = (mask: Uint8Array) => setCounts(countLabels(mask));
  const pushHistory = (snapshot: Uint8Array) => {
    historyRef.current = [...historyRef.current.slice(-49), snapshot];
    futureRef.current = [];
    setUndoCount(historyRef.current.length);
    setRedoCount(0);
  };

  const loadImage = (file?: File) => {
    setError("");
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > MAX_IMAGE_BYTES) {
      setError("Choose a PNG, JPG, or WebP reference up to 10 MB.");
      return;
    }
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const width = image.naturalWidth;
      const height = image.naturalHeight;
      if (width > 4096 || height > 4096 || width * height > 12000000) {
        URL.revokeObjectURL(url);
        setError("Reference dimensions are too large. Maximum is 4096 px per side and 12 megapixels.");
        return;
      }
      if (sourceUrlRef.current) URL.revokeObjectURL(sourceUrlRef.current);
      sourceUrlRef.current = url;
      imageRef.current = image;
      const nextMask = new Uint8Array(width * height);
      nextMask.fill(UNLABELLED);
      maskRef.current = nextMask;
      historyRef.current = [];
      futureRef.current = [];
      setUndoCount(0);
      setRedoCount(0);
      refreshCounts(nextMask);
      setDimensions({ width, height });
      setSourceName(file.name);
      setSourceFile(file);
      setSkinFile(null);
      setError("");
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      setError("The selected reference image could not be decoded.");
    };
    image.src = url;
  };

  const pointFromEvent = (event: PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return {
      x: Math.max(0, Math.min(dimensions.width - 1, Math.floor((event.clientX - rect.left) * dimensions.width / rect.width))),
      y: Math.max(0, Math.min(dimensions.height - 1, Math.floor((event.clientY - rect.top) * dimensions.height / rect.height))),
    };
  };

  const paintSegment = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    const mask = maskRef.current;
    if (!mask) return;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const steps = Math.max(Math.abs(dx), Math.abs(dy), 1);
    const radius = Math.max(0.5, brushSize / 2);
    const reach = Math.ceil(radius);
    const value = tool === "eraser" ? UNLABELLED : activeLabel;
    for (let step = 0; step <= steps; step++) {
      const cx = Math.round(from.x + dx * step / steps);
      const cy = Math.round(from.y + dy * step / steps);
      for (let y = Math.max(0, cy - reach); y <= Math.min(dimensions.height - 1, cy + reach); y++) {
        for (let x = Math.max(0, cx - reach); x <= Math.min(dimensions.width - 1, cx + reach); x++) {
          if ((x - cx) ** 2 + (y - cy) ** 2 > radius ** 2) continue;
          const index = y * dimensions.width + x;
          if (mask[index] !== value) {
            mask[index] = value;
            changedRef.current = true;
          }
        }
      }
    }
    redraw();
  };

  const onPointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!maskRef.current) return;
    const point = pointFromEvent(event);
    if (!point) return;
    drawingRef.current = true;
    changedRef.current = false;
    strokeSnapshotRef.current = maskRef.current.slice();
    lastPointRef.current = point;
    event.currentTarget.setPointerCapture(event.pointerId);
    paintSegment(point, point);
  };

  const finishStroke = () => {
    if (drawingRef.current && changedRef.current && strokeSnapshotRef.current) {
      pushHistory(strokeSnapshotRef.current);
      if (maskRef.current) refreshCounts(maskRef.current);
    }
    drawingRef.current = false;
    changedRef.current = false;
    strokeSnapshotRef.current = null;
    lastPointRef.current = null;
  };

  const onPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const point = pointFromEvent(event);
    if (!point) return;
    paintSegment(lastPointRef.current ?? point, point);
    lastPointRef.current = point;
  };

  const undo = () => {
    const previous = historyRef.current.pop();
    const current = maskRef.current;
    if (!previous || !current) return;
    futureRef.current = [...futureRef.current.slice(-49), current.slice()];
    maskRef.current = previous;
    setUndoCount(historyRef.current.length);
    setRedoCount(futureRef.current.length);
    refreshCounts(previous);
    redraw();
  };

  const redo = () => {
    const next = futureRef.current.pop();
    const current = maskRef.current;
    if (!next || !current) return;
    historyRef.current = [...historyRef.current.slice(-49), current.slice()];
    maskRef.current = next;
    setUndoCount(historyRef.current.length);
    setRedoCount(futureRef.current.length);
    refreshCounts(next);
    redraw();
  };

  const clearMask = () => {
    const current = maskRef.current;
    if (!current) return;
    if (!current.some(value => value !== UNLABELLED)) return;
    pushHistory(current.slice());
    const next = new Uint8Array(current.length);
    next.fill(UNLABELLED);
    maskRef.current = next;
    refreshCounts(next);
    redraw();
  };

  const loadSkin = (file?: File) => {
    setSkinFile(null);
    if (!file) return;
    if (file.type !== "image/png" || file.size > 2 * 1024 * 1024) {
      setError("The paired skin must be a PNG no larger than 2 MB.");
      return;
    }
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const valid = image.naturalWidth === 64 && image.naturalHeight === 64;
      setSkinFile(valid ? file : null);
      setError(valid ? "" : "The paired skin must be exactly 64 × 64 pixels.");
      URL.revokeObjectURL(url);
    };
    image.onerror = () => {
      setSkinFile(null);
      setError("The paired skin PNG could not be decoded.");
      URL.revokeObjectURL(url);
    };
    image.src = url;
  };

  const loadMask = (file?: File) => {
    setError("");
    if (!file || file.type !== "image/png" || file.size > 20 * 1024 * 1024 || !dimensions.width) return;
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      if (image.naturalWidth !== dimensions.width || image.naturalHeight !== dimensions.height) {
        setError("Imported mask dimensions must match the reference image exactly.");
        URL.revokeObjectURL(url);
        return;
      }
      const temporary = document.createElement("canvas");
      temporary.width = dimensions.width;
      temporary.height = dimensions.height;
      const context = temporary.getContext("2d", { willReadFrequently: true });
      if (!context) {
        setError("Could not read the imported mask.");
        URL.revokeObjectURL(url);
        return;
      }
      context.drawImage(image, 0, 0);
      const data = context.getImageData(0, 0, dimensions.width, dimensions.height).data;
      const next = new Uint8Array(dimensions.width * dimensions.height);
      for (let i = 0; i < next.length; i++) {
        const pixel = i * 4;
        const value = data[pixel];
        if (data[pixel + 1] !== value || data[pixel + 2] !== value || ![0, 1, 2, 3, 4, 5, 6, UNLABELLED].includes(value)) {
          setError("Mask must be grayscale and contain only class IDs 0–6 or 255 (unlabelled).");
          URL.revokeObjectURL(url);
          return;
        }
        next[i] = value;
      }
      if (maskRef.current) pushHistory(maskRef.current.slice());
      maskRef.current = next;
      refreshCounts(next);
      redraw();
      URL.revokeObjectURL(url);
    };
    image.onerror = () => {
      setError("The selected mask PNG could not be decoded.");
      URL.revokeObjectURL(url);
    };
    image.src = url;
  };

  const exportMask = () => {
    const mask = maskRef.current;
    if (!mask || !dimensions.width || !dimensions.height || !sourceFile || !skinFile) return;
    if (!SAFE_ID.test(sampleId.trim()) || !SAFE_ID.test(sourceGroupId.trim())) {
      setError("IDs must be 2–80 characters and use letters, numbers, dot, underscore, or hyphen.");
      return;
    }
    if (!source.trim() || !permissionConfirmed) {
      setError("Confirm the asset rights and provide its source or license before export.");
      return;
    }
    const output = document.createElement("canvas");
    output.width = dimensions.width;
    output.height = dimensions.height;
    const context = output.getContext("2d");
    if (!context) {
      setError("Could not create the mask export.");
      return;
    }
    const pixels = context.createImageData(dimensions.width, dimensions.height);
    for (let i = 0; i < mask.length; i++) {
      const pixel = i * 4;
      const value = mask[i];
      pixels.data[pixel] = value;
      pixels.data[pixel + 1] = value;
      pixels.data[pixel + 2] = value;
      pixels.data[pixel + 3] = 255;
    }
    context.putImageData(pixels, 0, 0);
    const download = (blob: Blob, name: string) => {
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    };
    const extension = sourceFile.type === "image/webp" ? ".webp" : sourceFile.type === "image/jpeg" ? ".jpg" : ".png";
    const safeSampleId = sampleId.trim();
    const safeGroupId = sourceGroupId.trim();
    output.toBlob(blob => {
      if (blob) download(blob, "mask-" + safeSampleId + ".png");
      else setError("The mask PNG could not be encoded.");
    }, "image/png");
    download(sourceFile, "reference-" + safeSampleId + extension);
    download(skinFile, "skin-" + safeSampleId + ".png");
    const record = {
      id: safeSampleId,
      sourceGroupId: safeGroupId,
      image: { path: "images/reference-" + safeSampleId + extension, mimeType: sourceFile.type, width: dimensions.width, height: dimensions.height },
      skin: { path: "skins/skin-" + safeSampleId + ".png", mimeType: "image/png", width: 64, height: 64 },
      model,
      split,
      license: { name: permission, source: source.trim(), permission, ...(attribution.trim() ? { attribution: attribution.trim() } : {}) },
      annotations: {
        status: "in_progress",
        segmentation: { path: "masks/mask-" + safeSampleId + ".png", mimeType: "image/png", width: dimensions.width, height: dimensions.height },
        regions: [],
        notes: "Mask class IDs: 0 background, 1 foreground, 2 hair, 3 clothing, 4 accessory, 5 skin, 6 face, 255 unlabelled. Review all pixels before approval.",
      },
    };
    const json = new Blob([JSON.stringify(record, null, 2)], { type: "application/json" });
    download(json, "sample-" + safeSampleId + ".json");
    setError("");
  };

  const total = dimensions.width * dimensions.height;
  const labelled = total - (counts.unlabelled ?? 0);
  const coverage = total ? Math.round(labelled / total * 100) : 0;
  const canExport = Boolean(sourceFile && skinFile && labelled > 0 && SAFE_ID.test(sampleId.trim()) && SAFE_ID.test(sourceGroupId.trim()) && source.trim() && permissionConfirmed);

  return <div className="dataset-annotation-backdrop" role="dialog" aria-modal="true" aria-label="Dataset annotation studio">
    <section className="dataset-annotation-modal">
      <header className="dataset-annotation-header">
        <div><span className="eyebrow">PICTALE · DATASET WORKSHOP</span><h2>Semantic Annotation Studio</h2><p>Author pixel-accurate semantic masks for permission-cleared character references. Processing stays in this browser.</p></div>
        <button className="icon-button" onClick={onClose} aria-label="Close annotation studio"><X size={20}/></button>
      </header>
      <div className="dataset-annotation-layout">
        <div className="dataset-annotation-workspace">
          <input ref={fileRef} className="visually-hidden" type="file" accept="image/png,image/jpeg,image/webp" onChange={event => loadImage(event.target.files?.[0])}/>
          <input ref={maskFileRef} className="visually-hidden" type="file" accept="image/png" onChange={event => { loadMask(event.target.files?.[0]); event.currentTarget.value = ""; }}/>
          {!sourceName ? <button className="dataset-annotation-empty" onClick={() => fileRef.current?.click()}><span>Choose character reference</span><small>PNG, JPG, WebP · up to 10 MB</small></button> : <>
            <div className="dataset-annotation-toolbar">
              <button className={tool === "brush" ? "uv-toggle active" : "uv-toggle"} onClick={() => setTool("brush")}><Paintbrush size={14}/> Brush</button>
              <button className={tool === "eraser" ? "uv-toggle active" : "uv-toggle"} onClick={() => setTool("eraser")}><Eraser size={14}/> Unlabel</button>
              <button className="uv-toggle" onClick={undo} disabled={!undoCount}><Undo2 size={14}/> Undo</button>
              <button className="uv-toggle" onClick={redo} disabled={!redoCount}><Redo2 size={14}/> Redo</button>
              <button className="uv-toggle" onClick={() => maskFileRef.current?.click()}><Upload size={14}/> Import mask</button>
              <button className="uv-toggle" onClick={clearMask}><Trash2 size={14}/> Clear</button>
              <label className="dataset-brush-size">Brush {brushSize}px <input type="range" min="1" max="96" value={brushSize} onChange={event => setBrushSize(Number(event.target.value))}/></label>
            </div>
            <div className="dataset-annotation-canvas-wrap">
              <canvas ref={canvasRef} width={dimensions.width || 1} height={dimensions.height || 1}
                onPointerDown={onPointerDown} onPointerMove={onPointerMove}
                onPointerUp={finishStroke} onPointerCancel={finishStroke} onLostPointerCapture={finishStroke}/>
            </div>
            <div className="dataset-overlay-control"><label>Overlay opacity <strong>{overlayOpacity}%</strong></label><input type="range" min="10" max="90" value={overlayOpacity} onChange={event => setOverlayOpacity(Number(event.target.value))}/></div>
            <span className="dataset-file-meta">{sourceName} · {dimensions.width} × {dimensions.height} · {coverage}% labelled · {counts.unlabelled ?? 0} unlabelled pixels</span>
            <div className="dataset-class-coverage">{LABELS.map(label => <span key={label.id}><i style={{ background: label.color }}/>{label.name}: {counts[label.id] ?? 0}</span>)}</div>
          </>}
        </div>
        <aside className="dataset-annotation-controls">
          <div className="dataset-label-list"><strong>Semantic classes</strong>{LABELS.map(label => <button key={label.id} className={activeLabel === label.id ? "dataset-label active" : "dataset-label"} onClick={() => { setActiveLabel(label.id); setTool("brush"); }} aria-pressed={activeLabel === label.id}><i style={{ background: label.color }}/><span>{label.name}</span><small>ID {label.id}</small></button>)}<p className="dataset-annotation-note">Eraser restores ID 255 (unlabelled). Paint ID 0 to explicitly label background.</p></div>
          <div className="dataset-meta-fields"><strong>Sample metadata</strong>
            <label>Paired 64×64 skin (PNG)<input ref={skinRef} type="file" accept="image/png" onChange={event => loadSkin(event.target.files?.[0])}/></label>
            <small className="dataset-skin-status">{skinFile ? "Paired skin ready · 64 × 64" : "Required: upload the matching Minecraft skin PNG."}</small>
            <label>Skin model<select value={model} onChange={event => setModel(event.target.value as "Classic" | "Slim")}><option value="Classic">Classic</option><option value="Slim">Slim</option></select></label>
            <label>Sample ID<input value={sampleId} onChange={event => setSampleId(event.target.value.replace(/[^a-zA-Z0-9._-]/g, "-").replace(/^[^a-zA-Z0-9]+/, "").slice(0, 80))}/></label>
            <label>Source group ID<input value={sourceGroupId} onChange={event => setSourceGroupId(event.target.value.replace(/[^a-zA-Z0-9._-]/g, "-").replace(/^[^a-zA-Z0-9]+/, "").slice(0, 80))}/></label>
            <label>Dataset split<select value={split} onChange={event => setSplit(event.target.value as typeof split)}><option value="train">Train</option><option value="validation">Validation</option><option value="test">Test</option></select></label>
            <label>Permission basis<select value={permission} onChange={event => setPermission(event.target.value)}><option value="created_by_contributor">Created by contributor</option><option value="explicit_permission">Explicit permission</option><option value="public_domain">Public domain</option><option value="approved_license">Approved license</option></select></label>
            <label>Source / license<input value={source} onChange={event => setSource(event.target.value)} placeholder="Source or license reference"/></label>
            <label>Attribution (if required)<input value={attribution} onChange={event => setAttribution(event.target.value)} placeholder="Creator or required credit"/></label>
            <label className="dataset-permission-check"><input type="checkbox" checked={permissionConfirmed} onChange={event => setPermissionConfirmed(event.target.checked)}/> I have verified the rights and permission for dataset training and evaluation.</label>
          </div>
          <button className="button primary full" disabled={!canExport} onClick={exportMask}><Download size={15}/> Export sample bundle · 4 files</button>
          <p className="dataset-annotation-note">Export creates the reference image, paired skin, grayscale class mask, and sample JSON. New samples are always marked <b>in_progress</b>; a separate human review must approve them before training. The rights checkbox is an attestation, not legal verification.</p>
        </aside>
      </div>
      {error && <p className="image-skin-error" role="alert">{error}</p>}
    </section>
  </div>;
}

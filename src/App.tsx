import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import {
  Brush, Eraser, Pipette, PaintBucket, Undo2, Redo2, Download,
  Save, Sparkles, Layers2, Grid2X2, ZoomIn, ZoomOut, RotateCcw,
  SlidersHorizontal, ImagePlus, MousePointer2
} from "lucide-react";

const SIZE = 64;
const PALETTE = ["#25252a", "#51464a", "#806b67", "#b18e82", "#e4b9a5", "#f0d5c6", "#f1eee8", "#66745f", "#87956f", "#b2b9a0", "#4e5969", "#8b9aa8", "#d0b9a3", "#c78a73", "#a85d55", "#ffffff"];
type Tool = "brush" | "eraser" | "eyedropper" | "fill";
const blankTexture = () => Array.from({ length: SIZE * SIZE }, () => "transparent");

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [pixels, setPixels] = useState<string[]>(blankTexture);
  const [tool, setTool] = useState<Tool>("brush");
  const [color, setColor] = useState(PALETTE[7]);
  const [zoom, setZoom] = useState(8);
  const [activeStyle, setActiveStyle] = useState("Overshading");
  const [model, setModel] = useState<"Classic" | "Slim">("Classic");
  const [history, setHistory] = useState<string[][]>([]);
  const [future, setFuture] = useState<string[][]>([]);
  const drawing = useRef(false);

  const commitPixels = useCallback((next: string[]) => {
    setPixels(current => {
      setHistory(stack => [...stack.slice(-29), current]);
      setFuture([]);
      return next;
    });
  }, []);

  const paint = useCallback((index: number, nextColor: string) => {
    setPixels(current => {
      if (current[index] === nextColor) return current;
      setHistory(stack => [...stack.slice(-29), current]);
      setFuture([]);
      const next = [...current];
      next[index] = nextColor;
      return next;
    });
  }, []);

  const fill = useCallback((start: number) => {
    setPixels(current => {
      const target = current[start];
      if (target === color) return current;
      const next = [...current];
      const queue = [start];
      const visited = new Uint8Array(SIZE * SIZE);
      let head = 0;
      while (head < queue.length) {
        const index = queue[head++];
        if (visited[index] || next[index] !== target) continue;
        visited[index] = 1;
        next[index] = color;
        const x = index % SIZE;
        const y = Math.floor(index / SIZE);
        if (x > 0) queue.push(index - 1);
        if (x < SIZE - 1) queue.push(index + 1);
        if (y > 0) queue.push(index - SIZE);
        if (y < SIZE - 1) queue.push(index + SIZE);
      }
      setHistory(stack => [...stack.slice(-29), current]);
      setFuture([]);
      return next;
    });
  }, [color]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const cell = canvas.width / SIZE;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    pixels.forEach((value, index) => {
      if (value !== "transparent") {
        ctx.fillStyle = value;
        ctx.fillRect((index % SIZE) * cell, Math.floor(index / SIZE) * cell, cell, cell);
      }
    });
    ctx.strokeStyle = "rgba(50, 50, 60, .13)";
    ctx.lineWidth = 1;
    for (let i = 0; i <= SIZE; i++) {
      const p = i * cell + .5;
      ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, canvas.height); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(canvas.width, p); ctx.stroke();
    }
  }, [pixels]);

  const paintAt = (event: PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(63, Math.floor((event.clientX - rect.left) / rect.width * SIZE)));
    const y = Math.max(0, Math.min(63, Math.floor((event.clientY - rect.top) / rect.height * SIZE)));
    const index = y * SIZE + x;
    if (tool === "eyedropper") {
      const picked = pixels[index];
      if (picked !== "transparent") setColor(picked);
    } else if (tool === "fill") {
      fill(index);
    } else {
      paint(index, tool === "eraser" ? "transparent" : color);
    }
  };

  const undo = () => {
    if (!history.length) return;
    setFuture(stack => [pixels, ...stack]);
    setPixels(history[history.length - 1]);
    setHistory(stack => stack.slice(0, -1));
  };
  const redo = () => {
    if (!future.length) return;
    setHistory(stack => [...stack, pixels]);
    setPixels(future[0]);
    setFuture(stack => stack.slice(1));
  };
  const exportPng = () => {
    const out = document.createElement("canvas");
    out.width = SIZE; out.height = SIZE;
    const ctx = out.getContext("2d");
    if (!ctx) return;
    pixels.forEach((value, index) => {
      if (value !== "transparent") {
        ctx.fillStyle = value;
        ctx.fillRect(index % SIZE, Math.floor(index / SIZE), 1, 1);
      }
    });
    const link = document.createElement("a");
    link.download = "pictale-skin-texture.png";
    link.href = out.toDataURL("image/png");
    link.click();
  };

  const tools = [
    { id: "brush" as Tool, icon: Brush, label: "Brush" },
    { id: "eraser" as Tool, icon: Eraser, label: "Eraser" },
    { id: "fill" as Tool, icon: PaintBucket, label: "Fill" },
    { id: "eyedropper" as Tool, icon: Pipette, label: "Eyedropper" },
  ];

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" aria-label="Pictale home"><span className="brand-mark">P</span><span>PICTALE</span></a>
        <nav className="main-nav"><button className="nav-link active">Editor</button><button className="nav-link">Gallery</button><button className="nav-link">Styles</button></nav>
        <div className="top-actions"><span className="save-state"><span className="status-dot" /> Local project</span><button className="button secondary"><Save size={16}/> Save</button><button className="button primary" onClick={exportPng}><Download size={16}/> Export PNG</button></div>
      </header>
      <section className="workspace">
        <aside className="tool-rail panel">
          <div className="rail-group">{tools.map(({ id, icon: Icon, label }) => <button key={id} className={tool === id ? "tool-button selected" : "tool-button"} title={label} onClick={() => setTool(id)}><Icon size={19}/></button>)}</div>
          <div className="rail-divider"/>
          <button className="tool-button" title="Undo" onClick={undo} disabled={!history.length}><Undo2 size={19}/></button>
          <button className="tool-button" title="Redo" onClick={redo} disabled={!future.length}><Redo2 size={19}/></button>
          <div className="rail-bottom"><Grid2X2 size={17}/><span>64²</span></div>
        </aside>
        <section className="editor-panel panel">
          <div className="panel-heading"><div><span className="eyebrow">TEXTURE EDITOR</span><h1>Skin canvas</h1></div><div className="canvas-actions"><span className="dimension-pill">64 × 64</span><button className="icon-button" onClick={() => setZoom(z => Math.max(4, z - 1))}><ZoomOut size={17}/></button><span className="zoom-value">{zoom * 25}%</span><button className="icon-button" onClick={() => setZoom(z => Math.min(16, z + 1))}><ZoomIn size={17}/></button></div></div>
          <div className="canvas-stage"><div className="canvas-wrap" style={{ width: `min(100%, ${zoom * 64}px)` }}><div className="checkerboard"><canvas ref={canvasRef} width={512} height={512} onPointerDown={event => { drawing.current = true; event.currentTarget.setPointerCapture(event.pointerId); paintAt(event); }} onPointerMove={event => { if (drawing.current && tool !== "eyedropper" && tool !== "fill") paintAt(event); }} onPointerUp={() => { drawing.current = false; }} onPointerCancel={() => { drawing.current = false; }}/></div></div></div>
          <div className="canvas-footer"><span><MousePointer2 size={14}/> {tool[0].toUpperCase() + tool.slice(1)} tool</span><span>64 × 64 px</span><button onClick={() => { commitPixels(blankTexture()); }}><RotateCcw size={14}/> Clear canvas</button></div>
        </section>
        <section className="preview-panel panel">
          <div className="panel-heading"><div><span className="eyebrow">LIVE PREVIEW</span><h2>Character preview</h2></div><div className="segmented"><button className={model === "Classic" ? "chosen" : ""} onClick={() => setModel("Classic")}>Classic</button><button className={model === "Slim" ? "chosen" : ""} onClick={() => setModel("Slim")}>Slim</button></div></div>
          <div className="preview-stage"><div className="preview-placeholder"><div className="preview-cube"><div className="cube-head"/><div className="cube-body"/><div className="cube-arms"><i/><i/></div><div className="cube-legs"><i/><i/></div></div><span>3D renderer is planned for Phase 03</span></div></div>
          <div className="preview-footer"><span><Layers2 size={15}/> {model} model</span><span>Preview scaffold</span></div>
        </section>
        <aside className="settings-panel panel">
          <div className="settings-section"><div className="section-title"><div><span className="eyebrow">COLOR STUDIO</span><h2>Color palette</h2></div><SlidersHorizontal size={18}/></div><div className="swatches">{PALETTE.map(swatch => <button key={swatch} className={color === swatch ? "swatch active" : "swatch"} style={{ background: swatch }} onClick={() => { setColor(swatch); setTool("brush"); }} aria-label={`Select ${swatch}`}/>)}</div><div className="color-input"><span className="color-chip" style={{ background: color }}/><input value={color} onChange={event => setColor(event.target.value)} aria-label="Selected color"/><span className="hex-label">HEX</span></div></div>
          <div className="settings-section"><div className="section-title"><div><span className="eyebrow">STYLE ENGINE</span><h2>Shading style</h2></div><Sparkles size={18}/></div><div className="style-list">{["Overshading", "Hive-inspired", "Hue Shifting", "Pillow Shading"].map(style => <button key={style} className={activeStyle === style ? "style-option active" : "style-option"} onClick={() => setActiveStyle(style)}><span>{style}</span>{activeStyle === style && <span className="check">Selected</span>}</button>)}</div><p className="helper-copy">Style presets are UI selections only; the shading engine is not implemented yet.</p></div>
          <div className="settings-section"><div className="section-title"><div><span className="eyebrow">PROJECT</span><h2>Skin settings</h2></div></div><div className="setting-row"><span>Resolution</span><strong>64 × 64</strong></div><div className="setting-row"><span>Model</span><strong>{model}</strong></div><div className="setting-row"><span>Outer layer</span><strong>Enabled · preview only</strong></div></div>
          <div className="settings-bottom"><button className="button secondary full" onClick={exportPng}><Download size={16}/> Export texture</button><span><ImagePlus size={14}/> Import image — planned</span></div>
        </aside>
      </section>
      <footer className="statusbar"><span><span className="status-dot"/> PICTALE WORKSPACE</span><span>Texture 64 × 64</span><span>Autosave is not connected yet</span><span className="status-right">Foundation build · v0.1.0</span></footer>
    </main>
  );
}
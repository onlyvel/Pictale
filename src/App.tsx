import { useCallback, useEffect, useRef, useState, type ChangeEvent, type PointerEvent } from "react";
import {
  Brush, Eraser, Pipette, PaintBucket, Undo2, Redo2, Download,
  Save, Sparkles, Layers2, Grid2X2, ZoomIn, ZoomOut, RotateCcw,
  SlidersHorizontal, ImagePlus, MousePointer2, Scan, Copy, FlipHorizontal, FlipVertical, ClipboardPaste,
  Minus, Square, Circle
} from "lucide-react";
import SkinPreview from "./components/SkinPreview";
import ImageToSkinStudio from "./components/ImageToSkinStudio";
import DatasetAnnotationStudio from "./components/DatasetAnnotationStudio";
import { getSkinUvFaceAt, getSkinUvFaces, SKIN_FACES, SKIN_PARTS, type SkinFace, type SkinPart } from "./lib/skinUv";
import { validateSkin, type SkinValidationResult } from "./lib/skinValidation";
import { convertLegacySkinData, isSupportedSkinDimensions } from "./lib/skinImport";
import { copySelection, flipSelection, moveSelection, normalizeSelection, pasteSelection, type PixelClipboard, type SelectionRect } from "./lib/skinSelection";
import { getMirroredSkinPixel } from "./lib/skinSymmetry";
import { rasterizeShape, stampBrush, type ShapeTool, type RasterPoint } from "./lib/skinTools";
import { generateHueShiftRamp, isValidHex, replaceExactColor, remapTextureToRamp } from "./lib/colorStudio";
import { applyShadingStyle, type ShadingStyle } from "./lib/shadingEngine";
import { SKIN_PRESETS, applySkinPreset } from "./lib/skinPresets";
import { LIGHTING_PRESETS, clampLighting, DEFAULT_LIGHTING_PROFILES, normalizeLightingProfile, type LightingPreset, type LightingSettings, type LightingProfile } from "./lib/skinLighting";
import { analyzeSkinQuality, applySurfaceAwareShading, cleanupSkinTexture, enforceTextureConsistency, generateColorHarmony, suggestSkinPalette, createEditablePreset, type EditableSkinPreset, type SkinQualityReport } from "./lib/skinIntelligence";

const SIZE = 64;
const PALETTE = ["#25252a", "#51464a", "#806b67", "#b18e82", "#e4b9a5", "#f0d5c6", "#f1eee8", "#66745f", "#87956f", "#b2b9a0", "#4e5969", "#8b9aa8", "#d0b9a3", "#c78a73", "#a85d55", "#ffffff"];
type Tool = "brush" | "eraser" | "eyedropper" | "fill" | "select" | "line" | "rectangle" | "ellipse";
const blankTexture = () => Array.from({ length: SIZE * SIZE }, () => "transparent");
const PROJECT_KEY = "pictale:local-project:v1";
type SavedProject = { pixels: string[]; color: string; model: "Classic" | "Slim" };
const loadLocalProject = (): SavedProject | null => {
  try {
    const raw = localStorage.getItem(PROJECT_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as Partial<SavedProject>;
    if (!Array.isArray(saved.pixels) || saved.pixels.length !== SIZE * SIZE ||
        !saved.pixels.every(pixel => typeof pixel === "string") ||
        typeof saved.color !== "string" ||
        (saved.model !== "Classic" && saved.model !== "Slim")) return null;
    return saved as SavedProject;
  } catch {
    return null;
  }
};
const toHex = (value: string) => {
  const match = value.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  return match ? "#" + match.slice(1, 4).map(part => Number(part).toString(16).padStart(2, "0")).join("") : value;
};

export default function App() {
  const [initialProject] = useState(loadLocalProject);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const [pixels, setPixels] = useState<string[]>(() => initialProject?.pixels ?? blankTexture());
  const [tool, setTool] = useState<Tool>("brush");
  const [color, setColor] = useState(initialProject?.color ?? PALETTE[7]);
  const [customPalette, setCustomPalette] = useState<string[]>(() => { try { const v=JSON.parse(localStorage.getItem("pictale:palette:v1")??"[]"); return Array.isArray(v)?v.filter((x):x is string=>typeof x==="string"&&/^#[0-9a-fA-F]{6}$/.test(x)).slice(0,48):[]; } catch { return []; } });
  const [paletteDraft,setPaletteDraft]=useState("#8b78e8");
  const [rampColors,setRampColors]=useState<string[]>(()=>generateHueShiftRamp(initialProject?.color??PALETTE[7]).colors);
  const [activePaletteRole,setActivePaletteRole]=useState(2);
  const [hexInput, setHexInput] = useState(initialProject?.color ?? PALETTE[7]);
  const [zoom, setZoom] = useState(8);
  const [showUvGuide, setShowUvGuide] = useState(false);
  const [activeLayer, setActiveLayer] = useState<"All" | "Base" | "Outer">("All");
  const [outerLayerVisible, setOuterLayerVisible] = useState(true);
  const [outerLayerOpacity, setOuterLayerOpacity] = useState(100);
  const [partLayerVisibility, setPartLayerVisibility] = useState<Record<SkinPart, { base: boolean; outer: boolean }>>({
    Head: { base: true, outer: true }, Body: { base: true, outer: true },
    "Right arm": { base: true, outer: true }, "Left arm": { base: true, outer: true },
    "Right leg": { base: true, outer: true }, "Left leg": { base: true, outer: true },
  });
  const [lightingPreset, setLightingPreset] = useState<LightingPreset>("Studio");
  const [lighting, setLighting] = useState<LightingSettings>(LIGHTING_PRESETS.Studio);
  const [lightingProfiles,setLightingProfiles]=useState<LightingProfile[]>(()=>{try{const raw=JSON.parse(localStorage.getItem("pictale:lighting-profiles:v1")||"[]");return Array.isArray(raw)?raw.map(normalizeLightingProfile).filter((v):v is LightingProfile=>Boolean(v)):[];}catch{return[];}});
  const [profileName,setProfileName]=useState("My lighting");
  const [environment,setEnvironment]=useState<"Studio"|"Dark"|"Warm">("Studio");
  const [materialProfile,setMaterialProfile]=useState<"Standard"|"Ghost"|"Cutout">("Standard");
  const [harmonyKind,setHarmonyKind]=useState<"analogous"|"complementary"|"triadic">("analogous");
  const [harmonyColors,setHarmonyColors]=useState<string[]>(()=>generateColorHarmony(initialProject?.color??PALETTE[7]));
  const [qualityReport,setQualityReport]=useState<SkinQualityReport|null>(null);
  const [customPresets,setCustomPresets]=useState<EditableSkinPreset[]>(()=>{try{const raw=JSON.parse(localStorage.getItem("pictale:custom-presets:v1")||"[]");return Array.isArray(raw)?raw.filter((p:any)=>p&&typeof p.id==="string"&&typeof p.name==="string"&&Array.isArray(p.colors)):[];}catch{return[];}});
  const [presetName,setPresetName]=useState("My palette");
  const [activePart, setActivePart] = useState<"All" | SkinPart>("All");
  const [activeFace, setActiveFace] = useState<"All" | SkinFace>("All");
  const [activeStyle, setActiveStyle] = useState<ShadingStyle>("Overshading");
  const [shadingStrength, setShadingStrength] = useState(72);
  const [validation, setValidation] = useState<SkinValidationResult | null>(null);
  const [showImageToSkin, setShowImageToSkin] = useState(false);
  const [showDatasetAnnotator, setShowDatasetAnnotator] = useState(false);
  const [selection, setSelection] = useState<SelectionRect | null>(null);
  const [clipboard, setClipboard] = useState<PixelClipboard | null>(null);
  const [mirrorPainting, setMirrorPainting] = useState(false);
  const [brushSize, setBrushSize] = useState(1);
  const [shapeFilled, setShapeFilled] = useState(false);
  const [shapePreview, setShapePreview] = useState<{ tool: ShapeTool; start: RasterPoint; end: RasterPoint } | null>(null);
  const shapeDrag = useRef<{ tool: ShapeTool; start: RasterPoint; end: RasterPoint } | null>(null);
  const selectionDrag = useRef<{ start: { x: number; y: number }; origin: SelectionRect | null; moving: boolean; snapshot: string[] } | null>(null);

  const [history, setHistory] = useState<string[][]>([]);
  const [future, setFuture] = useState<string[][]>([]);
  const [model, setModel] = useState<"Classic" | "Slim">(initialProject?.model ?? "Classic");
  const [notice, setNotice] = useState(initialProject ? "Restored local project" : "Ready to create");
  const drawing = useRef(false);
  const strokePixels = useRef<string[] | null>(null);
  const strokeChanged = useRef(false);
  const strokeStartSnapshot = useRef<string[] | null>(null);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(PROJECT_KEY, JSON.stringify({ pixels, color, model }));
        setNotice("Autosaved locally");
      } catch {
        setNotice("Local save unavailable");
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [pixels, color, model]);

  useEffect(()=>{try{localStorage.setItem("pictale:palette:v1",JSON.stringify(customPalette));}catch{setNotice("Palette storage unavailable");}},[customPalette]);
  const addPaletteColor=()=>{const v=paletteDraft.toLowerCase();if(!isValidHex(v)){setNotice("Enter a valid #RRGGBB color");return;}setCustomPalette(a=>a.includes(v)?a:[...a,v].slice(-48));setColor(v);setHexInput(v);setNotice("Color added to custom palette");};
  const addRampToPalette=()=>{setCustomPalette(a=>[...new Set([...a,...rampColors])].slice(-48));setNotice("Hue-shift ramp added to palette");};
  const applyRampColor=(target:string)=>{commitPixels(replaceExactColor(pixels,color,target));setColor(target);setHexInput(target);setNotice("Selected color replaced across texture");};
  const applyPaletteRamp=()=>{const next=remapTextureToRamp(pixels,rampColors);if(next.every((value,index)=>value===pixels[index])){setNotice("No texture colors could be remapped");return;}commitPixels(next);setNotice("Advanced palette mapped by pixel luminance");};
  const applyPreset=(presetId:string)=>{const preset=SKIN_PRESETS.find(item=>item.id===presetId);if(!preset)return;commitPixels(applySkinPreset(pixels,preset));setActiveStyle(preset.shading);setShadingStrength(Math.round(preset.strength*100));setCustomPalette(values=>[...new Set([...values,...preset.colors])].slice(-48));setNotice(preset.name+" skin preset applied");};
  const setPartLayer=(part:SkinPart,layer:"base"|"outer",visible:boolean)=>setPartLayerVisibility(current=>({...current,[part]:{...current[part],[layer]:visible}}));
  const selectPreviewPart=(part:SkinPart)=>{setActivePart(part);setActiveFace("All");setActiveLayer("All");setNotice(part+" selected from 3D preview");};
  const chooseLightingPreset=(preset:LightingPreset)=>{setLightingPreset(preset);setLighting({...LIGHTING_PRESETS[preset]});};
  useEffect(()=>{try{localStorage.setItem("pictale:lighting-profiles:v1",JSON.stringify(lightingProfiles));}catch{setNotice("Lighting profile storage unavailable");}},[lightingProfiles]);
  useEffect(()=>{try{localStorage.setItem("pictale:custom-presets:v1",JSON.stringify(customPresets));}catch{setNotice("Preset storage unavailable");}},[customPresets]);
  const runSurfaceShading=()=>{const next=applySurfaceAwareShading(pixels,model,{x:-.45,y:.8,z:.6,strength:shadingStrength/100});commitPixels(next);setNotice("Surface-aware shading applied using UV face orientation");};
  const runCleanup=()=>{const next=cleanupSkinTexture(pixels,model);if(next.every((v,i)=>v===pixels[i])){setNotice("No isolated pixels found");return;}commitPixels(next);setNotice("Removed isolated single-pixel noise");};
  const runConsistency=()=>{const palette=[...rampColors,...customPalette];const next=enforceTextureConsistency(pixels,palette);if(next.every((v,i)=>v===pixels[i])){setNotice("Texture already matches the current palette");return;}commitPixels(next);setNotice("Texture colors mapped to the active palette");};
  const runQualityAnalysis=()=>{const report=analyzeSkinQuality(pixels,model);setQualityReport(report);setNotice("Skin quality analysis complete · "+report.score+"/100");};
  const refreshHarmony=()=>setHarmonyColors(generateColorHarmony(color,harmonyKind));
  const useSuggestedPalette=()=>{const suggestions=suggestSkinPalette(pixels);if(!suggestions.length){setNotice("Paint pixels before requesting palette suggestions");return;}setHarmonyColors(suggestions);setCustomPalette(current=>[...new Set([...current,...suggestions])].slice(-48));setNotice("Palette suggestions added from current texture colors");};
  const saveCustomPreset=()=>{const preset=createEditablePreset(presetName,rampColors,activeStyle,shadingStrength/100);setCustomPresets(current=>[...current.filter(item=>item.name!==preset.name),preset].slice(-12));setNotice(preset.name+" saved to custom presets");};
  const applyCustomPreset=(preset:EditableSkinPreset)=>{if(preset.colors.length<2){setNotice("Preset needs at least two valid colors");return;}const colors=[...preset.colors];const next=remapTextureToRamp(pixels,colors);commitPixels(applyShadingStyle(next,preset.shading,preset.strength));setActiveStyle(preset.shading);setShadingStrength(Math.round(preset.strength*100));setRampColors(colors.slice(0,5));setNotice(preset.name+" applied");};
  const saveLightingProfile=()=>{const profile=normalizeLightingProfile({name:profileName,ambient:lighting.ambient,key:lighting.key});if(!profile){setNotice("Enter a profile name");return;}setLightingProfiles(current=>[...current.filter(p=>p.name.toLowerCase()!==profile.name.toLowerCase()),profile].slice(-8));setLightingPreset("Custom");setNotice(profile.name+" lighting saved");};
  const applyLightingProfile=(profile:LightingProfile)=>{setLighting({ambient:profile.ambient,key:profile.key});setLightingPreset("Custom");setNotice(profile.name+" lighting applied");};
  const applyShading=()=>{const transformed=applyShadingStyle(pixels,activeStyle,shadingStrength/100);const next=transformed.map((value,index)=>isPixelAllowed(index%SIZE,Math.floor(index/SIZE))?value:pixels[index]);if(next.every((value,index)=>value===pixels[index])){setNotice("No mapped pixels to shade in the current filter");return;}commitPixels(next);setNotice(activeStyle+" applied · "+shadingStrength+"% strength");};

  const saveProject = () => {
    try {
      localStorage.setItem(PROJECT_KEY, JSON.stringify({ pixels, color, model }));
      setNotice("Project saved on this device");
    } catch {
      setNotice("Local save unavailable");
    }
  };


  const commitPixels = useCallback((next: string[]) => {
    setPixels(current => {
      setHistory(stack => [...stack.slice(-29), current]);
      setFuture([]);
      return next;
    });
  }, []);

  const isPixelAllowed = useCallback((x: number, y: number) => {
    const face = getSkinUvFaceAt(x, y, model);
    if (!face) return false;
    if (activeLayer !== "All" && face.layer !== activeLayer.toLowerCase()) return false;
    if (activePart !== "All" && face.part !== activePart) return false;
    if (activeFace !== "All" && face.face !== activeFace) return false;
    return true;
  }, [activeLayer, activePart, activeFace, model]);

  const fill = useCallback((start: number) => {
    if (!isPixelAllowed(start % SIZE, Math.floor(start / SIZE))) return;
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
        const x = index % SIZE;
        const y = Math.floor(index / SIZE);
        if (!isPixelAllowed(x, y)) continue;
        visited[index] = 1;
        next[index] = color;
        if (x > 0) queue.push(index - 1);
        if (x < SIZE - 1) queue.push(index + 1);
        if (y > 0) queue.push(index - SIZE);
        if (y < SIZE - 1) queue.push(index + SIZE);
      }
      setHistory(stack => [...stack.slice(-29), current]);
      setFuture([]);
      return next;
    });
  }, [color, isPixelAllowed]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const cell = canvas.width / SIZE;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    pixels.forEach((value, index) => {
      if (value !== "transparent") {
        const face = getSkinUvFaceAt(index % SIZE, Math.floor(index / SIZE), model);
        if (!face) return;
        if (face.layer === "base" && !partLayerVisibility[face.part].base) return;
        if (face.layer === "outer" && (!outerLayerVisible || !partLayerVisibility[face.part].outer)) return;
        ctx.globalAlpha = face?.layer === "outer" ? outerLayerOpacity / 100 : 1;
        ctx.fillStyle = value;
        ctx.fillRect((index % SIZE) * cell, Math.floor(index / SIZE) * cell, cell, cell);
      }
    });
    ctx.globalAlpha = 1;
    ctx.strokeStyle = "rgba(50, 50, 60, .13)";
    ctx.lineWidth = 1;
    for (let i = 0; i <= SIZE; i++) {
      const p = i * cell + .5;
      ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, canvas.height); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(canvas.width, p); ctx.stroke();
    }
    if (selection) {
      ctx.save();
      ctx.strokeStyle = "#7c68e8"; ctx.lineWidth = 2; ctx.setLineDash([5, 3]);
      ctx.strokeRect(selection.x * cell + 1, selection.y * cell + 1, selection.width * cell - 2, selection.height * cell - 2);
      ctx.restore();
    }
    if (shapePreview) {
      const previewPoints = rasterizeShape(shapePreview.tool, shapePreview.start, shapePreview.end, shapeFilled, brushSize);
      ctx.save();
      ctx.globalAlpha = 0.72;
      ctx.fillStyle = color;
      previewPoints.forEach(point => ctx.fillRect(point.x * cell, point.y * cell, cell, cell));
      ctx.restore();
    }
    if (showUvGuide) {
      getSkinUvFaces(model).forEach(face => {
        const x = face.x * cell;
        const y = face.y * cell;
        const width = face.width * cell;
        const height = face.height * cell;
        const selected = (activePart === "All" || face.part === activePart) &&
          (activeFace === "All" || face.face === activeFace) &&
          (activeLayer === "All" || face.layer === activeLayer.toLowerCase());
        ctx.save();
        ctx.fillStyle = face.layer === "base" ? "rgba(125, 105, 220, .055)" : "rgba(44, 164, 151, .055)";
        ctx.strokeStyle = selected
          ? (face.layer === "base" ? "rgba(112, 91, 207, .95)" : "rgba(34, 145, 132, .95)")
          : "rgba(110, 110, 120, .28)";
        ctx.lineWidth = selected ? 1.5 : 1;
        ctx.setLineDash(face.layer === "outer" ? [4, 3] : []);
        ctx.fillRect(x, y, width, height);
        ctx.strokeRect(x + .5, y + .5, width - 1, height - 1);
        ctx.setLineDash([]);
        ctx.font = "700 8px DM Sans, sans-serif";
        ctx.textBaseline = "top";
        ctx.fillStyle = face.layer === "base" ? "#6656b8" : "#187f75";
        const faceLabel = ({ Top: "T", Bottom: "B", Right: "R", Front: "F", Left: "L", Back: "BK" } as const)[face.face];
        if (width >= 20 && height >= 18) ctx.fillText(faceLabel, x + 3, y + 3);
        ctx.restore();
      });
    }
  }, [pixels, showUvGuide, model, activePart, activeFace, activeLayer, selection, shapePreview, shapeFilled, brushSize, color, outerLayerVisible, outerLayerOpacity, partLayerVisibility]);

  const paintAt = (event: PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(63, Math.floor((event.clientX - rect.left) / rect.width * SIZE)));
    const y = Math.max(0, Math.min(63, Math.floor((event.clientY - rect.top) / rect.height * SIZE)));
    const index = y * SIZE + x;
    if (!isPixelAllowed(x, y)) return;

    if (tool === "eyedropper") {
      const picked = pixels[index];
      if (picked !== "transparent") { setColor(picked); setHexInput(toHex(picked)); }
      return;
    }
    if (tool === "fill") {
      fill(index);
      return;
    }
    if (!drawing.current || !strokePixels.current) return;

    const nextColor = tool === "eraser" ? "transparent" : color;
    const paintPoints = stampBrush({ x, y }, brushSize);
    let changed = false;
    paintPoints.forEach(point => {
      if (!isPixelAllowed(point.x, point.y)) return;
      const pointIndex = point.y * SIZE + point.x;
      if (strokePixels.current![pointIndex] !== nextColor) {
        strokePixels.current![pointIndex] = nextColor;
        changed = true;
      }
      if (mirrorPainting) {
        const mirrored = getMirroredSkinPixel(point.x, point.y, model);
        if (!mirrored || (mirrored.x === point.x && mirrored.y === point.y)) return;
        const mirroredFace = getSkinUvFaceAt(mirrored.x, mirrored.y, model);
        const mirrorAllowed = mirroredFace && (activeLayer === "All" || mirroredFace.layer === activeLayer.toLowerCase());
        const mirrorIndex = mirrored.y * SIZE + mirrored.x;
        if (mirrorAllowed && strokePixels.current![mirrorIndex] !== nextColor) {
          strokePixels.current![mirrorIndex] = nextColor;
          changed = true;
        }
      }
    });
    if (changed) {
      strokeChanged.current = true;
      setPixels([...strokePixels.current]);
    }
  };

  const finishStroke = () => {
    if (shapeDrag.current && strokePixels.current) {
      const drag = shapeDrag.current;
      rasterizeShape(drag.tool, drag.start, drag.end, shapeFilled, brushSize).forEach(point => {
        if (!isPixelAllowed(point.x, point.y)) return;
        const index = point.y * SIZE + point.x;
        strokePixels.current![index] = color;
        if (mirrorPainting) {
          const mirrored = getMirroredSkinPixel(point.x, point.y, model);
          if (mirrored) {
            const face = getSkinUvFaceAt(mirrored.x, mirrored.y, model);
            if (face && (activeLayer === "All" || face.layer === activeLayer.toLowerCase())) {
              strokePixels.current![mirrored.y * SIZE + mirrored.x] = color;
            }
          }
        }
      });
      const changed = strokePixels.current.some((pixel, index) => pixel !== strokeStartSnapshot.current?.[index]);
      if (changed) {
        setPixels([...strokePixels.current]);
        strokeChanged.current = true;
      }
      shapeDrag.current = null;
      setShapePreview(null);
    }
    if (drawing.current && strokeChanged.current && strokeStartSnapshot.current) {
      setHistory(stack => [...stack.slice(-29), strokeStartSnapshot.current!]);
      setFuture([]);
    }
    drawing.current = false;
    strokePixels.current = null;
    strokeStartSnapshot.current = null;
    strokeChanged.current = false;
  };

  const getPoint = (event: PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(63, Math.floor((event.clientX - rect.left) / rect.width * SIZE))),
      y: Math.max(0, Math.min(63, Math.floor((event.clientY - rect.top) / rect.height * SIZE))),
    };
  };

  const beginStroke = (event: PointerEvent<HTMLCanvasElement>) => {
    if (tool === "select") {
      const point = getPoint(event);
      const inside = selection && point.x >= selection.x && point.x < selection.x + selection.width &&
        point.y >= selection.y && point.y < selection.y + selection.height;
      selectionDrag.current = { start: point, origin: selection, moving: Boolean(inside), snapshot: [...pixels] };
      if (!inside) setSelection(normalizeSelection(point, point));
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    if (tool === "fill" || tool === "eyedropper") {
      paintAt(event);
      return;
    }
    if (tool === "line" || tool === "rectangle" || tool === "ellipse") {
      const point = getPoint(event);
      shapeDrag.current = { tool, start: point, end: point };
      setShapePreview({ tool, start: point, end: point });
      strokeStartSnapshot.current = [...pixels];
      drawing.current = true;
      strokePixels.current = [...pixels];
      strokeChanged.current = false;
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    strokeStartSnapshot.current = [...pixels];
    drawing.current = true;
    strokePixels.current = [...pixels];
    strokeChanged.current = false;
    event.currentTarget.setPointerCapture(event.pointerId);
    paintAt(event);
  };

  const updateSelectionDrag = (event: PointerEvent<HTMLCanvasElement>) => {
    const drag = selectionDrag.current;
    if (!drag) return;
    const point = getPoint(event);
    if (drag.moving && drag.origin) {
      const dx = point.x - drag.start.x, dy = point.y - drag.start.y;
      const x = Math.max(0, Math.min(64 - drag.origin.width, drag.origin.x + dx));
      const y = Math.max(0, Math.min(64 - drag.origin.height, drag.origin.y + dy));
      setSelection({ ...drag.origin, x, y });
    } else setSelection(normalizeSelection(drag.start, point));
  };

  const finishSelectionDrag = (event: PointerEvent<HTMLCanvasElement>) => {
    const drag = selectionDrag.current;
    if (!drag) return;
    if (drag.moving && drag.origin) {
      const point = getPoint(event);
      const dx = point.x - drag.start.x, dy = point.y - drag.start.y;
      if (dx || dy) {
        const result = moveSelection(drag.snapshot, drag.origin, dx, dy);
        commitPixels(result.pixels); setSelection(result.selection); setNotice("Selection moved");
      }
    } else setSelection(normalizeSelection(drag.start, getPoint(event)));
    selectionDrag.current = null;
  };

  const copySelected = () => { if (!selection) return; setClipboard(copySelection(pixels, selection)); setNotice("Selection copied"); };
  const flipSelected = (axis: "horizontal" | "vertical") => { if (!selection) return; commitPixels(flipSelection(pixels, selection, axis)); setNotice(axis === "horizontal" ? "Selection flipped horizontally" : "Selection flipped vertically"); };
  const pasteSelected = () => { if (!clipboard) return; const target = selection ?? { x: 0, y: 0, width: clipboard.width, height: clipboard.height }; const next = pasteSelection(pixels, clipboard, target.x, target.y); commitPixels(next); setSelection({ x: target.x, y: target.y, width: clipboard.width, height: clipboard.height }); setNotice("Selection pasted"); };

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

  const runValidation = () => {
    const result = validateSkin(pixels, model);
    setValidation(result);
    setNotice(result.valid ? "Skin validation passed" : `Validation found ${result.issues.length} warning(s)`);
    return result;
  };

  const exportPng = () => {
    runValidation();
    const out = document.createElement("canvas");
    out.width = SIZE;
    out.height = SIZE;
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
    setNotice("PNG exported");
  };

  const importTexture = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    const allowedTypes = ["image/png", "image/jpeg", "image/webp"];
    if ((file.type && !allowedTypes.includes(file.type)) || file.size > 10 * 1024 * 1024) {
      setNotice(file.size > 10 * 1024 * 1024 ? "Image is too large (10 MB maximum)" : "Choose a PNG, JPG, or WebP image");
      input.value = "";
      return;
    }

    const image = new Image();
    const objectUrl = URL.createObjectURL(file);
    image.onload = () => {
      const width = image.naturalWidth;
      const height = image.naturalHeight;
      if (!isSupportedSkinDimensions(width, height)) {
        setNotice(`Unsupported size: ${width} × ${height}. Use 64 × 64 or legacy 64 × 32.`);
        URL.revokeObjectURL(objectUrl);
        input.value = "";
        return;
      }

      const source = document.createElement("canvas");
      source.width = width;
      source.height = height;
      const context = source.getContext("2d", { willReadFrequently: true });
      if (!context) {
        setNotice("Could not prepare this texture");
        URL.revokeObjectURL(objectUrl);
        input.value = "";
        return;
      }

      context.imageSmoothingEnabled = false;
      context.clearRect(0, 0, width, height);
      context.drawImage(image, 0, 0, width, height);
      const sourceData = context.getImageData(0, 0, width, height).data;
      const rgba = width === 64 && height === 32
        ? convertLegacySkinData(sourceData)
        : sourceData;
      const imported: string[] = [];
      for (let i = 0; i < rgba.length; i += 4) {
        const [r, g, b, a] = [rgba[i], rgba[i + 1], rgba[i + 2], rgba[i + 3]];
        imported.push(a === 0 ? "transparent" : `rgba(${r}, ${g}, ${b}, ${(a / 255).toFixed(3)})`);
      }

      commitPixels(imported);
      setValidation(null);
      setNotice(width === 64 && height === 32
        ? `Imported ${file.name} · converted legacy 64 × 32 skin`
        : `Imported ${file.name} · 64 × 64 texture`);
      URL.revokeObjectURL(objectUrl);
      input.value = "";
    };
    image.onerror = () => {
      setNotice("Could not decode this image");
      URL.revokeObjectURL(objectUrl);
      input.value = "";
    };
    image.src = objectUrl;
  };

  const tools = [
    { id: "brush" as Tool, icon: Brush, label: "Brush" },
    { id: "eraser" as Tool, icon: Eraser, label: "Eraser" },
    { id: "fill" as Tool, icon: PaintBucket, label: "Fill" },
    { id: "eyedropper" as Tool, icon: Pipette, label: "Eyedropper" },
    { id: "select" as Tool, icon: Scan, label: "Select" },
    { id: "line" as Tool, icon: Minus, label: "Line" },
    { id: "rectangle" as Tool, icon: Square, label: "Rectangle" },
    { id: "ellipse" as Tool, icon: Circle, label: "Ellipse" },
  ];

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" aria-label="Pictale home"><span className="brand-mark">P</span><span>PICTALE</span></a>
        <nav className="main-nav"><button className="nav-link active">Editor</button><button className="nav-link" disabled>Gallery</button><button className="nav-link" disabled>Styles</button></nav>
        <div className="top-actions">
          <span className="save-state"><span className="status-dot" /> Local project</span>
          <button className="button secondary image-to-skin-trigger" onClick={() => setShowImageToSkin(true)}><Sparkles size={16}/> Image to Skin</button>
          <button className="button secondary dataset-trigger" onClick={() => setShowDatasetAnnotator(true)}><Scan size={16}/> Dataset Lab</button>
          <button className="button secondary" onClick={() => importRef.current?.click()}><ImagePlus size={16}/> Import image</button>
          <input ref={importRef} className="visually-hidden" type="file" accept="image/png,image/jpeg,image/webp" onChange={importTexture} aria-label="Import texture image"/>
          <button className="button secondary" onClick={saveProject}><Save size={16}/> Save</button>
          <button className="button primary" onClick={exportPng}><Download size={16}/> Export PNG</button>
        </div>
      </header>
      {showDatasetAnnotator && <DatasetAnnotationStudio onClose={() => setShowDatasetAnnotator(false)} />}
      {showImageToSkin && <ImageToSkinStudio onClose={() => setShowImageToSkin(false)} onApply={(nextPixels, nextModel, selectedParts) => { const selected = new Set(selectedParts); const merged = [...pixels]; for (const face of getSkinUvFaces(nextModel)) if (selected.has(face.part)) for (let y=face.y;y<face.y+face.height;y++) for (let x=face.x;x<face.x+face.width;x++) merged[y*64+x]=nextPixels[y*64+x]; commitPixels(merged); setModel(nextModel); setValidation(null); setShowImageToSkin(false); setNotice("Selected Image-to-Skin parts applied · " + nextModel); }} />}
      <section className="workspace">
        <aside className="tool-rail panel">
          <div className="rail-group">{tools.map(({ id, icon: Icon, label }) => <button key={id} className={tool === id ? "tool-button selected" : "tool-button"} title={label} aria-label={label} onClick={() => setTool(id)}><Icon size={19}/></button>)}</div>
          <div className="rail-divider"/>
          <div className="selection-actions" aria-label="Selection operations">
            <button className="tool-button" title="Copy selection" aria-label="Copy selection" onClick={copySelected} disabled={!selection}><Copy size={17}/></button>
            <button className="tool-button" title="Flip horizontal" aria-label="Flip horizontal" onClick={() => flipSelected("horizontal")} disabled={!selection}><FlipHorizontal size={17}/></button>
            <button className="tool-button" title="Flip vertical" aria-label="Flip vertical" onClick={() => flipSelected("vertical")} disabled={!selection}><FlipVertical size={17}/></button>
            <button className="tool-button" title="Paste selection" aria-label="Paste selection" onClick={pasteSelected} disabled={!clipboard}><ClipboardPaste size={17}/></button>
          </div>
          <button className="tool-button" title="Undo" aria-label="Undo" onClick={undo} disabled={!history.length}><Undo2 size={19}/></button>
          <button className="tool-button" title="Redo" aria-label="Redo" onClick={redo} disabled={!future.length}><Redo2 size={19}/></button>
          <div className="rail-bottom"><Grid2X2 size={17}/><span>64²</span></div>
        </aside>
        <section className="editor-panel panel">
          <div className="panel-heading"><div><span className="eyebrow">TEXTURE EDITOR</span><h1>Skin canvas</h1></div><div className="canvas-actions"><span className="dimension-pill">64 × 64</span><div className="layer-filter" aria-label="Editing layer">{(["All", "Base", "Outer"] as const).map(layer => <button key={layer} className={activeLayer === layer ? "selected" : ""} onClick={() => setActiveLayer(layer)} aria-pressed={activeLayer === layer}>{layer}</button>)}</div><select className="uv-select" aria-label="UV body part" value={activePart} onChange={event => setActivePart(event.target.value as "All" | SkinPart)}><option value="All">All parts</option>{SKIN_PARTS.map(part => <option key={part} value={part}>{part}</option>)}</select><select className="uv-select" aria-label="UV face" value={activeFace} onChange={event => setActiveFace(event.target.value as "All" | SkinFace)}><option value="All">All faces</option>{SKIN_FACES.map(face => <option key={face} value={face}>{face}</option>)}</select><button className={showUvGuide ? "uv-toggle active" : "uv-toggle"} onClick={() => setShowUvGuide(value => !value)} aria-pressed={showUvGuide}>UV Guide</button><button className={mirrorPainting ? "uv-toggle active" : "uv-toggle"} onClick={() => setMirrorPainting(value => !value)} aria-pressed={mirrorPainting} title="Mirror brush, eraser, and shape strokes across the character centerline">Mirror {mirrorPainting ? "On" : "Off"}</button><label className="brush-size-control" title="Pixel brush size">Size <input type="range" min="1" max="8" value={brushSize} onChange={event => setBrushSize(Number(event.target.value))} aria-label="Brush size"/> <strong>{brushSize}px</strong></label>{(tool === "rectangle" || tool === "ellipse") && <button className={shapeFilled ? "uv-toggle active" : "uv-toggle"} onClick={() => setShapeFilled(value => !value)} aria-pressed={shapeFilled}>{shapeFilled ? "Filled" : "Outline"}</button>}<button className="icon-button" aria-label="Zoom out" onClick={() => setZoom(z => Math.max(4, z - 1))}><ZoomOut size={17}/></button><span className="zoom-value">{zoom * 25}%</span><button className="icon-button" aria-label="Zoom in" onClick={() => setZoom(z => Math.min(16, z + 1))}><ZoomIn size={17}/></button></div></div>
          <div className="canvas-stage"><div className="canvas-wrap" style={{ width: `min(100%, ${zoom * 64}px)` }}><div className="checkerboard"><canvas ref={canvasRef} width={512} height={512} onPointerDown={beginStroke} onPointerMove={event => { if (tool === "select" && selectionDrag.current) updateSelectionDrag(event); else if (shapeDrag.current) { const end = getPoint(event); shapeDrag.current.end = end; setShapePreview({ ...shapeDrag.current }); } else if (drawing.current) paintAt(event); }} onPointerUp={event => { if (tool === "select") finishSelectionDrag(event); else { if (shapeDrag.current) { shapeDrag.current.end = getPoint(event); setShapePreview({ ...shapeDrag.current }); } finishStroke(); } }} onPointerCancel={event => { if (tool === "select") selectionDrag.current = null; else { shapeDrag.current = null; setShapePreview(null); finishStroke(); } }}/></div></div></div>
          <div className="canvas-footer"><span><MousePointer2 size={14}/> {tool[0].toUpperCase() + tool.slice(1)} tool · {brushSize}px</span><span>64 × 64 px</span><button onClick={() => { commitPixels(blankTexture()); setNotice("Canvas cleared"); }}><RotateCcw size={14}/> Clear canvas</button></div>
        </section>
        <section className="preview-panel panel">
          <div className="panel-heading"><div><span className="eyebrow">LIVE PREVIEW</span><h2>Character preview</h2></div><div className="segmented"><button className={model === "Classic" ? "chosen" : ""} onClick={() => setModel("Classic")}>Classic</button><button className={model === "Slim" ? "chosen" : ""} onClick={() => setModel("Slim")}>Slim</button></div></div>
          <div className="preview-stage"><SkinPreview pixels={pixels} model={model} environment={environment} materialProfile={materialProfile} outerLayerVisible={outerLayerVisible} outerLayerOpacity={outerLayerOpacity} layerVisibility={partLayerVisibility} lighting={lighting} onSelectPart={selectPreviewPart} /></div>
          <div className="preview-footer"><span><Layers2 size={15}/> {model} model</span><span>Live 3D · skin texture</span></div>
        </section>
        <aside className="settings-panel panel">
          <div className="settings-section"><div className="section-title"><div><span className="eyebrow">COLOR STUDIO</span><h2>Color palette</h2></div><SlidersHorizontal size={18}/></div><div className="swatches">{[...PALETTE,...customPalette].map((swatch,index) => <button key={`${swatch}-${index}`} className={color === swatch ? "swatch active" : "swatch"} style={{ background: swatch }} onClick={() => { setColor(swatch); setHexInput(swatch); setTool("brush"); }} aria-label={`Select ${swatch}`}/>)}</div><div className="color-input"><span className="color-chip" style={{ background: color }}/><input value={hexInput} onChange={event => { const value = event.target.value; setHexInput(value); if (/^#[0-9a-fA-F]{6}$/.test(value)) { setColor(value.toLowerCase()); setRampColors(current=>current.map((item,index)=>index===activePaletteRole?value.toLowerCase():item)); } }} aria-label="Selected color" maxLength={7}/><span className="hex-label">HEX</span></div><div className="palette-add-row"><input value={paletteDraft} onChange={event=>setPaletteDraft(event.target.value)} aria-label="New palette color" maxLength={7}/><button className="button secondary" onClick={addPaletteColor}>Add color</button></div><div className="ramp-heading"><strong>Hue-shift ramp</strong><button className="text-action" onClick={()=>setRampColors(generateHueShiftRamp(color,5).colors)}>Generate</button></div><div className="ramp-swatches">{rampColors.map((swatch,index)=><button key={`${swatch}-${index}`} style={{background:swatch}} title={`${swatch} · replace selected color`} onClick={()=>applyRampColor(swatch)} aria-label={`Replace selected color with ${swatch}`}/>)}</div><button className="button secondary full" onClick={addRampToPalette}>Add ramp to palette</button></div>
          <div className="settings-section"><div className="section-title"><div><span className="eyebrow">COLOR STUDIO</span><h2>Advanced palette</h2></div><Layers2 size={18}/></div><div className="palette-role-grid">{["Deep shadow","Shadow","Base","Highlight","Accent"].map((role,index)=><button key={role} className={activePaletteRole===index?"palette-role active":"palette-role"} onClick={()=>{setActivePaletteRole(index);const value=rampColors[index];setColor(value);setHexInput(value);setTool("brush");}}><span className="palette-role-swatch" style={{background:rampColors[index]}}/><span>{role}</span><small>{rampColors[index]}</small></button>)}</div><button className="button secondary full" onClick={applyPaletteRamp}>Map texture to palette</button><p className="helper-copy">Maps existing pixels to five tonal roles by luminance. Transparency is preserved and the operation is undoable.</p></div>
          <div className="settings-section"><div className="section-title"><div><span className="eyebrow">STYLE ENGINE</span><h2>Shading style</h2></div><Sparkles size={18}/></div><div className="style-list">{(["Overshading", "Hive-inspired", "Hue Shifting", "Pillow Shading", "Light Source"] as ShadingStyle[]).map(style => <button key={style} className={activeStyle === style ? "style-option active" : "style-option"} onClick={() => setActiveStyle(style)}><span>{style}</span>{activeStyle === style && <span className="check">Selected</span>}</button>)}</div><label className="strength-control">Shading strength <strong>{shadingStrength}%</strong><input type="range" min="10" max="100" step="5" value={shadingStrength} onChange={event=>setShadingStrength(Number(event.target.value))}/></label><button className="button primary full" onClick={applyShading}>Apply shading to texture</button><p className="helper-copy">Applies a pixel-preserving color transform to mapped, non-transparent pixels. Undo restores the previous texture.</p></div>
          <div className="settings-section"><div className="section-title"><div><span className="eyebrow">QUICK START</span><h2>Skin presets</h2></div><Sparkles size={18}/></div><div className="skin-preset-grid">{SKIN_PRESETS.map(preset=><button key={preset.id} className="skin-preset-card" onClick={()=>applyPreset(preset.id)}><span className="preset-swatches">{preset.colors.map((value,index)=><i key={index} style={{background:value}}/>)}</span><strong>{preset.name}</strong><small>{preset.description}</small></button>)}</div><p className="helper-copy">Presets recolor existing non-transparent pixels, preserve alpha, and add their colors to the palette.</p></div>
          <div className="settings-section"><div className="section-title"><div><span className="eyebrow">LIGHTING ENGINE</span><h2>3D lighting</h2></div><SlidersHorizontal size={18}/></div><div className="lighting-presets">{(["Studio","Soft","Dramatic","Flat"] as LightingPreset[]).map(preset=><button key={preset} className={lightingPreset===preset?"uv-toggle active":"uv-toggle"} onClick={()=>chooseLightingPreset(preset)}>{preset}</button>)}</div><label className="lighting-control"><span>Ambient light</span><strong>{lighting.ambient.toFixed(2)}</strong><input type="range" min="0" max="2.5" step="0.05" value={lighting.ambient} onChange={event=>{setLightingPreset("Custom");setLighting(current=>({...current,ambient:clampLighting(Number(event.target.value))}));}}/></label><label className="lighting-control"><span>Camera key light</span><strong>{lighting.key.toFixed(2)}</strong><input type="range" min="0" max="2.5" step="0.05" value={lighting.key} onChange={event=>{setLightingPreset("Custom");setLighting(current=>({...current,key:clampLighting(Number(event.target.value))}));}}/></label><p className="helper-copy">Controls the real ambient and camera-following lights in the 3D renderer.</p></div>
          <div className="settings-section"><div className="section-title"><div><span className="eyebrow">ADVANCED SKIN INTELLIGENCE</span><h2>Surface-aware shading</h2></div><Sparkles size={18}/></div><p className="helper-copy">Uses each UV face orientation and a directional light vector to shade texture pixels. This is a 2D UV approximation, not a true 3D normal bake.</p><button className="button primary full" onClick={runSurfaceShading}>Apply surface-aware shading</button></div>
          <div className="settings-section"><div className="section-title"><div><span className="eyebrow">COLOR INTELLIGENCE</span><h2>Color harmony</h2></div></div><select className="uv-select" style={{maxWidth:"100%"}} value={harmonyKind} onChange={event=>setHarmonyKind(event.target.value as "analogous"|"complementary"|"triadic")}><option value="analogous">Analogous</option><option value="complementary">Complementary</option><option value="triadic">Triadic</option></select><button className="button secondary full" onClick={refreshHarmony}>Generate harmony</button><div className="ramp-swatches">{harmonyColors.map((value,index)=><button key={index} style={{background:value}} title={value} onClick={()=>{setColor(value);setHexInput(value);}} aria-label={"Select harmony color "+value}/>)}</div><button className="button secondary full" onClick={useSuggestedPalette}>Suggest from current skin</button><p className="helper-copy">Suggestions are derived from dominant texture colors and deterministic color-harmony rules.</p></div>
          <div className="settings-section"><div className="section-title"><div><span className="eyebrow">TEXTURE REFINEMENT</span><h2>Cleanup & consistency</h2></div></div><button className="button secondary full" onClick={runCleanup}>Remove isolated pixel noise</button><button className="button secondary full" onClick={runConsistency}>Map to active palette</button><p className="helper-copy">Cleanup removes isolated single pixels only. Palette consistency maps visible colors to the nearest active ramp/custom swatch. Both operations are undoable.</p></div>
          <div className="settings-section"><div className="section-title"><div><span className="eyebrow">PRESET WORKSHOP</span><h2>Custom skin presets</h2></div></div><div className="palette-add-row"><input value={presetName} onChange={event=>setPresetName(event.target.value)} aria-label="Custom preset name" maxLength={28}/><button className="button secondary" onClick={saveCustomPreset}>Save</button></div>{customPresets.map(preset=><div className="custom-preset-row" key={preset.id}><button className="custom-preset-apply" onClick={()=>applyCustomPreset(preset)}><strong>{preset.name}</strong><span>{preset.shading} · {Math.round(preset.strength*100)}%</span><i>{preset.colors.map((value,index)=><b key={index} style={{background:value}}/>)}</i></button><button className="text-action" onClick={()=>setCustomPresets(items=>items.filter(item=>item.id!==preset.id))}>Delete</button></div>)}<p className="helper-copy">Stores up to 12 editable local palette and shading presets on this device.</p></div>
          <div className="settings-section"><div className="section-title"><div><span className="eyebrow">LIGHTING WORKSPACE</span><h2>Custom lighting profiles</h2></div></div><div className="palette-add-row"><input value={profileName} onChange={event=>setProfileName(event.target.value)} aria-label="Lighting profile name" maxLength={28}/><button className="button secondary" onClick={saveLightingProfile}>Save</button></div>{[...DEFAULT_LIGHTING_PROFILES,...lightingProfiles].map((profile,index)=><button key={profile.name+"-"+index} className="uv-toggle" onClick={()=>applyLightingProfile(profile)}>{profile.name} · {profile.ambient.toFixed(2)} / {profile.key.toFixed(2)}</button>)}</div>
          <div className="settings-section"><div className="section-title"><div><span className="eyebrow">SKIN QUALITY ANALYZER</span><h2>Texture diagnostics</h2></div></div><button className="button secondary full" onClick={runQualityAnalysis}>Analyze current skin</button>{qualityReport&&<div className="quality-report"><strong>Quality score: {qualityReport.score}/100</strong><span>{qualityReport.occupiedPixels} occupied · {qualityReport.uniqueColors} colors · {Math.round(qualityReport.coverage*100)}% UV coverage</span><span>{qualityReport.mappedPixels} mapped · {qualityReport.outsidePixels} outside UV · {qualityReport.isolatedPixels} isolated</span>{qualityReport.warnings.length?qualityReport.warnings.map((warning,index)=><small key={index}>{warning}</small>):<small>No heuristic warnings detected.</small>}</div>}<p className="helper-copy">Heuristic diagnostics are guidance, not an artistic quality judgement or a guarantee of Minecraft compatibility.</p></div>
          <div className="settings-section"><div className="section-title"><div><span className="eyebrow">3D MATERIAL STUDIO</span><h2>Material preview</h2></div></div><div className="lighting-presets">{(["Standard","Ghost","Cutout"] as const).map(value=><button key={value} className={materialProfile===value?"uv-toggle active":"uv-toggle"} onClick={()=>setMaterialProfile(value)}>{value}</button>)}</div><p className="helper-copy">Standard keeps full opacity. Ghost previews translucent layers. Cutout uses alpha testing to inspect transparent edges. Preview-only; export pixels are unchanged.</p></div>
          <div className="settings-section"><div className="section-title"><div><span className="eyebrow">PREVIEW ENVIRONMENT</span><h2>Preview background</h2></div></div><div className="lighting-presets">{(["Studio","Dark","Warm"] as const).map(value=><button key={value} className={environment===value?"uv-toggle active":"uv-toggle"} onClick={()=>setEnvironment(value)}>{value}</button>)}</div><p className="helper-copy">Select a neutral viewing environment for the 3D character preview.</p></div>
          <div className="settings-section"><div className="section-title"><div><span className="eyebrow">PROJECT</span><h2>Skin settings</h2></div></div><div className="setting-row"><span>Resolution</span><strong>64 × 64</strong></div><div className="setting-row"><span>Model</span><strong>{model}</strong></div><div className="outer-layer-controls"><div className="outer-layer-heading"><span>Outer layer visibility</span><button className={outerLayerVisible ? "uv-toggle active" : "uv-toggle"} onClick={() => setOuterLayerVisible(value => !value)} aria-pressed={outerLayerVisible}>{outerLayerVisible ? "Visible" : "Hidden"}</button></div><label className="outer-opacity-control"><span>Outer opacity</span><strong>{outerLayerOpacity}%</strong><input type="range" min="0" max="100" step="5" value={outerLayerOpacity} onChange={event => setOuterLayerOpacity(Number(event.target.value))} aria-label="Outer layer opacity" /></label><p className="helper-copy">Visibility and opacity affect the canvas and 3D preview only. Exported skin pixels remain unchanged.</p></div><div className="part-layer-matrix"><div className="part-layer-header"><span>Body part</span><span>Base</span><span>Outer</span></div>{SKIN_PARTS.map(part=><div className="part-layer-row" key={part}><button className={activePart===part?"part-select active":"part-select"} onClick={()=>setActivePart(part)}>{part}</button><label><input type="checkbox" checked={partLayerVisibility[part].base} onChange={event=>setPartLayer(part,"base",event.target.checked)} aria-label={part+" base visibility"}/></label><label><input type="checkbox" checked={partLayerVisibility[part].outer} onChange={event=>setPartLayer(part,"outer",event.target.checked)} aria-label={part+" outer visibility"}/></label></div>)}</div><p className="helper-copy">Toggle Base and Outer independently for every body part. Click a body part in the 3D preview to select its UV area.</p></div>
          <div className="settings-section validation-section">
            <div className="section-title"><div><span className="eyebrow">SKIN CORE</span><h2>Texture validation</h2></div><span className={validation?.valid ? "validation-status pass" : "validation-status"}>{validation ? (validation.valid ? "Passed" : `${validation.issues.length} warning(s)`) : "Not checked"}</span></div>
            <button className="button secondary full validate-button" onClick={runValidation}>Run skin validation</button>
            {validation && <div className="validation-results" aria-live="polite">
              {validation.issues.length === 0 ? <p className="validation-clean">No issues found in the current UV map.</p> : validation.issues.map(issue => <div className="validation-issue" key={issue.code}><strong>{issue.title}</strong><p>{issue.message}</p></div>)}
              <span className="validation-meta">Checked {validation.checkedPixels.toLocaleString()} texture pixels · {model} UV</span>
            </div>}
          </div>
          <div className="settings-bottom"><button className="button secondary full" onClick={exportPng}><Download size={16}/> Export texture</button><span><ImagePlus size={14}/> Import supports PNG, JPG, and WebP</span></div>
        </aside>
      </section>
      <footer className="statusbar"><span><span className="status-dot"/> PICTALE WORKSPACE</span><span>Texture 64 × 64</span><span>{notice}</span><span className="status-right">Foundation build · v0.1.0</span></footer>
    </main>
  );
}

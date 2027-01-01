import { getSkinUvFaces, type SkinFace, type SkinPart } from "./skinUv";
import { applyShadingStyle, type ShadingStyle } from "./shadingEngine";
import { adjustColor, extractAdaptivePalette, refineBinaryMask, sampleEdgeAwareColor, type MaskRefinement } from "./imageToSkinPipeline";

export type ImageToSkinOptions = {
  model: "Classic" | "Slim";
  shading: ShadingStyle;
  outerLayer: boolean;
  detail: "Low" | "Medium" | "High";
  sourceBounds?: { left: number; top: number; right: number; bottom: number };
  foregroundMask?: Uint8Array;
  hairMask?: Uint8Array;
  clothingMask?: Uint8Array;
  accessoryMask?: Uint8Array;
  paletteSize?: number;
  contrast?: number;
  saturation?: number;
  maskRefinement?: MaskRefinement;
  edgeAwareSampling?: boolean;
};

type Region = { x: number; y: number; width: number; height: number };
const REGIONS: Record<SkinPart, Region> = {
  Head: { x: 0.25, y: 0.035, width: 0.5, height: 0.29 },
  Body: { x: 0.29, y: 0.31, width: 0.42, height: 0.31 },
  "Right arm": { x: 0.055, y: 0.31, width: 0.22, height: 0.31 },
  "Left arm": { x: 0.725, y: 0.31, width: 0.22, height: 0.31 },
  "Right leg": { x: 0.29, y: 0.635, width: 0.20, height: 0.34 },
  "Left leg": { x: 0.51, y: 0.635, width: 0.20, height: 0.34 },
};
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const toHex = (r: number, g: number, b: number) => "#" + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, "0")).join("");

function colorDistance(r: number, g: number, b: number, hex: string): number {
  const pr = parseInt(hex.slice(1, 3), 16), pg = parseInt(hex.slice(3, 5), 16), pb = parseInt(hex.slice(5, 7), 16);
  return (r - pr) ** 2 + (g - pg) ** 2 + (b - pb) ** 2;
}
function samplePoint(source: ImageData, region: Region, u: number, v: number, face: SkinFace, bounds?: ImageToSkinOptions["sourceBounds"]) {
  let sx = u, sy = v;
  if (face === "Back") sx = 1 - u;
  if (face === "Left") sx = 0.12 + u * 0.24;
  if (face === "Right") sx = 0.76 + u * 0.24;
  if (face === "Top") sy = 0;
  if (face === "Bottom") sy = 0.88 + v * 0.12;
  const left = bounds?.left ?? 0, top = bounds?.top ?? 0, right = bounds?.right ?? 1, bottom = bounds?.bottom ?? 1;
  const x = clamp(Math.floor((left + (region.x + sx * region.width) * (right - left)) * source.width), 0, source.width - 1);
  const y = clamp(Math.floor((top + (region.y + sy * region.height) * (bottom - top)) * source.height), 0, source.height - 1);
  return { x, y, index: (y * source.width + x) * 4 };
}
function sampleMask(mask: Uint8Array | undefined, point: { x: number; y: number }, width: number) {
  return !mask || mask[point.y * width + point.x] === 1;
}

/** Extrudes mapped face edges into unused UV gutter pixels to reduce filtered edge bleed. */
export function correctUvSeams(pixels: string[], model: "Classic" | "Slim"): string[] {
  if (pixels.length !== 4096) throw new Error("Expected a 64×64 skin texture");
  const faces = getSkinUvFaces(model);
  const occupied = new Uint8Array(4096);
  for (const face of faces) for (let y = face.y; y < face.y + face.height; y++) for (let x = face.x; x < face.x + face.width; x++) occupied[y * 64 + x] = 1;
  const output = [...pixels];
  for (const face of faces) {
    for (let y = face.y; y < face.y + face.height; y++) for (let x = face.x; x < face.x + face.width; x++) {
      if (x !== face.x && x !== face.x + face.width - 1 && y !== face.y && y !== face.y + face.height - 1) continue;
      const color = pixels[y * 64 + x];
      if (color === "transparent") continue;
      for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
        if (nx < 0 || ny < 0 || nx >= 64 || ny >= 64) continue;
        const index = ny * 64 + nx;
        if (!occupied[index] && output[index] === "transparent") output[index] = color;
      }
    }
  }
  return output;
}

/** Converts a front-facing character reference into a procedural 64×64 Minecraft UV texture. */
export function generateSkinFromImage(source: ImageData, options: ImageToSkinOptions): string[] {
  if (!source.width || !source.height || source.data.length !== source.width * source.height * 4) throw new Error("Invalid source image data");
  const palette = extractAdaptivePalette(source, options.paletteSize ?? (options.detail === "Low" ? 8 : options.detail === "Medium" ? 16 : 32));
  const foregroundMask=options.foregroundMask&&options.maskRefinement?refineBinaryMask(options.foregroundMask,source.width,source.height,options.maskRefinement):options.foregroundMask;
  const hairMask=options.hairMask&&options.maskRefinement?refineBinaryMask(options.hairMask,source.width,source.height,options.maskRefinement):options.hairMask;
  const clothingMask=options.clothingMask&&options.maskRefinement?refineBinaryMask(options.clothingMask,source.width,source.height,options.maskRefinement):options.clothingMask;
  const accessoryMask=options.accessoryMask&&options.maskRefinement?refineBinaryMask(options.accessoryMask,source.width,source.height,options.maskRefinement):options.accessoryMask;
  if (!palette.length) throw new Error("The image does not contain usable visible pixels");
  if (options.foregroundMask && options.foregroundMask.length !== source.width * source.height) throw new Error("Invalid foreground segmentation mask");
  const pixels = Array.from({ length: 4096 }, () => "transparent");
  for (const face of getSkinUvFaces(options.model)) {
    if (face.layer === "outer" && !options.outerLayer) continue;
    const region = REGIONS[face.part];
    for (let py = 0; py < face.height; py++) for (let px = 0; px < face.width; px++) {
      const u = (px + 0.5) / face.width, v = (py + 0.5) / face.height;
      const point = samplePoint(source, region, u, v, face.face, options.sourceBounds);
      const { x, y, index } = point;
      if (source.data[index + 3] < 48 || !sampleMask(foregroundMask, point, source.width)) continue;
      const [sampleR,sampleG,sampleB]=sampleEdgeAwareColor(source,x,y,options.edgeAwareSampling!==false);\n      const [r,g,b] = adjustColor(sampleR,sampleG,sampleB,options.contrast??100,options.saturation??100);
      let chosen = palette[0], best = Number.POSITIVE_INFINITY;
      for (const candidate of palette) {
        const score = colorDistance(r, g, b, candidate);
        if (score < best) { best = score; chosen = candidate; }
      }
      const edge = px === 0 || py === 0 || px === face.width - 1 || py === face.height - 1;
      if (face.layer === "outer") {
        const mask = face.part === "Head" ? options.hairMask :
          face.part === "Body" || face.part.toLowerCase().includes("arm") ? options.clothingMask : options.accessoryMask;
        if (!sampleMask(mask, point, source.width) || !edge || (px + py) % 3 !== 0) continue;
      }
      pixels[(face.y + py) * 64 + face.x + px] = chosen;
    }
  }
  const corrected = correctUvSeams(pixels, options.model);
  return applyShadingStyle(corrected, options.shading, options.detail === "Low" ? 0.42 : options.detail === "Medium" ? 0.62 : 0.78);
}

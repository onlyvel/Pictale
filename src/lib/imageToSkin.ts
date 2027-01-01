import { getSkinUvFaces, type SkinFace, type SkinPart } from "./skinUv";
import { applyShadingStyle, type ShadingStyle } from "./shadingEngine";

export type ImageToSkinOptions = {
  model: "Classic" | "Slim";
  shading: ShadingStyle;
  outerLayer: boolean;
  detail: "Low" | "Medium" | "High";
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

function extractPalette(data: ImageData, limit: number): string[] {
  const bins = new Map<string, { count: number; r: number; g: number; b: number }>();
  for (let i = 0; i < data.data.length; i += 16) {
    const a = data.data[i + 3];
    if (a < 96) continue;
    const r = data.data[i] >> 3, g = data.data[i + 1] >> 3, b = data.data[i + 2] >> 3;
    const key = [r, g, b].join(",");
    const current = bins.get(key) ?? { count: 0, r: 0, g: 0, b: 0 };
    current.count++;
    current.r += data.data[i];
    current.g += data.data[i + 1];
    current.b += data.data[i + 2];
    bins.set(key, current);
  }
  return [...bins.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, limit)
    .map(item => toHex(item.r / item.count, item.g / item.count, item.b / item.count));
}

function nearestColor(r: number, g: number, b: number, palette: string): string {
  const pr = parseInt(palette.slice(1, 3), 16), pg = parseInt(palette.slice(3, 5), 16), pb = parseInt(palette.slice(5, 7), 16);
  const distance = (r - pr) ** 2 + (g - pg) ** 2 + (b - pb) ** 2;
  return String(distance);
}

function sampleMask(mask:Uint8Array|undefined,source:ImageData,region:Region,u:number,v:number,face:SkinFace,bounds?:ImageToSkinOptions["sourceBounds"]):boolean {
  if(!mask)return true;
  let sx=u,sy=v;
  if(face==="Back")sx=1-u;
  if(face==="Left")sx=.12+u*.24;
  if(face==="Right")sx=.76+u*.24;
  if(face==="Top")sy=0;
  if(face==="Bottom")sy=.88+v*.12;
  const left=bounds?.left??0,top=bounds?.top??0,right=bounds?.right??1,bottom=bounds?.bottom??1;
  const x=clamp(Math.floor((left+(region.x+sx*region.width)*(right-left))*source.width),0,source.width-1);
  const y=clamp(Math.floor((top+(region.y+sy*region.height)*(bottom-top))*source.height),0,source.height-1);
  return mask[y*source.width+x]===1;
}

function sampleRegion(source: ImageData, region: Region, u: number, v: number, face: SkinFace, bounds?: ImageToSkinOptions["sourceBounds"], foregroundMask?: Uint8Array): [number, number, number, number] {
  let sx = u, sy = v;
  if (face === "Back") sx = 1 - u;
  if (face === "Left") sx = 0.12 + u * 0.24;
  if (face === "Right") sx = 0.76 + u * 0.24;
  if (face === "Top") sy = 0;
  if (face === "Bottom") sy = 0.88 + v * 0.12;
  const x = clamp(Math.floor((region.x + sx * region.width) * source.width), 0, source.width - 1);
  const y = clamp(Math.floor((region.y + sy * region.height) * source.height), 0, source.height - 1);
  const index = (y * source.width + x) * 4;
  return [source.data[index], source.data[index + 1], source.data[index + 2], source.data[index + 3]];
}


/** Extrudes each mapped face edge into unused UV gutter pixels to reduce filtered edge bleed. */
export function correctUvSeams(pixels:string[],model:"Classic"|"Slim"):string[] {
  if(pixels.length!==4096)throw new Error("Expected a 64×64 skin texture");
  const faces=getSkinUvFaces(model);
  const occupied=new Uint8Array(4096);
  for(const face of faces)for(let y=face.y;y<face.y+face.height;y++)for(let x=face.x;x<face.x+face.width;x++)occupied[y*64+x]=1;
  const output=[...pixels];
  for(const face of faces){
    for(let y=face.y;y<face.y+face.height;y++)for(let x=face.x;x<face.x+face.width;x++){
      if(x!==face.x&&x!==face.x+face.width-1&&y!==face.y&&y!==face.y+face.height-1)continue;
      const color=pixels[y*64+x];
      if(color==="transparent")continue;
      for(const [nx,ny] of [[x-1,y],[x+1,y],[x,y-1],[x,y+1]]){
        if(nx<0||ny<0||nx>=64||ny>=64)continue;
        const index=ny*64+nx;
        if(!occupied[index]&&output[index]==="transparent")output[index]=color;
      }
    }
  }
  return output;
}

/** Converts a front-facing character illustration into a procedural 64×64 Minecraft UV texture. */
export function generateSkinFromImage(source: ImageData, options: ImageToSkinOptions): string[] {
  if (!source.width || !source.height || source.data.length !== source.width * source.height * 4) {
    throw new Error("Invalid source image data");
  }
  const palette = extractPalette(source, options.detail === "Low" ? 8 : options.detail === "Medium" ? 16 : 32);
  if (!palette.length) throw new Error("The image does not contain usable visible pixels");
  const pixels = Array.from({ length: 4096 }, () => "transparent");
  const faces = getSkinUvFaces(options.model);

  for (const face of faces) {
    if (face.layer === "outer" && !options.outerLayer) continue;
    const region = REGIONS[face.part];
    for (let py = 0; py < face.height; py++) {
      for (let px = 0; px < face.width; px++) {
        const u = (px + 0.5) / face.width;
        const v = (py + 0.5) / face.height;
        const [r, g, b, a] = sampleRegion(source, region, u, v, face.face, options.sourceBounds, options.foregroundMask);
        if (a < 48) continue;
        let chosen = palette[0];
        let best = Number.POSITIVE_INFINITY;
        for (const candidate of palette) {
          const score = Number(nearestColor(r, g, b, candidate));
          if (score < best) { best = score; chosen = candidate; }
        }
        const edge = px === 0 || py === 0 || px === face.width - 1 || py === face.height - 1;
        if (face.layer === "outer") {
          // Keep the overlay sparse so it behaves like optional accessory/detail pixels.
          if (!edge || ((px + py) % 3 !== 0)) continue;
          pixels[(face.y + py) * 64 + face.x + px] = chosen;
        } else {
          pixels[(face.y + py) * 64 + face.x + px] = chosen;
        }
      }
    }
  }

  const corrected = correctUvSeams(pixels, options.model);\n  return applyShadingStyle(corrected, options.shading, options.detail === "Low" ? 0.42 : options.detail === "Medium" ? 0.62 : 0.78);
}

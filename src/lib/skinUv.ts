export type SkinLayer = "base" | "outer";

export type SkinUvRegion = {
  id: string;
  label: string;
  part: "Head" | "Body" | "Right arm" | "Left arm" | "Right leg" | "Left leg";
  layer: SkinLayer;
  x: number;
  y: number;
  width: number;
  height: number;
};

// 64×64 Java skin atlas. Coordinates are zero-based from the top-left.
export const SKIN_UV_REGIONS: SkinUvRegion[] = [
  { id: "head-base", label: "HEAD", part: "Head", layer: "base", x: 0, y: 0, width: 32, height: 16 },
  { id: "body-base", label: "BODY", part: "Body", layer: "base", x: 16, y: 16, width: 24, height: 16 },
  { id: "right-arm-base", label: "R ARM", part: "Right arm", layer: "base", x: 40, y: 16, width: 16, height: 16 },
  { id: "right-leg-base", label: "R LEG", part: "Right leg", layer: "base", x: 0, y: 16, width: 16, height: 16 },
  { id: "left-arm-base", label: "L ARM", part: "Left arm", layer: "base", x: 32, y: 48, width: 16, height: 16 },
  { id: "left-leg-base", label: "L LEG", part: "Left leg", layer: "base", x: 16, y: 48, width: 16, height: 16 },
  { id: "head-outer", label: "HAT", part: "Head", layer: "outer", x: 32, y: 0, width: 32, height: 16 },
  { id: "body-outer", label: "JACKET", part: "Body", layer: "outer", x: 16, y: 32, width: 24, height: 16 },
  { id: "right-arm-outer", label: "R SLEEVE", part: "Right arm", layer: "outer", x: 40, y: 32, width: 16, height: 16 },
  { id: "right-leg-outer", label: "R PANTS", part: "Right leg", layer: "outer", x: 0, y: 32, width: 16, height: 16 },
  { id: "left-arm-outer", label: "L SLEEVE", part: "Left arm", layer: "outer", x: 48, y: 48, width: 16, height: 16 },
  { id: "left-leg-outer", label: "L PANTS", part: "Left leg", layer: "outer", x: 0, y: 48, width: 16, height: 16 },
];

export const SKIN_TEXTURE_SIZE = 64;

export function getSkinUvRegionAt(x: number, y: number): SkinUvRegion | undefined {
  return SKIN_UV_REGIONS.find(region =>
    x >= region.x && x < region.x + region.width &&
    y >= region.y && y < region.y + region.height
  );
}

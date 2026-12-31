import { getSkinUvFaces, type SkinFace, type SkinPart } from "./skinUv";

const MIRRORED_FACE: Record<SkinFace, SkinFace> = {
  Top: "Top",
  Bottom: "Bottom",
  Right: "Left",
  Front: "Front",
  Left: "Right",
  Back: "Back",
};

const MIRRORED_PART: Record<"Right arm" | "Right leg", "Left arm" | "Left leg"> = {
  "Right arm": "Left arm",
  "Right leg": "Left leg",
};

/**
 * Expand a legacy 64×32 skin into the modern 64×64 atlas.
 * The original upper half is preserved byte-for-byte. Right limbs are copied
 * face-by-face into the independent left-limb UVs with horizontal mirroring
 * and the inner/outer side faces swapped.
 */
export function convertLegacySkinData(source: Uint8ClampedArray): Uint8ClampedArray {
  if (source.length !== 64 * 32 * 4) {
    throw new Error("Legacy skin data must contain exactly 64 × 32 RGBA pixels.");
  }

  const output = new Uint8ClampedArray(64 * 64 * 4);
  output.set(source, 0);

  const faces = getSkinUvFaces("Classic");
  for (const part of ["Right arm", "Right leg"] as const) {
    const targetPart: SkinPart = MIRRORED_PART[part];
    for (const face of faces) {
      if (face.layer !== "base" || face.part !== part) continue;
      const targetFace = MIRRORED_FACE[face.face];
      const target = faces.find(candidate =>
        candidate.layer === "base" &&
        candidate.part === targetPart &&
        candidate.face === targetFace
      );
      if (!target || target.width !== face.width || target.height !== face.height) continue;

      for (let y = 0; y < face.height; y++) {
        for (let x = 0; x < face.width; x++) {
          const sourceX = face.x + face.width - 1 - x;
          const sourceY = face.y + y;
          const targetX = target.x + x;
          const targetY = target.y + y;
          const sourceOffset = (sourceY * 64 + sourceX) * 4;
          const targetOffset = (targetY * 64 + targetX) * 4;
          output[targetOffset] = source[sourceOffset];
          output[targetOffset + 1] = source[sourceOffset + 1];
          output[targetOffset + 2] = source[sourceOffset + 2];
          output[targetOffset + 3] = source[sourceOffset + 3];
        }
      }
    }
  }

  return output;
}

export function isSupportedSkinDimensions(width: number, height: number): boolean {
  return (width === 64 && height === 64) || (width === 64 && height === 32);
}

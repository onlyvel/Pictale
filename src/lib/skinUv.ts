export type SkinLayer = "base" | "outer";
export type SkinPart = "Head" | "Body" | "Right arm" | "Left arm" | "Right leg" | "Left leg";
export type SkinFace = "Top" | "Bottom" | "Right" | "Front" | "Left" | "Back";

export type SkinUvFace = {
  id: string;
  part: SkinPart;
  layer: SkinLayer;
  face: SkinFace;
  x: number;
  y: number;
  width: number;
  height: number;
};

type BoxUv = {
  part: SkinPart;
  layer: SkinLayer;
  x: number;
  y: number;
  width: number;
  height: number;
  depth: number;
};

const createBoxFaces = ({ part, layer, x, y, width, height, depth }: BoxUv): SkinUvFace[] => {
  const add = (face: SkinFace, faceX: number, faceY: number, faceWidth: number, faceHeight: number): SkinUvFace => ({
    id: `${layer}-${part.toLowerCase().replaceAll(" ", "-")}-${face.toLowerCase()}`,
    part, layer, face, x: faceX, y: faceY, width: faceWidth, height: faceHeight,
  });

  // Standard Minecraft box net: top/bottom above a four-face side strip.
  return [
    add("Top", x + depth, y, width, depth),
    add("Bottom", x + depth + width, y, width, depth),
    add("Right", x, y + depth, depth, height),
    add("Front", x + depth, y + depth, width, height),
    add("Left", x + depth + width, y + depth, depth, height),
    add("Back", x + depth + width + depth, y + depth, width, height),
  ];
};

const boxes: BoxUv[] = [
  { part: "Head", layer: "base", x: 0, y: 0, width: 8, height: 8, depth: 8 },
  { part: "Body", layer: "base", x: 16, y: 16, width: 8, height: 12, depth: 4 },
  { part: "Right arm", layer: "base", x: 40, y: 16, width: 4, height: 12, depth: 4 },
  { part: "Left arm", layer: "base", x: 32, y: 48, width: 4, height: 12, depth: 4 },
  { part: "Right leg", layer: "base", x: 0, y: 16, width: 4, height: 12, depth: 4 },
  { part: "Left leg", layer: "base", x: 16, y: 48, width: 4, height: 12, depth: 4 },
  { part: "Head", layer: "outer", x: 32, y: 0, width: 8, height: 8, depth: 8 },
  { part: "Body", layer: "outer", x: 16, y: 32, width: 8, height: 12, depth: 4 },
  { part: "Right arm", layer: "outer", x: 40, y: 32, width: 4, height: 12, depth: 4 },
  { part: "Left arm", layer: "outer", x: 48, y: 48, width: 4, height: 12, depth: 4 },
  { part: "Right leg", layer: "outer", x: 0, y: 32, width: 4, height: 12, depth: 4 },
  { part: "Left leg", layer: "outer", x: 0, y: 48, width: 4, height: 12, depth: 4 },
];

export const SKIN_PARTS: SkinPart[] = ["Head", "Body", "Right arm", "Left arm", "Right leg", "Left leg"];
export const SKIN_FACES: SkinFace[] = ["Top", "Bottom", "Right", "Front", "Left", "Back"];

/**
 * Face-level UV rectangles for the modern 64×64 Java skin atlas.
 * Slim arms use 3-pixel front/top/bottom/back faces; side faces remain 4 pixels.
 */
const faceCache: Partial<Record<"Classic" | "Slim", SkinUvFace[]>> = {};

export const getSkinUvFaces = (model: "Classic" | "Slim" = "Classic"): SkinUvFace[] => {
  if (!faceCache[model]) {
    faceCache[model] = boxes.flatMap(box => {
      const isArm = box.part === "Right arm" || box.part === "Left arm";
      return createBoxFaces(box).map(face => {
        if (isArm && model === "Slim" && ["Top", "Bottom", "Front", "Back"].includes(face.face)) {
          return { ...face, width: 3 };
        }
        return face;
      });
    });
  }
  return faceCache[model]!;
};

export const SKIN_UV_FACES = getSkinUvFaces("Classic");

export function getSkinUvFaceAt(
  x: number,
  y: number,
  model: "Classic" | "Slim" = "Classic",
): SkinUvFace | undefined {
  return getSkinUvFaces(model).find(face =>
    x >= face.x && x < face.x + face.width &&
    y >= face.y && y < face.y + face.height
  );
}

export function getSkinUvRegionAt(
  x: number,
  y: number,
  model: "Classic" | "Slim" = "Classic",
): SkinUvFace | undefined {
  return getSkinUvFaceAt(x, y, model);
}

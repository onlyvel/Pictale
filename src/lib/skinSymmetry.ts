import { getSkinUvFaces, getSkinUvFaceAt, type SkinFace, type SkinPart } from "./skinUv";

export type SkinSymmetryPoint = { x: number; y: number };

const mirrorPart: Record<SkinPart, SkinPart> = {
  "Head": "Head",
  "Body": "Body",
  "Right arm": "Left arm",
  "Left arm": "Right arm",
  "Right leg": "Left leg",
  "Left leg": "Right leg",
};

const mirrorFace: Record<SkinFace, SkinFace> = {
  Top: "Top",
  Bottom: "Bottom",
  Right: "Left",
  Front: "Front",
  Left: "Right",
  Back: "Back",
};

/**
 * Returns the bilateral counterpart of a texture pixel using its UV face.
 * The face-local horizontal axis is reversed to preserve left/right anatomy.
 * Pixels outside mapped UV faces intentionally have no symmetry counterpart.
 */
export function getMirroredSkinPixel(
  x: number,
  y: number,
  model: "Classic" | "Slim" = "Classic",
): SkinSymmetryPoint | undefined {
  const source = getSkinUvFaceAt(x, y, model);
  if (!source) return undefined;

  const target = getSkinUvFaces(model).find(face =>
    face.part === mirrorPart[source.part] &&
    face.layer === source.layer &&
    face.face === mirrorFace[source.face]
  );
  if (!target || target.width !== source.width || target.height !== source.height) return undefined;

  const localX = x - source.x;
  const localY = y - source.y;
  return {
    x: target.x + source.width - 1 - localX,
    y: target.y + localY,
  };
}

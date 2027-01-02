import { getSkinUvFaces } from "./skinUv";

export type SkinValidationIssue = {
  code: "empty" | "base-transparency" | "unused-pixels" | "slim-arm-columns";
  severity: "warning";
  title: string;
  message: string;
  count?: number;
};

export type SkinValidationResult = {
  valid: boolean;
  checkedPixels: number;
  issues: SkinValidationIssue[];
};

const isVisible = (pixel: string) => pixel !== "transparent" && !pixel.endsWith(", 0.000)");
const isOpaque = (pixel: string) => isVisible(pixel) && (!pixel.startsWith("rgba(") || pixel.endsWith(", 1.000)"));

export function validateSkin(
  pixels: readonly string[],
  model: "Classic" | "Slim",
): SkinValidationResult {
  const issues: SkinValidationIssue[] = [];
  if (pixels.length !== 64 * 64) {
    return {
      valid: false,
      checkedPixels: pixels.length,
      issues: [{ code: "empty", severity: "warning", title: "Invalid texture data", message: "A Minecraft skin texture must contain exactly 4,096 pixels." }],
    };
  }

  const visiblePixels = pixels.reduce((count, pixel) => count + Number(isVisible(pixel)), 0);
  if (visiblePixels === 0) {
    issues.push({
      code: "empty",
      severity: "warning",
      title: "Canvas is empty",
      message: "Paint the base skin before exporting a finished character texture.",
    });
  }

  const mapped = new Uint8Array(64 * 64);
  let transparentBasePixels = 0;
  for (const face of getSkinUvFaces(model)) {
    for (let y = face.y; y < face.y + face.height; y++) {
      for (let x = face.x; x < face.x + face.width; x++) {
        const index = y * 64 + x;
        mapped[index] = 1;
        if (face.layer === "base" && !isOpaque(pixels[index])) transparentBasePixels++;
      }
    }
  }

  if (visiblePixels > 0 && transparentBasePixels > 0) {
    issues.push({
      code: "base-transparency",
      severity: "warning",
      title: "Transparent base pixels",
      message: `${transparentBasePixels} mapped base-layer pixels are transparent. Base-layer regions are normally expected to be opaque; check for accidental erasing.`,
      count: transparentBasePixels,
    });
  }

  let unusedPixels = 0;
  for (let index = 0; index < pixels.length; index++) {
    if (!mapped[index] && isVisible(pixels[index])) unusedPixels++;
  }
  if (unusedPixels > 0) {
    issues.push({
      code: "unused-pixels",
      severity: "warning",
      title: "Pixels outside mapped UV faces",
      message: `${unusedPixels} visible pixels are outside the active ${model} UV face map and may not appear on the character.`,
      count: unusedPixels,
    });
  }

  return { valid: issues.length === 0, checkedPixels: pixels.length, issues };
}

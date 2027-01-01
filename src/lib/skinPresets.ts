import { applyShadingStyle, type ShadingStyle } from "./shadingEngine";

export type SkinPreset = {
  id: string;
  name: string;
  description: string;
  colors: [string, string, string, string, string];
  shading: ShadingStyle;
  strength: number;
};

export const SKIN_PRESETS: SkinPreset[] = [
  { id: "forest", name: "Forest", description: "Earthy greens and warm highlights", colors: ["#182b25", "#365443", "#718b62", "#b6bd83", "#e6d6a5"], shading: "Hue Shifting", strength: 0.68 },
  { id: "ocean", name: "Ocean", description: "Cool blue depth with aqua accents", colors: ["#17283f", "#28516b", "#438b9a", "#8ac4bd", "#d9e9d7"], shading: "Light Source", strength: 0.62 },
  { id: "sunset", name: "Sunset", description: "Warm coral, amber, and violet", colors: ["#392544", "#78445b", "#c56b62", "#edaa70", "#f5d7a0"], shading: "Overshading", strength: 0.76 },
  { id: "royal", name: "Royal", description: "Regal violet with gold highlights", colors: ["#251d42", "#4c3677", "#8064b4", "#c1a4d9", "#f0d89b"], shading: "Pillow Shading", strength: 0.58 },
  { id: "mono", name: "Monochrome", description: "Neutral grayscale contrast", colors: ["#202027", "#50505a", "#898994", "#c4c4cc", "#f4f4f6"], shading: "Hive-inspired", strength: 0.7 },
];

const channel = (value: string) => {
  const match = value.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/i);
  if (match) return { r: Number(match[1]), g: Number(match[2]), b: Number(match[3]), alpha: match[4] };
  const hex = value.match(/^#([\da-f]{6})$/i);
  if (hex) return { r: parseInt(hex[1].slice(0, 2), 16), g: parseInt(hex[1].slice(2, 4), 16), b: parseInt(hex[1].slice(4, 6), 16), alpha: undefined as string | undefined };
  return null;
};

export function applySkinPreset(pixels: string[], preset: SkinPreset): string[] {
  const mapped = pixels.map(pixel => {
    if (pixel === "transparent") return pixel;
    const parsed = channel(pixel);
    if (!parsed) return pixel;
    const luminance = (parsed.r * 0.2126 + parsed.g * 0.7152 + parsed.b * 0.0722) / 255;
    const index = Math.max(0, Math.min(4, Math.round(luminance * 4)));
    const replacement = preset.colors[index];
    if (parsed.alpha !== undefined) return replacement === "transparent" ? "transparent" : `rgba(${parseInt(replacement.slice(1,3),16)}, ${parseInt(replacement.slice(3,5),16)}, ${parseInt(replacement.slice(5,7),16)}, ${parsed.alpha})`;
    return replacement;
  });
  return applyShadingStyle(mapped, preset.shading, preset.strength);
}

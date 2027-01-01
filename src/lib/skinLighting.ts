export type LightingPreset = "Studio" | "Soft" | "Dramatic" | "Flat" | "Custom";
export type LightingSettings = { ambient: number; key: number };

export const LIGHTING_PRESETS: Record<LightingPreset, LightingSettings> = {
  Studio: { ambient: 1.15, key: 0.85 },
  Soft: { ambient: 1.55, key: 0.35 },
  Dramatic: { ambient: 0.55, key: 1.45 },
  Flat: { ambient: 2.1, key: 0.05 },
  Custom: { ambient: 1.15, key: 0.85 },
};

export function clampLighting(value: number): number {
  return Math.max(0, Math.min(2.5, Number.isFinite(value) ? value : 1));
}

export type SelectionRect = { x: number; y: number; width: number; height: number };
export type PixelClipboard = { width: number; height: number; pixels: string[] };

const indexAt = (x: number, y: number) => y * 64 + x;
export function normalizeSelection(a: { x: number; y: number }, b: { x: number; y: number }): SelectionRect {
  const x = Math.max(0, Math.min(a.x, b.x));
  const y = Math.max(0, Math.min(a.y, b.y));
  return { x, y, width: Math.abs(a.x - b.x) + 1, height: Math.abs(a.y - b.y) + 1 };
}
export function copySelection(source: string[], rect: SelectionRect): PixelClipboard {
  const pixels: string[] = [];
  for (let y = 0; y < rect.height; y++) for (let x = 0; x < rect.width; x++) pixels.push(source[indexAt(rect.x + x, rect.y + y)]);
  return { width: rect.width, height: rect.height, pixels };
}
export function flipSelection(source: string[], rect: SelectionRect, axis: "horizontal" | "vertical"): string[] {
  const next = [...source];
  for (let y = 0; y < rect.height; y++) for (let x = 0; x < rect.width; x++) {
    const sx = axis === "horizontal" ? rect.width - 1 - x : x;
    const sy = axis === "vertical" ? rect.height - 1 - y : y;
    next[indexAt(rect.x + x, rect.y + y)] = source[indexAt(rect.x + sx, rect.y + sy)];
  }
  return next;
}
export function pasteSelection(source: string[], clipboard: PixelClipboard, x: number, y: number): string[] {
  const next = [...source];
  for (let py = 0; py < clipboard.height; py++) for (let px = 0; px < clipboard.width; px++) {
    const dx = x + px, dy = y + py;
    if (dx >= 0 && dx < 64 && dy >= 0 && dy < 64) next[indexAt(dx, dy)] = clipboard.pixels[py * clipboard.width + px];
  }
  return next;
}
export function moveSelection(source: string[], rect: SelectionRect, dx: number, dy: number): { pixels: string[]; selection: SelectionRect } {
  const clipboard = copySelection(source, rect);
  const cleared = [...source];
  for (let y = 0; y < rect.height; y++) for (let x = 0; x < rect.width; x++) cleared[indexAt(rect.x + x, rect.y + y)] = "transparent";
  const x = Math.max(0, Math.min(64 - rect.width, rect.x + dx));
  const y = Math.max(0, Math.min(64 - rect.height, rect.y + dy));
  return { pixels: pasteSelection(cleared, clipboard, x, y), selection: { ...rect, x, y } };
}

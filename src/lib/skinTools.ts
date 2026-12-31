export type RasterPoint = { x: number; y: number };
export type ShapeTool = "line" | "rectangle" | "ellipse";

export function stampBrush(point: RasterPoint, size = 1): RasterPoint[] {
  const width = Math.max(1, Math.min(16, Math.floor(size)));
  const offset = Math.floor((width - 1) / 2);
  const points: RasterPoint[] = [];
  for (let y = 0; y < width; y++) for (let x = 0; x < width; x++) {
    const px = point.x - offset + x, py = point.y - offset + y;
    if (px >= 0 && px < 64 && py >= 0 && py < 64) points.push({ x: px, y: py });
  }
  return points;
}

function linePoints(start: RasterPoint, end: RasterPoint): RasterPoint[] {
  const points: RasterPoint[] = [];
  let x = start.x, y = start.y;
  const dx = Math.abs(end.x - start.x), sx = start.x < end.x ? 1 : -1;
  const dy = -Math.abs(end.y - start.y), sy = start.y < end.y ? 1 : -1;
  let error = dx + dy;
  while (true) {
    points.push({ x, y });
    if (x === end.x && y === end.y) break;
    const twice = 2 * error;
    if (twice >= dy) { error += dy; x += sx; }
    if (twice <= dx) { error += dx; y += sy; }
  }
  return points;
}

function unique(points: RasterPoint[]): RasterPoint[] {
  const seen = new Set<number>();
  return points.filter(point => {
    const key = point.y * 64 + point.x;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function rasterizeShape(tool: ShapeTool, start: RasterPoint, end: RasterPoint, filled = false, strokeSize = 1): RasterPoint[] {
  const left = Math.min(start.x, end.x), right = Math.max(start.x, end.x);
  const top = Math.min(start.y, end.y), bottom = Math.max(start.y, end.y);
  const base: RasterPoint[] = [];
  if (tool === "line") {
    linePoints(start, end).forEach(point => base.push(...stampBrush(point, strokeSize)));
    return unique(base);
  }
  if (tool === "rectangle") {
    if (filled) {
      for (let y = top; y <= bottom; y++) for (let x = left; x <= right; x++) base.push({ x, y });
    } else {
      linePoints({ x: left, y: top }, { x: right, y: top }).forEach(p => base.push(...stampBrush(p, strokeSize)));
      linePoints({ x: right, y: top }, { x: right, y: bottom }).forEach(p => base.push(...stampBrush(p, strokeSize)));
      linePoints({ x: right, y: bottom }, { x: left, y: bottom }).forEach(p => base.push(...stampBrush(p, strokeSize)));
      linePoints({ x: left, y: bottom }, { x: left, y: top }).forEach(p => base.push(...stampBrush(p, strokeSize)));
    }
    return unique(base.filter(p => p.x >= 0 && p.x < 64 && p.y >= 0 && p.y < 64));
  }
  const rx = Math.max(0.5, (right - left) / 2), ry = Math.max(0.5, (bottom - top) / 2);
  const cx = (left + right) / 2, cy = (top + bottom) / 2;
  const tolerance = 1 / Math.max(rx, ry, 1);
  for (let y = top; y <= bottom; y++) for (let x = left; x <= right; x++) {
    const dx = (x - cx) / rx, dy = (y - cy) / ry, distance = dx * dx + dy * dy;
    if (filled ? distance <= 1.15 : distance <= 1.35 && distance >= Math.max(0, 1 - tolerance * 2.2)) {
      if (filled) base.push({ x, y });
      else base.push(...stampBrush({ x, y }, strokeSize));
    }
  }
  return unique(base.filter(p => p.x >= 0 && p.x < 64 && p.y >= 0 && p.y < 64));
}

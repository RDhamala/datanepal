import type { MetricMapFeature } from "../components/MetricMap";

// Coordinates are in SVG units. When the entire map shrinks to phone width,
// keep a non-overlapping subset at a readable size. Always start with the
// selected place. The full-size view uses the original cartographic layout.
export function visibleLabels(
  features: MetricMapFeature[],
  width: number,
  height: number,
  pixels: number,
  selected?: string,
  sparse = false,
) {
  const labels = features.flatMap((f) => {
    if (!f.label) return [];
    // On compact maps we can make room for the selected name in full.
    // The original layout uses short labels such as KTM in dense areas.
    const lines =
      pixels < width && f.placeId === selected ? f.name.split(" ") : f.label.lines;
    return [{ ...f.label, lines, placeId: f.placeId }];
  });
  if (pixels >= width) return labels;

  const size = ((sparse ? 12 : 11) * width) / pixels;
  const gap = sparse ? size * 0.7 : 0;
  const boxes: { x: number; y: number; w: number; h: number }[] = [];
  return labels
    .sort((a, b) => {
      if (a.placeId === selected) return -1;
      if (b.placeId === selected) return 1;
      return b.fontSize - a.fontSize;
    })
    .flatMap((l) => {
      const w = (Math.max(...l.lines.map((s) => s.length)) * 0.31 + 0.32) * size;
      const h = (l.lines.length * 0.58 + 0.18) * size;
      if (2 * w > width || 2 * h > height) return [];
      const x = Math.min(width - w, Math.max(w, l.x));
      const y = Math.min(height - h, Math.max(h, l.y));
      if (
        boxes.some(
          (b) => Math.abs(x - b.x) < w + b.w + gap && Math.abs(y - b.y) < h + b.h + gap,
        )
      )
        return [];
      boxes.push({ x, y, w, h });
      return [{ ...l, x, y, fontSize: size }];
    });
}

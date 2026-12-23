import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import locals from "@/generated/home-local.json";
import outlines from "@/lib/atlas/locals.json";
import { LINE, localLayout } from "@/lib/local-labels";
import { textWidth } from "@/lib/maplabels";

const shapes = outlines as Record<
  string,
  { d: string; x: number; y: number; r: number; b: number }
>;
const districts = new Map<string, typeof locals>();
for (const p of locals) {
  const key = p.path.split("/").slice(0, 2).join("/");
  districts.set(key, [...(districts.get(key) ?? []), p]);
}

it("has the mountains of all 77 districts", () => {
  const districts = new Set(Object.keys(outlines).map((p) => p.split("/")[1]));
  expect(districts.size).toBe(77);
  const missing = [...districts].filter((d) => !existsSync(`public/relief/${d}.avif`));
  expect(missing).toEqual([]);
});

describe("names on the local government map", () => {
  // The map's drawn width on small and large phones, a tablet and a desktop.
  it.each([284, 304, 339, 394, 560, 685])(
    "names all 753 at %i px",
    (width) => {
      expect(districts.size).toBe(77);
      let named = 0;
      for (const [district, places] of districts) {
        const layout = localLayout(
          places.map((p) => ({ name: p.name, shape: shapes[p.path] })),
          width,
        );
        expect(layout, district).toBeDefined();
        const { labels, font, height } = layout!;
        const boxes = labels.map((label, i) => {
          expect(label.lines.join(" ")).toBe(places[i].name);
          const half = Math.max(...label.lines.map((l) => textWidth(l, font))) / 2;
          const tall = (label.lines.length * font * LINE) / 2;
          return [label.x - half, label.x + half, label.y - tall, label.y + tall];
        });
        boxes.forEach(([l, r, t, b], i) => {
          expect(l >= 0 && r <= width && t >= 0 && b <= height, places[i].path).toBe(
            true,
          );
          for (const [l2, r2, t2, b2] of boxes.slice(i + 1))
            expect(l < r2 && r > l2 && t < b2 && b > t2, places[i].path).toBe(false);
        });
        named += labels.length;
      }
      expect(named).toBe(753);
    },
    30_000,
  );
});

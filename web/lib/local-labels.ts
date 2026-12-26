/**
 * Names for every local government on a district's map.
 *
 * The map used to drop any name that ran into one already drawn, so Dhading
 * showed 8 of its 13. Here every name is placed or the layout is rejected and
 * the next one tried, with a little more room round the district. A name goes
 * inside its own shape when it fits, on up to three lines. Otherwise it sits
 * in the white space beside the district and a line runs back to a dot in the
 * shape, as the national map already does for its named districts.
 *
 * Layout is in screen pixels, because whether a name fits depends on how wide
 * the map is drawn. The component converts back with `scale`, `x` and `y`.
 */

import { textWidth, wrapName } from "@/lib/maplabels";

type Outline = { d: string; x: number; y: number; r: number; b: number };
type Rect = { l: number; r: number; t: number; b: number };
export type LocalLabel = {
  lines: string[];
  /** Centre of the text, in pixels. */
  x: number;
  y: number;
  /** From the dot inside the shape to the edge of the name. */
  leader?: [number, number, number, number];
};
export type LocalLayout = {
  width: number;
  height: number;
  font: number;
  /** Drawing units in a pixel, and the drawing's position at the top left. */
  scale: number;
  x: number;
  y: number;
  labels: LocalLabel[];
};

const CELL = 2;
export const LINE = 1.12;

/** Corner points of an outline. The committed paths use only M, l and z. */
function rings(d: string) {
  return d
    .split("M")
    .slice(1)
    .map((part) => {
      const n = (part.match(/-?\d*\.?\d+/g) ?? []).map(Number);
      let [x, y] = n;
      const ring = [[x, y]];
      for (let i = 2; i + 1 < n.length; i += 2)
        ring.push([(x += n[i]), (y += n[i + 1])]);
      return ring;
    });
}

const touch = (a: Rect, b: Rect, gap = 2) =>
  a.l < b.r + gap && a.r > b.l - gap && a.t < b.b + gap && a.b > b.t - gap;

function cross(a: number[], b: number[]) {
  const side = (l: number[], x: number, y: number) =>
    Math.sign((l[2] - l[0]) * (y - l[1]) - (l[3] - l[1]) * (x - l[0]));
  return (
    side(a, b[0], b[1]) !== side(a, b[2], b[3]) &&
    side(b, a[0], a[1]) !== side(b, a[2], a[3])
  );
}

function hits(line: number[], box: Rect) {
  const inside = (x: number, y: number) =>
    x > box.l && x < box.r && y > box.t && y < box.b;
  return (
    inside(line[0], line[1]) ||
    cross(line, [box.l, box.t, box.r, box.b]) ||
    cross(line, [box.l, box.b, box.r, box.t])
  );
}

function attempt(
  names: string[],
  outlines: Outline[],
  shapes: number[][][][],
  width: number,
  height: number,
  font: number,
  pad: [number, number],
  crossing = false,
): LocalLayout | undefined {
  const left = Math.min(...outlines.map((s) => s.x));
  const top = Math.min(...outlines.map((s) => s.y));
  const w = Math.max(...outlines.map((s) => s.r)) - left;
  const h = Math.max(...outlines.map((s) => s.b)) - top;
  const scale = Math.max(w / (width - 2 * pad[0]), h / (height - 2 * pad[1]));
  const x = left - (width * scale - w) / 2;
  const y = top - (height * scale - h) / 2;

  // Which shape each cell of the picture belongs to, or -1 for white space.
  const cols = Math.ceil(width / CELL);
  const rows = Math.ceil(height / CELL);
  const owner = new Int16Array(cols * rows).fill(-1);
  const cells: number[][] = shapes.map(() => []);
  shapes.forEach((shape, id) => {
    for (let row = 0; row < rows; row++) {
      const at = (row + 0.5) * CELL * scale + y;
      const cuts: number[] = [];
      for (const ring of shape)
        ring.forEach(([x1, y1], i) => {
          const [x2, y2] = ring[(i + 1) % ring.length];
          if (y1 > at !== y2 > at) cuts.push(x1 + ((at - y1) * (x2 - x1)) / (y2 - y1));
        });
      cuts.sort((a, b) => a - b);
      for (let i = 0; i + 1 < cuts.length; i += 2) {
        const end = Math.min(cols - 1, Math.floor((cuts[i + 1] - x) / scale / CELL));
        for (
          let col = Math.max(0, Math.ceil((cuts[i] - x) / scale / CELL));
          col <= end;
          col++
        ) {
          owner[row * cols + col] = id;
          cells[id].push(row * cols + col);
        }
      }
    }
  });
  /** Share of a rectangle that lies on one shape, or on white space. */
  function cover(box: Rect, id: number) {
    let all = 0;
    let own = 0;
    for (let i = 0; i <= 8; i++)
      for (let j = 0; j <= 4; j++) {
        const col = Math.floor((box.l + ((box.r - box.l) * i) / 8) / CELL);
        const row = Math.floor((box.t + ((box.b - box.t) * j) / 4) / CELL);
        all++;
        const here =
          col < 0 || row < 0 || col >= cols || row >= rows
            ? -1
            : owner[row * cols + col];
        if (here === id) own++;
      }
    return own / all;
  }
  const point = (cell: number) => [
    ((cell % cols) + 0.5) * CELL,
    (Math.floor(cell / cols) + 0.5) * CELL,
  ];
  const middle = cells.map((list) => {
    // The point of a shape furthest from its edge, near enough.
    const step = Math.max(1, Math.floor(list.length / 80));
    let best = list[0];
    let most = -1;
    for (let i = 0; i < list.length; i += step) {
      const [px, py] = point(list[i]);
      let reach = 0;
      while (
        reach < 60 &&
        cover(
          { l: px - reach, r: px + reach, t: py - reach, b: py + reach },
          owner[list[i]],
        ) === 1
      )
        reach += 3;
      if (reach > most) {
        most = reach;
        best = list[i];
      }
    }
    return point(best);
  });
  const forms = names.map((name) => {
    const words = name.split(" ");
    const pair = wrapName(name);
    return [[name], ...(pair ? [pair] : []), ...(words.length > 2 ? [words] : [])];
  });
  const box = (lines: string[], px: number, py: number): Rect => {
    const half = Math.max(...lines.map((l) => textWidth(l, font))) / 2;
    const tall = (lines.length * font * LINE) / 2;
    return { l: px - half, r: px + half, t: py - tall, b: py + tall };
  };
  const fits = (b: Rect) =>
    b.l >= 3 && b.r <= width - 3 && b.t >= 2 && b.b <= height - 2;

  const labels: LocalLabel[] = [];
  const taken: Rect[] = [];
  const waiting = new Set(names.map((_, i) => i));
  // Wholly inside first, for every name, then slightly over the border.
  for (const need of [1, 0.78]) {
    for (const id of [...waiting].sort((a, b) => cells[a].length - cells[b].length)) {
      const step = Math.max(1, Math.floor(cells[id].length / 250));
      let best: { lines: string[]; at: number[]; b: Rect } | undefined;
      let least = Infinity;
      for (const lines of forms[id])
        for (let i = 0; i < cells[id].length; i += step) {
          const at = point(cells[id][i]);
          const away = Math.hypot(at[0] - middle[id][0], at[1] - middle[id][1]);
          // Cheapest tests first: a phone runs this for every map it draws.
          if (away + lines.length * 8 >= least) continue;
          const b = box(lines, at[0], at[1]);
          if (!fits(b) || taken.some((t) => touch(b, t))) continue;
          const share = cover(b, id);
          const cost = away + lines.length * 8 + (1 - share) * 200;
          if (cost >= least || share < need) continue;
          least = cost;
          best = { lines, at, b };
        }
      if (!best) continue;
      labels[id] = { lines: best.lines, x: best.at[0], y: best.at[1] };
      taken.push(best.b);
      waiting.delete(id);
    }
  }

  // The rest go beside the district, shortest line first.
  const lines: number[][] = [];
  const dots: Rect[] = [];
  // Running count of cells on any shape, so a rectangle is tested in one step.
  const filled = new Int32Array((cols + 1) * (rows + 1));
  for (let row = 0; row < rows; row++)
    for (let col = 0, sum = 0; col < cols; col++) {
      if (owner[row * cols + col] >= 0) sum++;
      filled[(row + 1) * (cols + 1) + col + 1] =
        filled[row * (cols + 1) + col + 1] + sum;
    }
  function clear(b: Rect) {
    const l = Math.max(0, Math.floor(b.l / CELL));
    const r = Math.min(cols, Math.ceil(b.r / CELL));
    const t = Math.max(0, Math.floor(b.t / CELL)) * (cols + 1);
    const u = Math.min(rows, Math.ceil(b.b / CELL)) * (cols + 1);
    return filled[u + r] - filled[u + l] - filled[t + r] + filled[t + l] === 0;
  }
  const white = new Map<string, [number, number, Rect][]>();
  function spaces(form: string[]) {
    const key = form.join("\n");
    let list = white.get(key);
    if (!list) {
      list = [];
      for (let py = 8; py < height; py += 6)
        for (let px = 8; px < width; px += 6) {
          const b = box(form, px, py);
          if (!fits(b)) continue;
          const wide = { l: b.l - 3, r: b.r + 3, t: b.t - 1, b: b.b + 1 };
          if (clear(wide)) list.push([px, py, b]);
        }
      white.set(key, list);
    }
    return list;
  }
  while (waiting.size) {
    let best: { id: number; label: LocalLabel; b: Rect; line: number[] } | undefined;
    let least = Infinity;
    for (const id of waiting) {
      const [ax, ay] = middle[id];
      for (const form of forms[id].slice(0, 2))
        for (const [px, py, b] of spaces(form)) {
          const ex = Math.max(b.l - 3, Math.min(b.r + 3, ax));
          const ey = Math.max(b.t, Math.min(b.b, ay));
          let cost = Math.hypot(ex - ax, ey - ay) + form.length * 4;
          if (cost >= least) continue;
          const line = [ax, ay, ex, ey];
          if (taken.some((t) => touch(b, t))) continue;
          const clashes =
            taken.filter((t) => hits(line, t)).length +
            dots.filter((t) => hits(line, t)).length +
            lines.filter((l) => cross(l, line) || hits(l, b)).length;
          if (clashes && !crossing) continue;
          cost += clashes * 60;
          if (cost >= least) continue;
          least = cost;
          best = {
            id,
            b,
            line,
            label: { lines: form, x: px, y: py, leader: [ax, ay, ex, ey] },
          };
        }
    }
    if (!best) return;
    labels[best.id] = best.label;
    taken.push(best.b);
    lines.push(best.line);
    const [ax, ay] = best.line;
    dots.push({ l: ax - 4, r: ax + 4, t: ay - 4, b: ay + 4 });
    waiting.delete(best.id);
  }
  return { width, height, font, scale, x, y, labels };
}

/** Undefined only if no arrangement names every place, which a test rules out. */
export function localLayout(
  places: { name: string; shape: Outline }[],
  width: number,
): LocalLayout | undefined {
  const phone = width < 550;
  const names = places.map((p) => p.name);
  const outlines = places.map((p) => p.shape);
  const shapes = outlines.map((s) => rings(s.d));
  const heights = phone
    ? [0.8, 1.1].map((n) => Math.round(width * n))
    : [Math.min(395, width * 0.6), 440, 500];
  const fonts = phone ? [11, 10] : [14, 13, 12];
  for (const height of heights)
    for (const font of fonts)
      for (const pad of [
        [8, 8],
        [width * 0.17, 24],
        ...(phone ? [[width * 0.27, 24]] : []),
      ] as [number, number][]) {
        const done = attempt(names, outlines, shapes, width, height, font, pad);
        if (done) return done;
      }
  // The narrowest phones cannot hold a crowded Terai district's names without
  // some lines crossing. Those are avoided where they can be, not ruled out.
  for (const side of [0.27, 0.32]) {
    const done = attempt(
      names,
      outlines,
      shapes,
      width,
      Math.round(width * 1.1),
      fonts.at(-1)!,
      [width * side, 24],
      true,
    );
    if (done) return done;
  }
}

/** The widths a page is served with, a phone's and a computer's. */
export const STARTS = [324, 700];

/**
 * The layout a map of this width uses. Phones from 360 to 430 px across share
 * the served one, drawn up to a fifth larger on the widest. Crowded districts
 * take several tries to fit: Sarlahi's 20 names cost a laptop 0.7 s and a phone
 * several times that, so those phones never work it out.
 */
export const startFor = (width: number) =>
  width >= STARTS[0] && width <= 395 ? STARTS[0] : width;

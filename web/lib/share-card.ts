import fs from "node:fs";
import path from "node:path";
import { Resvg } from "@resvg/resvg-js";
import sharp from "sharp";
import districtShapes from "./atlas/districts.json";
import localShapes from "./atlas/locals.json";
import {
  onSpine,
  places,
  populationOf,
  type Place,
  type PopulationSummary,
} from "./data";
import { hrefOf, TYPE_NAME } from "./editorial";
import { formatNumber } from "./format";
import { EM, outline } from "./outline";
import { LOCAL_TYPES } from "./place";
import { PICTURE, picturePath, SITE_PICTURE } from "./share";

/**
 * The picture a shared link shows: the homepage's own map with the place in
 * crimson, its name and its census population. Words come from lib/outline.ts
 * already drawn as shapes, so every machine makes the same picture.
 */

// Colours of the homepage map (home.css and LocalMap.tsx). A picture has no
// stylesheet to read them from.
const INK = "#142336";
const SOFT = "#4e6175";
const BLUE = "#185596";
const CHOSEN = "#bb2440";
const LAND = "#92b7dc";

const LEFT = 60;
const RIGHT = PICTURE.width - LEFT;

type Style = { size: number; fill?: string; face?: "regular" | "bold" | "serif" };

/** A line of text starting at x, or ending there. */
function text(x: number, y: number, value: string, style: Style, end = false) {
  const { size, fill = INK, face } = style;
  const { width, d } = outline(value, face);
  const scale = size / EM;
  const left = end ? x - width * scale : x;
  return `<path transform="translate(${left} ${y}) scale(${scale} ${-scale})" fill="${fill}" d="${d}"/>`;
}

async function jpeg(body: string) {
  const { width, height } = PICTURE;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${body}</svg>`;
  const image = new Resvg(svg, {
    background: "#ffffff",
    font: { loadSystemFonts: false },
  }).render();
  const raw = { width: image.width, height: image.height, channels: 4 as const };
  // Full colour resolution, so crimson edges and small letters stay sharp.
  const out = await sharp(image.pixels, { raw })
    .removeAlpha()
    .jpeg({ quality: 86, chromaSubsampling: "4:4:4", mozjpeg: true })
    .toBuffer();
  return new Uint8Array(out);
}

/** The style, made smaller only if the line would run past the room it has. */
function fitted(value: string, style: Style, room: number): Style {
  const width = (outline(value, style.face).width * style.size) / EM;
  return { ...style, size: style.size * Math.min(1, room / width) };
}

/** A name broken at the space nearest its middle. */
function halves(name: string): [string, string] {
  const spaces = [...name.matchAll(/ /g)].map((m) => m.index);
  if (!spaces.length) throw new Error(`"${name}" is too long for one line`);
  const from = (i: number) => Math.abs(i - name.length / 2);
  const at = spaces.reduce((best, i) => (from(i) < from(best) ? i : best));
  return [name.slice(0, at), name.slice(at + 1)];
}

type Shape = { d: string; x: number; y: number; r: number; b: number };

const reliefs = new Map<string, Promise<string>>();
/** The site's own relief picture. Resvg reads PNG but not AVIF. */
function relief(name: string): Promise<string> {
  let found = reliefs.get(name);
  if (!found) {
    const file = path.join(process.cwd(), "public", "relief", name + ".avif");
    found = sharp(fs.readFileSync(file))
      .png()
      .toBuffer()
      .then((b) => "data:image/png;base64," + b.toString("base64"));
    reliefs.set(name, found);
  }
  return found;
}

/** Shapes of an atlas drawing, the chosen ones in crimson, under their relief. */
async function drawn(
  shapes: [string, Shape][],
  chosen: (path: string) => boolean,
  picture: string,
  size: { width: number; height: number },
  at: { x: number; y: number; scale: number },
) {
  return [
    `<g transform="translate(${at.x} ${at.y}) scale(${at.scale})">`,
    `<g stroke="#ffffff" stroke-width="${1.5 / at.scale}" stroke-linejoin="round">`,
    ...shapes.map(([k, s]) => `<path d="${s.d}" fill="${chosen(k) ? CHOSEN : LAND}"/>`),
    "</g>",
    `<image href="${await relief(picture)}" width="${size.width}" height="${size.height}" preserveAspectRatio="none"/>`,
    "</g>",
  ].join("");
}

/** Nepal as on the homepage, leaving the top right and bottom left for words. */
async function country(chosen: (path: string) => boolean) {
  const at = { x: 48, y: 22, scale: 1.08 };
  const shapes: [string, Shape][] = Object.entries(districtShapes);
  const map = await drawn(shapes, chosen, "nepal", { width: 840, height: 490 }, at);
  // Bhaktapur is a dot at this size, so a small district is ringed as well.
  const marked = shapes.filter(([k]) => chosen(k)).map(([, s]) => s);
  const [only] = marked;
  if (marked.length !== 1 || Math.max(only.r - only.x, only.b - only.y) > 40)
    return map;
  const cx = at.x + (at.scale * (only.x + only.r)) / 2;
  const cy = at.y + (at.scale * (only.y + only.b)) / 2;
  const r = 14 + (at.scale * Math.hypot(only.r - only.x, only.b - only.y)) / 2;
  const ring = (color: string, width: number) =>
    `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="${width}"/>`;
  return map + ring("#ffffff", 7) + ring(CHOSEN, 3);
}

/** A district's local governments, in the right half. */
async function district(key: string) {
  const parent = key.slice(0, key.lastIndexOf("/") + 1);
  const shapes = Object.entries(localShapes as Record<string, Shape>).filter(([k]) =>
    k.startsWith(parent),
  );
  if (!shapes.some(([k]) => k === key)) throw new Error(`No drawing of ${key}`);
  const width = Math.max(...shapes.map(([, s]) => s.r));
  const height = Math.max(...shapes.map(([, s]) => s.b));
  const box = { x: 612, y: 44, width: 536, height: 478 };
  const scale = Math.min(box.width / width, box.height / height);
  return drawn(
    shapes,
    (k) => k === key,
    parent.split("/")[1],
    { width, height },
    {
      x: box.x + (box.width - width * scale) / 2,
      y: box.y + (box.height - height * scale) / 2,
      scale,
    },
  );
}

/** What every picture ends with. */
const foot = [
  text(LEFT, 592, "DataNepal", { size: 32, face: "serif" }),
  text(
    RIGHT,
    592,
    "Source: National Statistics Office",
    { size: 22, fill: SOFT },
    true,
  ),
].join("");

function whereabouts(place: Place, byId: Map<string, Place>): string[] {
  const parent = byId.get(place.parent_place_id ?? "");
  if (!parent) return ["Country"];
  const type = TYPE_NAME[place.place_type];
  if (place.place_type === "province") return [`${type}, Nepal`];
  if (place.place_type === "district") return [`${type}, ${parent.name_en} Province`];
  const province = byId.get(parent.parent_place_id ?? "");
  return [type, `${parent.name_en} District, ${province?.name_en} Province`];
}

function census(place: Place, pop: PopulationSummary | null) {
  // The caption below says "census", so nothing else may stand in for one.
  if (!pop || pop.status !== "actual") {
    throw new Error(`No census population for ${place.place_id}`);
  }
  const who = LOCAL_TYPES.includes(place.place_type)
    ? "people in households"
    : "people";
  return { figure: formatNumber(pop.total), caption: `${who}, ${pop.period} census` };
}

async function placeCard(place: Place, byId: Map<string, Place>) {
  const { figure, caption } = census(place, await populationOf(place));
  const key = hrefOf(place, byId).replace(/^\/np\/|\/$/g, "");
  const local = LOCAL_TYPES.includes(place.place_type);
  const map = local
    ? await district(key)
    : await country((k) => k === key || k.startsWith(key + "/"));

  // Beside a district the words start at the left. Over Nepal they end at the
  // right, where the country leaves room.
  const room = local ? 530 : 560;
  let line = 122;
  const lines: string[] = [];
  const add = (gap: number, value: string, style: Style) => {
    line += gap;
    lines.push(
      text(local ? LEFT : RIGHT, line, value, fitted(value, style, room), !local),
    );
  };
  // A long name takes two lines rather than shrinking past the figure.
  const name = { size: 86, face: "serif" as const };
  if (fitted(place.name_en, name, room).size >= 56) add(0, place.name_en, name);
  else {
    const [first, second] = halves(place.name_en);
    const size = Math.min(
      68,
      fitted(first, name, room).size,
      fitted(second, name, room).size,
    );
    line -= 14;
    add(0, first, { ...name, size });
    add(70, second, { ...name, size });
  }
  if (place.name_ne) add(56, place.name_ne, { size: 38, fill: SOFT });
  line += 6;
  for (const w of whereabouts(place, byId)) add(36, w, { size: 25, fill: SOFT });

  return jpeg(
    [
      map,
      ...lines,
      text(LEFT, local ? 490 : 496, figure, {
        size: local ? 76 : 70,
        face: "serif",
        fill: BLUE,
      }),
      text(LEFT, 536, caption, { size: 25, fill: SOFT }),
      foot,
    ].join(""),
  );
}

/** The general picture, for every page that is not a place. */
const siteCard = async () =>
  jpeg(
    [
      await country(() => false),
      text(RIGHT, 128, "DataNepal", { size: 92, face: "serif" }, true),
      text(RIGHT, 178, "Nepal, in data.", { size: 32, fill: SOFT }, true),
      text(LEFT, 552, "Every province, district and local government,", {
        size: 25,
        fill: SOFT,
      }),
      text(LEFT, 588, "each figure linked to its source.", { size: 25, fill: SOFT }),
    ].join(""),
  );

/** Every picture the build writes, by address. */
export async function pictures(): Promise<Map<string, () => Promise<Uint8Array>>> {
  const all = await places();
  const byId = new Map(all.map((p) => [p.place_id, p]));
  const out = new Map([[SITE_PICTURE.url, async () => siteCard()]]);
  for (const p of all) {
    if (p.place_type !== "country" && !onSpine(p)) continue;
    out.set(picturePath(hrefOf(p, byId)), () => placeCard(p, byId));
  }
  return out;
}

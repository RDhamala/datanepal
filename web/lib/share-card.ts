import { Resvg } from "@resvg/resvg-js";
import {
  boundaries,
  onSpine,
  places,
  populationOf,
  type Place,
  type PopulationSummary,
} from "./data";
import { hrefOf, TYPE_NAME } from "./editorial";
import { formatNumber } from "./format";
import { parseGeometry, projector, toPath } from "./geo";
import { EM, outline } from "./outline";
import { LOCAL_TYPES, locatorFor } from "./place";
import { PICTURE, picturePath, SITE_PICTURE } from "./share";

/**
 * The picture a shared link shows: a place's name, its census population and
 * where it is. Words come from lib/outline.ts already drawn as shapes, so
 * every machine makes the same picture.
 */

// The light tokens in globals.css and the locator's --lp-land. A picture has
// no stylesheet to read them from.
const INK = "#0f0f0e";
const SOFT = "#4d4c49";
const LINE = "#e5e5e0";
const BRAND = "#1c5aa6";
const LAND = "#cfdce1";

const LEFT = 72;
const RIGHT = PICTURE.width - LEFT;
const MAP = { maxWidth: 470, maxHeight: 410 };
const TEXT_WIDTH = 540;

type Style = { size: number; fill?: string; bold?: boolean };

/** A line of text starting at x, or ending there. */
function text(x: number, y: number, value: string, style: Style, end = false) {
  const { size, fill = INK, bold = false } = style;
  const { width, d } = outline(value, bold);
  const scale = size / EM;
  const left = end ? x - width * scale : x;
  return `<path transform="translate(${left} ${y}) scale(${scale} ${-scale})" fill="${fill}" d="${d}"/>`;
}

function png(body: string) {
  const { width, height } = PICTURE;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${body}</svg>`;
  const image = new Resvg(svg, {
    background: "#ffffff",
    font: { loadSystemFonts: false },
  });
  return new Uint8Array(image.render().asPng());
}

/** The style, made smaller only if the line would run past the text column. */
function fitted(value: string, style: Style): Style {
  const width = (outline(value, style.bold).width * style.size) / EM;
  return { ...style, size: style.size * Math.min(1, TEXT_WIDTH / width) };
}

/** A name broken at the space nearest its middle. */
function halves(name: string): [string, string] {
  const spaces = [...name.matchAll(/ /g)].map((m) => m.index);
  if (!spaces.length) throw new Error(`"${name}" is too long for one line`);
  const from = (i: number) => Math.abs(i - name.length / 2);
  const at = spaces.reduce((best, i) => (from(i) < from(best) ? i : best));
  return [name.slice(0, at), name.slice(at + 1)];
}

/** A place among its siblings, as in the page header; Nepal in full. */
async function mapOf(place: Place) {
  const locator = await locatorFor(place, MAP);
  if (locator) return locator;
  const shapes = (await boundaries()).filter((b) => b.place_type === "province");
  const rings = shapes.map((s) => parseGeometry(s.geometry_geojson));
  const { width, height, project } = projector(rings, MAP);
  return {
    width,
    height,
    shapes: rings.map((r) => ({ d: toPath(r, project), current: true })),
  };
}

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
  const map = await mapOf(place);
  const x = RIGHT - MAP.maxWidth + (MAP.maxWidth - map.width) / 2;
  const y = 72 + (MAP.maxHeight - map.height) / 2;

  let line = 148;
  const lines: string[] = [];
  const add = (gap: number, value: string, style: Style) => {
    line += gap;
    lines.push(text(LEFT, line, value, fitted(value, style)));
  };
  // A long name takes two lines rather than shrinking past the figure's weight.
  const name = { size: 84, bold: true };
  if (fitted(place.name_en, name).size >= 52) add(0, place.name_en, name);
  else {
    line -= 34;
    const [first, second] = halves(place.name_en);
    const size = Math.min(60, fitted(first, name).size, fitted(second, name).size);
    add(0, first, { ...name, size });
    add(66, second, { ...name, size });
  }
  if (place.name_ne) add(64, place.name_ne, { size: 44, fill: SOFT });
  line += 14;
  for (const w of whereabouts(place, byId)) add(40, w, { size: 28, fill: SOFT });

  return png(
    [
      ...lines,
      text(LEFT, 448, figure, fitted(figure, { size: 88, bold: true, fill: BRAND })),
      text(LEFT, 492, caption, { size: 28, fill: SOFT }),
      `<g transform="translate(${x} ${y})" stroke="#ffffff" stroke-width="2">`,
      ...map.shapes.map((s) => `<path d="${s.d}" fill="${s.current ? BRAND : LAND}"/>`),
      "</g>",
      `<path d="M${LEFT} 536H${RIGHT}" stroke="${LINE}" stroke-width="2"/>`,
      text(LEFT, 582, "DataNepal", { size: 28, bold: true }),
      text(
        RIGHT,
        582,
        "Source: National Statistics Office",
        { size: 24, fill: SOFT },
        true,
      ),
    ].join(""),
  );
}

/** The general picture, for every page that is not a place. */
const siteCard = () =>
  png(
    [
      `<rect x="96" y="186" width="64" height="6" fill="${BRAND}"/>`,
      text(96, 296, "DataNepal", { size: 80, bold: true }),
      text(96, 352, "Nepal, in data.", { size: 34, fill: SOFT }),
      text(96, 412, "Open public data for every province, district and", {
        size: 26,
        fill: SOFT,
      }),
      text(96, 448, "local government, each figure linked to its source.", {
        size: 26,
        fill: SOFT,
      }),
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

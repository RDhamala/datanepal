import fs from "node:fs";
import path from "node:path";
import { Blob, Buffer, Face, Font, shape } from "harfbuzzjs";

/**
 * Text as the shapes of its letters, on a square of 1000 units.
 *
 * HarfBuzz is the shaper Chrome and Firefox use. The picture tools that take
 * text directly get Nepali wrong: next/og does not join letters at all, and
 * resvg 2.6 joins them but packs them too close, so गाउँपालिका came out with its
 * vowel signs on top of the next letter.
 */

export const EM = 1000;

type Sized = { font: Font; unit: number };

function load(file: string): Sized {
  const bytes = fs.readFileSync(
    path.join(process.cwd(), "assets", "share-fonts", file),
  );
  const face = new Face(new Blob(new Uint8Array(bytes).buffer));
  return { font: new Font(face), unit: EM / face.upem };
}

type Style = "regular" | "bold" | "serif" | "nepali";

let fonts: Record<Style, Sized> | undefined;

/** Runs of Devanagari, and of anything else, in order. */
const RUNS = /[\u0900-\u097f\u200c\u200d]+|[^\u0900-\u097f\u200c\u200d]+/g;

export function outline(
  value: string,
  face: Exclude<Style, "nepali"> = "regular",
): { width: number; d: string } {
  fonts ??= {
    regular: load("card-regular.ttf"),
    bold: load("card-bold.ttf"),
    serif: load("card-serif.ttf"),
    nepali: load("card-nepali.ttf"),
  };
  let x = 0;
  let d = "";
  for (const [run] of value.matchAll(RUNS)) {
    const nepali = /[\u0900-\u097f]/.test(run);
    const { font, unit } = fonts[nepali ? "nepali" : face];
    const buffer = new Buffer();
    buffer.addText(run);
    buffer.guessSegmentProperties();
    shape(font, buffer);
    const positions = buffer.getGlyphPositions();
    for (const [i, glyph] of buffer.getGlyphInfos().entries()) {
      // Glyph 0 is the empty box a font draws for a letter it lacks.
      if (glyph.codepoint === 0) throw new Error(`No letter shape in "${value}"`);
      const { xOffset, yOffset, xAdvance } = positions[i];
      d += moved(
        font.glyphToPath(glyph.codepoint),
        unit,
        x + xOffset * unit,
        yOffset * unit,
      );
      x += xAdvance * unit;
    }
  }
  return { width: x, d };
}

/** An absolute SVG path (M, L, Q, C, Z), scaled and shifted. */
function moved(d: string, unit: number, dx: number, dy: number): string {
  let vertical = false;
  return d.replace(/[A-Z]|-?[\d.]+/g, (token) => {
    if (/[A-Z]/.test(token)) {
      if (!"MLQCZ".includes(token)) throw new Error(`Unexpected path step ${token}`);
      vertical = false;
      return token;
    }
    const n = Number(token) * unit + (vertical ? dy : dx);
    vertical = !vertical;
    return String(Math.round(n * 10) / 10);
  });
}

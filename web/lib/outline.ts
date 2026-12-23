import fs from "node:fs";
import path from "node:path";
import { Blob, Buffer, Face, Font, shape } from "harfbuzzjs";

/**
 * Text as the shapes of its letters, in font units.
 *
 * HarfBuzz is the shaper Chrome and Firefox use. The picture tools that take
 * text directly get Nepali wrong: next/og does not join letters at all, and
 * resvg 2.6 joins them but packs them too close, so गाउँपालिका came out with its
 * vowel signs on top of the next letter.
 */

export const EM = 1000;

function load(file: string): Font {
  const bytes = fs.readFileSync(
    path.join(process.cwd(), "assets", "share-fonts", file),
  );
  const face = new Face(new Blob(new Uint8Array(bytes).buffer));
  if (face.upem !== EM) throw new Error(`${file} is drawn on ${face.upem} units`);
  return new Font(face);
}

let fonts: Record<"regular" | "bold" | "nepali", Font> | undefined;

/** Runs of Devanagari, and of anything else, in order. */
const RUNS = /[\u0900-\u097f\u200c\u200d]+|[^\u0900-\u097f\u200c\u200d]+/g;

export function outline(value: string, bold = false): { width: number; d: string } {
  fonts ??= {
    regular: load("card-regular.ttf"),
    bold: load("card-bold.ttf"),
    nepali: load("card-nepali.ttf"),
  };
  let x = 0;
  let d = "";
  for (const [run] of value.matchAll(RUNS)) {
    const nepali = /[\u0900-\u097f]/.test(run);
    const font = nepali ? fonts.nepali : bold ? fonts.bold : fonts.regular;
    const buffer = new Buffer();
    buffer.addText(run);
    buffer.guessSegmentProperties();
    shape(font, buffer);
    const positions = buffer.getGlyphPositions();
    for (const [i, glyph] of buffer.getGlyphInfos().entries()) {
      // Glyph 0 is the empty box a font draws for a letter it lacks.
      if (glyph.codepoint === 0) throw new Error(`No letter shape in "${value}"`);
      const { xOffset, yOffset, xAdvance } = positions[i];
      d += moved(font.glyphToPath(glyph.codepoint), x + xOffset, yOffset);
      x += xAdvance;
    }
  }
  return { width: x, d };
}

/** An absolute SVG path (M, L, Q, C, Z), shifted. */
function moved(d: string, dx: number, dy: number): string {
  let vertical = false;
  return d.replace(/[A-Z]|-?[\d.]+/g, (token) => {
    if (/[A-Z]/.test(token)) {
      if (!"MLQCZ".includes(token)) throw new Error(`Unexpected path step ${token}`);
      vertical = false;
      return token;
    }
    const n = Number(token) + (vertical ? dy : dx);
    vertical = !vertical;
    return String(n);
  });
}

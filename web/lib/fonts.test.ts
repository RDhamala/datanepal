import fs from "node:fs";
import path from "node:path";
import {
  asyncBufferFromFile,
  parquetMetadataAsync,
  parquetReadObjects,
} from "hyparquet";
import { describe, expect, it } from "vitest";

/*
  The preloaded Devanagari face is cut to the Nepali alphabet, not the whole
  script (public/fonts/README.md). A character outside the cut would render
  from a fallback font in the middle of a place name -- quietly, in one glyph,
  on whichever page carries it. So every Devanagari character the site can
  print, from the published data and from the web source alike, must sit
  inside the face's unicode-range, which is the file's cmap exactly.
*/

const ROOT = process.cwd();
const DIST = path.join(ROOT, "..", "publish", "dist");

// Every block the original Google subset covered: anything here that is not
// in the cut range is a character the old file drew and the new one does not.
const DEVANAGARI =
  /[\u0900-\u097f\u1cd0-\u1cf9\u200c\u200d\u20a8\u20b9\u20f0\u25cc\ua830-\ua839\ua8e0-\ua8ff]/gu;

function faceRange(): [number, number][] {
  const css = fs.readFileSync(path.join(ROOT, "app", "globals.css"), "utf8");
  const face = css
    .split("@font-face")
    .find((block) => block.includes("noto-sans-devanagari-devanagari.woff2"));
  if (!face) throw new Error("No @font-face for the Devanagari subset in globals.css");
  const range = /unicode-range:([^;]+);/.exec(face)?.[1] ?? "";
  return [...range.matchAll(/u\+([0-9a-f]+)(?:-([0-9a-f]+))?/gi)].map((m) => [
    parseInt(m[1], 16),
    parseInt(m[2] ?? m[1], 16),
  ]);
}

function walk(dir: string, keep: (file: string) => boolean): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return ["node_modules", ".next", "out"].includes(entry.name)
        ? []
        : walk(full, keep);
    }
    return keep(full) ? [full] : [];
  });
}

async function publishedCharacters(): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  for (const file of walk(DIST, (f) => f.endsWith(".parquet"))) {
    const buffer = await asyncBufferFromFile(file);
    const metadata = await parquetMetadataAsync(buffer);
    const columns = metadata.schema
      .filter((s) => s.converted_type === "UTF8" || s.logical_type?.type === "STRING")
      .map((s) => s.name);
    if (!columns.length) continue;
    const rows = await parquetReadObjects({ file: buffer, metadata, columns });
    for (const row of rows) {
      for (const value of Object.values(row)) {
        if (typeof value !== "string") continue;
        for (const ch of value.match(DEVANAGARI) ?? []) {
          if (!found.has(ch)) found.set(ch, `${path.relative(DIST, file)}: ${value}`);
        }
      }
    }
  }
  return found;
}

function sourceCharacters(): Map<string, string> {
  const found = new Map<string, string>();
  const files = walk(
    ROOT,
    (f) => /\.(tsx?|json|css)$/.test(f) && !f.endsWith("fonts.test.ts"),
  );
  for (const file of files) {
    for (const ch of fs.readFileSync(file, "utf8").match(DEVANAGARI) ?? []) {
      if (!found.has(ch)) found.set(ch, path.relative(ROOT, file));
    }
  }
  return found;
}

const hex = (ch: string) =>
  `U+${ch.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}`;

describe("the Devanagari font subset", () => {
  const range = faceRange();
  const covered = (ch: string) => {
    const cp = ch.codePointAt(0)!;
    return range.some(([lo, hi]) => cp >= lo && cp <= hi);
  };

  it("declares the cut range, not the whole script", () => {
    expect(range.length).toBeGreaterThan(3);
    expect(covered("\u1cd0")).toBe(false); // Vedic extensions are out
    expect(covered("क")).toBe(true);
  });

  // Reads every string in every published table. With the wards that is over
  // three seconds on an idle machine, too near the default five.
  it(
    "covers every Devanagari character in the published data",
    { timeout: 30_000 },
    async () => {
      const found = await publishedCharacters();
      // A data layer that read nothing would pass vacuously: the names alone
      // use some sixty distinct characters.
      expect(found.size).toBeGreaterThan(50);
      const missing = [...found]
        .filter(([ch]) => !covered(ch))
        .map(([ch, where]) => `${hex(ch)} ${ch} in ${where}`);
      expect(missing).toEqual([]);
    },
  );

  it("covers every Devanagari character written in the web source", () => {
    const missing = [...sourceCharacters()]
      .filter(([ch]) => !covered(ch))
      .map(([ch, where]) => `${hex(ch)} ${ch} in ${where}`);
    expect(missing).toEqual([]);
  });
});

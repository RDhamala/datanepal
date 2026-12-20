/**
 * The static CSV exports, as build-time data for pages.
 *
 * scripts/build-exports.mjs writes public/data/exports/ and its manifest
 * before `next build`. Pages read the manifest here to know which selections
 * exist, so a chart links to its selection only when there is one, and the
 * catalogue lists exactly the files the build produced.
 *
 * Nothing here ships rows to a reader. A chart carries one link to
 * /datasets/#export-<id>; the files are linked only from the catalogue,
 * beside the publisher, licence and caveats they depend on.
 */

import fs from "node:fs";
import path from "node:path";

export type ExportLevel =
  "country" | "province" | "district" | "local" | "constituency";

export type ExportFile = {
  rows: number;
  places: number;
  /** Period labels in order, "2021" or "FY 2081/82". */
  periods: string[];
  statuses: string[];
  datasets: string[];
  /** Rows with neither a number nor text: kept, with their status. */
  missing: number;
  csv: string;
  bytes: number;
};

export type ExportSelection = {
  id: string;
  indicatorId: string;
  slug: string;
  name: string;
  topicId: string | null;
  level: ExportLevel;
  levelLabel: string;
  levelPlural: string;
  unit: string | null;
  additive: boolean;
  hasText: boolean;
  /** Specific members the totals were published under, e.g.
   *  "residence_type=household" for a local government's population. */
  publishedAs: string[];
  total: ExportFile | null;
  breakdown: (ExportFile & { dimensions: string[] }) | null;
};

type Manifest = { published: string | null; selections: ExportSelection[] };

const FILE = path.join(process.cwd(), "public", "data", "exports", "manifest.json");

let cached: Manifest | null = null;

export function exportManifest(): Manifest {
  if (cached) return cached;
  if (!fs.existsSync(FILE)) {
    throw new Error(
      "Missing public/data/exports/manifest.json. Run `node scripts/build-exports.mjs` (prebuild does).",
    );
  }
  cached = JSON.parse(fs.readFileSync(FILE, "utf8")) as Manifest;
  return cached;
}

export function exportSelections(): ExportSelection[] {
  return exportManifest().selections;
}

/** The level a place type's figures are exported under. */
export function exportLevelOf(placeType: string): ExportLevel | null {
  switch (placeType) {
    case "country":
    case "province":
    case "district":
      return placeType;
    case "municipality":
    case "rural_municipality":
    case "metropolitan":
    case "sub_metropolitan":
      return "local";
    case "electoral_constituency":
      return "constituency";
    default:
      return null;
  }
}

export function exportSelection(
  indicatorId: string,
  level: ExportLevel,
): ExportSelection | null {
  return (
    exportSelections().find(
      (s) => s.indicatorId === indicatorId && s.level === level,
    ) ?? null
  );
}

export const exportAnchor = (id: string) => `export-${id}`;
export const exportHref = (id: string) => `/datasets/#${exportAnchor(id)}`;

/**
 * What a chart's "Get data" link needs: where it goes, and -- when the file
 * holds more than the chart shows -- a short note saying so, because a
 * municipality's chart links to a file of all 753 local governments.
 */
export type GetData = { href: string; scope?: string };

export function getDataFor(
  indicatorId: string,
  level: ExportLevel,
  opts: { breakdown?: boolean; chartShowsAll?: boolean } = {},
): GetData | null {
  const s = exportSelection(indicatorId, level);
  if (!s) return null;
  const file = opts.breakdown ? s.breakdown : (s.total ?? s.breakdown);
  if (!file) return null;
  if (opts.chartShowsAll || level === "country") return { href: exportHref(s.id) };
  return {
    href: exportHref(s.id),
    scope: `all ${file.places.toLocaleString("en")} ${s.levelPlural}`,
  };
}

/**
 * The CSV exports against the published rows they claim to hold.
 *
 * These read the files the build ships (public/data/exports, written by
 * scripts/build-exports.mjs in pretest and prebuild), parse them as a
 * spreadsheet would, and compare them to the data layer the charts draw
 * from: a district ranking, a national trend and a fiscal year.
 */

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { budgetFor, comparisonFor, placeBySlug, places, seriesFor } from "./data";
import { exportSelections, getDataFor } from "./exports";

const DIR = path.join(process.cwd(), "public", "data", "exports");

/** RFC 4180, as a spreadsheet reads it: quoted fields, doubled quotes, CRLF. */
function parseCsv(text: string): Record<string, string>[] {
  expect(text.charCodeAt(0)).toBe(0xfeff);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 1; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\r" && text[i + 1] === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      i++;
    } else field += c;
  }
  const [head, ...body] = rows;
  return body.map((r) => {
    expect(r.length).toBe(head.length);
    return Object.fromEntries(head.map((h, i) => [h, r[i]]));
  });
}

const read = (file: string) => parseCsv(fs.readFileSync(path.join(DIR, file), "utf8"));

// The script is plain JS; its helpers are loaded untyped.
type Script = {
  toCsv: (cols: { name: string; numeric?: boolean }[], rows: unknown[][]) => string;
  safeText: (s: unknown) => string;
  totalsOf: (rows: { dimension_key: string; [k: string]: unknown }[]) => Set<unknown>;
  periodLabel: (o: { period_start: string; period_type: string }) => string;
};
const scriptPath = path.join(process.cwd(), "scripts", "build-exports.mjs");
const script = (): Promise<Script> => import(/* @vite-ignore */ scriptPath);

describe("district ranking: literacy by district", () => {
  it("holds exactly the values the ranking draws", async () => {
    const rows = read("literacy-rate--district.csv");
    const cmp = await comparisonFor("literacy_rate", "district");
    expect(rows).toHaveLength(77);
    expect(cmp.rows).toHaveLength(77);
    const byId = new Map(rows.map((r) => [r.place_id, r]));
    for (const { place, value } of cmp.rows) {
      const r = byId.get(place.place_id)!;
      expect(r, place.name_en).toBeDefined();
      // Full precision, not the one decimal the page prints.
      expect(Number(r.value)).toBe(value);
      expect(r.ocha_pcode).toBe(place.ocha_pcode);
      expect(r.place_name).toBe(place.name_en);
      expect(r.period_label).toBe(String(cmp.period));
      expect(r.status).toBe("actual");
      expect(r.dataset_id).toBe("nso-nphc-2021");
      expect(r.publisher).toBe("National Statistics Office");
      expect(r.licence).toBe("No open licence stated");
    }
  });

  it("keeps totals and the sex breakdown in separate files", () => {
    const total = read("literacy-rate--district.csv");
    expect(Object.keys(total[0])).not.toContain("sex");
    const parts = read("literacy-rate--district--breakdown.csv");
    const kinds = new Set(parts.map((r) => `${r.sex}:${r.row_kind}`));
    expect(kinds).toEqual(new Set(["all:total", "female:component", "male:component"]));
    // Each total in the breakdown is the same number as in the totals file.
    const t = new Map(total.map((r) => [r.place_id, r.value]));
    for (const r of parts.filter((x) => x.row_kind === "total")) {
      expect(r.value).toBe(t.get(r.place_id));
    }
  });
});

describe("national trend: GDP per capita", () => {
  it("holds every year of the chart, unrounded", async () => {
    const nepal = (await places()).find((p) => p.place_type === "country")!;
    const s = (await seriesFor(nepal)).find(
      (x) => x.indicator.indicator_id === "gdp_per_capita_usd",
    )!;
    const rows = read("gdp-per-capita-usd--country.csv");
    expect(rows).toHaveLength(s.points.length);
    for (const [i, p] of s.points.entries()) {
      expect(rows[i].period_label).toBe(String(p.year));
      expect(Number(rows[i].value)).toBe(p.value);
      expect(rows[i].status).toBe(p.status);
      expect(rows[i].dataset_id).toBe(p.datasetId);
      expect(rows[i].unit).toBe(s.unit?.name_en);
    }
  });

  it("is what the trend chart links to", () => {
    expect(getDataFor("gdp_per_capita_usd", "country")).toEqual({
      href: "/datasets/#export-gdp-per-capita-usd--country",
    });
  });
});

describe("fiscal year: Simkot's grants", () => {
  it("labels fiscal years and keeps allocation and release apart", async () => {
    const simkot = (await placeBySlug("rural_municipality", "simkot"))!;
    const budget = (await budgetFor(simkot.place_id))!;
    const rows = read("federal-transfers-to-local-governments--local.csv").filter(
      (r) => r.place_id === simkot.place_id,
    );
    expect(rows.every((r) => r.period_type === "fiscal_year")).toBe(true);
    for (const y of budget.years) {
      const alloc = rows.filter(
        (r) => r.period_label === y.label && r.status === "allocation",
      );
      expect(alloc, y.label).toHaveLength(1);
      expect(Number(alloc[0].value)).toBe(y.allocated);
      expect(alloc[0].dataset_id).toBe("mof-intergovernmental-transfers");
      const rel = rows.filter(
        (r) => r.period_label === y.label && r.status === "actual",
      );
      if (y.released === null) expect(rel, y.label).toHaveLength(0);
      else {
        expect(rel).toHaveLength(1);
        expect(Number(rel[0].value)).toBe(y.released);
        expect(rel[0].dataset_id).toBe("fcgo-consolidated-financial-statements");
      }
    }
    // The worked example from the brief: FY 2081/82, 94.0% released.
    const fy = rows.filter((r) => r.period_label === "FY 2081/82");
    const a = Number(fy.find((r) => r.status === "allocation")!.value);
    const r = Number(fy.find((r) => r.status === "actual")!.value);
    expect(a).toBe(320_900_000);
    expect(r).toBe(301_673_974.6);
    expect(((r / a) * 100).toFixed(1)).toBe("94.0");
  });

  it("puts grant types in the breakdown, never beside the total", () => {
    const total = read("federal-transfers-to-local-governments--local.csv");
    expect(Object.keys(total[0])).not.toContain("grant_type");
    const parts = read("federal-transfers-to-local-governments--local--breakdown.csv");
    const labels = new Set(parts.map((r) => r.grant_type_label));
    expect(labels).toContain("All grants");
  });
});

describe("population by local government", () => {
  it("is the household population, says so, and has no projection", () => {
    const rows = read("population--local.csv");
    expect(rows).toHaveLength(753);
    expect(new Set(rows.map((r) => r.residence_type))).toEqual(new Set(["household"]));
    expect(new Set(rows.map((r) => r.status))).toEqual(new Set(["actual"]));
    // Devanagari survives the round trip.
    expect(rows.some((r) => /[\u0900-\u097f]/.test(r.place_name_ne))).toBe(true);
  });
});

describe("CSV writing", () => {
  it("quotes commas, quotes and line breaks, and keeps Unicode", async () => {
    const { toCsv } = await script();
    const csv = toCsv(
      [{ name: "name" }, { name: "value", numeric: true }],
      [
        ['Kathmandu, "the valley"', 1],
        ["line\nbreak", 2],
        ["सिमकोट", 3],
      ],
    );
    expect(csv).toBe(
      '\uFEFFname,value\r\n"Kathmandu, ""the valley""",1\r\n"line\nbreak",2\r\nसिमकोट,3\r\n',
    );
    const back = parseCsv(csv);
    expect(back.map((r) => r.name)).toEqual([
      'Kathmandu, "the valley"',
      "line\nbreak",
      "सिमकोट",
    ]);
  });

  it("neutralises formulas in text but leaves negative numbers as numbers", async () => {
    const { toCsv, safeText } = await script();
    expect(safeText("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(safeText("+1")).toBe("'+1");
    expect(safeText("-cmd")).toBe("'-cmd");
    expect(safeText("@x")).toBe("'@x");
    expect(safeText("Simkot")).toBe("Simkot");
    const csv = toCsv([{ name: "t" }, { name: "v", numeric: true }], [["-3.5", -3.5]]);
    expect(csv.split("\r\n")[1]).toBe("'-3.5,-3.5");
  });

  it("writes zero as 0 and missing as an empty cell, with full precision", async () => {
    const { toCsv } = await script();
    const csv = toCsv(
      [{ name: "v", numeric: true }, { name: "status" }],
      [
        [0, "actual"],
        [null, "not_available"],
        [82.2080275437166, "actual"],
      ],
    );
    expect(csv.split("\r\n").slice(1, 4)).toEqual([
      "0,actual",
      ",not_available",
      "82.2080275437166,actual",
    ]);
  });

  it("labels fiscal years as the site does", async () => {
    const { periodLabel } = await script();
    expect(
      periodLabel({ period_start: "2024-07-16", period_type: "fiscal_year" }),
    ).toBe("FY 2081/82");
    expect(periodLabel({ period_start: "2021-11-25", period_type: "instant" })).toBe(
      "2021",
    );
  });

  it("chooses a total only where a dimension does not vary", async () => {
    const { totalsOf } = await script();
    const row = (dimension_key: string) => ({
      dimension_key,
      period_type: "instant",
      period_start: "2021-11-25",
      status: "actual",
      dataset_id: "d",
    });
    const hh = row("residence_type=household|sex=all");
    const male = row("residence_type=household|sex=male");
    expect([...totalsOf([hh, male])]).toEqual([hh]);
    // Varying members with no total row: no total at all.
    expect(totalsOf([row("party=a"), row("party=b")]).size).toBe(0);
  });
});

describe("manifest", () => {
  it("lists only files that exist, all under the deploy limit", () => {
    for (const s of exportSelections()) {
      for (const f of [s.total, s.breakdown]) {
        if (!f) continue;
        const full = path.join(DIR, f.csv);
        expect(fs.existsSync(full), f.csv).toBe(true);
        expect(fs.statSync(full).size).toBe(f.bytes);
        expect(f.bytes).toBeLessThan(20 * 1024 * 1024);
      }
    }
  });

  it("is deterministic: a rebuild gives identical files", async () => {
    const before = fs.readFileSync(path.join(DIR, "manifest.json"), "utf8");
    const sample = fs.readFileSync(path.join(DIR, "population--district.csv"), "utf8");
    const { execFileSync } = await import("node:child_process");
    execFileSync(process.execPath, [scriptPath], { cwd: process.cwd() });
    expect(fs.readFileSync(path.join(DIR, "manifest.json"), "utf8")).toBe(before);
    expect(fs.readFileSync(path.join(DIR, "population--district.csv"), "utf8")).toBe(
      sample,
    );
  });
});

describe("year-on-year change column", () => {
  it("states the change in the unit's own terms", async () => {
    const { changeCell, changeHeading } = await import("./findings");
    const pct = { unit_id: "percent", unit_kind: "ratio", symbol: "%" } as never;
    const usd = {
      unit_id: "usd_current",
      unit_kind: "currency",
      symbol: "US$",
    } as never;
    const yrs = { unit_id: "years", unit_kind: "duration", symbol: "yr" } as never;
    const per1000 = {
      unit_id: "per_1000_live_births",
      unit_kind: "ratio",
      symbol: "/1000 live births",
    } as never;

    // A percentage moves in percentage points, not percent of itself.
    expect(changeHeading(pct)).toBe("Change (percentage points)");
    expect(changeCell({ year: 2020, value: 70 }, { year: 2021, value: 72 }, pct)).toBe(
      "+2.0",
    );
    // Levels and other rates move as a percentage of where they were.
    expect(changeHeading(usd)).toBe("Change (%)");
    expect(
      changeCell({ year: 2020, value: 1000 }, { year: 2021, value: 950 }, usd),
    ).toBe("\u22125.0");
    expect(changeHeading(per1000)).toBe("Change (%)");
    expect(changeHeading(yrs)).toBe("Change (years)");
    // A gap is said, not presented as one year's change.
    expect(changeCell({ year: 2019, value: 70 }, { year: 2021, value: 71 }, pct)).toBe(
      "+1.0 since 2019",
    );
    expect(changeCell(undefined, { year: 2021, value: 1 }, pct)).toBe("");
    expect(changeCell({ year: 2020, value: 0 }, { year: 2021, value: 5 }, usd)).toBe(
      "Not calculated",
    );
  });
});

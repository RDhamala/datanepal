/**
 * Build the static CSV and JSON exports the catalogue offers per measure.
 *
 * Runs before `next build`, after copy-data, reading the same Parquet the
 * pages read and writing public/data/exports/. Nothing here is fetched by a
 * reader page: a chart links to its selection on /datasets/, and the files
 * are linked only from there, beside their publisher, licence and caveats.
 * That keeps the catalogue-only rule in check-index-pages.mjs true and keeps
 * a second copy of every chart's rows out of every page's payload.
 *
 * One selection is one indicator at one level of geography (country,
 * province, district, local government, constituency). Each has
 *
 *   <slug>--<level>.csv             totals only, every period
 *   <slug>--<level>--breakdown.csv  totals and components, when published
 *
 * CSV only. The whole published tables stay on the catalogue as Parquet and
 * JSON; a JSON twin of every selection would have doubled the deploy (about
 * 45 MB more) to repeat what those tables and manifest.json already say.
 *
 * Totals and components never share a file. A total is chosen by the same
 * rule as pickAggregate and the comparison index: a row whose specific
 * dimension members do not vary across the place's rows -- which is how a
 * local government's census population, published as
 * residence_type=household, still counts as that place's total. Where no
 * total exists the selection carries a breakdown only and says so.
 *
 * Output is deterministic: rows are sorted, no timestamps are written, and
 * the same publish/dist gives byte-identical files.
 */

import fs from "node:fs";
import path from "node:path";
import { asyncBufferFromFile, parquetReadObjects } from "hyparquet";

const DIST = path.join(process.cwd(), "..", "publish", "dist");
const OUT = path.join(process.cwd(), "public", "data", "exports");

/** Cloudflare Pages refuses files over 25 MiB; fail well before that. */
const MAX_FILE_BYTES = 20 * 1024 * 1024;

async function read(file) {
  const full = path.join(DIST, file);
  if (!fs.existsSync(full)) {
    throw new Error(`Missing ${file}. Run \`python -m publish.export\` first.`);
  }
  const rows = await parquetReadObjects({ file: await asyncBufferFromFile(full) });
  return rows.map((r) => {
    for (const [k, v] of Object.entries(r)) {
      if (typeof v === "bigint") r[k] = Number(v);
      else if (v instanceof Date) r[k] = v.toISOString().slice(0, 10);
    }
    return r;
  });
}

/* ------------------------------------------------------------- periods */

/** Same rule as fiscalYearLabel in lib/format.ts: a Nepali fiscal year
 *  starts in mid-July, so a period starting 2024-07-16 is 2081/82. */
function fiscalYearLabel(periodStart) {
  const y = Number(periodStart.slice(0, 4));
  const bs = y + 57;
  return `${bs}/${String((bs + 1) % 100).padStart(2, "0")}`;
}

/** Same rule as formatPeriod in lib/format.ts. */
export function periodLabel(o) {
  if (o.period_type === "fiscal_year") return `FY ${fiscalYearLabel(o.period_start)}`;
  return o.period_start.slice(0, 4);
}

/* -------------------------------------------------------------- levels */

const LEVEL_OF = {
  country: "country",
  province: "province",
  district: "district",
  municipality: "local",
  rural_municipality: "local",
  metropolitan: "local",
  sub_metropolitan: "local",
  electoral_constituency: "constituency",
};

export const LEVELS = {
  country: { label: "Nepal", plural: "Nepal" },
  province: { label: "Province", plural: "provinces" },
  district: { label: "District", plural: "districts" },
  local: { label: "Local government", plural: "local governments" },
  constituency: { label: "Constituency", plural: "constituencies" },
};
const LEVEL_ORDER = Object.keys(LEVELS);

/* ----------------------------------------------------------- aggregate */

const specific = (key) =>
  key === "none" ? [] : key.split("|").filter((p) => !p.endsWith("=all"));

/**
 * The rows of one place's indicator that are its totals, one per period,
 * status and dataset. Mirrors aggregateOf in build-compare-index.mjs, kept
 * for every period rather than only the latest.
 */
export function totalsOf(rows) {
  const seen = new Map();
  for (const r of rows) {
    if (r.dimension_key === "none") continue;
    for (const part of r.dimension_key.split("|")) {
      const dim = part.slice(0, part.indexOf("="));
      const set = seen.get(dim) ?? new Set();
      set.add(part.slice(dim.length + 1));
      seen.set(dim, set);
    }
  }
  const varies = (part) => (seen.get(part.slice(0, part.indexOf("=")))?.size ?? 1) > 1;
  const candidates = rows.filter((r) => !specific(r.dimension_key).some(varies));

  const best = new Map();
  for (const r of candidates) {
    const k = `${r.period_type}|${r.period_start}|${r.status}|${r.dataset_id}`;
    const cur = best.get(k);
    if (
      !cur ||
      specific(r.dimension_key).length - specific(cur.dimension_key).length < 0 ||
      (specific(r.dimension_key).length === specific(cur.dimension_key).length &&
        r.dimension_key < cur.dimension_key)
    ) {
      best.set(k, r);
    }
  }
  return new Set(best.values());
}

/* ----------------------------------------------------------------- CSV */

/**
 * A text cell a spreadsheet will not run as a formula. Prefixing with an
 * apostrophe is the OWASP-recommended neutraliser; it is applied to text
 * fields only, so a negative number stays a number.
 */
export function safeText(s) {
  if (s === null || s === undefined) return "";
  const str = String(s);
  return /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
}

/** RFC 4180: quote a field holding a comma, quote or line break. */
function field(s) {
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** A number written exactly as stored: shortest round-trip form. */
function num(v) {
  return v === null || v === undefined || Number.isNaN(v) ? "" : String(v);
}

export function toCsv(columns, rows) {
  const lines = [columns.map((c) => field(c.name)).join(",")];
  for (const row of rows) {
    lines.push(
      columns
        .map((c, i) => (c.numeric ? num(row[i]) : field(safeText(row[i]))))
        .join(","),
    );
  }
  // BOM so Excel reads UTF-8 (Devanagari names) without an import dialog;
  // CRLF as RFC 4180 specifies.
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

/* ---------------------------------------------------------------- main */

async function main() {
  const [
    places,
    observations,
    indicators,
    units,
    datasets,
    licences,
    members,
    publishManifest,
  ] = await Promise.all([
    read("places.parquet"),
    read("observations.parquet"),
    read("indicators.parquet"),
    read("units.parquet"),
    read("datasets.parquet"),
    read("licences.parquet"),
    read("dimension_members.parquet"),
    JSON.parse(fs.readFileSync(path.join(DIST, "manifest.json"), "utf8")),
  ]);

  const placeById = new Map(places.map((p) => [p.place_id, p]));
  const unitById = new Map(units.map((u) => [u.unit_id, u]));
  const datasetById = new Map(datasets.map((d) => [d.dataset_id, d]));
  const licenceById = new Map(licences.map((l) => [l.licence_id, l]));
  const memberLabel = new Map(
    members.map((m) => [`${m.dimension_id}=${m.member_id}`, m.name_en]),
  );
  const OPEN = new Set(licences.filter((l) => l.spdx_id).map((l) => l.licence_id));

  const licenceLabel = (id) =>
    OPEN.has(id) ? licenceById.get(id).name : "No open licence stated";

  /** District (or province) a place sits in, to tell 22 shared names apart. */
  const parentName = (p) =>
    p.parent_place_id ? (placeById.get(p.parent_place_id)?.name_en ?? "") : "";

  // Group by indicator and level.
  const groups = new Map();
  for (const o of observations) {
    const place = o.place_id ? placeById.get(o.place_id) : null;
    if (!place) continue;
    const level = LEVEL_OF[place.place_type];
    if (!level) continue;
    const key = `${o.indicator_id}|${level}`;
    const g = groups.get(key);
    if (g) g.push(o);
    else groups.set(key, [o]);
  }

  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });

  const statusRank = {
    actual: 0,
    provisional: 1,
    allocation: 2,
    estimate: 3,
    projection: 4,
    forecast: 5,
  };
  const selections = [];
  let totalBytes = 0;

  const indicatorById = new Map(indicators.map((i) => [i.indicator_id, i]));
  const keys = [...groups.keys()].sort((a, b) => {
    const [ia, la] = a.split("|");
    const [ib, lb] = b.split("|");
    return ia.localeCompare(ib) || LEVEL_ORDER.indexOf(la) - LEVEL_ORDER.indexOf(lb);
  });

  for (const key of keys) {
    const [indicatorId, level] = key.split("|");
    const indicator = indicatorById.get(indicatorId);
    if (!indicator) continue;
    const rows = groups.get(key);
    const slug = indicatorId.replace(/_/g, "-");
    const id = `${slug}--${level}`;

    // Totals, per place.
    const byPlace = new Map();
    for (const r of rows) {
      const list = byPlace.get(r.place_id);
      if (list) list.push(r);
      else byPlace.set(r.place_id, [r]);
    }
    const totals = new Set();
    for (const list of byPlace.values()) for (const r of totalsOf(list)) totals.add(r);

    const order = (a, b) => {
      const pa = placeById.get(a.place_id);
      const pb = placeById.get(b.place_id);
      return (
        (pa.ocha_pcode ?? "").localeCompare(pb.ocha_pcode ?? "") ||
        a.place_id.localeCompare(b.place_id) ||
        a.period_start.localeCompare(b.period_start) ||
        (statusRank[a.status] ?? 9) - (statusRank[b.status] ?? 9) ||
        a.dataset_id.localeCompare(b.dataset_id) ||
        a.dimension_key.localeCompare(b.dimension_key)
      );
    };
    const totalRows = rows.filter((r) => totals.has(r)).sort(order);
    const componentRows = rows.filter((r) => !totals.has(r)).sort(order);

    const hasText = rows.some(
      (r) => r.value_text !== null && r.value_text !== undefined,
    );
    const unit = unitById.get(indicator.default_unit_id);

    const base = [
      { name: "place_id" },
      { name: "ocha_pcode" },
      { name: "place_name" },
      { name: "place_name_ne" },
      { name: "place_type" },
      { name: "parent_name" },
      { name: "indicator_id" },
      { name: "period_label" },
      { name: "period_start" },
      { name: "period_end" },
      { name: "period_type" },
      { name: "value", numeric: true },
      ...(hasText ? [{ name: "value_text" }] : []),
      { name: "unit" },
      { name: "status" },
      { name: "dataset_id" },
      { name: "publisher" },
      { name: "licence" },
    ];

    const cells = (r, dims, withKind) => {
      const p = placeById.get(r.place_id);
      const d = datasetById.get(r.dataset_id);
      const u = unitById.get(r.unit_id) ?? unit;
      const out = [
        r.place_id,
        p.ocha_pcode ?? "",
        p.name_en,
        p.name_ne ?? "",
        p.place_type,
        parentName(p),
        r.indicator_id,
        periodLabel(r),
        r.period_start,
        r.period_end ?? "",
        r.period_type,
        r.value_numeric,
        ...(hasText ? [r.value_text ?? ""] : []),
        u?.name_en ?? r.unit_id ?? "",
        r.status,
        r.dataset_id,
        d?.publisher_name_en ?? "Attribution unavailable",
        licenceLabel(d?.licence_id),
      ];
      if (dims) {
        const members = Object.fromEntries(
          r.dimension_key === "none"
            ? []
            : r.dimension_key
                .split("|")
                .map((p) => [p.slice(0, p.indexOf("=")), p.slice(p.indexOf("=") + 1)]),
        );
        for (const dim of dims) {
          const m = members[dim] ?? "";
          out.push(m, m ? (memberLabel.get(`${dim}=${m}`) ?? m) : "");
        }
        if (withKind) out.push(totals.has(r) ? "total" : "component");
      }
      return out;
    };

    const summarise = (list) => {
      const periods = [...new Set(list.map((r) => r.period_start))].sort();
      const labelOf = new Map(list.map((r) => [r.period_start, periodLabel(r)]));
      return {
        rows: list.length,
        places: new Set(list.map((r) => r.place_id)).size,
        periods: periods.map((p) => labelOf.get(p)),
        statuses: [...new Set(list.map((r) => r.status))].sort(
          (a, b) => (statusRank[a] ?? 9) - (statusRank[b] ?? 9),
        ),
        datasets: [...new Set(list.map((r) => r.dataset_id))].sort(),
        missing: list.filter(
          (r) => r.value_numeric === null && (r.value_text ?? null) === null,
        ).length,
      };
    };

    const write = (name, list, dims, withKind) => {
      const columns = [
        ...base,
        ...(dims ?? []).flatMap((d) => [{ name: d }, { name: `${d}_label` }]),
        ...(withKind ? [{ name: "row_kind" }] : []),
      ];
      const csv = toCsv(
        columns,
        list.map((r) => cells(r, dims, withKind)),
      );
      const bytes = Buffer.byteLength(csv);
      if (bytes > MAX_FILE_BYTES) {
        throw new Error(
          `[build-exports] ${name}.csv is ${bytes} bytes, over the ${MAX_FILE_BYTES} limit`,
        );
      }
      fs.writeFileSync(path.join(OUT, `${name}.csv`), csv);
      totalBytes += bytes;
      return { ...summarise(list), csv: `${name}.csv`, bytes };
    };

    const dimsOf = (list) =>
      [
        ...new Set(
          list.flatMap((r) =>
            specific(r.dimension_key).map((p) => p.slice(0, p.indexOf("="))),
          ),
        ),
      ].sort();
    // A total published under a specific member (a local government's
    // household population, a constituency winner's party) carries that
    // member as a column, so the file says what it holds.
    const total = totalRows.length
      ? write(id, totalRows, dimsOf(totalRows), false)
      : null;

    let breakdown = null;
    if (componentRows.length) {
      const all = [...totalRows, ...componentRows].sort(order);
      const dims = [
        ...new Set(
          all.flatMap((r) =>
            r.dimension_key === "none"
              ? []
              : r.dimension_key.split("|").map((p) => p.slice(0, p.indexOf("="))),
          ),
        ),
      ].sort();
      breakdown = {
        ...write(`${id}--breakdown`, all, dims, true),
        dimensions: dims,
      };
    }

    selections.push({
      id,
      indicatorId,
      slug,
      name: indicator.name_en,
      topicId: indicator.topic_id ?? null,
      level,
      levelLabel: LEVELS[level].label,
      levelPlural: LEVELS[level].plural,
      unit: unit?.name_en ?? null,
      additive: Boolean(indicator.is_additive),
      hasText,
      publishedAs: [
        ...new Set(totalRows.map((r) => specific(r.dimension_key).join("|"))),
      ]
        .filter(Boolean)
        .sort(),
      total,
      breakdown,
    });
  }

  const manifest = {
    note: "Generated by web/scripts/build-exports.mjs from publish/dist. Do not edit.",
    published: publishManifest.generated_at ?? null,
    selections,
  };
  fs.writeFileSync(path.join(OUT, "manifest.json"), JSON.stringify(manifest, null, 1));

  console.log(
    `[build-exports] ${selections.length} selections, ${(totalBytes / 1024 / 1024).toFixed(1)} MB in public/data/exports`,
  );
}

// Run when executed, not when imported by a test.
if (import.meta.url === `file://${process.argv[1]}`) {
  await main();
}

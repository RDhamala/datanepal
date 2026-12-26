import fs from "node:fs";
import path from "node:path";

// One private file per page. Neither the browser nor each static worker
// should have to import every place's detailed census breakdowns.
export function writeProfileTables(dir, profiles, observations, members, datasets, held = new Set()) {
  const byPlace = new Map(profiles.map((p) => [p.id, new Map()]));
  const labels = new Map(members.map((m) => [m.dimension_id + "=" + m.member_id, m]));
  const sources = new Map(datasets.map((d) => [d.dataset_id, {
    dataset: d.dataset_id, publisher: d.publisher_name_en, url: d.url, licence: d.licence_id,
  }]));

  for (const o of observations) {
    const tables = byPlace.get(o.place_id);
    if (!tables) continue;
    const { indicator_id: id, dataset_id: dataset, period_start: start, status } = o;
    // A dataset that draws its own section is not repeated in these tables.
    const census = !held.has(id) && dataset === "nso-nphc-2021" && status === "actual" && start.startsWith("2021-");
    const projection = id === "population" && dataset === "cod-ps-npl" && status === "projection";
    const fiscal = o.period_type === "fiscal_year" &&
      (id === "local_government_expenditure" || id === "federal_transfers_to_local_governments");
    if (!census && !projection && !fiscal) continue;
    const key = [id, start, status, dataset].join("/");
    const source = sources.get(dataset);
    if (!source || !Number.isFinite(o.value_numeric)) throw new Error("Invalid profile cell " + key);
    if (!tables.has(key)) tables.set(key, {
      id, start, status, source, unit: o.unit_id, cells: new Map(),
    });
    const { cells } = tables.get(key);
    // The published tables have one non-total category per row, with
    // optional sex columns. Reject new shapes instead of merging cells.
    const dims = o.dimension_key.split("|");
    const sex = dims.find((d) => d.startsWith("sex="))?.slice(4) ?? "all";
    const group = dims.filter((d) => !d.startsWith("sex=") && d !== "none" &&
      !d.endsWith("=all") && d !== "residence_type=household");
    const member = group[0] ?? "all";
    const meta = labels.get(member);
    if (group.length > 1 || (group.length && !meta) || !["all", "female", "male"].includes(sex))
      throw new Error("Unknown breakdown " + key + "/" + o.dimension_key);
    const prefix = member.startsWith("age_band=") ? "Age " : "";
    const offset = member.startsWith("grant_type=") ? 50 : member.startsWith("residence_type=") ? 100 : 0;
    if (!cells.has(member)) cells.set(member, {
      member, label: meta ? prefix + meta.name_en : "Total",
      order: meta ? offset + 1 + meta.sort_order : 0,
    });
    const row = cells.get(member);
    if (sex in row) throw new Error("Duplicate profile cell " + key + "/" + o.dimension_key);
    row[sex] = o.value_numeric;
  }

  fs.mkdirSync(dir, { recursive: true });
  for (const [place, tables] of byPlace) {
    const result = Array.from(tables.values(), ({ cells, ...table }) => {
      const rows = [...cells.values()].sort((a, b) => a.order - b.order);
      const split = rows.some((r) => r.female != null || r.male != null);
      if (rows[0].member !== "all" || rows.some((r) => r.all == null ||
        (split && (r.female == null || r.male == null))))
        throw new Error("Incomplete breakdown " + place + "/" + table.id);
      return { ...table, rows };
    });
    if (new Set(result.map((t) => t.id)).size !== 32)
      throw new Error("Check indicator coverage in " + place);
    fs.writeFileSync(path.join(dir, place + ".json"), JSON.stringify(result));
  }
}

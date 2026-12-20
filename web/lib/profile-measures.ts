import { asPercentValue } from "./format";
import { compact } from "./search-normalize.mjs";

export const topics = [
  { name: "Literacy", measures: ["literacy", "female", "male"], section: "education" },
  { name: "Homes", measures: ["water", "internet", "lighting"], section: "households" },
  { name: "Work", measures: ["work"], section: "work" },
  { name: "Abroad", measures: ["abroad"], section: "abroad" },
  { name: "Grants", measures: [], section: "budget" },
] as const;

export type Measure = (typeof topics)[number]["measures"][number];
export type ProfileRow = {
  id: string;
  level: number;
  name: string;
  parent: string;
  type: string;
  ne: string | null;
  aliases: string[];
  values: Record<Measure, number[]>;
};

export function profileName(row: ProfileRow) {
  if (row.level === 1) return row.name + " Province";
  if (row.level === 2) return row.name + " District";
  if (row.level === 3 && row.parent === row.name) {
    const suffix: Record<string, string> = {
      rural_municipality: "Rural Municipality",
      municipality: "Municipality",
      metropolitan: "Metropolitan City",
      sub_metropolitan: "Sub-Metropolitan City",
    };
    return row.name + " " + suffix[row.type];
  }
  return row.name;
}

export function rate(row: ProfileRow, measure: Measure) {
  const [count, total] = row.values[measure];
  return asPercentValue(count / total);
}

export function difference(value: number, reference: number, name: string) {
  const gap = Math.abs(value - reference);
  if (gap < 0.05) return "Within 0.1 percentage point of " + name + ".";
  const n = gap.toFixed(1);
  const printed = Math.abs(Number(value.toFixed(1)) - Number(reference.toFixed(1)));
  const about = printed.toFixed(1) === n ? "" : "About ";
  return (
    about +
    n +
    (n === "1.0" ? " percentage point " : " percentage points ") +
    (value > reference ? "above " : "below ") +
    name +
    "."
  );
}

export function peerLabel(row: ProfileRow) {
  return (
    profileName(row) + ", " + row.parent + (row.level === 2 ? " Province" : " District")
  );
}

export function peersForPlace(rows: ProfileRow[], place: ProfileRow, query: string) {
  const terms = query.trim().split(/\s+/).map(compact);
  return rows
    .filter((r) => {
      if (r.level !== place.level || r.id === place.id) return false;
      const text = [peerLabel(r), r.ne, ...r.aliases].map(compact).join(" ");
      return terms.every((word) => text.includes(word));
    })
    .sort(
      (a, b) =>
        Number(b.parent === place.parent) - Number(a.parent === place.parent) ||
        peerLabel(a).localeCompare(peerLabel(b), "en"),
    );
}

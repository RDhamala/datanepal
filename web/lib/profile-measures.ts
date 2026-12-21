import { ordinal } from "../components/kit/ordinal";
import { asPercentValue } from "./format";
import { compact } from "./search-normalize.mjs";

export const people = ["literacy", "work", "abroad", "disability"] as const;
export const homes = ["internet", "water", "lighting", "toilet", "wood"] as const;
export const measures = [...people, ...homes, "female", "male"] as const;
export type Measure = (typeof measures)[number];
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

const PEERS: Record<number, string> = {
  1: "provinces",
  2: "districts",
  3: "local governments",
};

/**
 * Where a place stands among every place at its own level, counted from the
 * nearer end: "31st highest of 77 districts", "150th lowest of 753 local
 * governments", "Highest of 7 provinces".
 *
 * Ranked on the exact share, not the printed one, and tied places share a
 * rank (competition ranking: 1, 2, 2, 4), so two places printed at the same
 * value never read as one above the other on a guess. Worded as "highest"
 * rather than "best" because none of these shares is good or bad on its own:
 * more firewood is a fact about cooking, not a score. Returns null for Nepal,
 * which has no peers, and for a share with no denominator.
 */
export function rankAmong(
  rows: ProfileRow[],
  place: ProfileRow,
  measure: Measure,
): { rank: number; of: number; short: string; kind: string; text: string } | null {
  const share = (r: ProfileRow) => {
    const [count, total] = r.values[measure] ?? [];
    return total ? count / total : null;
  };
  const own = share(place);
  const kind = PEERS[place.level];
  if (own === null || !kind) return null;
  const peers = rows.map((r) => (r.level === place.level ? share(r) : null));
  const valid = peers.filter((v): v is number => v !== null);
  const rank = valid.filter((v) => v > own).length + 1;
  const of = valid.length;
  const below = valid.filter((v) => v < own).length;
  // Counted from whichever end is nearer: "150th lowest" reads at a glance
  // where "604th highest of 753" has to be worked out.
  const fromBottom = below + 1;
  const short =
    rank === 1
      ? `Highest of ${of}`
      : below === 0
        ? `Lowest of ${of}`
        : rank <= fromBottom
          ? `${ordinal(rank)} highest of ${of}`
          : `${ordinal(fromBottom)} lowest of ${of}`;
  return { rank, of, short, kind, text: `${short} ${kind}` };
}

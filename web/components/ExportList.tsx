import { ExportFinder } from "./ExportFinder";
import { manifest } from "@/lib/data";
import { exportAnchor, exportSelections, type ExportSelection } from "@/lib/exports";
import { formatNumber } from "@/lib/format";
import { licenceText } from "@/lib/licence";
import { CopyLink } from "@/components/kit/CopyLink";

/**
 * Every measure's CSV, by level of geography, for the catalogue.
 *
 * A chart's "Get data" link lands on one of these rows (`#export-<id>`), and
 * the row keeps together what the file needs to be used correctly: who
 * produced it, where its caveats are, its licence, the periods and statuses
 * it holds, and what a level's totals actually are. Render the rows on the
 * server so the complete catalogue is available before filtering starts.
 */
export function ExportList() {
  const sources = new Map(manifest().sources.map((s) => [s.dataset_id, s]));
  const byIndicator = new Map<string, ExportSelection[]>();
  for (const s of exportSelections()) {
    const list = byIndicator.get(s.indicatorId);
    if (list) list.push(s);
    else byIndicator.set(s.indicatorId, [s]);
  }
  const groups = [...byIndicator.values()].sort((a, b) =>
    a[0].name.localeCompare(b[0].name),
  );

  return (
    <ExportFinder
      groups={groups.map((list) => ({
        id: list[0].indicatorId,
        name: list[0].name,
        content: (
          <>
            <h3 className="text-ink m-0 text-[15px] font-medium">
              <a href={`/indicators/${list[0].slug}/`} className="text-ink">
                {list[0].name}
              </a>
              {list[0].unit && (
                <span className="text-ink-faint text-[13px] font-normal">
                  {" "}
                  · {list[0].unit}
                </span>
              )}
            </h3>
            <ul className="m-0 mt-2 list-none space-y-1 p-0">
              {list.map((s) => (
                <Row key={s.id} s={s} sources={sources} />
              ))}
            </ul>
          </>
        ),
      }))}
    />
  );
}

function Row({
  s,
  sources,
}: {
  s: ExportSelection;
  sources: Map<string, ReturnType<typeof manifest>["sources"][number]>;
}) {
  const file = s.total ?? s.breakdown!;
  const datasets = [
    ...new Set([...(s.total?.datasets ?? []), ...(s.breakdown?.datasets ?? [])]),
  ];
  const coverage = `${formatNumber(file.places)} ${
    file.places === 1 ? s.levelLabel.toLowerCase() : s.levelPlural
  }`;
  const periods =
    file.periods.length === 1
      ? file.periods[0]
      : `${file.periods[0]} to ${file.periods.at(-1)} (${file.periods.length} periods)`;
  const notes = notesFor(s);

  // Text is built as whole strings: interpolated JSX children each cost a
  // `<!-- -->` separator in the HTML, and 96 rows of them added up.
  const summary = [
    s.level === "country" ? null : coverage,
    periods,
    file.statuses.map(statusWord).join(", "),
  ]
    .filter(Boolean)
    .map((x) => ` · ${x}`)
    .join("");
  const by = s.breakdown
    ? ` · Breakdown by ${s.breakdown.dimensions.map(words).join(", ")}`
    : "";

  return (
    <li id={exportAnchor(s.id)} className="exp-row">
      <div className="exp-line">
        <span>
          <b className="font-medium">{s.levelLabel}</b>
          <span className="text-ink-soft">{summary}</span>
        </span>
        <span className="exp-files">
          {s.total && <a href={`/data/exports/${s.total.csv}`}>{"CSV"}</a>}
          {s.total && (
            <span className="text-ink-faint">{` ${sizeOf(s.total.bytes)}`}</span>
          )}
          {s.total && s.breakdown && " · "}
          {s.breakdown && (
            <a href={`/data/exports/${s.breakdown.csv}`}>
              {s.total ? "Breakdown CSV" : "CSV, breakdown only"}
            </a>
          )}
          {s.breakdown && (
            <span className="text-ink-faint">{` ${sizeOf(s.breakdown.bytes)}`}</span>
          )}
        </span>
      </div>
      <div className="exp-meta">
        {datasets.map((id, i) => {
          const src = sources.get(id);
          const who = `${i > 0 ? "; " : ""}${
            src?.publisher ?? "Attribution unavailable"
          } (${licenceText(src?.licence ?? "unknown")}), `;
          return (
            <span key={id}>
              {who}
              <a href={`#${id}`}>{"source and caveats"}</a>
            </span>
          );
        })}
        {by}
        <CopyLink href={`#${exportAnchor(s.id)}`} className="ml-3" />
      </div>
      {notes.length > 0 && <p className="exp-note">{notes.join(" ")}</p>}
    </li>
  );
}

/** What a reader must know before summing or charting this file. */
function notesFor(s: ExportSelection): string[] {
  const notes: string[] = [];
  const statuses = new Set([
    ...(s.total?.statuses ?? []),
    ...(s.breakdown?.statuses ?? []),
  ]);
  if (s.publishedAs.includes("residence_type=household")) {
    notes.push(
      "Totals at this level are people living in households: the census publishes the institutional population (barracks, hostels, prisons) for districts only, so it is not in any local government's figure.",
    );
  } else if (s.publishedAs.length && !s.hasText) {
    notes.push(`Totals at this level are published as ${s.publishedAs.join(", ")}.`);
  }
  if (!s.total) {
    notes.push(
      "No total is published at this level; the file holds the parts, which are not a total of anything unless the source says so.",
    );
  }
  if (statuses.has("allocation") && statuses.has("actual")) {
    notes.push(
      "Budget allocations (Ministry of Finance) and releases (FCGO) are separate rows: filter on status before comparing years.",
    );
  }
  if (statuses.has("projection") && statuses.has("actual")) {
    notes.push(
      "Census counts and later projections are separate rows: filter on status. A projection is not a count.",
    );
  }
  return notes;
}

const STATUS: Record<string, string> = {
  actual: "actual",
  provisional: "provisional",
  allocation: "budget allocation",
  estimate: "estimate",
  projection: "projection",
  forecast: "forecast",
};
const statusWord = (s: string) => STATUS[s] ?? s;
const words = (id: string) => id.replace(/_/g, " ");

function sizeOf(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

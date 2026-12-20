import { SectionTabs } from "@/components/kit/PlaceNav";
import type { Metadata } from "next";
import { indicators, manifest, topics } from "@/lib/data";
import { formatNumber } from "@/lib/format";
import { licenceText } from "@/lib/licence";
import { DatasetTable, type DatasetRow } from "@/components/DatasetTable";
import { ExportHashNotice } from "@/components/ExportHashNotice";
import { ExportList } from "@/components/ExportList";
import { KitTable } from "@/components/kit/ChartFrame";
import { PageHead } from "@/components/kit/PageHead";
import { Section } from "@/components/kit/Section";
import { SourceDetail } from "@/components/viz/SourceLine";

export const metadata: Metadata = {
  title: "Data catalogue",
  description:
    "The source datasets behind DataNepal and the tables published from them, with publisher, acquisition path, licence and reuse terms.",
};

/*
  Datasets, Phase 4 of the December 2026 UI plan.

  The sources as one sortable table, filterable by topic and coverage; the
  full provenance of each below it, one disclosure per dataset; then the
  tables DataNepal publishes from them, with their computed licence.
  Attribute the publisher, not the platform a copy came from: the provenance
  block states both.

  The one page that links the files. Reader pages -- places, topics,
  indicators, the home page -- offer no downloads and their charts carry no
  CSV button; a reader who wants the data comes here, where each table sits
  beside its licence and the provenance that licence depends on. Before
  this, the files were served at /data/ with nothing linking them, while
  the About page promised downloadable data and a downloadable revision
  history. check-index-pages holds the line: /data/ links on this page
  only.
*/

const COVERAGE: Record<string, [string, number]> = {
  country: ["Nepal", 0],
  province: ["To province", 1],
  district: ["To district", 2],
  municipality: ["To local government", 3],
  mixed: ["All levels", 4],
};

export default async function DatasetsIndex() {
  const m = manifest();
  const [inds, ts] = await Promise.all([indicators(), topics()]);
  const topicName = new Map(ts.map((t) => [t.topic_id, t.name_en]));

  const rows: DatasetRow[] = m.sources.map((s) => {
    const own = inds.filter((i) => i.dataset_id === s.dataset_id);
    const topicIds = [...new Set(own.map((i) => i.topic_id))];
    const [coverage, coverageRank] = COVERAGE[s.geographic_granularity ?? ""] ?? [
      s.geographic_granularity ?? "Not stated",
      5,
    ];
    return {
      id: s.dataset_id,
      // Every dataset here is about Nepal; the prefix only pushes the
      // distinguishing words out of view.
      title: s.title.replace(/^Nepal\s+[—-]\s+/, "").replace(/\s+—\s+/, ": "),
      publisher: s.publisher,
      licence: licenceText(s.licence),
      vintage: s.vintage,
      coverage,
      coverageRank,
      indicators: own.length,
      topics: topicIds.map((id) => ({ id, name: topicName.get(id) ?? id })),
      retrieved: s.retrieved,
      url: s.url,
    };
  });
  const usedTopics = ts
    .filter((t) => rows.some((r) => r.topics.some((x) => x.id === t.topic_id)))
    .map((t) => ({ id: t.topic_id, name: t.name_en }));

  return (
    <div className="space-y-16">
      <PageHead
        crumbs={[{ name: "Nepal", href: "/" }]}
        title="Data catalogue"
        titleNe="डेटासेट सूची"
        lede={`${m.sources.length} source datasets and ${m.table_count} published tables. Find a measure, download its data or check who published it.`}
      />
      <SectionTabs
        sections={[
          { id: "exports", label: "Downloads" },
          { id: "sources", label: "Sources" },
          { id: "provenance", label: "Methods and licences" },
          { id: "tables", label: "Published tables" },
        ]}
      />

      <ExportHashNotice />

      <Section
        id="exports"
        title="Download by measure"
        sub="Choose a geographic level to download a CSV with all published periods, sources and licences."
      >
        <details className="download-help">
          <summary>How to read totals and breakdowns</summary>
          <p>
            Values are unrounded. Totals and breakdowns are separate files. In a
            breakdown, use <code>row_kind</code> to separate totals from components.
            Adding both counts the same values twice.
          </p>
        </details>
        <ExportList />
      </Section>

      <Section id="sources" title="Source datasets">
        <DatasetTable rows={rows} topics={usedTopics} />
      </Section>

      <Section
        id="provenance"
        title="Data sources"
        sub="Who published each source, how DataNepal obtained it, its licence and its caveats."
      >
        <ul className="m-0 list-none p-0">
          {m.sources.map((s) => (
            <li
              key={s.dataset_id}
              id={s.dataset_id}
              className="border-line scroll-mt-24 border-b"
            >
              <details className="group">
                <summary className="flex cursor-pointer list-none items-baseline justify-between gap-4 py-3">
                  <span className="text-ink text-[15px] font-medium">
                    <span
                      aria-hidden
                      className="text-ink-faint mr-2 inline-block transition-transform group-open:rotate-90"
                    >
                      ›
                    </span>
                    {s.title.replace(/^Nepal\s+[—-]\s+/, "").replace(/\s+—\s+/, ": ")}
                  </span>
                  <span className="text-ink-faint font-mono text-[11px]">
                    {s.dataset_id}
                  </span>
                </summary>
                <div className="pb-5 pl-5">
                  <SourceDetail s={s} />
                </div>
              </details>
            </li>
          ))}
        </ul>
      </Section>

      <Section
        id="tables"
        title="Published tables"
        sub="What DataNepal derives from those sources, as files you can download. A table's licence is the most restrictive of its inputs; credit the publishers listed with it."
      >
        <div className="overflow-x-auto">
          <div className="min-w-[40rem]">
            <KitTable
              caption="Published tables, with row count, licence and files"
              columns={[
                { label: "Table" },
                { label: "Rows", numeric: true },
                { label: "Licence" },
                { label: "Files" },
              ]}
              rows={m.tables.map((t) => ({
                key: t.table,
                cells: [
                  <span key="t">
                    <span className="text-ink font-medium">{t.title}</span>
                    <span className="text-ink-faint block font-mono text-[11px]">
                      {t.table}
                    </span>
                  </span>,
                  formatNumber(t.row_count),
                  licenceText(t.effective_licence),
                  <Files key="f" parquet={t.parquet} json={t.json} bytes={t.bytes} />,
                ],
              }))}
            />
          </div>
        </div>
        {m.history && (
          <p className="text-ink-faint mt-4 text-[13px]">
            Revision history: {formatNumber(m.history.row_count)} rows, each value
            change kept with the date it was superseded.{" "}
            <Files parquet={m.history.parquet} bytes={m.history.bytes} />
          </p>
        )}
      </Section>
    </div>
  );
}

/** File links for one table. Parquet always, with its size (the manifest's
    bytes is the Parquet file); JSON only where the export wrote one -- the
    small reference tables, not the fact tables. */
function Files({
  parquet,
  json,
  bytes,
}: {
  parquet?: string | null;
  json?: string | null;
  bytes?: number | null;
}) {
  if (!parquet && !json) return null;
  return (
    <span className="font-mono text-[12px] whitespace-nowrap">
      {parquet && <a href={`/data/${parquet}`}>Parquet</a>}
      {parquet && bytes ? (
        <span className="text-ink-faint"> {sizeOf(bytes)}</span>
      ) : null}
      {parquet && json && " · "}
      {json && <a href={`/data/${json}`}>JSON</a>}
    </span>
  );
}

function sizeOf(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

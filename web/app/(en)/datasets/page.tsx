import type { Metadata } from "next";
import { indicators, manifest, topics } from "@/lib/data";
import { formatNumber } from "@/lib/format";
import { licenceText } from "@/lib/licence";
import { DatasetTable, type DatasetRow } from "@/components/DatasetTable";
import { KitTable } from "@/components/kit/ChartFrame";
import { PageHead } from "@/components/kit/PageHead";
import { Section } from "@/components/kit/Section";
import { SourceDetail } from "@/components/viz/SourceLine";

export const metadata: Metadata = {
  title: "Datasets",
  description:
    "Source datasets behind DataNepal, with publisher, acquisition path, licence and reuse terms.",
};

/*
  Datasets, Phase 4 of the December 2026 UI plan.

  The sources as one sortable table, filterable by topic and coverage; the
  full provenance of each below it, one disclosure per dataset; then the
  tables DataNepal publishes from them, with their computed licence and
  downloads. Attribute the publisher, not the platform a copy came from:
  the provenance block states both.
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
        title="Datasets"
        titleNe="डेटासेटहरू"
        lede={`${m.sources.length} source datasets and the ${m.table_count} tables published from them. Each records who produced the data and where this copy came from.`}
      />

      <Section id="sources" title="Source datasets">
        <DatasetTable rows={rows} topics={usedTopics} />
      </Section>

      <Section
        id="provenance"
        title="Provenance"
        sub="Publisher, acquisition path, licence and reuse terms for each source."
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
        sub="What DataNepal derives from those sources. A table's licence is the most restrictive of its inputs."
      >
        <div className="overflow-x-auto">
          <div className="min-w-[40rem]">
            <KitTable
              caption="Published tables, with row count, licence and download links"
              columns={[
                { label: "Table" },
                { label: "Rows", numeric: true },
                { label: "Licence" },
                { label: "Download" },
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
                  <span key="d" className="font-mono text-[11px]">
                    {t.parquet && (
                      <a href={`/data/${t.parquet}`} download>
                        parquet
                      </a>
                    )}
                    {t.parquet && t.json && " · "}
                    {t.json && (
                      <a href={`/data/${t.json}`} download>
                        json
                      </a>
                    )}
                  </span>,
                ],
              }))}
            />
          </div>
        </div>
        {m.history && (
          <p className="text-ink-faint mt-4 text-[13px]">
            Revision history: {formatNumber(m.history.row_count)} rows, each value
            change kept with the date it was superseded.{" "}
            <a href={`/data/${m.history.parquet}`} download>
              Download
            </a>
          </p>
        )}
      </Section>
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { metricMapFor, places, provinces, type Place } from "@/lib/data";
import { hrefOf, TYPE_LABEL } from "@/lib/editorial";
import { formatNumber } from "@/lib/format";
import { householdSizeOf, LOCAL_TYPES, peersOf } from "@/lib/place";
import { sourcesOfIndicator } from "@/lib/indicator";
import { Search } from "@/components/Search";
import { PageHead } from "@/components/kit/PageHead";
import { Section } from "@/components/kit/Section";
import { topicColor, topicRamp } from "@/components/kit/topic";
import { ProvinceExplorer } from "@/components/prototype/ProvinceExplorer";
import { ScrollHint } from "@/components/kit/ScrollHint";
import { SourceNote } from "@/components/ui";

export const metadata: Metadata = {
  title: "Places",
  description:
    "Every province, district and local government in Nepal, with population, households and literacy from the 2021 census.",
};

/*
  Places index, Phase 4 of the December 2026 UI plan.

  Search first, because it is the quickest route to any one of 838 pages.
  Then the district map with its ranked list, the seven provinces as a table
  with in-row bars, and the whole hierarchy as a tree. The tree is the only
  place on the site where every local government is one click from an index
  page: 753 links behind seven disclosures, all of them in the HTML for a
  crawler, none of them in the reader's way.
*/

export default async function PlacesIndex() {
  const [all, provs] = await Promise.all([places(), provinces()]);
  const byId = new Map(all.map((p) => [p.place_id, p]));
  const districts = all.filter((p) => p.place_type === "district");
  const locals = all.filter((p) => LOCAL_TYPES.includes(p.place_type));
  const childrenOf = (id: string) =>
    all
      .filter((p) => p.parent_place_id === id)
      .sort((a, b) => a.name_en.localeCompare(b.name_en));

  const [pop, lit, hhSize, map, { sources }] = await Promise.all([
    peersOf("population", "province"),
    peersOf("literacy_rate", "province"),
    householdSizeOf("province"),
    metricMapFor(districts, ["population", "literacy_rate", "households"], {
      maxWidth: 840,
      maxHeight: 560,
    }),
    sourcesOfIndicator(
      ["population", "households", "literacy_rate"],
      ["place_boundaries"],
    ),
  ]);

  const ranked = [...provs].sort(
    (a, b) => (pop.get(b.place_id) ?? 0) - (pop.get(a.place_id) ?? 0),
  );
  const maxPop = Math.max(...ranked.map((p) => pop.get(p.place_id) ?? 0));
  const localsIn = (prov: Place) =>
    locals.filter((l) => {
      const d = l.parent_place_id ? byId.get(l.parent_place_id) : undefined;
      return d?.parent_place_id === prov.place_id;
    }).length;

  return (
    <div className="space-y-16">
      <div className="places-intro">
        <PageHead
          crumbs={[{ name: "Nepal", href: "/" }]}
          title="Places"
          titleNe="स्थानहरू"
          lede={`Browse 7 provinces, 77 districts and ${locals.length} local governments.`}
        />
        <div className="mt-8 max-w-xl">
          <Search
            size="large"
            placeholder="Search in English or Nepali"
            examples={["Pokhara", "Gorkha literacy", "Humla vs Jumla"]}
          />
          <p className="text-ink-faint mt-3 text-[13px]">
            <Link href="/np/" className="text-ink-soft no-underline hover:underline">
              Nepal overview
            </Link>
            {" · "}
            <Link
              href="/compare/"
              className="text-ink-soft no-underline hover:underline"
            >
              Compare places
            </Link>
            {" · "}
            <a href="#districts">District map</a>
            {" · "}
            <a href="#provinces">Province figures</a>
          </p>
        </div>
      </div>

      <Section
        id="every-place"
        title="Browse by province"
        sub="Choose a province, then a district to see its local governments."
      >
        <ul className="province-directory">
          {[...provs]
            .sort((a, b) => a.name_en.localeCompare(b.name_en))
            .map((prov) => (
              <li key={prov.place_id} className="border-line border-b">
                <details className="group" name="province-directory">
                  <summary className="flex cursor-pointer list-none items-baseline justify-between gap-4 py-3">
                    <span className="text-ink text-[15px] font-medium">
                      <span
                        aria-hidden
                        className="text-ink-faint mr-2 inline-block transition-transform group-open:rotate-90"
                      >
                        ›
                      </span>
                      {prov.name_en}
                    </span>
                    <span className="province-count">
                      {childrenOf(prov.place_id).length} districts
                    </span>
                  </summary>
                  <div className="pb-4 pl-5">
                    <p className="mb-3 text-[13px]">
                      <Link href={hrefOf(prov, byId)} className="hit">
                        {prov.name_en} Province page
                      </Link>
                    </p>
                    <ul className="m-0 list-none space-y-3 p-0">
                      {childrenOf(prov.place_id).map((d) => (
                        <li key={d.place_id}>
                          <details className="district-places">
                            <summary>
                              {d.name_en}
                              <span>
                                {
                                  childrenOf(d.place_id).filter((l) =>
                                    LOCAL_TYPES.includes(l.place_type),
                                  ).length
                                }{" "}
                                local governments
                              </span>
                            </summary>
                            <Link prefetch={false} href={hrefOf(d, byId)}>
                              {d.name_en} District profile
                            </Link>
                            <ul className="m-0 mt-1 flex list-none flex-wrap gap-x-3 gap-y-1 p-0 text-[12.5px]">
                              {childrenOf(d.place_id)
                                .filter((l) => LOCAL_TYPES.includes(l.place_type))
                                .map((l) => (
                                  <li key={l.place_id}>
                                    <Link
                                      prefetch={false}
                                      href={hrefOf(l, byId)}
                                      className="text-ink-soft no-underline hover:underline"
                                      title={TYPE_LABEL[l.place_type]}
                                    >
                                      {l.name_en}
                                      <span>{TYPE_LABEL[l.place_type]}</span>
                                    </Link>
                                  </li>
                                ))}
                            </ul>
                          </details>
                        </li>
                      ))}
                    </ul>
                  </div>
                </details>
              </li>
            ))}
        </ul>
      </Section>

      {map && (
        <Section
          id="districts"
          title="All 77 districts"
          sub="2021 census. Switch the measure, or select a district to open it."
        >
          <ProvinceExplorer
            previewRows={6}
            features={map.features}
            metrics={map.metrics}
            rows={districts.map((d) => ({
              placeId: d.place_id,
              name: d.name_en,
              nameNe: d.name_ne,
              href: hrefOf(d, byId),
            }))}
            width={map.width}
            height={map.height}
            noun="districts"
            bins="quantile"
            styles={{
              population: {
                accent: topicColor("population"),
                ramp: topicRamp(),
                topic: "population",
              },
              households: {
                accent: topicColor("population"),
                ramp: topicRamp(),
                topic: "population",
              },
              literacy_rate: {
                accent: topicColor("education"),
                ramp: topicRamp("education"),
                topic: "education",
              },
            }}
          />
        </Section>
      )}

      <Section
        id="provinces"
        title="By province"
        sub="Ranked by population, 2021 census."
      >
        <ScrollHint>
          <table className="province-table">
            <caption className="sr-only">
              The seven provinces, with population, literacy rate, people per household
              and the number of districts and local governments in each
            </caption>
            <colgroup>
              <col className="w-[22%]" />
              <col className="w-[22%]" />
              <col className="w-[22%]" />
              <col />
              <col />
              <col />
            </colgroup>
            <thead>
              <tr className="border-ink text-ink-faint border-b text-left">
                <th scope="col" className="py-2 pr-4 font-normal">
                  Province
                </th>
                <th scope="col" className="py-2 pr-4 font-normal">
                  Population
                </th>
                <th scope="col" className="py-2 pr-4 font-normal">
                  Literacy rate
                </th>
                <th scope="col" className="py-2 pr-4 text-right font-normal">
                  People per household
                </th>
                <th scope="col" className="py-2 pr-4 text-right font-normal">
                  Districts
                </th>
                <th scope="col" className="py-2 text-right font-normal">
                  Local governments
                </th>
              </tr>
            </thead>
            <tbody>
              {ranked.map((p) => {
                const v = pop.get(p.place_id);
                const l = lit.get(p.place_id);
                const h = hhSize.get(p.place_id);
                return (
                  <tr key={p.place_id} className="border-line border-b">
                    <th scope="row" className="py-3 pr-4 text-left font-normal">
                      <Link href={hrefOf(p, byId)} className="hit text-ink font-medium">
                        {p.name_en}
                      </Link>
                      {p.name_ne && (
                        <span lang="ne" className="text-ink-faint ne ml-2 text-[12px]">
                          {p.name_ne}
                        </span>
                      )}
                    </th>
                    <td data-label="Population" className="py-3 pr-4">
                      {v !== undefined && (
                        <Bar
                          text={formatNumber(v)}
                          share={v / maxPop}
                          color={topicColor("population")}
                        />
                      )}
                    </td>
                    <td data-label="Literacy rate" className="py-3 pr-4">
                      {l !== undefined && (
                        <Bar
                          text={`${l.toFixed(1)}%`}
                          share={l / 100}
                          color={topicColor("education")}
                        />
                      )}
                    </td>
                    <td
                      data-label="People per household"
                      className="text-ink-soft tabular py-3 pr-4 text-right"
                    >
                      {h !== undefined ? h.toFixed(2) : "–"}
                    </td>
                    <td
                      data-label="Districts"
                      className="text-ink-soft tabular py-3 pr-4 text-right"
                    >
                      {childrenOf(p.place_id).length}
                    </td>
                    <td
                      data-label="Local governments"
                      className="text-ink-soft tabular py-3 text-right"
                    >
                      {localsIn(p)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </ScrollHint>
      </Section>

      <SourceNote sources={sources} />
    </div>
  );
}

/** A value with a thin bar under it, scaled to the column's maximum. */
function Bar({ text, share, color }: { text: string; share: number; color: string }) {
  return (
    <div className="pr-6">
      <div className="text-ink tabular">{text}</div>
      <div className="bg-surface-sunken mt-1 h-1.5" aria-hidden>
        <div
          className="h-full"
          style={{ width: `${Math.max(share * 100, 1)}%`, background: color }}
        />
      </div>
    </div>
  );
}

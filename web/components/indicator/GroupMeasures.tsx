"use client";

import { useEffect, useState } from "react";
import { Section } from "@/components/kit/Section";
import type { Metric, MetricMapFeature } from "@/components/MetricMap";
import { ProvinceExplorer } from "@/components/prototype/ProvinceExplorer";
import { shareText } from "@/lib/breakdowns";
import { formatNumber } from "@/lib/format";
import { ProvinceBars, SexBars } from "./ProvinceCharts";

/** One place's counts, in the order of `members`. */
export type GroupPlace = {
  id: string;
  name: string;
  total: number;
  women: number;
  /** Null where the source leaves the group out. */
  counts: (number | null)[];
  womenCounts: (number | null)[];
};
type Member = { id: string; name: string };
type District = GroupPlace & { nameNe: string | null; href: string };

/**
 * One group at a time across Nepal, chosen by the reader.
 *
 * A map needs one figure, and for religion no category can stand for the
 * topic. The choice is kept in the address so a copied link opens the same
 * map.
 */
export function GroupMeasures({
  id,
  group,
  prefix,
  absent,
  base,
  members,
  nepal,
  provinces,
  districts,
  map,
  unit,
  accent,
  ramp,
  source,
  year,
}: {
  id: string;
  /** Singular, lower case: "religion". Also the address parameter. */
  group: string;
  /** Reads before the group's name: "Residents recorded as". */
  prefix: string;
  /** What a group the source leaves out reads as. */
  absent?: string;
  base: string;
  members: Member[];
  nepal: GroupPlace;
  provinces: GroupPlace[];
  districts: District[];
  map: {
    features: MetricMapFeature[];
    groups: string[];
    width: number;
    height: number;
  };
  unit: Metric["unit"];
  accent: string;
  ramp: string[];
  source: string;
  year: number;
}) {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get(group);
    const found = members.findIndex((m) => m.id === wanted);
    if (found > 0) setIndex(found);
  }, [group, members]);
  function choose(memberId: string) {
    setIndex(members.findIndex((m) => m.id === memberId));
    const url = new URL(window.location.href);
    url.searchParams.set(group, memberId);
    window.history.replaceState(window.history.state, "", url);
  }

  const member = members[index];
  const label = prefix + " " + member.name;
  const part = (count: number | null, total: number) =>
    count === null ? undefined : (100 * count) / total;
  const share = (p: GroupPlace) => part(p.counts[index], p.total);
  /** Only places with a figure, highest first. */
  const ranked = <T extends GroupPlace>(places: T[]) =>
    places
      .flatMap((place) => {
        const value = share(place);
        return value === undefined ? [] : [{ place, value }];
      })
      .sort((a, b) => b.value - a.value);
  const byDistrict = ranked(districts);
  const high = byDistrict[0];
  const low = byDistrict[byDistrict.length - 1];
  const sexes = provinces
    .flatMap((p) => {
      const all = p.counts[index];
      const count = p.womenCounts[index];
      if (all === null || count === null) return [];
      const female = (100 * count) / p.women;
      const male = (100 * (all - count)) / (p.total - p.women);
      return [{ name: p.name, female, male, gap: Math.abs(female - male) }];
    })
    .sort((a, b) => b.gap - a.gap);

  return (
    <>
      <section aria-labelledby="answer">
        <h2 id="answer" className="sr-only">
          Compare one {group}
        </h2>
        <div className="group-pick">
          <label htmlFor="group-pick">Choose a {group} to compare</label>
          <select
            id="group-pick"
            value={member.id}
            onChange={(e) => choose(e.target.value)}
          >
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
        <div className="headline-share" aria-live="polite">
          <strong>{shareText(share(nepal) ?? 0)}</strong>
          <div>
            <b>{label}</b>
            <p>
              {formatNumber(nepal.counts[index] ?? 0)} of {formatNumber(nepal.total)}{" "}
              {base} · Nepal, {year} census
            </p>
          </div>
        </div>
      </section>
      <Section
        id="districts"
        title={label + " by district"}
        sub={
          high &&
          `From ${shareText(low.value)} in ${low.place.name} to ${shareText(
            high.value,
          )} in ${high.place.name}. Shares are based on ${base} in each district.`
        }
      >
        {/* Equal steps, not equal-sized classes: where most districts record
            nobody, quantiles would shade a zero as if it were a high share. */}
        <ProvinceExplorer
          features={map.features}
          groups={map.groups}
          width={map.width}
          height={map.height}
          metrics={[
            {
              id,
              label,
              unit,
              values: Object.fromEntries(byDistrict.map((r) => [r.place.id, r.value])),
            },
          ]}
          rows={districts.map((d) => ({
            placeId: d.id,
            name: d.name,
            nameNe: d.nameNe,
            href: d.href,
          }))}
          noun="districts"
          source={`${source}, ${year} census`}
          styles={{ [id]: { accent, ramp } }}
          format={shareText}
          absent={absent}
        />
      </Section>
      <ProvinceBars
        accent={accent}
        source={source}
        year={year}
        label={label}
        percent
        share
        nepal={share(nepal)}
        rows={ranked(provinces).map((r) => ({
          id: r.place.id,
          label: r.place.name,
          value: r.value,
          text: shareText(r.value),
        }))}
      />
      {sexes.length > 0 && (
        <SexBars
          accent={accent}
          source={source}
          year={year}
          label={label}
          rows={sexes}
        />
      )}
    </>
  );
}

import { useState } from "react";
import Link from "next/link";
import { ProvinceExplorer } from "@/components/prototype/ProvinceExplorer";
import type { ChildGroup } from "@/lib/editorial";
import { labels } from "@/lib/profile-directory";
import {
  measures,
  profileName,
  rate,
  type Measure,
  type ProfileRow,
} from "@/lib/profile-measures";

export type Local = { href: string; profile: ProfileRow };

export function MeasurePicker({
  value,
  onChange,
}: {
  value: Measure;
  onChange: (m: Measure) => void;
}) {
  return (
    <select
      aria-label="Indicator"
      value={value}
      onChange={(e) => onChange(e.target.value as Measure)}
    >
      {measures.map((k) => (
        <option value={k} key={k}>
          {labels[k][0]}
        </option>
      ))}
    </select>
  );
}

export function LocalRankings({
  locals,
  place,
  measure,
  onChange,
  map,
  district,
}: {
  locals: Local[];
  place: ProfileRow;
  measure: Measure;
  onChange: (m: Measure) => void;
  map?: ChildGroup["map"];
  district: ProfileRow;
}) {
  const [panel, setPanel] = useState<"Map" | "Rankings">("Map");
  const [order, setOrder] = useState("Highest first");
  const ranked = [...locals].sort(({ profile: a }, { profile: b }) => {
    const gap = rate(b, measure) - rate(a, measure);
    return (
      (order === "A–Z" ? 0 : order === "Highest first" ? gap : -gap) ||
      a.name.localeCompare(b.name, "en")
    );
  });
  const link = (href: string) => href + "?measure=" + measure + "#profile-metrics";
  const values = Object.fromEntries(
    locals.map(({ profile: p }) => [p.id, rate(p, measure)]),
  );
  const percent = map?.metrics.find((m) => m.id === "literacy_rate")?.unit;
  return (
    <section id="local-list" tabIndex={-1}>
      <div className="lp-heading">
        <h2>
          {map ? "Map of " : "Local governments in "}
          {profileName(district)}
        </h2>
        <span>NSO · 2021 census</span>
      </div>
      <div className="lp-line lp-filters">
        <MeasurePicker value={measure} onChange={onChange} />
        {map && (
          <a href="#places" className="lp-charts-link">
            Population &amp; households
          </a>
        )}
        {!map && (
          <select
            aria-label="Sort local governments"
            value={order}
            onChange={(e) => setOrder(e.target.value)}
          >
            {["Highest first", "Lowest first", "A–Z"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        )}
      </div>
      <div className="lp-reference" aria-live="polite">
        <strong>
          {profileName(place)} {rate(place, measure).toFixed(1)}%
        </strong>
        {place.level === 3 && (
          <span>
            {profileName(district)} {rate(district, measure).toFixed(1)}%
          </span>
        )}
        <span>{labels[measure][1]}</span>
      </div>
      {map && (
        <div className="lp-map-switch" role="group" aria-label="Local government view">
          {(["Map", "Rankings"] as const).map((choice) => (
            <button
              key={choice}
              aria-pressed={panel === choice}
              onClick={() => setPanel(choice)}
            >
              {choice}
            </button>
          ))}
        </div>
      )}
      {map ? (
        <ProvinceExplorer
          key={measure}
          mobilePanel={panel}
          features={map.features.map((f) => ({
            ...f,
            href: f.href ? link(f.href) : null,
          }))}
          width={map.width}
          height={map.height}
          metrics={[{ id: measure, label: labels[measure][0], values, unit: percent }]}
          rows={locals.map(({ profile: p, href }) => ({
            placeId: p.id,
            name: p.name,
            nameNe: p.ne,
            href: link(href),
          }))}
          noun="local governments"
          focusId={place.level === 3 ? place.id : undefined}
          previewRows={locals.length}
          styles={{
            [measure]: {
              topic: "population",
              accent: "var(--lp-teal)",
              ramp: [1, 2, 3, 4, 5].map((i) => "var(--color-seq-" + i + ")"),
            },
          }}
        />
      ) : (
        <ol className="lp-ranked">
          {ranked.map(({ profile: p, href }) => {
            const line = (
              <>
                <span>{profileName(p)}</span>
                <span className="lp-track" aria-hidden="true">
                  <i style={{ width: values[p.id] + "%" }} />
                </span>
                <strong>{values[p.id].toFixed(1)}%</strong>
              </>
            );
            return (
              <li key={p.id}>
                {p.id === place.id ? (
                  <span aria-current="page">{line}</span>
                ) : (
                  <Link prefetch={false} href={link(href)}>
                    {line}
                  </Link>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

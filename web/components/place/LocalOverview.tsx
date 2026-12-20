import Link from "next/link";
import { CopyLink } from "@/components/kit/CopyLink";
import {
  PlaceSwitcher,
  SectionTabs,
  type SwitchLevel,
} from "@/components/kit/PlaceNav";
import rows from "@/generated/profile-measures.json";
import { shareOf } from "@/lib/budget";
import type { Budget, Place } from "@/lib/data";
import type { EditorialPlace } from "@/lib/editorial";
import { formatNumber } from "@/lib/format";
import type { Locator } from "@/lib/place";
import { profileName, type ProfileRow } from "@/lib/profile-measures";
import { rupees } from "./BudgetSection";
import { LocalChart } from "./LocalChart";
import { ResidenceNote } from "./ResidenceNote";
import "./local-overview.css";

const byId = new Map<string, ProfileRow>(rows.map((row) => [row.id, row]));
const exact = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

function GrantSummary({
  budget,
  district,
}: {
  budget: Budget | null;
  district: boolean;
}) {
  const latest = budget?.years.at(-1);
  if (!latest || !budget)
    return <p className="lp-body">Grant figures are unavailable for this place.</p>;
  const year = budget.releasedYear;
  const pct = shareOf(budget);
  return (
    <>
      <div className="lp-body">
        <h2>Federal grants</h2>
        <p className="lp-lead">
          {district
            ? "For all local governments in the district"
            : "For this local government"}{" "}
          · {latest.label}
        </p>
        <p>
          <strong>{rupees(latest.allocated)} allocated</strong>
          {latest.released == null ? ". Release data unavailable for this year." : "."}
        </p>
        {year && year.released != null && (
          <figure>
            <figcaption>{year.label} · Allocation and release</figcaption>
            {(
              [
                ["Allocated", year.allocated],
                ["Released", year.released],
              ] as const
            ).map(([label, value]) => (
              <div className="lp-grant" key={label}>
                <span>{label}</span>
                <strong>{rupees(value)}</strong>
                <span className="lp-track" aria-hidden="true">
                  <span
                    style={{
                      width:
                        (value / Math.max(1, year.allocated, year.released!)) * 100 +
                        "%",
                    }}
                  />
                </span>
              </div>
            ))}
            {pct != null && (
              <p className="lp-note">
                The government released {pct.toFixed(1)}% of the amount allocated in{" "}
                {year.label}.
              </p>
            )}
          </figure>
        )}
      </div>
      <details className="lp-counts">
        <summary>Exact amounts and sources</summary>
        <table>
          <caption>Federal grants in rupees</caption>
          <thead>
            <tr>
              <th scope="col">Fiscal year</th>
              <th scope="col">Allocated</th>
              <th scope="col">Released</th>
            </tr>
          </thead>
          <tbody>
            {[...budget.years].reverse().map((y) => (
              <tr key={y.label}>
                <th scope="row">{y.label}</th>
                <td>{exact.format(y.allocated)}</td>
                <td>{y.released == null ? "Unavailable" : exact.format(y.released)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          The Ministry of Finance sets allocations. The Financial Comptroller General
          Office reports releases. Local spending includes other revenue.
        </p>
        <p>
          <a href="#budget">Grant types and spending</a> ·{" "}
          <a href="#sources">Sources</a>
        </p>
      </details>
    </>
  );
}

export function LocalOverview({
  data,
  parent,
  nepal,
  locator,
  href,
  levels,
  budget,
  eyebrow,
  about,
}: {
  data: EditorialPlace;
  parent: Place;
  nepal: Place;
  locator: Locator | null;
  href: (p: Place) => string;
  levels: SwitchLevel[];
  budget: Budget | null;
  eyebrow: string;
  about: React.ReactNode;
}) {
  const { place, ancestors, population, households, areaSqKm, density } = data;
  const row = byId.get(place.place_id)!;
  const district = row.level === 2;
  const districtPlace = district ? place : parent;
  const locals = [...(data.children ?? data.siblings)!.rows].sort((a, b) =>
    a.name.localeCompare(b.name, "en"),
  );
  const path = href(place)
    .replace(/^\/np\//, "")
    .replace(/\/$/, "");
  return (
    <div className="lp">
      <section id="overview" className="lp-head" aria-label="Place overview">
        <div className="lp-id">
          <nav aria-label="Breadcrumb">
            {[...ancestors].reverse().map((p) => (
              <Link key={p.place_id} href={href(p)}>
                {profileName(byId.get(p.place_id)!)}
              </Link>
            ))}
          </nav>
          <div className="lp-name" data-long={/\S{11}/.test(profileName(row))}>
            <div>
              <h1>{profileName(row)}</h1>
              {row.ne && (
                <span className="ne" lang="ne">
                  {row.ne}
                </span>
              )}
            </div>
            {locator && (
              <svg
                viewBox={`0 0 ${locator.width} ${locator.height}`}
                role="img"
                aria-label={locator.label}
              >
                {locator.shapes.map((s) => (
                  <path
                    key={s.id}
                    d={s.d}
                    fill={s.current ? "var(--lp-teal)" : "var(--lp-land)"}
                    stroke="var(--color-surface)"
                    strokeWidth="1.4"
                    vectorEffect="non-scaling-stroke"
                  />
                ))}
              </svg>
            )}
          </div>
          <p>{eyebrow}</p>
        </div>
        <div className="lp-stats">
          <p className="lp-kicker">2021 census</p>
          <dl className="place-facts">
            <div>
              <dt>
                <a href="#population">Population</a>
              </dt>
              <dd>{formatNumber(population?.total)}</dd>
            </div>
            <div>
              <dt>
                <a href="#households">Households</a>
              </dt>
              <dd>{formatNumber(households?.value)}</dd>
            </div>
            <div>
              <dt>People per household</dt>
              <dd>
                {population && households?.value
                  ? (population.total / households.value).toFixed(2)
                  : "—"}
              </dd>
            </div>
          </dl>
        </div>
      </section>
      <div className="lp-layout">
        <div>
          <LocalChart
            key={row.id}
            place={row}
            parent={byId.get(parent.place_id)!}
            nepal={byId.get(nepal.place_id)!}
          >
            <GrantSummary budget={budget} district={district} />
          </LocalChart>
          {district ? (
            <ResidenceNote place={place} mode="children" className="lp-coverage" />
          ) : (
            <p className="lp-coverage">
              Local population counts cover private households. District totals also
              include people living in institutions.
            </p>
          )}
          <div className="lp-actions">
            <a href="#local-list">{locals.length} local governments</a>
            <Link href={"/compare/?p=" + encodeURI(path)}>Compare more indicators</Link>
            <CopyLink label="Copy link" />
          </div>
          <details className="lp-extra">
            <summary>Change place</summary>
            <PlaceSwitcher levels={levels} />
          </details>
          <details className="lp-extra">
            <summary>About this place</summary>
            {about}
            {areaSqKm != null && (
              <p>
                Area {formatNumber(Math.round(areaSqKm))} km²
                {density != null
                  ? " · " + formatNumber(Math.round(density)) + " people per km²"
                  : ""}
              </p>
            )}
            {place.ocha_pcode === "NP0554402" && (
              <a href="https://paribartanmun.gov.np/local-level-profile/">
                Nepali name from the rural municipality
              </a>
            )}
          </details>
        </div>
        <aside
          className="lp-panel lp-local"
          id="local-list"
          aria-label="Explore the district"
        >
          <p className="lp-kicker">Explore the district</p>
          <h2>
            {district ? (
              profileName(row)
            ) : (
              <Link href={href(parent)}>{districtPlace.name_en} District</Link>
            )}
          </h2>
          <p>
            {locals.length} local governments · <a href="#places">Map and rankings</a>
          </p>
          <ul>
            {locals.map((p) => (
              <li key={p.placeId}>
                {p.placeId === row.id ? (
                  <span aria-current="page">
                    {profileName(row)} <small>Here</small>
                  </span>
                ) : (
                  <Link prefetch={false} href={p.href}>
                    {profileName(byId.get(p.placeId)!)}
                    <span aria-hidden="true">›</span>
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </div>
  );
}

export function ProfileBody({
  children,
  sections,
}: {
  children: React.ReactNode;
  sections: { id: string; label: string }[] | null;
}) {
  const content = <div className="place-content">{children}</div>;
  if (!sections) return content;
  return (
    <details className="lp-full">
      <summary>All charts, maps and sources</summary>
      <SectionTabs sections={sections} profile />
      {content}
    </details>
  );
}

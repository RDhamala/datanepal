import fs from "node:fs";
import path from "node:path";
import Link from "@/components/kit/Link";
import { CopyLink } from "@/components/kit/CopyLink";
import { PlaceSwitcher, type SwitchLevel } from "@/components/kit/PlaceNav";
import rows from "@/generated/profile-measures.json";
import { constituencyResults, places } from "@/lib/data";
import type { Budget, Place } from "@/lib/data";
import type { EditorialPlace } from "@/lib/editorial";
import { formatDensity, formatNumber } from "@/lib/format";
import type { Locator } from "@/lib/place";
import {
  homes,
  people,
  profileName,
  rankAmong,
  type Measure,
  type ProfileRow,
} from "@/lib/profile-measures";
import { directory, headline, type Breakdown } from "@/lib/profile-directory";
import { LocalChart } from "./LocalChart";
import { ResidenceNote } from "./ResidenceNote";
import "./local-overview.css";

const byId = new Map<string, ProfileRow>(rows.map((row) => [row.id, row]));

// Keep constituency results at district level. Never send individual names
// or infer a local-government result from constituency boundaries.
async function districtSeats() {
  const [results, all] = await Promise.all([constituencyResults(), places()]);
  const parents = new Map(all.map((p) => [p.place_id, p.parent_place_id]));
  return results.map(({ placeId, name, winner, runnerUp, margin, totalVotes }) => ({
    district: parents.get(placeId),
    name,
    winner,
    runnerUp,
    margin,
    totalVotes,
  }));
}
let seats: ReturnType<typeof districtSeats> | undefined;

export async function LocalOverview({
  data,
  parent,
  nepal,
  locator,
  href,
  levels,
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
  const { place, ancestors, areaSqKm, density } = data;
  const row = byId.get(place.place_id)!;
  const district = row.level === 2;
  const group = (data.children ?? data.siblings)!;
  const tables: Breakdown[] = JSON.parse(
    fs.readFileSync(
      path.join(process.cwd(), "generated", "profiles", row.id + ".json"),
      "utf8",
    ),
  );
  tables.sort((a, b) => b.start.localeCompare(a.start));
  for (const i of directory) headline(i, tables, row);
  // Match the map and benchmark. Local peers come from parent IDs on
  // the geographic spine, never a display-name match.
  const peers = district ? rows : group.rows.map((p) => byId.get(p.placeId)!);
  const ranks: Partial<Record<Measure, { short: string; kind: string }>> = {};
  for (const m of [...people, ...homes]) {
    const r = rankAmong(peers, row, m);
    if (r) ranks[m] = { short: r.short, kind: r.kind };
  }
  const results = (await (seats ??= districtSeats())).filter(
    (s) => s.district === (district ? row.id : parent.place_id),
  );
  return (
    <div className="lp" id="overview">
      <LocalChart
        key={row.id}
        place={row}
        parent={byId.get(parent.place_id)!}
        nepal={byId.get(nepal.place_id)!}
        tables={tables}
        ranks={ranks}
        map={group.map}
        seats={results}
        compareHref={
          "/compare/?p=" +
          encodeURI(
            href(place)
              .replace(/^\/np\//, "")
              .replace(/\/$/, ""),
          )
        }
        locals={group.rows.map((p) => ({
          href: p.href,
          profile: byId.get(p.placeId)!,
        }))}
      >
        <div className="lp-id">
          <div className="lp-line">
            <nav aria-label="Breadcrumb">
              {[...ancestors].reverse().map((p) => (
                <Link
                  key={p.place_id}
                  href={href(p)}
                  aria-label={profileName(byId.get(p.place_id)!)}
                >
                  {p.name_en}
                </Link>
              ))}
            </nav>
            <details className="lp-change">
              <summary>Change place</summary>
              <PlaceSwitcher levels={levels} />
            </details>
          </div>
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

          <div className="lp-meta">
            {areaSqKm != null && (
              <span>
                {formatNumber(Math.round(areaSqKm))} km²
                {density != null ? (
                  <>
                    {" "}
                    · {formatDensity(density)}
                    <span className="lp-density"> people per </span>
                    <span className="lp-per" aria-hidden="true">
                      /
                    </span>
                    km²
                  </>
                ) : (
                  ""
                )}
              </span>
            )}
            <details>
              <summary>About this place</summary>
              <div className="lp-about">
                <p>{eyebrow}</p>
                {about}
                {district ? (
                  <ResidenceNote
                    place={place}
                    mode="children"
                    className="lp-coverage"
                  />
                ) : (
                  <p>
                    Local counts cover private households. District totals also include
                    people living in institutions.
                  </p>
                )}
                {place.ocha_pcode === "NP0554402" && (
                  <a href="https://paribartanmun.gov.np/local-level-profile/">
                    Nepali name from the rural municipality
                  </a>
                )}
                <div className="lp-links">
                  <a href="#sources">Sources and coverage</a>
                  <CopyLink label="Copy link" />
                </div>
              </div>
            </details>
          </div>
        </div>
      </LocalChart>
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
  if (!sections) return <div className="place-content">{children}</div>;

  // Keep the chart markup in the static export. A fragment opens just its
  // own topic below the primary views, including on a direct page load.
  return (
    <div className="place-content lp-panels">
      <noscript>
        <nav aria-label="Profile topics">
          {sections.map(({ id, label }) => (
            <a key={id} href={`#${id}`}>
              {label}
            </a>
          ))}
        </nav>
      </noscript>
      <a className="lp-return" href="#profile-metrics">
        ← Back to profile
      </a>
      {children}
    </div>
  );
}

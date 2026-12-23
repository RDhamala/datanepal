import {
  childrenOf,
  country,
  metricMapFor,
  places,
  populationOf,
  provinces,
  type Place,
} from "@/lib/data";
import { hrefOf } from "@/lib/editorial";
import { formatNumber } from "@/lib/format";
import {
  CHANGE_CLASSES,
  changeClass,
  projectionsFor,
  signed,
  type Outlook,
  type Projections,
} from "@/lib/projections";
import { localOutlookFor } from "@/lib/local-projections";
import { ChartFrame, KitTable } from "@/components/kit/ChartFrame";
import Link from "@/components/kit/Link";
import { Section } from "@/components/kit/Section";
import { fallToRise, readerBlue } from "@/components/kit/topic";
import "@/app/(en)/charts.css";

/*
  Where the National Statistics Office expects the population to go.

  A projection is drawn paler than a count and says "projection" in its key,
  its table and its footer. The one count shown is the 2021 census, and no
  change is stated from it: the office starts from an adjusted 2021 population,
  so the step from the count to 2026 is not all growth. Changes run from 2026.
*/

const SOURCE = "National Statistics Office";
const STATUS = "Projections, medium scenario";
const ABOUT =
  "The office's medium scenario, published in 2025: what the population would be each November if births, deaths and migration follow its assumptions. It starts from the 2021 census adjusted for young children the census missed, so it begins slightly above the count. The further ahead, the less certain.";

const LOCAL_ABOUT =
  "The office's medium scenario for local governments, from its census website. It leaves out people in barracks, hostels, prisons and hospitals, as the census's local counts do. It assumes recent migration continues, and the office asks for caution with local figures. Its figures run to 2051; those after 2036 are too uncertain to show here.";

const LOCAL_CAUTION =
  "Less certain than district figures: a small place’s future depends on who moves.";

type Row<A extends Outlook = Projections> = { place: Place; ahead: A };

const rowsOf = async <A extends Outlook>(
  list: Place[],
  aheadOf: (placeId: string) => Promise<A | null>,
): Promise<Row<A>[]> =>
  (
    await Promise.all(
      list.map(async (place) => ({ place, ahead: await aheadOf(place.place_id) })),
    )
  ).filter((r): r is Row<A> => r.ahead !== null);

const nameOf = (p: Place) =>
  p.place_type === "district"
    ? `${p.name_en} District`
    : p.place_type === "province"
      ? `${p.name_en} Province`
      : p.name_en;
const millions = (n: number) => `${(n / 1e6).toFixed(1)} million`;
const pct = (part: number, whole: number) => (100 * part) / whole;
const most = <A extends Outlook>(rows: Row<A>[]) =>
  [...rows].sort((a, b) => b.ahead.change - a.ahead.change);

const expected = ({ change, first, last }: Outlook) =>
  Math.abs(change) < 1
    ? `About the same in ${last.year} as in ${first.year}.`
    : `Expected to ${change > 0 ? "grow" : "fall"} by ${Math.abs(change).toFixed(1)}% between ${first.year} and ${last.year}.`;

/** The 2021 count, then each fifth year ahead, on one scale from zero. */
async function Ahead({
  place,
  ahead,
  stated = false,
  caution,
  about = ABOUT,
}: Row<Outlook> & { stated?: boolean; caution?: string; about?: string }) {
  const census = await populationOf(place);
  const counted = census?.status === "actual" ? census.total : null;
  const max = Math.max(counted ?? 0, ...ahead.years.map((y) => y.people));
  const width = (n: number) => `${((100 * n) / max).toFixed(1)}%`;
  const title = `Population to ${ahead.last.year}, ${nameOf(place)}`;
  const { scenarios } = ahead;
  return (
    <ChartFrame
      title={title}
      finding={
        [
          // A place page states the change beside the section's heading.
          !stated && expected(ahead),
          scenarios &&
            `The low scenario has ${millions(scenarios.low)} people in ${ahead.last.year} and the high one ${millions(scenarios.high)}.`,
          caution,
        ]
          .filter(Boolean)
          .join(" ") || undefined
      }
      accent={readerBlue}
      source={SOURCE}
      status={STATUS}
      about={about}
      table={
        <KitTable
          caption={title}
          columns={[
            { label: "Year" },
            { label: "People", numeric: true },
            { label: "Kind" },
          ]}
          rows={[
            ...(counted != null
              ? [
                  {
                    key: "2021",
                    cells: ["2021", formatNumber(counted), "Census count"],
                  },
                ]
              : []),
            ...ahead.years.map((y) => ({
              key: String(y.year),
              cells: [String(y.year), formatNumber(y.people), "Projection"],
            })),
          ]}
        />
      }
    >
      <div className="dn-chart">
        <p className="dn-note dn-two-key">
          {counted != null && (
            <>
              <i /> 2021 census{" "}
            </>
          )}
          <i /> Projection
        </p>
        {counted != null && (
          <div className="dn-bar dn-bar-plain dn-bar-years">
            <span>{census!.period}</span>
            <div aria-hidden="true">
              <i style={{ width: width(counted) }} />
            </div>
            <strong>{formatNumber(counted)}</strong>
          </div>
        )}
        {ahead.years.map((y) => (
          <div className="dn-bar dn-bar-years dn-bar-ahead" key={y.year}>
            <span>{y.year}</span>
            <div aria-hidden="true">
              <i style={{ width: width(y.people) }} />
            </div>
            <strong>{formatNumber(y.people)}</strong>
          </div>
        ))}
      </div>
    </ChartFrame>
  );
}

const AGES = [
  { key: "under15", label: "Under 15", color: "#9dbbd6" },
  { key: "working", label: "15 to 64", color: "#d9e3ec" },
  { key: "older", label: "65 and over", color: readerBlue },
] as const;

/** Each year as one bar to 100%, so the shift in ages is what changes. */
function Ages({ place, ahead }: Row) {
  const { first, last } = ahead;
  const title = `Children, working ages and older people, ${nameOf(place)}`;
  const older = [pct(first.older, first.people), pct(last.older, last.people)];
  const crossed = ahead.years.find((y) => y.older > y.under15);
  return (
    <ChartFrame
      title={title}
      finding={`People aged 65 and over go from ${older[0].toFixed(1)}% to ${older[1].toFixed(1)}% of the population${
        crossed && crossed !== first
          ? `, and outnumber children under 15 by ${crossed.year}`
          : ""
      }.`}
      accent={readerBlue}
      source={SOURCE}
      status={STATUS}
      about={ABOUT}
      table={
        <KitTable
          caption={title}
          minWidth="min-w-[30rem]"
          columns={[
            { label: "Year" },
            ...AGES.map((a) => ({ label: a.label, numeric: true })),
            { label: "Share 65 and over", numeric: true },
          ]}
          rows={ahead.years.map((y) => ({
            key: String(y.year),
            cells: [
              String(y.year),
              ...AGES.map((a) => formatNumber(y[a.key])),
              `${pct(y.older, y.people).toFixed(1)}%`,
            ],
          }))}
        />
      }
    >
      <div className="dn-chart">
        <ul className="dn-trade-key">
          {AGES.map((a) => (
            <li key={a.key}>
              <i style={{ background: a.color }} />
              {a.label}
            </li>
          ))}
        </ul>
        <ol className="dn-trade dn-ages" aria-label={title}>
          {ahead.years.map((y) => (
            <li key={y.year}>
              <span>{y.year}</span>
              <span data-bar aria-hidden="true">
                {AGES.map((a) => (
                  <i
                    key={a.key}
                    style={{
                      width: `${pct(y[a.key], y.people).toFixed(1)}%`,
                      background: a.color,
                    }}
                  />
                ))}
              </span>
              <strong>
                {pct(y.older, y.people).toFixed(1)}%
                <span className="sr-only"> aged 65 and over</span>
              </strong>
            </li>
          ))}
        </ol>
        <p className="dn-note">
          The figure beside each bar is the share aged 65 and over.
        </p>
      </div>
    </ChartFrame>
  );
}

/** Change by place, falling to the left of zero and growing to the right. */
function Changes({
  title,
  finding,
  rows,
  byId,
  wide = false,
  about = ABOUT,
}: {
  title: string;
  finding?: string;
  rows: Row<Outlook>[];
  byId: Map<string, Place>;
  wide?: boolean;
  about?: string;
}) {
  const sorted = most(rows);
  const { first, last } = sorted[0].ahead;
  const lo = Math.min(0, sorted.at(-1)!.ahead.change);
  const hi = Math.max(0, sorted[0].ahead.change);
  const at = (v: number) => (100 * (v - lo)) / (hi - lo || 1);
  const list = (
    <div className="dn-chart">
      <div className={wide ? "dn-groups dn-signed dn-columns" : "dn-groups dn-signed"}>
        <ul aria-label={title}>
          {sorted.map(({ place, ahead }) => (
            <li key={place.place_id}>
              <Link href={hrefOf(place, byId)}>{place.name_en}</Link>
              <strong>{formatNumber(ahead.last.people)}</strong>
              <small>{signed(ahead.change)}</small>
              <div aria-hidden="true">
                <i
                  style={{
                    marginLeft: `${at(Math.min(0, ahead.change)).toFixed(1)}%`,
                    width: `${at(Math.abs(ahead.change) + lo).toFixed(1)}%`,
                    background: ahead.change < 0 ? fallToRise[0] : undefined,
                  }}
                />
              </div>
            </li>
          ))}
        </ul>
        <p className="dn-caption">
          People in {last.year}, and the change from {first.year}.
        </p>
      </div>
    </div>
  );
  return (
    <ChartFrame
      title={title}
      finding={finding}
      accent={readerBlue}
      source={SOURCE}
      status={STATUS}
      about={about}
      table={
        <KitTable
          caption={title}
          columns={[
            { label: "Place" },
            { label: String(first.year), numeric: true },
            { label: String(last.year), numeric: true },
            { label: "Change", numeric: true },
          ]}
          rows={sorted.map(({ place, ahead }) => ({
            key: place.place_id,
            cells: [
              place.name_en,
              formatNumber(ahead.first.people),
              formatNumber(ahead.last.people),
              signed(ahead.change),
            ],
          }))}
        />
      }
    >
      {wide ? (
        <details>
          <summary className="profile-summary">
            View all {sorted.length} districts
          </summary>
          {list}
        </details>
      ) : (
        list
      )}
    </ChartFrame>
  );
}

/** Districts shaded by change. Every shape links to its district. */
async function ChangeMap({ rows, byId }: { rows: Row[]; byId: Map<string, Place> }) {
  // Any district measure gives the shapes; only they are used.
  const shapes = await metricMapFor(
    rows.map((r) => r.place),
    ["literacy_rate"],
    { maxWidth: 840, maxHeight: 560 },
  );
  if (!shapes) return null;
  const own = new Map(rows.map((r) => [r.place.place_id, r]));
  const counts = CHANGE_CLASSES.map(
    (_, i) => rows.filter((r) => changeClass(r.ahead.change) === i).length,
  );
  const falling = rows.filter((r) => r.ahead.change < 0).length;
  const { first, last } = rows[0].ahead;
  const title = `Where the population is expected to grow and fall, ${first.year} to ${last.year}`;
  return (
    <ChartFrame
      title={title}
      finding={`${falling} of ${rows.length} districts are expected to have fewer people in ${last.year} than in ${first.year}.`}
      accent={readerBlue}
      source={SOURCE}
      status={STATUS}
      about={ABOUT}
    >
      <div className="dn-chart dn-change">
        <svg
          viewBox={`0 0 ${shapes.width} ${shapes.height}`}
          role="group"
          aria-label={title}
        >
          {shapes.features.map((f) => {
            const { place, ahead } = own.get(f.placeId)!;
            const label = `${place.name_en}: ${signed(ahead.change)}`;
            return (
              <a key={f.placeId} href={hrefOf(place, byId)} aria-label={label}>
                <path d={f.path} fill={fallToRise[changeClass(ahead.change)]}>
                  <title>{label}</title>
                </path>
              </a>
            );
          })}
          <g aria-hidden="true">
            {shapes.groups.map((d) => (
              <path key={d.slice(0, 40)} d={d} data-group />
            ))}
          </g>
        </svg>
        <ul>
          {CHANGE_CLASSES.map((c, i) => (
            <li key={c.label}>
              <i style={{ background: fallToRise[i] }} />
              {c.label}
              <small>{counts[i]} districts</small>
            </li>
          ))}
        </ul>
      </div>
    </ChartFrame>
  );
}

/** The place-page section, for Nepal, provinces and districts. */
export async function PlaceProjections({ place }: { place: Place }) {
  const ahead = await projectionsFor(place.place_id);
  if (!ahead) return null;
  const own = { place, ahead };
  const [all, within] = await Promise.all([places(), childrenOf(place.place_id)]);
  const [children, locals] = await Promise.all([
    rowsOf(
      within.filter((p) => ["province", "district"].includes(p.place_type)),
      projectionsFor,
    ),
    rowsOf(within, localOutlookFor),
  ]);
  const byId = new Map(all.map((p) => [p.place_id, p]));
  const noun = place.place_type === "country" ? "province" : "district";
  return (
    <Section
      id="ahead"
      title={`Population to ${ahead.last.year}`}
      preview={{ text: expected(ahead) }}
      link={{
        href: "/indicators/projected-population/",
        label: "Projections across Nepal",
      }}
    >
      <Ahead {...own} stated />
      <Ages {...own} />
      {children.length > 1 && (
        <Changes
          title={`Expected change by ${noun}, ${ahead.first.year} to ${ahead.last.year}`}
          rows={children}
          byId={byId}
        />
      )}
      {locals.length > 1 && (
        <Changes
          title={`Expected change by local government, ${locals[0].ahead.first.year} to ${locals[0].ahead.last.year}`}
          finding={LOCAL_CAUTION}
          rows={locals}
          byId={byId}
          about={LOCAL_ABOUT}
        />
      )}
    </Section>
  );
}

/** The place-page section for one of the 753 local governments. */
export async function LocalProjections({ place }: { place: Place }) {
  const ahead = await localOutlookFor(place.place_id);
  if (!ahead) return null;
  return (
    <Section
      id="to-2036"
      title={`Population to ${ahead.last.year}`}
      preview={{ text: expected(ahead) }}
      link={{
        href: "/indicators/projected-population/",
        label: "Projections across Nepal",
      }}
    >
      <Ahead
        place={place}
        ahead={ahead}
        stated
        caution={LOCAL_CAUTION}
        about={LOCAL_ABOUT}
      />
    </Section>
  );
}

/** The national view, on the topic page and the indicator's own page. */
export async function ProjectionSection({
  title = "Population to 2051",
}: { title?: string } = {}) {
  const [np, all, provs] = await Promise.all([country(), places(), provinces()]);
  const ahead = np && (await projectionsFor(np.place_id));
  if (!ahead || !np) return null;
  const own = { place: np, ahead };
  const byId = new Map(all.map((p) => [p.place_id, p]));
  const [provinceRows, districtRows] = await Promise.all([
    rowsOf(provs, projectionsFor),
    rowsOf(
      all.filter((p) => p.place_type === "district"),
      projectionsFor,
    ),
  ]);
  const ranked = most(districtRows);
  const [top, low] = [ranked[0], ranked.at(-1)!];
  const span = `${ahead.first.year} to ${ahead.last.year}`;
  return (
    <Section
      id="ahead"
      title={title}
      sub="What the National Statistics Office expects. Projections, not counts."
    >
      <div className="grid gap-16">
        <Ahead {...own} />
        <Ages {...own} />
        <ChangeMap rows={districtRows} byId={byId} />
        <Changes
          title={`Expected change by province, ${span}`}
          rows={provinceRows}
          byId={byId}
        />
        <Changes
          wide
          title={`Every district, ${span}`}
          finding={`From ${signed(top.ahead.change)} in ${top.place.name_en} to ${signed(low.ahead.change)} in ${low.place.name_en}.`}
          rows={districtRows}
          byId={byId}
        />
      </div>
    </Section>
  );
}

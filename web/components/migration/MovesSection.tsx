import { Fragment } from "react";
import {
  childrenOf,
  country,
  metricMapFor,
  places,
  provinces,
  units,
  type Place,
} from "@/lib/data";
import { hrefOf } from "@/lib/editorial";
import { formatNumber } from "@/lib/format";
import {
  exchanges,
  largestFirst,
  movesFor,
  type MovePart,
  type Moves,
} from "@/lib/moves";
import { LOCAL_TYPES } from "@/lib/place";
import { ChartFrame, KitTable } from "@/components/kit/ChartFrame";
import Link from "@/components/kit/Link";
import { Section } from "@/components/kit/Section";
import { fiveShades, readerBlue } from "@/components/kit/topic";
import { wardsOf } from "@/components/place/WardsSection";
import { ProvinceExplorer } from "@/components/prototype/ProvinceExplorer";
import "@/app/(en)/charts.css";

/*
  Moves within Nepal, from the 2021 census.

  The census asks where a person's last home was, once. So these are people
  living in a place who came from somewhere else, however long ago. They are
  not moves in a year, and people who have left Nepal are not among them; the
  page's Abroad section counts those. Wards have only the birthplace question,
  which is a different measure and is named as one wherever it appears.
*/

const SOURCE = "National Statistics Office";
const STATUS = "2021 census";
const ABOUT =
  "The census asked where each person lived before their present place. Someone counts as having moved when that was another local government of Nepal, in the same district or another, however long ago. A move inside one local government is not counted, nor is anyone who has left Nepal. A district's figures include people in barracks, hostels, prisons and hospitals; a local government's do not.";
const BORN_ABOUT =
  "Residents born in Nepal but outside this local government. For wards the census publishes birthplace only, not last home, so these shares differ a little from the others in this section: someone who left and came back has moved, but lives where they were born.";
/** Under this many people, a share can turn on a handful of answers. */
const FEW = 100;

const pct = (part: number, whole: number) =>
  whole ? `${((100 * part) / whole).toFixed(1)}%` : "–";
const nameOf = (p: Place) =>
  p.place_type === "district"
    ? `${p.name_en} District`
    : p.place_type === "province"
      ? `${p.name_en} Province`
      : p.name_en;

type Row = { place: Place; moves: Moves };
const rowsOf = async (list: Place[]): Promise<Row[]> =>
  (
    await Promise.all(
      list.map(async (place) => ({ place, moves: await movesFor(place.place_id) })),
    )
  ).filter((r): r is Row => r.moves !== null);

/** Shares of one whole, one bar each, with Nepal's as a dashed line. */
function Shares({
  title,
  finding,
  parts,
  whole,
  base,
  nepal,
  group,
}: {
  title: string;
  finding?: string;
  parts: MovePart[];
  whole: number;
  /** What the shares are shares of. */
  base: string;
  nepal?: { parts: MovePart[]; whole: number };
  /** Heading of the table's first column. */
  group: string;
}) {
  const inNepal = (id: string) => nepal?.parts.find((p) => p.id === id)?.people ?? 0;
  const share = (n: number, of: number) => (of ? (100 * n) / of : 0);
  const full =
    Math.max(
      ...parts.flatMap((p) => [
        share(p.people, whole),
        nepal ? share(inNepal(p.id), nepal.whole) : 0,
      ]),
    ) || 1;
  const at = (v: number) => `${((100 * v) / full).toFixed(1)}%`;
  return (
    <ChartFrame
      title={title}
      finding={finding}
      accent={readerBlue}
      source={SOURCE}
      status={STATUS}
      about={ABOUT}
      table={
        <KitTable
          caption={title}
          columns={[
            { label: group },
            { label: "People", numeric: true },
            { label: "Share", numeric: true },
            ...(nepal ? [{ label: "Nepal", numeric: true }] : []),
          ]}
          rows={parts.map((p) => ({
            key: p.id,
            cells: [
              p.name,
              formatNumber(p.people),
              pct(p.people, whole),
              ...(nepal ? [pct(inNepal(p.id), nepal.whole)] : []),
            ],
          }))}
        />
      }
    >
      <div className="dn-chart">
        <div className="dn-groups">
          <ul aria-label={title}>
            {parts.map((p) => (
              <li key={p.id}>
                <span>{p.name}</span>
                <strong>{formatNumber(p.people)}</strong>
                <small>{pct(p.people, whole)}</small>
                <div aria-hidden="true">
                  <i style={{ width: at(share(p.people, whole)) }} />
                  {nepal && (
                    <em style={{ left: at(share(inNepal(p.id), nepal.whole)) }} />
                  )}
                </div>
              </li>
            ))}
          </ul>
          <p className="dn-caption">
            Share of {base}.{nepal && " Dashed line: Nepal’s share."}
          </p>
        </div>
      </div>
    </ChartFrame>
  );
}

/** Reasons for women and for men, as two dots on one scale. */
function Reasons({ place, moves }: { place: Place; moves: Moves }) {
  const { women, men } = moves.moved;
  const rows = largestFirst(moves.reasons).map((r) => ({
    ...r,
    w: women ? (100 * r.women) / women : 0,
    m: men ? (100 * r.men) / men : 0,
  }));
  const max = Math.ceil(Math.max(10, ...rows.flatMap((r) => [r.w, r.m])) / 10) * 10;
  const at = (v: number) => `${((100 * v) / max).toFixed(1)}%`;
  const named = rows.filter((r) => r.id !== "other" && r.id !== "not_stated");
  const top = (key: "w" | "m") => [...named].sort((a, b) => b[key] - a[key])[0];
  const [forWomen, forMen] = [top("w"), top("m")];
  // A tie has no main reason, and a handful of people make one likely.
  const clear =
    moves.moved.all >= FEW &&
    named.filter((r) => r.women === forWomen.women).length === 1 &&
    named.filter((r) => r.men === forMen.men).length === 1;
  const title = `Why people moved, ${nameOf(place)}`;
  const reason = (name: string) => name.toLowerCase();
  return (
    <ChartFrame
      title={title}
      finding={
        !clear
          ? undefined
          : forWomen.id === forMen.id
            ? `The main reason is the same for women and men: ${reason(forWomen.name)} (${forWomen.w.toFixed(1)}% of women who moved, ${forMen.m.toFixed(1)}% of men).`
            : `The main reason is ${reason(forWomen.name)} for women (${forWomen.w.toFixed(1)}%) and ${reason(forMen.name)} for men (${forMen.m.toFixed(1)}%).`
      }
      accent={readerBlue}
      source={SOURCE}
      status={STATUS}
      about={`The main reason for the last move, one for each person. A family dependant moved because someone else in the family did. ${ABOUT}`}
      table={
        <KitTable
          caption={title}
          minWidth="min-w-[30rem]"
          columns={[
            { label: "Main reason" },
            { label: "People", numeric: true },
            { label: "Women", numeric: true },
            { label: "Men", numeric: true },
            { label: "Share of women", numeric: true },
            { label: "Share of men", numeric: true },
          ]}
          rows={rows.map((r) => ({
            key: r.id,
            cells: [
              r.name,
              formatNumber(r.people),
              formatNumber(r.women),
              formatNumber(r.men),
              pct(r.women, women),
              pct(r.men, men),
            ],
          }))}
        />
      }
    >
      <div className="dn-chart">
        <p className="dn-note dn-sex-key">
          <i /> Women <i /> Men. Share of each who moved here from elsewhere in Nepal.
        </p>
        <ol className="dn-ranges dn-sexes" aria-label={title}>
          {rows.map((r) => (
            <li key={r.id}>
              <span>{r.name}</span>
              <span>
                <span className="sr-only">Women </span>
                {r.w.toFixed(1)}%<span className="sr-only">, men </span>{" "}
                <small>{r.m.toFixed(1)}%</small>
              </span>
              <span data-track aria-hidden="true">
                <i
                  style={{
                    left: at(Math.min(r.w, r.m)),
                    width: at(Math.abs(r.w - r.m)),
                  }}
                />
                <b style={{ left: at(r.m) }} />
                <b style={{ left: at(r.w) }} />
              </span>
            </li>
          ))}
        </ol>
        <p className="dn-axis" aria-hidden="true">
          <span>0%</span>
          <span>{max}%</span>
        </p>
      </div>
    </ChartFrame>
  );
}

/** The share who moved, one bar a place. */
function Rates({
  title,
  finding,
  rows,
  nepal,
  byId,
  focusId,
}: {
  title: string;
  finding?: string;
  rows: Row[];
  nepal: Row;
  byId: Map<string, Place>;
  focusId?: string;
}) {
  const sorted = [...rows].sort((a, b) => b.moves.rate - a.moves.rate);
  const max = Math.max(nepal.moves.rate, sorted[0].moves.rate);
  const at = (v: number) => `${((100 * v) / max).toFixed(1)}%`;
  return (
    <ChartFrame
      title={title}
      finding={finding}
      accent={readerBlue}
      source={SOURCE}
      status={STATUS}
      about={ABOUT}
      table={
        <KitTable
          caption={title}
          columns={[
            { label: "Place" },
            { label: "People who moved", numeric: true },
            { label: "All residents", numeric: true },
            { label: "Share", numeric: true },
          ]}
          rows={[...sorted, nepal].map(({ place, moves }) => ({
            key: place.place_id,
            cells: [
              place.name_en,
              formatNumber(moves.moved.all),
              formatNumber(moves.people),
              `${moves.rate.toFixed(1)}%`,
            ],
          }))}
        />
      }
    >
      <div className="dn-chart">
        <div className="dn-groups">
          <ul aria-label={title}>
            {sorted.map(({ place, moves }) => (
              <li key={place.place_id}>
                <Link
                  href={hrefOf(place, byId)}
                  aria-current={place.place_id === focusId ? "page" : undefined}
                >
                  {place.name_en}
                </Link>
                <strong>{formatNumber(moves.moved.all)}</strong>
                <small>{moves.rate.toFixed(1)}%</small>
                <div aria-hidden="true">
                  <i style={{ width: at(moves.rate) }} />
                  <em style={{ left: at(nepal.moves.rate) }} />
                </div>
              </li>
            ))}
          </ul>
          <p className="dn-caption">
            Share of all residents. Dashed line: Nepal, {nepal.moves.rate.toFixed(1)}%.
          </p>
        </div>
      </div>
    </ChartFrame>
  );
}

/** Positions in generated/wards (scripts/build-wards.mjs). */
const WARD_PEOPLE = 0;
const WARD_BORN_ELSEWHERE = 12;

function WardBirthplaces({ place, moves }: { place: Place; moves: Moves }) {
  const rows = wardsOf(place).map((cells, i) => ({
    ward: i + 1,
    people: cells[WARD_PEOPLE],
    born: cells[WARD_BORN_ELSEWHERE],
  }));
  const share = (r: { born: number; people: number }) => (100 * r.born) / r.people;
  const order = [...rows].sort((a, b) => share(b) - share(a));
  const [most, least] = [order[0], order.at(-1)!];
  const max = share(most) || 1;
  const alone = (r: (typeof rows)[number]) =>
    rows.filter((x) => share(x) === share(r)).length === 1;
  const own = (100 * moves.bornElsewhere) / moves.people;
  const title = `Born elsewhere in Nepal, by ward of ${place.name_en}`;
  return (
    <ChartFrame
      title={title}
      finding={
        rows.length > 1 && alone(most)
          ? `Highest in Ward ${most.ward} (${share(most).toFixed(1)}%)${alone(least) ? ` and lowest in Ward ${least.ward} (${share(least).toFixed(1)}%)` : ""}.`
          : undefined
      }
      accent={readerBlue}
      source={SOURCE}
      status={STATUS}
      about={BORN_ABOUT}
      table={
        <KitTable
          caption={title}
          columns={[
            { label: "Ward" },
            { label: "Born elsewhere in Nepal", numeric: true },
            { label: "All residents", numeric: true },
            { label: "Share", numeric: true },
          ]}
          rows={rows.map((r) => ({
            key: String(r.ward),
            cells: [
              `Ward ${r.ward}`,
              formatNumber(r.born),
              formatNumber(r.people),
              pct(r.born, r.people),
            ],
          }))}
        />
      }
    >
      <div className="dn-chart">
        <div className="dn-groups dn-columns">
          <ul aria-label={title}>
            {rows.map((r) => (
              <li key={r.ward}>
                <span>Ward {r.ward}</span>
                <strong>{formatNumber(r.born)}</strong>
                <small>{share(r).toFixed(1)}%</small>
                <div aria-hidden="true">
                  <i style={{ width: `${((100 * share(r)) / max).toFixed(1)}%` }} />
                  <em style={{ left: `${((100 * own) / max).toFixed(1)}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </div>
        <p className="dn-note">
          By birthplace, not last home. Dashed line: all of {place.name_en},{" "}
          {own.toFixed(1)}%.
        </p>
      </div>
    </ChartFrame>
  );
}

const sincePhrase = (moves: Moves) => {
  const recent = moves.stays
    .filter((s) => s.id === "under_1" || s.id === "1-4")
    .reduce((n, s) => n + s.people, 0);
  return `${pct(recent, moves.moved.all)} of them moved in the five years before the census.`;
};

/** The place-page section. */
export async function PlaceMoves({
  place,
  ancestors,
}: {
  place: Place;
  ancestors: Place[];
}) {
  const [np, all, own] = await Promise.all([
    country(),
    places(),
    movesFor(place.place_id),
  ]);
  const nepalMoves = np && (await movesFor(np.place_id));
  if (!own || !np || !nepalMoves) return null;
  const nepal = { place: np, moves: nepalMoves };
  const byId = new Map(all.map((p) => [p.place_id, p]));
  const isNepal = place.place_id === np.place_id;
  const local = LOCAL_TYPES.includes(place.place_type);
  const area = local ? ancestors[0] : place;
  const peers = await rowsOf(
    (await childrenOf(area.place_id)).filter((p) =>
      ["province", "district", ...LOCAL_TYPES].includes(p.place_type),
    ),
  );
  const noun = isNepal
    ? "province"
    : place.place_type === "province"
      ? "district"
      : "local government";
  const against = <T extends MovePart>(parts: T[]) =>
    isNepal ? undefined : { parts, whole: nepalMoves.moved.all };
  const provincesFrom = largestFirst(own.provinces);
  const few = own.moved.all < FEW;

  return (
    <Section
      id="moves"
      title="Moves within Nepal"
      sub={
        few
          ? `Only ${formatNumber(own.moved.all)} people here had moved from elsewhere in Nepal, so the shares by reason, province and time turn on a few answers.`
          : undefined
      }
      preview={{
        text: `${formatNumber(own.moved.all)} people, ${own.rate.toFixed(1)}% of residents, last lived in ${isNepal ? "a different local government" : local ? "another local government of Nepal" : "another local government, inside this area or outside it"}${isNepal ? "" : `. Across Nepal it is ${nepalMoves.rate.toFixed(1)}%`}.`,
      }}
      link={{
        href: "/indicators/moved-within-nepal-rate/",
        label: "Moves across Nepal",
      }}
    >
      <Shares
        title={`Last home before this one, ${nameOf(place)}`}
        parts={own.homes}
        whole={own.people}
        base="all residents"
        nepal={
          isNepal ? undefined : { parts: nepalMoves.homes, whole: nepalMoves.people }
        }
        group="Last home"
      />
      <Reasons place={place} moves={own} />
      <Shares
        title={`Province people moved from, ${nameOf(place)}`}
        finding={
          few
            ? "Moves inside a province are included."
            : `${provincesFrom[0].name} is the largest, ${pct(provincesFrom[0].people, own.moved.all)} of those who moved. Moves inside a province are included.`
        }
        parts={provincesFrom}
        whole={own.moved.all}
        base="people who moved within Nepal"
        nepal={against(nepalMoves.provinces)}
        group="Province"
      />
      <Shares
        title={`Years since the move, ${nameOf(place)}`}
        finding={few ? undefined : sincePhrase(own)}
        parts={own.stays}
        whole={own.moved.all}
        base="people who moved within Nepal"
        nepal={against(nepalMoves.stays)}
        group="Years in this place"
      />
      {local && <WardBirthplaces place={place} moves={own} />}
      {peers.length > 1 && (
        <Rates
          title={`People who moved from elsewhere in Nepal, by ${noun}`}
          rows={peers}
          nepal={nepal}
          byId={byId}
          focusId={place.place_id}
        />
      )}
    </Section>
  );
}

/** People gained from and lost to the other six provinces. */
function Between({
  rows,
  provs,
}: {
  rows: ReturnType<typeof exchanges>;
  provs: Row[];
}) {
  const sorted = [...rows].sort((a, b) => b.came - b.left - (a.came - a.left));
  const max = Math.max(...rows.flatMap((r) => [r.came, r.left]));
  const gains = sorted.filter((r) => r.came > r.left);
  const title = "People who moved between provinces";
  return (
    <ChartFrame
      title={title}
      finding={`${gains.map((g) => g.province).join(" and ")} ${gains.length === 1 ? "is the only province" : "are the only provinces"} with more people who came from other provinces than people who left for them.`}
      accent={readerBlue}
      source={SOURCE}
      status="Calculated"
      about={`Worked out from NSO's table of the province each person moved from. It counts people by where they live now, so someone who left a province and later left Nepal is not in it, and neither are moves inside one province. ${ABOUT}`}
      table={
        <KitTable
          caption="Province people live in now, by the province they moved from"
          minWidth="min-w-[44rem]"
          columns={[
            { label: "Living in" },
            ...provs[0].moves.provinces.map((p) => ({
              label: p.id === "not_stated" ? p.name : `From ${p.name}`,
              numeric: true,
            })),
          ]}
          rows={provs.map(({ place, moves }) => ({
            key: place.place_id,
            cells: [
              place.name_en,
              ...moves.provinces.map((p) => formatNumber(p.people)),
            ],
          }))}
        />
      }
    >
      <div className="dn-chart">
        <p className="dn-note dn-two-key">
          <i /> Came from another province <i /> Left for another province
        </p>
        <ul className="dn-parts dn-came" aria-label={title}>
          {sorted.map((r) => (
            <li key={r.province}>
              <span>{r.province}</span>
              <strong>
                {r.came >= r.left ? "+" : "−"}
                {formatNumber(Math.abs(r.came - r.left))}
              </strong>
              {[
                ["came", r.came],
                ["left", r.left],
              ].map(([what, n]) => (
                <Fragment key={what}>
                  <div aria-hidden="true">
                    <b style={{ width: `${((100 * Number(n)) / max).toFixed(1)}%` }} />
                  </div>
                  <small>
                    {formatNumber(Number(n))}
                    <span className="sr-only"> {what}</span>
                  </small>
                </Fragment>
              ))}
            </li>
          ))}
        </ul>
        <p className="dn-note">The figure beside each name is the difference.</p>
      </div>
    </ChartFrame>
  );
}

/** The national view, on the topic page and the indicator's own page. */
export async function MovesSection({
  title = "Moves within Nepal",
}: { title?: string } = {}) {
  const [np, all, provs, us] = await Promise.all([
    country(),
    places(),
    provinces(),
    units(),
  ]);
  const own = np && (await movesFor(np.place_id));
  if (!own || !np) return null;
  const nepal = { place: np, moves: own };
  const byId = new Map(all.map((p) => [p.place_id, p]));
  const districts = all.filter((p) => p.place_type === "district");
  const [provinceRows, districtRows, localRows, shapes] = await Promise.all([
    rowsOf(provs),
    rowsOf(districts),
    rowsOf(all.filter((p) => LOCAL_TYPES.includes(p.place_type))),
    // Any district measure gives the shapes; the values below replace it.
    metricMapFor(districts, ["literacy_rate"], { maxWidth: 840, maxHeight: 560 }),
  ]);
  const byRate = (rows: Row[]) => [...rows].sort((a, b) => b.moves.rate - a.moves.rate);
  const [topProvince, lowProvince] = [
    byRate(provinceRows)[0],
    byRate(provinceRows).at(-1)!,
  ];
  const [top, low] = [byRate(districtRows)[0], byRate(districtRows).at(-1)!];
  const leading = byRate(localRows).slice(0, 10);
  const flows = exchanges(
    provinceRows.map((r) => ({ name: r.place.name_en, moves: r.moves })),
  );

  return (
    <Section
      id="moves"
      title={title}
      sub={`${formatNumber(own.moved.all)} people, ${own.rate.toFixed(1)}% of everyone counted in 2021, last lived in a different local government of Nepal.`}
    >
      <div className="grid gap-16">
        <Rates
          title="People who moved from elsewhere in Nepal, by province"
          finding={`Highest in ${topProvince.place.name_en} (${topProvince.moves.rate.toFixed(1)}%) and lowest in ${lowProvince.place.name_en} (${lowProvince.moves.rate.toFixed(1)}%). Moves inside a province are included.`}
          rows={provinceRows}
          nepal={nepal}
          byId={byId}
        />
        <Between rows={flows} provs={provinceRows} />
        <Reasons place={np} moves={own} />
        {shapes && (
          <div>
            <h3 className="cf-title">
              People who moved from elsewhere in Nepal, by district
            </h3>
            <p className="cf-finding">
              From {low.moves.rate.toFixed(1)}% of residents in {low.place.name_en} to{" "}
              {top.moves.rate.toFixed(1)}% in {top.place.name_en}.
            </p>
            <ProvinceExplorer
              features={shapes.features}
              groups={shapes.groups}
              metrics={[
                {
                  id: "moved_within_nepal_rate",
                  label: "People who moved from elsewhere in Nepal",
                  unit: us.find((u) => u.unit_id === "percent"),
                  values: Object.fromEntries(
                    districtRows.map((r) => [r.place.place_id, r.moves.rate]),
                  ),
                },
              ]}
              rows={districts.map((d) => ({
                placeId: d.place_id,
                name: d.name_en,
                nameNe: d.name_ne,
                href: hrefOf(d, byId),
              }))}
              width={shapes.width}
              height={shapes.height}
              noun="districts"
              bins="quantile"
              ranking={false}
              source={`${SOURCE} · ${STATUS}`}
              styles={{
                moved_within_nepal_rate: { accent: readerBlue, ramp: fiveShades },
              }}
            />
          </div>
        )}
        <Rates
          title="The ten local governments with the largest share"
          finding={`${leading[0].place.name_en} leads all ${formatNumber(localRows.length)}: ${leading[0].moves.rate.toFixed(1)}% of its residents came from elsewhere in Nepal.`}
          rows={leading}
          nepal={nepal}
          byId={byId}
        />
        <Shares
          title="Years since the move, Nepal"
          finding={sincePhrase(own)}
          parts={own.stays}
          whole={own.moved.all}
          base="people who moved within Nepal"
          group="Years in this place"
        />
      </div>
    </Section>
  );
}

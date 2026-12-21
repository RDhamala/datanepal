import { formatNumber } from "@/lib/format";
import { licenceText } from "@/lib/licence";
import {
  period,
  sections,
  type Indicator,
  type Breakdown,
} from "@/lib/profile-directory";

const decimal = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

function download(t: Breakdown, place: string) {
  const split = t.rows[0].female != null;
  const csv = [
    [
      "Place",
      "Indicator",
      "Period",
      "Unit",
      "Category",
      "Total",
      ...(split ? ["Female", "Male"] : []),
      "Source",
      "Licence",
    ],
    ...t.rows.map((r) => [
      place,
      t.id,
      period(t),
      t.unit,
      r.label,
      t.unit === "npr_current" ? r.all.toFixed(2) : r.all,
      ...(split ? [r.female, r.male] : []),
      t.source.url,
      licenceText(t.source.licence),
    ]),
  ]
    .map((row) => row.map((v) => '"' + String(v).replaceAll('"', '""') + '"').join(","))
    .join("\r\n");
  return "data:text/csv;charset=utf-8," + encodeURIComponent(csv);
}

function releaseNote(t: Breakdown, tables: Breakdown[]) {
  const spending = t.id === "local_government_expenditure";
  if (!spending && t.status !== "allocation") return null;
  const release = tables.find(
    (row) =>
      row.id === "federal_transfers_to_local_governments" &&
      row.status === "actual" &&
      row.start === t.start,
  );
  if (!release || release.rows[0].all <= t.rows[0].all) return null;

  return spending
    ? "Federal grants released that year exceeded total local spending. These are separate flows."
    : "Releases exceeded this original allocation. Budgets can change during the year.";
}

function Table({
  table: t,
  place,
  note,
}: {
  table: Breakdown;
  place: string;
  note: string | null;
}) {
  const split = t.rows[0].female != null;
  const byAge = t.id === "population";
  const money = t.unit === "npr_current";
  const show = (v: number) =>
    money
      ? decimal.format(v)
      : t.unit === "percent"
        ? v.toFixed(2) + "%"
        : formatNumber(v);
  return (
    <div className="lp-table">
      <table>
        <caption>
          {period(t)} · {money ? "NPR" : t.unit === "percent" ? "Percent" : t.unit}
        </caption>
        <thead>
          <tr>
            <th scope="col">{byAge ? "Age" : "Group"}</th>
            <th scope="col">Total</th>
            {split && (
              <>
                <th scope="col">Female</th>
                <th scope="col">Male</th>
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {t.rows.map((r) => (
            <tr key={r.member}>
              <th scope="row">{byAge ? r.label.replace(/^Age /, "") : r.label}</th>
              <td>{show(r.all)}</td>
              {split && (
                <>
                  <td>{show(r.female!)}</td>
                  <td>{show(r.male!)}</td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {note && <p>{note}</p>}
      <div className="lp-line">
        <span>
          <a href={t.source.url}>{t.source.publisher}</a> ·{" "}
          {licenceText(t.source.licence)}
        </span>
        <a
          href={download(t, place)}
          download={place + "-" + t.id + "-" + t.start + "-" + t.status + ".csv"}
        >
          Download CSV
        </a>
      </div>
    </div>
  );
}

export function ProfileTables({
  item,
  tables,
  place,
}: {
  item: Indicator;
  tables: Breakdown[];
  place: string;
}) {
  const available = tables.filter((t) => t.id === item.id);
  const actual = available.filter((t) => t.status !== "projection");
  const projections = available.filter((t) => t.status === "projection");
  return (
    <div className="lp-data">
      {item.id === "households_by_facility" && (
        <p>Households may report several amenities.</p>
      )}
      {item.id === "federal_transfers_to_local_governments" && (
        <p>Grant types and spending categories each add to the same total.</p>
      )}
      {item.id === "local_government_expenditure" && (
        <p>Spending includes funds beyond federal grants.</p>
      )}
      {[...actual, ...projections].map((t) => (
        <Table
          key={t.start + t.status}
          table={t}
          place={place}
          note={releaseNote(t, tables)}
        />
      ))}
      <div className="lp-links">
        <a href={"#" + sections[item.topic]}>{item.topic} charts</a>
        <a href="#sources">Sources and coverage</a>
      </div>
    </div>
  );
}

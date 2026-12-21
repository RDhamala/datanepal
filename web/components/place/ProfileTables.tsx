import { formatNumber } from "@/lib/format";
import { licenceText } from "@/lib/licence";
import {
  period,
  sections,
  type Indicator,
  type Breakdown,
} from "@/lib/profile-directory";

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

function Table({ table: t, note }: { table: Breakdown; note: string | null }) {
  const split = t.rows[0].female != null;
  const byAge = t.id === "population";
  const money = t.unit === "npr_current";
  const show = (v: number) =>
    money
      ? formatNumber(v)
      : t.unit === "percent"
        ? v.toFixed(2) + "%"
        : formatNumber(v);
  return (
    <div className="lp-table">
      <table>
        <caption>
          {period(t)} · {money ? "Rupees" : t.unit === "percent" ? "Percent" : t.unit}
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
      </div>
    </div>
  );
}

export function ProfileTables({
  item,
  tables,
}: {
  item: Indicator;
  tables: Breakdown[];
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
        <Table key={t.start + t.status} table={t} note={releaseNote(t, tables)} />
      ))}
      <div className="lp-links">
        <a href={"#" + sections[item.topic]}>{item.topic} charts</a>
        <a href="#sources">Sources and coverage</a>
      </div>
    </div>
  );
}

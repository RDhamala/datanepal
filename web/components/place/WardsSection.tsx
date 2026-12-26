import fs from "node:fs";
import path from "node:path";
import { formatNumber, type Place } from "@/lib/data";
import { display } from "@/lib/place-stories";
import { birthFigures, wardFigures, type WardRow } from "@/lib/wards";
import { ChartFrame, KitTable } from "@/components/kit/ChartFrame";
import { Section } from "@/components/kit/Section";
import { readerBlue } from "@/components/kit/topic";
import "@/app/(en)/charts.css";

/** Census positions shown beside each ward's residents (lib/place-stories.ts). */
const COLUMNS = [
  [1, "Households"],
  [0, "Literacy, ages 5+"],
  [8, "Piped water at home"],
  [10, "Electric lighting"],
  [11, "Toilet"],
  [12, "Cooks with firewood"],
] as const;

/** The wards of one local government, from its district's file (ADR-0015). */
export function wardsOf(place: Place): WardRow[] {
  const file = path.join(
    process.cwd(),
    "generated",
    "wards",
    place.parent_place_id + ".json",
  );
  const rows = JSON.parse(fs.readFileSync(file, "utf8"))[place.place_id];
  if (!rows?.length) throw new Error("No wards for " + place.slug);
  return rows;
}

export function WardsSection({ place }: { place: Place }) {
  const rows = wardsOf(place);
  const people = wardFigures(rows, 5);
  const order = [...people].sort((a, b) => b.value - a.value);
  const [most, least] = [order[0], order.at(-1)!];
  const total = people.reduce((n, w) => n + w.value, 0);
  const columns = COLUMNS.map(([i]) => wardFigures(rows, i));
  const births = birthFigures(rows);
  return (
    <Section
      id="wards"
      title="Wards"
      preview={{
        text: `${place.name_en} has ${rows.length} wards. Ward ${most.ward} has the most people, ${formatNumber(most.value)}, and Ward ${least.ward} the fewest, ${formatNumber(least.value)}.`,
      }}
    >
      <ChartFrame
        title="Population by ward, 2021"
        accent={readerBlue}
        source="National Statistics Office"
        status="Census count"
        finding="The table has more figures for each ward."
        about={`People living in households at the 2021 census. Barracks, hostels, prisons and hospitals are counted at district level only. Rates in a ward with a few hundred people can turn on a handful of answers.${births.includes(null) ? " Birth registration is withheld where it could identify a child." : ""}`}
        table={
          <KitTable
            caption={`Wards of ${place.name_en}, 2021 census`}
            minWidth="min-w-[46rem]"
            columns={[
              { label: "Ward" },
              { label: "People", numeric: true },
              ...COLUMNS.map(([, label]) => ({ label, numeric: true })),
              { label: "Birth registered, ages 0–5", numeric: true },
            ]}
            rows={people.map((w, n) => ({
              key: String(w.ward),
              cells: [
                `Ward ${w.ward}`,
                formatNumber(w.value),
                ...COLUMNS.map(([i], c) => display(columns[c][n].value, i)),
                // The share always carries its count. Wards with too few
                // children to publish are withheld in the file itself.
                births[n]
                  ? `${births[n].value.toFixed(1)}% of ${formatNumber(births[n].base)}`
                  : "Too few to show",
              ],
            }))}
          />
        }
      >
        <div className="dn-chart">
          <ul className="dn-parts" data-look="bars">
            {people.map((w) => (
              <li key={w.ward}>
                <span>Ward {w.ward}</span>
                <strong>{formatNumber(w.value)}</strong>
                <small>{((100 * w.value) / total).toFixed(1)}%</small>
                <div aria-hidden="true">
                  <b
                    style={{ width: `${((100 * w.value) / most.value).toFixed(1)}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </div>
      </ChartFrame>
    </Section>
  );
}

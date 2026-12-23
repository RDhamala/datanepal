import { ValueBars } from "./ValueBars";
import { ChartFrame, KitTable } from "@/components/kit/ChartFrame";
import { Section } from "@/components/kit/Section";
import { Dumbbell } from "@/components/prototype/Dumbbell";
import { Deviations } from "@/components/reader/shapes";
import { shareText } from "@/lib/breakdowns";
import { ShareChart, type GraphicRow } from "./ShareChart";

/* Province drawings with no data access of their own, so both the built page
   and a group picker running in the browser can use them. */
type Frame = { accent: string; source: string; year: number };
/** A gap too small to print is not no gap. */
const points = (n: number) => (n > 0 && n < 0.05 ? "under 0.1" : n.toFixed(1));
export type SexRow = { name: string; female: number; male: number; gap: number };

export function ProvinceBars({
  accent,
  source,
  year,
  rows,
  label,
  percent,
  share,
  nepal,
}: Frame & {
  rows: (GraphicRow & { id: string })[];
  label: string;
  percent: boolean;
  share: boolean;
  /** The national rate, for a measure that has one. */
  nepal?: number;
}) {
  if (!rows.length) return null;
  const first = rows[0],
    last = rows[rows.length - 1];
  const finding = percent
    ? `The gap between ${first.label} and ${last.label} is ${points(first.value - last.value)} percentage points.`
    : `${first.label} has the highest count (${first.text}), followed by ${rows[1]?.label} (${rows[1]?.text}).`;
  const title = `${label} by province`;
  return (
    <Section id="provinces" title="Compare provinces">
      <ChartFrame
        title={title}
        finding={finding}
        accent={accent}
        source={source}
        status={`${year} census`}
        table={
          <KitTable
            caption={title}
            columns={[
              { label: "Province" },
              { label: percent ? "Share" : "Count", numeric: true },
            ]}
            rows={rows.map((r) => ({ key: r.label, cells: [r.label, r.text] }))}
          />
        }
      >
        {nepal === undefined ? (
          <ValueBars rows={rows} accent={accent} />
        ) : (
          <div className="dn-chart">
            <p className="dn-note">Dashed line: Nepal {shareText(nepal)}</p>
            <Deviations
              nepal={nepal}
              rows={rows.map((r) => ({
                place: { id: r.id, name: r.label },
                value: r.value,
                text: r.text,
              }))}
            />
          </div>
        )}
      </ChartFrame>
      {!share && <ShareChart />}
    </Section>
  );
}

/** Rows arrive widest gap first. */
export function SexBars({
  label,
  accent,
  source,
  year,
  rows,
}: Frame & { label: string; rows: SexRow[] }) {
  return (
    <Section id="sex" title="Women and men">
      <ChartFrame
        title={`${label} by province`}
        source={source}
        accent={accent}
        status={`${year} census`}
        finding={`The widest gap is in ${rows[0].name} at ${points(rows[0].gap)} percentage points. Each percentage uses the total for that sex.`}
        table={
          <KitTable
            caption={label}
            columns={[
              { label: "Province" },
              { label: "Women", numeric: true },
              { label: "Men", numeric: true },
            ]}
            rows={rows.map((r) => ({
              key: r.name,
              cells: [r.name, shareText(r.female), shareText(r.male)],
            }))}
          />
        }
      >
        <Dumbbell
          caption={label + " among women and men, by province"}
          items={rows.map((r) => ({ name: r.name, women: r.female, men: r.male }))}
        />
      </ChartFrame>
    </Section>
  );
}

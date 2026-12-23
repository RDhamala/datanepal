"use client";

import { PartList, share, type Part } from "@/components/reader/parts";
import { rupees } from "@/lib/budget";

/** Kinds of goods in one year, largest first, in rupees and as a share. */
export function GoodsBars({ rows, whole }: { rows: Part[]; whole: number }) {
  return (
    <div className="dn-chart">
      <PartList look="bars" rows={rows} whole={whole} format={rupees} />
    </div>
  );
}

/* Three steps of the reader ramp, darkest for the first partner. The names and
   the newest shares are printed in the key, so shade is never the only cue. */
const TONES = ["#174ca5", "#558ee0", "#b9d5ff"];

/**
 * Each fiscal year as one bar to 100%, split by partner. India's share is
 * printed beside its bar: it is the partner the split turns on, and the other
 * two are often too thin to label. The table has every amount.
 */
export function PartnerShares({
  partners,
  years,
  label,
}: {
  partners: string[];
  /** Newest first. Amounts share a sign, so a deficit is given as positive. */
  years: { label: string; note?: string; values: number[] }[];
  label: string;
}) {
  const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
  const newest = years[0];
  return (
    <div className="dn-chart">
      <ul className="dn-trade-key" aria-label={`Shares in ${newest.label}`}>
        {partners.map((p, i) => (
          <li key={p}>
            <i style={{ background: TONES[i] }} aria-hidden="true" />
            {p} <strong>{share(newest.values[i], sum(newest.values))}</strong>
          </li>
        ))}
      </ul>
      <p className="dn-note">
        Shares are for {newest.label}. The figure at the end of each bar is{" "}
        {partners[0]}&rsquo;s share.
      </p>
      <ol className="dn-trade" aria-label={label}>
        {years.map((y) => (
          <li key={y.label}>
            <span>
              {y.label}
              {y.note && <small> {y.note}</small>}
            </span>
            <span aria-hidden="true" data-bar>
              {y.values.map((v, i) => (
                <i
                  key={partners[i]}
                  style={{
                    width: `${((100 * v) / sum(y.values)).toFixed(2)}%`,
                    background: TONES[i],
                  }}
                />
              ))}
            </span>
            <strong>
              <span className="sr-only">{partners[0]} </span>
              {share(y.values[0], sum(y.values))}
            </strong>
          </li>
        ))}
      </ol>
    </div>
  );
}

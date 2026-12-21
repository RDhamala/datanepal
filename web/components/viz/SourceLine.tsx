import Link from "@/components/kit/Link";
import type { SourceDataset } from "@/lib/data";
import { licenceText, termsUrl } from "@/lib/licence";
import { TYPE } from "@/lib/viz";

/*
  Provenance at two levels, from one vocabulary.

  The platform refuses to publish a table without source, licence, vintage and
  caveats, and that rigour has to reach the page without turning every public
  page into an audit log. So: a compact line wherever a figure appears, and the
  full chain where a reader has asked for it.

  The compact form is deliberately one line of plain text -- "2021 census ·
  National Statistics Office" -- because it sits under hundreds of figures and
  anything heavier competes with the data it is attesting to.
*/

export type Provenance = {
  /** Who produced the data. Never the acquisition path. */
  publisher: string;
  /** Reference period as a reader would say it: "2021 census", "2025". */
  period: string;
  /** null when the figure is an enumeration and needs no qualification. */
  status?: string | null;
  /** Where the full chain lives. */
  href?: string;
};

/**
 * The public variant. One line, under a figure or a chart.
 *
 * `status` is carried here rather than beside the number because a projection
 * is a property of the observation, not of the chart, and this is the one place
 * that is guaranteed to appear with every figure on the site.
 */
export function SourceLine({
  publisher,
  period,
  status,
  href = "/datasets/",
  className = "",
}: Provenance & { className?: string }) {
  return (
    <p className={`text-ink-faint ${className}`} style={{ fontSize: TYPE.small }}>
      <span className="tabular">{period}</span>
      {status && <span> {status}</span>}
      {" · "}
      <Link href={href} className="text-ink-faint hover:text-ink-soft">
        {publisher}
      </Link>
    </p>
  );
}

/**
 * A reference period as a standalone chip, bound to the figure it qualifies.
 *
 * Data México puts one of these on every KPI, and the reason is exactly this
 * platform's hazard: a place page that shows a 2021 census count beside a 2023
 * projection renders two individually-correct numbers whose difference is
 * carried entirely by grey microcopy. Dividing one by the other gives 4.0
 * people per household instead of 3.75. A chip is harder to skip than a
 * caption.
 */
export function PeriodChip({
  period,
  status,
}: {
  period: string | number;
  status?: string | null;
}) {
  // Enumerations are unmarked; everything modelled says so. Colour is not the
  // only channel -- the word is there too.
  const modelled = Boolean(status);
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 align-middle ${
        modelled
          ? "bg-surface-sunken text-ink-soft"
          : "bg-surface-raised text-ink-faint"
      }`}
      style={{ fontSize: TYPE.micro, letterSpacing: "0.02em" }}
    >
      <span className="tabular">{period}</span>
      {status && <span className="uppercase">{status}</span>}
    </span>
  );
}

export function SourceDetail({
  s,
  label = s.title,
}: {
  s: SourceDataset;
  label?: string;
}) {
  return (
    <>
      <div>
        <a href={s.url}>
          {label}
          <span aria-hidden> ↗</span>
        </a>
        <p>{s.publisher}</p>
      </div>
      <div>
        <span>{s.vintage}</span>
        <a href={termsUrl(s)}>{licenceText(s.licence)}</a>
      </div>
    </>
  );
}

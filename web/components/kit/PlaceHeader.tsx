import Link from "@/components/kit/Link";
import { CopyLink } from "@/components/kit/CopyLink";
import { ROLE } from "@/components/editorial/system";
import { PlaceSwitcher, SectionTabs, type SwitchLevel } from "./PlaceNav";

export type Crumb = { name: string; href: string };
export type LocatorShape = { id: string; d: string; current: boolean };
/** Show the same dated overview on every device. */
export function PlaceHeader({
  name,
  nameNe,
  typeLabel,
  crumbs,
  levels,
  sections,
  locator,
  compareHref,
  compareLabel = "Compare with other places",
  eyebrow,
  meta,
  overview,
  jump,
  details,
}: {
  name: string;
  /** The name in the other script: Nepali on the English edition, English on the Nepali one. */
  nameNe: string | null;
  /** Set when the h1 is not in the page's language (a Nepali page with no Nepali name). */
  typeLabel?: string;
  /** A short line above the name: "Rural municipality · Humla District". */
  eyebrow?: string;
  /** Under the name, always visible: a short note such as a missing name. */
  meta?: React.ReactNode;
  crumbs: Crumb[];
  levels: SwitchLevel[];
  sections: { id: string; label: string }[];
  locator?: { width: number; height: number; shapes: LocatorShape[]; label: string };
  compareHref?: string;
  compareLabel?: string;
  overview?: React.ReactNode;
  /** A direct link to the places below this one ("11 local governments"). */
  jump?: { label: string; href: string };
  /** Secondary detail behind a disclosure: description, P-code. */
  details?: React.ReactNode;
}) {
  return (
    <>
      <header
        className="place-head"
        id={overview ? "overview" : undefined}
        data-long-name={
          name.length > 17 || name.split(" ").some((word) => word.length > 10)
        }
      >
        <nav
          aria-label={"Breadcrumb"}
          className="text-ink-faint mb-3 text-[13px] sm:mb-4"
        >
          <ol className="m-0 flex list-none flex-wrap gap-x-2 p-0">
            {crumbs.map((c, i) => (
              <li key={c.href} className="flex gap-2">
                {i > 0 && <span aria-hidden>›</span>}
                <Link href={c.href} className="hover:text-ink no-underline">
                  {c.name}
                </Link>
              </li>
            ))}
          </ol>
        </nav>

        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 sm:items-end sm:gap-x-6">
          <div className="min-w-0">
            {eyebrow && (
              <p className="text-ink-soft mb-1.5 text-[13px] sm:mb-2">{eyebrow}</p>
            )}
            <h1
              className="text-ink text-[clamp(2rem,1.6rem+2.2vw,3.5rem)] leading-[1.02] font-semibold tracking-[-0.03em] [overflow-wrap:anywhere]"
              style={ROLE.display}
            >
              {name}
            </h1>
            <p className="mt-1.5 flex flex-wrap items-baseline gap-x-3 text-[15px]">
              {nameNe ? (
                <span lang="ne" className="text-ink-soft ne text-[17px]">
                  {nameNe}
                </span>
              ) : null}
              {typeLabel && <span className="text-ink-faint">{typeLabel}</span>}
            </p>
            {meta && <div className="text-ink-soft mt-2 text-[13px]">{meta}</div>}
          </div>

          {locator && (
            <svg
              viewBox={`0 0 ${locator.width} ${locator.height}`}
              className="mt-1 h-auto w-16 sm:mt-0 sm:w-36 md:w-52"
              role="img"
              aria-label={locator.label}
              /* Stroke set once and inherited: written per path it was a
                 hundred bytes a shape, twice over (HTML and payload). */
              style={{
                fill: "var(--color-surface-sunken)",
                stroke: "var(--color-line-strong)",
                strokeWidth: 0.75,
                strokeLinejoin: "round",
              }}
            >
              {locator.shapes.map((s) => (
                <path
                  key={s.id}
                  d={s.d}
                  style={s.current ? { fill: "var(--color-brand)" } : undefined}
                />
              ))}
            </svg>
          )}
        </div>

        {overview}
        <div className="place-actions print-hide">
          {compareHref && (
            <Link
              href={compareHref}
              className="text-ink decoration-ink inline-flex min-h-11 items-center text-[14px] underline underline-offset-4 sm:min-h-0 sm:text-[13px]"
            >
              {compareLabel}
            </Link>
          )}
          {jump && (
            <a
              href={jump.href}
              className="text-ink-soft hover:text-ink inline-flex min-h-11 items-center text-[14px] sm:min-h-0 sm:text-[13px]"
            >
              {jump.label}
              <span aria-hidden="true">&nbsp;↓</span>
            </a>
          )}
          <CopyLink
            label="Copy link"
            className="min-h-11 items-center text-[14px] sm:min-h-0 sm:text-[13px]"
          />
          {levels.length > 0 && (
            <details className="group change-place">
              <summary className="text-ink-soft hover:text-ink inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-[14px]">
                Change place{" "}
                <span
                  aria-hidden="true"
                  className="inline-block transition-transform group-open:rotate-90"
                >
                  ›
                </span>
              </summary>
              <div className="change-fields">
                <PlaceSwitcher levels={levels} />
              </div>
            </details>
          )}
          {details && (
            <details className="group text-[13px]">
              <summary className="text-ink-faint hover:text-ink-soft inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 sm:min-h-0">
                About this place{" "}
                <span
                  aria-hidden="true"
                  className="inline-block transition-transform group-open:rotate-90"
                >
                  ›
                </span>
              </summary>
              <div className="text-ink-soft max-w-prose pt-1.5">{details}</div>
            </details>
          )}
        </div>
      </header>

      <SectionTabs sections={sections} profile={Boolean(overview)} />
    </>
  );
}

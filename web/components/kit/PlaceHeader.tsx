import Link from "next/link";
import { CopyLink } from "@/components/kit/CopyLink";
import { ROLE } from "@/components/editorial/system";
import { PlaceSwitcher, SectionTabs, type SwitchLevel } from "./PlaceNav";

export type Crumb = { name: string; href: string };
export type LocatorShape = { id: string; d: string; current: boolean };
export type HeaderFact = {
  label: string;
  value: string;
  /** "2021 census": a figure in the header always carries its date. */
  when: string;
  href?: string;
};

/**
 * The top of every place page, at every level.
 *
 * Identity first, controls second. On a phone the old header spent its whole
 * first screen on the hierarchy -- breadcrumb, a "type · parent" line, a
 * sentence restating both, a P-code and three selects -- before a single
 * figure. Now the order is: breadcrumb (the one statement of the hierarchy),
 * the type, the name in both scripts, the key figures with their dates, then
 * Compare and a compact "Change place" disclosure. The P-code and the plain
 * description sit in a details element for whoever wants them.
 *
 * From `md` up there is room for the selects, so they stay visible there;
 * the disclosure is the phone's version of the same three selects.
 *
 * The switcher only carries the current place's own lineage and siblings, so
 * the page holds a few dozen links, not all 838.
 */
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
  facts = [],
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
  /** Up to three key figures, each with its date. Shown below `md` only:
      from there up the overview's own figures are on the first screen. */
  facts?: HeaderFact[];
  /** A direct link to the places below this one ("11 local governments"). */
  jump?: { label: string; href: string };
  /** Secondary detail behind a disclosure: description, P-code. */
  details?: React.ReactNode;
}) {
  return (
    <>
      <header className="border-ink border-b-2 pb-5 sm:pb-6">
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
                  style={s.current ? { fill: "var(--color-ink)" } : undefined}
                />
              ))}
            </svg>
          )}
        </div>

        {facts.length > 0 && (
          <dl className="print-hide mt-4 grid grid-cols-2 gap-x-6 gap-y-3 sm:mt-5 sm:flex sm:flex-wrap sm:gap-x-10 md:hidden">
            {facts.map((f) => (
              <div key={f.label} className="min-w-0">
                <dt className="text-ink-faint text-[12px]">{f.label}</dt>
                <dd className="m-0">
                  {f.href ? (
                    <a
                      href={f.href}
                      className="text-ink tabular text-[20px] leading-tight font-semibold no-underline hover:underline"
                    >
                      {f.value}
                    </a>
                  ) : (
                    <span className="text-ink tabular text-[20px] leading-tight font-semibold">
                      {f.value}
                    </span>
                  )}
                </dd>
                <dd className="text-ink-faint m-0 text-[12px]">{f.when}</dd>
              </div>
            ))}
          </dl>
        )}

        <div className="print-hide mt-3 flex flex-wrap items-center gap-x-5 sm:mt-6 sm:items-end">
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
            <details className="group w-full md:hidden">
              <summary className="text-ink-soft hover:text-ink inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-[14px]">
                Change place{" "}
                <span
                  aria-hidden="true"
                  className="inline-block transition-transform group-open:rotate-90"
                >
                  ›
                </span>
              </summary>
              <div className="pt-2 pb-1">
                <PlaceSwitcher levels={levels} />
              </div>
            </details>
          )}
        </div>
        {levels.length > 0 && (
          <div className="mt-5 hidden md:block">
            <PlaceSwitcher levels={levels} />
          </div>
        )}

        {details && (
          <details className="group text-[13px] md:mt-3">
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
      </header>

      <SectionTabs sections={sections} />
    </>
  );
}

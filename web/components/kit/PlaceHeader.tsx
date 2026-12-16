import Link from "next/link";
import { ROLE } from "@/components/editorial/system";
import { PlaceSwitcher, SectionTabs, type SwitchLevel } from "./PlaceNav";
import { t, type Locale } from "@/lib/i18n";

export type Crumb = { name: string; href: string };
export type LocatorShape = { id: string; d: string; current: boolean };

/**
 * The top of every place page, at every level.
 *
 * Name in English and Nepali, its type, the breadcrumb, a locator map, and a
 * Province › District › Local government switcher backed by real URLs. The
 * topic tabs under it stay on screen while the page scrolls, so a long
 * profile is never more than one click from any section.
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
  eyebrow,
  meta,
  locale = "en",
  nameLang,
}: {
  name: string;
  /** The name in the other script: Nepali on the English edition, English on the Nepali one. */
  nameNe: string | null;
  locale?: Locale;
  /** Set when the h1 is not in the page's language (a Nepali page with no Nepali name). */
  nameLang?: "en" | "ne";
  typeLabel?: string;
  /** A short line above the name: "District · Bagmati Province". */
  eyebrow?: string;
  /** Under the name: the plain description, the P-code. */
  meta?: React.ReactNode;
  crumbs: Crumb[];
  levels: SwitchLevel[];
  sections: { id: string; label: string }[];
  locator?: { width: number; height: number; shapes: LocatorShape[]; label: string };
  compareHref?: string;
}) {
  return (
    <>
      <header className="border-ink border-b-2 pb-6">
        <nav
          aria-label={t(locale, "place.crumbs")}
          className="text-ink-faint mb-4 text-[13px]"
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

        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-x-6 gap-y-8">
          <div>
            {eyebrow && <p className="text-ink-faint mb-2 text-[13px]">{eyebrow}</p>}
            <h1
              className="text-ink text-[clamp(2.25rem,1.8rem+2.2vw,3.5rem)] leading-[0.98] font-semibold tracking-[-0.035em]"
              style={ROLE.display}
              lang={nameLang}
            >
              {name}
            </h1>
            <p className="mt-2 flex flex-wrap items-baseline gap-x-3 text-[15px]">
              {nameNe ? (
                locale === "ne" ? (
                  <span lang="en" className="text-ink-soft text-[17px]">
                    {nameNe}
                  </span>
                ) : (
                  <span lang="ne" className="text-ink-soft ne text-[17px]">
                    {nameNe}
                  </span>
                )
              ) : null}
              {typeLabel && <span className="text-ink-faint">{typeLabel}</span>}
            </p>
            {meta && <div className="text-ink-soft mt-3 text-[14px]">{meta}</div>}
          </div>

          {locator && (
            <svg
              viewBox={`0 0 ${locator.width} ${locator.height}`}
              className="h-auto w-20 sm:w-36 md:w-52"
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
        <div className="mt-6 flex flex-wrap items-end gap-x-6 gap-y-3">
          {levels.length > 0 && <PlaceSwitcher levels={levels} locale={locale} />}
          {compareHref && (
            <Link
              href={compareHref}
              className="text-ink border-ink border-b pb-0.5 text-[13px] no-underline"
            >
              {t(locale, "place.compare")}
            </Link>
          )}
        </div>
      </header>

      <SectionTabs sections={sections} locale={locale} />
    </>
  );
}

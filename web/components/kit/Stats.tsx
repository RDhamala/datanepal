import { competitionRanks } from "@/lib/ranks";
import Link from "@/components/kit/Link";
import type { Unit } from "@/lib/types";
import {
  DotStrip,
  type StripMark,
  type StripPoint,
  type StripSource,
} from "./DotStrip";
import { numbers } from "@/lib/numbers";

export type Compare = { label: string; value: number; text?: string };

/** Number and unit set apart, so the unit reads as smaller than the figure. */
function Figure({
  value,
  unit,
  size,
  text: given,
}: {
  value: number;
  unit?: Unit;
  size: string;
  /** Overrides the formatted value, e.g. "US$1,536" instead of "US$1.5k". */
  text?: string;
}) {
  const text = given ?? numbers.withUnit(value, unit);
  // Devanagari digits and the Nepali compact words stay with the number:
  // "२.९ करोड" is one figure, as "29.2M" is.
  const m = text.match(
    /^([^\d\u0966-\u096F-]*[-\d\u0966-\u096F.,]+(?:[kMBT]|\s(?:हजार|लाख|करोड|अरब))?)(.*)$/,
  );
  const [num, rest] = m ? [m[1], m[2]] : [text, ""];
  return (
    <span className={`fig-num ${size}`}>
      {num}
      {rest && <span className="fig-unit">{rest.trim()}</span>}
    </span>
  );
}

/**
 * One headline figure with its context built in.
 *
 * From Stats NZ's place summaries: the value, its date and status, a rule,
 * then the parent's and Nepal's figures underneath. The comparison is part of
 * the figure, so no sentence is needed to say whether the number is high.
 */
export function QuickStat({
  label,
  value,
  unit,
  when,
  compare = [],
  accent,
  text,
  extra,
  href,
}: {
  label: string;
  value: number;
  unit?: Unit;
  /** "2021 census", "2023 projection". */
  when: string;
  /**
   * The page behind this figure. The label becomes a visible link with an
   * arrow, and the whole figure is its click target, so a reader on a phone
   * can tap the number they want to know more about.
   */
  href?: string;
  compare?: Compare[];
  accent?: string;
  text?: string;
  /** Under the rule: a change line, a sparkline. */
  extra?: React.ReactNode;
}) {
  return (
    <div className={href ? "group relative min-w-0" : "min-w-0"}>
      <div className="qs-label">
        {accent && (
          <span
            aria-hidden
            className="h-3 w-[3px] shrink-0"
            style={{ background: accent }}
          />
        )}
        {href ? (
          <Link
            href={href}
            className="text-ink-soft group-hover:text-ink decoration-line-strong underline underline-offset-4 after:absolute after:inset-0 after:content-['']"
          >
            {label}
            <span aria-hidden="true"> →</span>
          </Link>
        ) : (
          label
        )}
      </div>
      <div className="mt-1.5 leading-none">
        <Figure value={value} unit={unit} text={text} size="qs-size" />
      </div>
      <div className="qs-when">{when}</div>
      {compare.length > 0 && (
        <dl className="border-line mt-3 space-y-0.5 border-t pt-2 text-[12px]">
          {compare.map((c) => (
            <div key={c.label} className="flex justify-between gap-3">
              <dt className="text-ink-faint">{c.label}</dt>
              <dd className="text-ink-soft tabular m-0">
                {c.text ?? numbers.withUnit(c.value, unit)}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {extra && <div className="qs-rule">{extra}</div>}
    </div>
  );
}

export function QuickStatRow({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-2 gap-x-8 gap-y-8 md:grid-cols-4">{children}</div>
  );
}

/**
 * One measure as one row: name, value, where it sits among every peer.
 *
 * Borrowed from ONS Explore Local Statistics. A place page becomes a stack of
 * these instead of a run of paragraphs, and each row answers "is this high?"
 * by showing it.
 */
export function IndicatorRow({
  name,
  when,
  value,
  unit,
  points,
  source,
  focusId,
  marks,
  accent,
  noun,
  scale,
  within,
}: {
  name: string;
  when: string;
  value: number;
  unit?: Unit;
  /** Every peer inline, or a shared file the strip loads (see lib/strips). */
  points?: StripPoint[];
  source?: StripSource;
  focusId: string;
  marks: StripMark[];
  accent: string;
  /** Plural, for "Nth of N local governments". */
  noun: string;
  scale?: "linear" | "log";
  /** Rank inside the parent, if known: { rank, of, parent }. */
  within?: { rank: number; of: number; parent: string };
}) {
  const inline = points ?? [];
  const rank = source
    ? (source.focusRank ?? 0)
    : (competitionRanks(inline).get(focusId) ?? 0);
  const count = source?.count ?? inline.length;
  const N = numbers;

  return (
    <div className="border-line grid gap-x-10 gap-y-3 border-t py-5 md:grid-cols-[11rem_8.5rem_minmax(0,1fr)] md:items-center">
      <div>
        <div className="text-ink text-[14px] font-semibold">{name}</div>
        <div className="text-ink-faint mt-0.5 text-[12px]">{when}</div>
      </div>
      <div className="leading-none">
        <Figure value={value} unit={unit} size="text-[26px]" />
      </div>
      <div>
        <DotStrip
          points={points}
          source={source}
          focusId={focusId}
          marks={marks}
          unit={unit}
          accent={accent}
          label={name}
          noun={noun}
          scale={scale}
          idle={
            rank > 0 ? (
              <span className="text-ink-faint text-[12px]">
                <span className="text-ink-soft">
                  {N.ordinal(rank)} of {count}
                </span>{" "}
                {noun}
                {within && (
                  <>
                    {" · "}
                    <span className="text-ink-soft">
                      {N.ordinal(within.rank)} of {within.of}
                    </span>{" "}
                    in {within.parent}
                  </>
                )}
              </span>
            ) : undefined
          }
        />
      </div>
    </div>
  );
}

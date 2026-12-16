import type { Unit } from "@/lib/types";
import { numbersFor, say, type Locale } from "@/lib/i18n";
import {
  DotStrip,
  type StripMark,
  type StripPoint,
  type StripSource,
} from "./DotStrip";

export type Compare = { label: string; value: number };

/** Number and unit set apart, so the unit reads as smaller than the figure. */
function Figure({
  value,
  unit,
  size,
  text: given,
  locale = "en",
}: {
  value: number;
  unit?: Unit;
  size: string;
  /** Overrides the formatted value, e.g. "US$1,536" instead of "US$1.5k". */
  text?: string;
  locale?: Locale;
}) {
  const text = given ?? numbersFor(locale).withUnit(value, unit);
  // Devanagari digits and the Nepali compact words stay with the number:
  // "२.९ करोड" is one figure, as "29.2M" is.
  const m = text.match(
    /^([^\d\u0966-\u096F-]*[-\d\u0966-\u096F.,]+(?:[kMBT]|\s(?:हजार|लाख|करोड|अरब))?)(.*)$/,
  );
  const [num, rest] = m ? [m[1], m[2]] : [text, ""];
  return (
    <span className={`text-ink tabular font-semibold tracking-[-0.02em] ${size}`}>
      {num}
      {rest && (
        <span className="text-ink-soft ml-0.5 text-[0.5em] font-medium">
          {rest.trim()}
        </span>
      )}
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
  locale = "en",
}: {
  locale?: Locale;
  label: string;
  value: number;
  unit?: Unit;
  /** "2021 census", "2023 projection". */
  when: string;
  compare?: Compare[];
  accent?: string;
  text?: string;
  /** Under the rule: a change line, a sparkline. */
  extra?: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <div className="text-ink-soft flex items-center gap-2 text-[13px]">
        {accent && (
          <span
            aria-hidden
            className="h-3 w-[3px] shrink-0"
            style={{ background: accent }}
          />
        )}
        {label}
      </div>
      <div className="mt-1.5 leading-none">
        <Figure
          value={value}
          unit={unit}
          text={text}
          locale={locale}
          size="text-[clamp(1.75rem,1.4rem+1vw,2.25rem)]"
        />
      </div>
      <div className="text-ink-faint mt-1.5 text-[12px]">{when}</div>
      {compare.length > 0 && (
        <dl className="border-line mt-3 space-y-0.5 border-t pt-2 text-[12px]">
          {compare.map((c) => (
            <div key={c.label} className="flex justify-between gap-3">
              <dt className="text-ink-faint">{c.label}</dt>
              <dd className="text-ink-soft tabular m-0">
                {numbersFor(locale).withUnit(c.value, unit)}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {extra && (
        <div className="border-line mt-3 border-t pt-2 text-[12px]">{extra}</div>
      )}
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
  locale = "en",
}: {
  locale?: Locale;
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
    : [...inline].sort((a, b) => b.value - a.value).findIndex((p) => p.id === focusId) +
      1;
  const count = source?.count ?? inline.length;
  const N = numbersFor(locale);

  return (
    <div className="border-line grid gap-x-10 gap-y-3 border-t py-5 md:grid-cols-[11rem_8.5rem_minmax(0,1fr)] md:items-center">
      <div>
        <div className="text-ink text-[14px] font-semibold">{name}</div>
        <div className="text-ink-faint mt-0.5 text-[12px]">{when}</div>
      </div>
      <div className="leading-none">
        <Figure value={value} unit={unit} size="text-[26px]" locale={locale} />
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
          locale={locale}
        />
        {rank > 0 && locale === "ne" && (
          <p className="text-ink-faint mt-1 text-[12px]">
            {say(locale, "rank", N.ordinal(rank), N.int(count), noun)}
            {within &&
              ` · ${say(locale, "rankWithin", N.ordinal(within.rank), N.int(within.of), within.parent)}`}
          </p>
        )}
        {rank > 0 && locale === "en" && (
          <p className="text-ink-faint mt-1 text-[12px]">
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
          </p>
        )}
      </div>
    </div>
  );
}

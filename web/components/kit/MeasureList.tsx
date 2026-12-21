import Link from "@/components/kit/Link";
import { Spark } from "@/components/prototype/Spark";

export type MeasureItem = {
  id: string;
  name: string;
  nameNe?: string | null;
  href: string;
  /** Already formatted: "76.2%", "US$1,536". */
  value?: string;
  /** "2023", "2021 census", "Largest party". */
  when?: string;
  /** "+4.1 points on 2013". */
  change?: string;
  points?: { year: number; value: number }[];
  /** A line under the name explaining how to read the value. */
  note?: string;
};

/**
 * Measures as ruled rows: name, a sparkline where there is a series, then the
 * latest value and its date. Used for a topic's indicators and an
 * indicator's neighbours. Real list markup; each row is one link.
 */
export function MeasureList({
  items,
  accent,
  label,
  columns = 2,
}: {
  items: MeasureItem[];
  accent: string;
  label: string;
  columns?: 1 | 2;
}) {
  return (
    <ul
      aria-label={label}
      className={`m-0 grid list-none gap-x-12 p-0 ${columns === 2 ? "md:grid-cols-2" : ""}`}
    >
      {items.map((m) => (
        <li key={m.id} className="border-line border-b">
          <Link
            href={m.href}
            className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 py-3.5 no-underline"
          >
            <span className="min-w-0">
              <span className="text-ink block text-[15px] font-medium group-hover:underline">
                {m.name}
              </span>
              {(m.nameNe || m.change) && (
                <span className="text-ink-faint mt-0.5 block text-[12px]">
                  {m.change ?? (
                    <span lang="ne" className="ne">
                      {m.nameNe}
                    </span>
                  )}
                </span>
              )}
              {m.note && (
                <span className="text-ink-faint mt-0.5 block text-[12px]">
                  {m.note}
                </span>
              )}
            </span>
            <span className="flex items-center gap-4">
              {m.points && m.points.length >= 3 && (
                <span className="hidden sm:block" aria-hidden>
                  <Spark
                    points={m.points.slice(-30)}
                    color={accent}
                    width={72}
                    height={22}
                  />
                </span>
              )}
              <span className="text-right">
                <span className="text-ink tabular block text-[16px] font-semibold">
                  {m.value ?? "–"}
                </span>
                {m.when && (
                  <span className="text-ink-faint block text-[11.5px]">{m.when}</span>
                )}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

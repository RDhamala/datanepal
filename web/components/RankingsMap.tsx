"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "@/components/kit/Link";
import { readerRamp } from "@/components/kit/topic";
import { binFor } from "@/lib/viz";
import type { RankedPlace } from "@/lib/rankings";

type Shapes = {
  box: string;
  provinces: string;
  locals: Record<string, string>;
};

const NONE = "#dcdfe3";
const LAND = "#f3f4f5";
/** Shades for up to six classes, spread over the whole ramp. */
const shadesFor = (n: number) =>
  Array.from({ length: n }, (_, i) =>
    n === 1 ? readerRamp[4] : readerRamp[Math.round((i * 6) / (n - 1))],
  );

/*
  All 753 local governments, shaded by the chosen figure. A drawing, not a
  second way through the page: the list below has every place, its figure and
  its link, so the map is one image to a screen reader rather than 753 stops
  for a keyboard. The outlines arrive only when a list that needs them opens.
*/
export function RankingsMap({
  rows,
  breaks,
  province,
  few,
  text,
}: {
  rows: RankedPlace[];
  breaks: number[];
  province: string;
  few: string;
  text: (value: number) => string;
}) {
  const [shapes, setShapes] = useState<Shapes | null>(null);
  const [failed, setFailed] = useState(false);
  const [at, setAt] = useState<number | null>(null);
  useEffect(() => {
    import("@/lib/atlas/nepal-locals.json").then(
      (m) => setShapes(m.default as Shapes),
      () => setFailed(true),
    );
  }, []);

  const shades = useMemo(() => shadesFor(breaks.length + 1), [breaks]);
  const inside = (r: RankedPlace) => !province || r.href.startsWith(`/np/${province}/`);
  // Pointing at a place must not redraw the other 752.
  const drawn = useMemo(
    () =>
      shapes &&
      rows.map((r) => {
        const bin = binFor(r.value, breaks);
        return (
          <path
            key={r.at}
            data-i={r.at}
            d={shapes.locals[r.href.slice(4, -1)]}
            fill={bin === null ? NONE : shades[bin]}
            opacity={inside(r) ? 1 : 0.2}
            stroke="#fff"
            strokeWidth=".4"
          />
        );
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shapes, rows, breaks, shades, province],
  );
  if (failed) return null;

  const point = (e: React.PointerEvent | React.MouseEvent) => {
    const i = (e.target as Element).getAttribute("data-i");
    if (i !== null) setAt(Number(i));
  };
  const read = at === null ? undefined : rows.find((r) => r.at === at);
  // A group too small everywhere for steps is only listed or not.
  const label = (i: number) =>
    !breaks.length
      ? "10 people or more"
      : i === 0
        ? `Under ${breaks[0]}%`
        : i === breaks.length
          ? `${breaks[i - 1]}% and over`
          : `${breaks[i - 1]}–${breaks[i]}%`;
  const missing = rows.some((r) => r.value === undefined && inside(r));

  return (
    <div className="rankings-map">
      <svg
        viewBox={shapes?.box ?? "0 0 1100 638"}
        role="img"
        aria-label="Map of Nepal’s local governments, shaded by this figure. The list below gives every figure."
        onPointerMove={point}
        onClick={point}
      >
        {shapes && drawn && (
          <>
            <path d={shapes.provinces} fill={LAND} />
            {drawn}
            {/* A pale edge, so the province lines show on the darkest shade. */}
            <path
              d={shapes.provinces}
              fill="none"
              stroke="#fff"
              strokeWidth="2.4"
              pointerEvents="none"
            />
            <path
              d={shapes.provinces}
              fill="none"
              stroke="#142336"
              strokeOpacity=".7"
              strokeWidth=".8"
              pointerEvents="none"
            />
            {read && (
              <path
                d={shapes.locals[read.href.slice(4, -1)]}
                fill="none"
                stroke="#142336"
                strokeWidth="2"
                pointerEvents="none"
              />
            )}
          </>
        )}
      </svg>
      <p className="rankings-map-read">
        {read ? (
          <>
            <Link href={read.href}>{read.name}</Link>, {read.where.split(", ").at(-1)}{" "}
            <strong>{read.value === undefined ? few : text(read.value)}</strong>
          </>
        ) : (
          "Point at or tap a place to read it."
        )}
      </p>
      <ul aria-label="Map shades">
        {shades.map((shade, i) => (
          <li key={shade}>
            <i style={{ background: shade }} />
            {label(i)}
          </li>
        ))}
        {missing && (
          <li>
            <i style={{ background: NONE }} />
            {few}
          </li>
        )}
        <li>
          <i style={{ background: LAND }} />
          Protected area
        </li>
      </ul>
    </div>
  );
}

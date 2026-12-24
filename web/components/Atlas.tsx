import { useEffect, useRef, useState } from "react";
import type { Place } from "@/lib/place-stories";
import { SHORT_NAMES } from "@/lib/maplabels";
import outlines from "@/lib/atlas/districts.json";

type Shape = { d: string; x: number; y: number; r: number; b: number };
type Shapes = Record<string, Shape>;
type Pick = (place: Place) => void;
const shapes: Shapes = outlines;

// Endpoints in the approved 1040 × 560 drawing. On phones three labels
// move so the leaders stay clear of the edge and neighbouring districts.
const pins: [string, number, number, number, number][] = [
  ["Darchula", 84, 40, 6, 42],
  ["Humla", 191, 58, 252, 8],
  ["Kailali", 88, 217, 35, 286],
  ["Dang", 245, 297, 209, 397],
  ["Gorkha", 485, 264, 485, 174],
  ["Kathmandu", 540, 323, 605, 244],
  ["Rautahat", 538, 384, 493, 479],
  ["Taplejung", 794, 314, 808, 230],
  ["Jhapa", 805, 454, 775, 515],
];

/**
 * District names on the enlarged map. One that would cover another moves up or
 * down a line, and if that fails waits for the next zoom step. The reviewed
 * short names go first: they mark the valley, where space is tightest.
 */
function placeNames(districts: Place[], size: number) {
  const taken: number[][] = [];
  return districts
    .map((p) => ({ p, name: SHORT_NAMES[p.name] ?? p.name }))
    .sort((a, b) => Number(b.name !== b.p.name) - Number(a.name !== a.p.name))
    .map(({ p, name }) => {
      const s = shapes[p.path];
      const x = (s.x + s.r) / 2;
      const half = name.length * size * 0.31;
      const y = [0, 1, -1, 1.6, -1.6]
        .map((n) => (s.y + s.b) / 2 + n * size)
        .find((y) =>
          taken.every(
            ([a, b, c]) => Math.abs(a - x) > half + c || Math.abs(b - y) > size * 1.15,
          ),
        );
      if (y !== undefined) taken.push([x, y, half]);
      return { id: p.id, name, x, y };
    });
}

export function useWidth(ready = true) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number>();
  useEffect(() => {
    if (!ready) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width) setWidth(entry.contentRect.width);
    });
    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ready]);
  return { ref, width: width ?? 1030, measured: width !== undefined };
}

/**
 * How many of a wrapping row's children share its first line. The stylesheet
 * clips the lines below, so the row is already right before this is known.
 */
export function useFit(names: string) {
  const row = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<number>();
  useEffect(() => {
    const items = [...row.current!.children] as HTMLElement[];
    const observer = new ResizeObserver(() =>
      setFit(items.filter((b) => b.offsetTop === items[0].offsetTop).length),
    );
    [row.current!, ...items].forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [names]);
  return { row, fit };
}

type LabelProps = {
  districts: Place[];
  chosen: Place;
  width: number;
  className?: string;
  pick: Pick;
  hover: (p?: Place) => void;
};

/** The nine named districts, sized for a map drawn `width` pixels wide. */
function DistrictLabels({
  districts,
  chosen,
  width,
  className = "",
  pick,
  hover,
}: LabelProps) {
  const mobile = width < 720;
  const unit = 1040 / width;
  const font = (mobile ? 10.7 : 14) * unit;
  return (
    <g className={"dn-labels " + className}>
      {pins.map(([name, x, y, X, Y]) => {
        const p = districts.find((item) => item.name === name)!;
        if (mobile && name === "Darchula") {
          X = -5;
          Y = 66;
        }
        if (mobile && name === "Kathmandu") {
          X = 590;
          Y = 209;
        }
        if (mobile && name === "Taplejung") {
          X = 825;
          Y = 254;
        }
        const end =
          name === "Kailali" || name === "Dang" || (name === "Darchula" && !mobile);
        const start = name === "Gorkha" || name === "Humla";
        const anchor = end ? "end" : start ? "start" : "middle";
        const active = p.id === chosen.id;
        return (
          <g
            key={name}
            data-active={active}
            onClick={() => pick(p)}
            onPointerEnter={() => hover(p)}
            onPointerLeave={() => hover()}
          >
            <line
              x1={x}
              y1={y}
              x2={X + (Number(end) - Number(start)) * 6}
              y2={Y + (end || start ? 0 : Math.sign(y - Y) * font * 0.8)}
            />
            <circle cx={x} cy={y} r={unit * (active ? 5 : 3)} />
            <text x={X} y={Y + font * 0.34} textAnchor={anchor} fontSize={font}>
              {SHORT_NAMES[name] ?? name}
            </text>
          </g>
        );
      })}
    </g>
  );
}

export function CountryMap({
  districts,
  chosen,
  preview,
  pick,
  hover,
  zoom,
}: {
  districts: Place[];
  /** Filled crimson. The one under the pointer is the darker blue instead. */
  chosen: Place;
  preview: Place;
  pick: Pick;
  hover: (p?: Place) => void;
  zoom: number;
}) {
  const { ref, width, measured } = useWidth();
  const unit = 1040 / width;
  const size = Math.min(12, (13 * unit) / zoom);
  // A phone gets the small file until the reader zooms in.
  const [relief, setRelief] = useState<string>();
  useEffect(() => {
    const phone = matchMedia("(max-width: 719px)").matches && zoom === 1;
    setRelief(phone ? "/relief/nepal-small.avif" : "/relief/nepal.avif");
  }, [zoom]);
  const [tip, setTip] = useState<{ name: string; x: number; y: number }>();
  useEffect(() => {
    const el = ref.current;
    if (!el || zoom === 1) return;
    const s = shapes[preview.path] ?? shapes["bagmati/kathmandu"];
    el.scrollLeft =
      (el.scrollWidth * ((s.x + s.r) / 2 + 97)) / 1040 - el.clientWidth / 2;
    el.scrollTop =
      (el.scrollHeight * ((s.y + s.b) / 2 + 14)) / 560 - el.clientHeight / 2;
    // Recenter on zoom only. Pointer previews must never move the map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom]);
  return (
    <div className="dn-viewport" data-zoomed={zoom > 1} ref={ref}>
      <svg
        role="group"
        aria-label="Districts of Nepal"
        viewBox="-97 -14 1040 560"
        style={{ width: zoom * 100 + "%" }}
      >
        {districts.map((p) => {
          const s = shapes[p.path];
          return (
            <a
              key={p.id}
              href={"/np/" + p.path + "/"}
              aria-label={p.name + " district"}
              data-active={p.id === chosen.id}
              data-over={p.id === preview.id}
              onPointerEnter={(e) => {
                if (e.pointerType !== "touch") hover(p);
              }}
              onPointerMove={(e) => {
                if (e.pointerType !== "touch")
                  setTip({ name: p.name, x: e.clientX, y: e.clientY });
              }}
              onPointerLeave={() => {
                setTip(undefined);
                hover();
              }}
              onFocus={() => hover(p)}
              onBlur={() => hover()}
              onClick={(e) => {
                if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                pick(p);
              }}
            >
              <path id={"outline-" + p.id} d={s.d} className="dn-shape" />
            </a>
          );
        })}
        {/* Nepal's own mountains and plains, as light and shade over the fills, so
            hovering and choosing still colour the district below. Drawn once the
            page is up: the map works without it. */}
        {relief && (
          <image
            className="dn-relief"
            href={relief}
            width="840"
            height="490"
            pointerEvents="none"
            aria-hidden="true"
          />
        )}
        {shapes[preview.path] && (
          <path className="dn-ring" d={shapes[preview.path].d} />
        )}
        <g
          data-tier="full"
          strokeWidth={(4 * unit) / zoom}
          pointerEvents="none"
          style={{ display: zoom > 1 ? "block" : "none" }}
        >
          <g>
            {placeNames(districts, size).map(({ id, name, x, y }) => (
              <text
                key={id}
                x={x}
                y={y}
                fontSize={size}
                textAnchor="middle"
                visibility={y === undefined ? "hidden" : undefined}
              >
                {name}
              </text>
            ))}
          </g>
        </g>
        {/* The page is written before anyone knows how wide the screen is, so it
            carries the names at both sizes and the stylesheet shows one. */}
        {zoom === 1 &&
          (measured ? [width] : [1030, 375]).map((w) => (
            <DistrictLabels
              key={w === width ? "map" : "phone"}
              className={measured ? "" : w < 720 ? "dn-narrow" : "dn-wide"}
              width={w}
              {...{ districts, chosen, pick, hover }}
            />
          ))}
      </svg>
      {tip && (
        <span className="dn-tip" style={{ left: tip.x + 10, top: tip.y - 40 }}>
          {tip.name}
        </span>
      )}
    </div>
  );
}

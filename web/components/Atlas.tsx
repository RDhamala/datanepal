import { useEffect, useRef, useState } from "react";
import type { Place } from "@/lib/place-stories";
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

function useWidth(ready = true) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1030);
  useEffect(() => {
    if (!ready) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width) setWidth(entry.contentRect.width);
    });
    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ready]);
  return { ref, width };
}

export function CountryMap({
  districts,
  preview,
  pick,
  hover,
  zoom,
}: {
  districts: Place[];
  preview: Place;
  pick: Pick;
  hover: (p?: Place) => void;
  zoom: number;
}) {
  const { ref, width } = useWidth();
  const mobile = width < 720;
  const unit = 1040 / width;
  const font = (mobile ? 10.7 : 14) * unit;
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
        <defs>
          <pattern
            id="grain"
            patternUnits="userSpaceOnUse"
            width="5"
            height="5"
            patternTransform={`scale(${width > 0 ? Math.max(1, (0.8 * unit) / zoom) : 1})`}
          >
            <circle cx="2.5" cy="2.5" r=".85" fill="#234f8c" opacity=".48" />
          </pattern>
        </defs>
        {districts.map((p) => {
          const s = shapes[p.path];
          return (
            <a
              key={p.id}
              href={"/np/" + p.path + "/"}
              aria-label={p.name + " district"}
              data-active={p.id === preview.id}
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
        {/* Keep the pattern independent of the solid fill on .dn-shape. */}
        <g fill="url(#grain)" pointerEvents="none" aria-hidden="true">
          {districts.map((p) => (
            <path key={p.id} d={shapes[p.path].d} />
          ))}
        </g>
        <g
          data-tier="full"
          pointerEvents="none"
          style={{ display: zoom > 1 ? "block" : "none" }}
        >
          <g>
            {districts.map((p) => {
              const s = shapes[p.path];
              return (
                <text
                  key={p.id}
                  x={(s.x + s.r) / 2}
                  y={(s.y + s.b) / 2}
                  fontSize={Math.min(12, (13 * unit) / zoom)}
                  textAnchor="middle"
                >
                  {p.name}
                </text>
              );
            })}
          </g>
        </g>
        {zoom === 1 && (
          <g className="dn-labels">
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
                name === "Kailali" ||
                name === "Dang" ||
                (name === "Darchula" && !mobile);
              const start = name === "Gorkha" || name === "Humla";
              const anchor = end ? "end" : start ? "start" : "middle";
              const active = p.id === preview.id;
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
                    {name}
                  </text>
                </g>
              );
            })}
          </g>
        )}
      </svg>
      {tip && (
        <span className="dn-tip" style={{ left: tip.x + 10, top: tip.y - 40 }}>
          {tip.name}
        </span>
      )}
    </div>
  );
}

export function LocalMap({
  choices,
  place,
  pick,
}: {
  choices: Place[];
  place: Place;
  pick: Pick;
}) {
  const [data, setData] = useState<Shapes>();
  const [failed, setFailed] = useState(false);
  const [hover, setHover] = useState<Place>();
  const { ref, width } = useWidth(!!data && choices.length > 0);
  useEffect(() => {
    import("@/lib/atlas/locals.json")
      .then((m) => setData(m.default))
      .catch(() => setFailed(true));
  }, []);
  if (failed) return <p>Map unavailable. Choose a local government from the list.</p>;
  if (!data || !choices.length) return <p>Loading local boundaries…</p>;
  const regions = choices.map((p) => data[p.path]);
  const x = Math.min(...regions.map((s) => s.x)) - 14;
  const y = Math.min(...regions.map((s) => s.y)) - 14;
  const w = Math.max(...regions.map((s) => s.r)) + 14 - x;
  const h = Math.max(...regions.map((s) => s.b)) + 14 - y;
  const font =
    (width < 550 ? 11 : 14) * Math.max(w / width, h / Math.min(395, width * 0.6));
  const used: { x: number; y: number; half: number }[] = [];
  const selected = hover ?? place;
  return (
    <div ref={ref} className="dn-local-map">
      <svg role="group" aria-label="Local governments" viewBox={[x, y, w, h].join(" ")}>
        {choices.map((p, i) => (
          <a
            key={p.id}
            href={"/np/" + p.path + "/"}
            aria-label={p.name + " local government"}
            onPointerEnter={() => setHover(p)}
            onPointerLeave={() => setHover(undefined)}
            onFocus={() => setHover(p)}
            onBlur={() => setHover(undefined)}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
              e.preventDefault();
              pick(p);
            }}
          >
            <path
              d={regions[i].d}
              fill={place.id === p.id ? "#bb2440" : "#94b5d5"}
              stroke="#fff"
              strokeWidth="1.6"
            />
          </a>
        ))}
        {[...choices]
          .sort((a, b) => Number(b.id === selected.id) - Number(a.id === selected.id))
          .map((p) => {
            const s = data[p.path];
            const half = p.name.length * font * 0.28;
            const cx = Math.max(x + half, Math.min(x + w - half, (s.x + s.r) / 2));
            const cy = (s.y + s.b) / 2;
            if (
              used.some(
                (q) =>
                  Math.abs(q.x - cx) < half + q.half + font * 0.4 &&
                  Math.abs(q.y - cy) < font * 1.5,
              )
            )
              return null;
            used.push({ x: cx, y: cy, half });
            return (
              <text
                pointerEvents="none"
                key={p.id}
                x={cx}
                y={cy}
                fontSize={font}
                textAnchor="middle"
              >
                {p.name}
              </text>
            );
          })}
      </svg>
    </div>
  );
}

import { useEffect, useMemo, useState } from "react";
import type { Place } from "@/lib/place-stories";
import { LINE, localLayout } from "@/lib/local-labels";
import { useWidth } from "./Atlas";

type Shape = { d: string; x: number; y: number; r: number; b: number };

/** A district's local governments, every one of them named. */
export function LocalMap({
  choices,
  place,
  pick,
}: {
  choices: Place[];
  place: Place;
  pick: (place: Place) => void;
}) {
  const [data, setData] = useState<Record<string, Shape>>();
  const [failed, setFailed] = useState(false);
  const [focus, setFocus] = useState<Place>();
  const { ref, width } = useWidth(!!data && choices.length > 0);
  const ids = choices.map((p) => p.id).join();
  const drawn = Math.round(width);
  const map = useMemo(
    () =>
      data && choices.length
        ? localLayout(
            choices.map((p) => ({ name: p.name, shape: data[p.path] })),
            drawn,
          )
        : undefined,
    // The parent builds a new list on every render; its places are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, ids, drawn],
  );
  useEffect(() => {
    import("@/lib/atlas/locals.json")
      .then((m) => setData(m.default))
      .catch(() => setFailed(true));
  }, []);
  if (failed) return <p>Map unavailable. Choose a local government from the list.</p>;
  if (!data || !choices.length) return <p>Loading local boundaries…</p>;
  if (!map) return <p>Choose a local government from the list.</p>;
  const { scale, x, y, font } = map;
  return (
    <div ref={ref} className="dn-local-map">
      <svg
        role="group"
        aria-label="Local governments"
        viewBox={[x, y, map.width * scale, map.height * scale].join(" ")}
        style={{ aspectRatio: map.width + "/" + map.height }}
      >
        {choices.map((p) => (
          <a
            key={p.id}
            href={"/np/" + p.path + "/"}
            aria-label={p.name + " local government"}
            data-active={place.id === p.id}
            onFocus={(e) => {
              if (e.currentTarget.matches(":focus-visible")) setFocus(p);
            }}
            onBlur={() => setFocus(undefined)}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
              e.preventDefault();
              pick(p);
            }}
          >
            <path
              d={data[p.path].d}
              fill={place.id === p.id ? "#bb2440" : "#94b5d5"}
              stroke="#fff"
              strokeWidth={1.2 * scale}
            />
          </a>
        ))}
        {/* The district's own hills and plains, over the fills as on the Nepal map. */}
        <image
          className="dn-relief"
          href={`/relief/${choices[0].path.split("/")[1]}.avif`}
          width={Math.max(...choices.map((p) => data[p.path].r))}
          height={Math.max(...choices.map((p) => data[p.path].b))}
          preserveAspectRatio="none"
          pointerEvents="none"
          aria-hidden="true"
        />
        {focus && data[focus.path] && (
          <path className="dn-ring" d={data[focus.path].d} />
        )}
        {/* The links above already carry the names. */}
        <g
          aria-hidden="true"
          pointerEvents="none"
          transform={`translate(${x} ${y}) scale(${scale})`}
        >
          {map.labels.map(
            ({ leader }, i) =>
              leader && (
                <g key={choices[i].id}>
                  <line x1={leader[0]} y1={leader[1]} x2={leader[2]} y2={leader[3]} />
                  <circle cx={leader[0]} cy={leader[1]} r="2.5" />
                </g>
              ),
          )}
          {map.labels.map((label, i) => (
            <text
              key={choices[i].id}
              fontSize={font}
              textAnchor="middle"
              data-active={place.id === choices[i].id}
            >
              {label.lines.map((line, j) => (
                <tspan
                  key={j}
                  x={label.x}
                  y={
                    label.y + font * (0.35 + LINE * (j - (label.lines.length - 1) / 2))
                  }
                >
                  {line + (j < label.lines.length - 1 ? " " : "")}
                </tspan>
              ))}
            </text>
          ))}
        </g>
      </svg>
    </div>
  );
}

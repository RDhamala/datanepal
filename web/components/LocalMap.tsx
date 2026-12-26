import { useEffect, useMemo, useState } from "react";
import type { Place } from "@/lib/place-stories";
import {
  LINE,
  localLayout,
  startFor,
  STARTS,
  type LocalLayout,
} from "@/lib/local-labels";
import { useWidth } from "./Atlas";

/**
 * A picture's address once it has arrived. Safari draws a failed one as a "?"
 * filling its box, which here is the whole district: so did a dropped download,
 * and so would an iPhone too old for the format. Without it the map is complete.
 */
function useLoaded(src: string) {
  const [loaded, setLoaded] = useState("");
  useEffect(() => {
    const picture = new Image();
    picture.onload = () => setLoaded(src);
    picture.src = src;
    return () => {
      picture.onload = null;
    };
  }, [src]);
  return loaded === src;
}

export type Shape = { d: string; x: number; y: number; r: number; b: number };
type Props = {
  choices: Place[];
  /** Their outlines, by path. */
  data: Record<string, Shape>;
  /** Layouts worked out when the page was built, by width. */
  starts?: Record<number, LocalLayout | undefined>;
  place: Place;
  pick: (place: Place) => void;
};

/** A district's local governments, every one of them named. */
export function LocalMap(props: Props) {
  const { ref, width, measured } = useWidth();
  // As on the Nepal map: until the width is known, the names are laid out for
  // a phone and for a computer, and the stylesheet shows one of the two. A
  // district opened later has no such pair, and waits the instant that takes.
  const [phone, computer] = STARTS;
  const widths = measured
    ? [startFor(Math.round(width))]
    : props.starts
      ? [computer, phone]
      : [];
  return (
    <div ref={ref} className="dn-local-map">
      {widths.map((w) => (
        <Drawing
          key={w === phone && !measured ? "phone" : "map"}
          drawn={w}
          className={measured ? undefined : w === phone ? "dn-narrow" : "dn-wide"}
          {...props}
        />
      ))}
    </div>
  );
}

function Drawing({
  choices,
  data,
  starts,
  place,
  pick,
  drawn,
  className,
}: Props & { drawn: number; className?: string }) {
  const [focus, setFocus] = useState<Place>();
  const ids = choices.map((p) => p.id).join();
  const relief = `/relief/${choices[0]?.path.split("/")[1]}.avif`;
  const hills = useLoaded(relief);
  const map = useMemo(
    () =>
      starts?.[drawn] ??
      localLayout(
        choices.map((p) => ({ name: p.name, shape: data[p.path] })),
        drawn,
      ),
    // The parent builds a new list on every render; its places are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, ids, drawn],
  );
  if (!map) return <p>Choose a local government from the list.</p>;
  const { scale, x, y, font } = map;
  return (
    <svg
      className={className}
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
      {hills && (
        <image
          className="dn-relief"
          href={relief}
          width={Math.max(...choices.map((p) => data[p.path].r))}
          height={Math.max(...choices.map((p) => data[p.path].b))}
          preserveAspectRatio="none"
          pointerEvents="none"
          aria-hidden="true"
        />
      )}
      {focus && data[focus.path] && <path className="dn-ring" d={data[focus.path].d} />}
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
                y={label.y + font * (0.35 + LINE * (j - (label.lines.length - 1) / 2))}
              >
                {line + (j < label.lines.length - 1 ? " " : "")}
              </tspan>
            ))}
          </text>
        ))}
      </g>
    </svg>
  );
}

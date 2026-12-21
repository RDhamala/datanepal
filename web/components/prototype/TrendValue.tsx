import { exactValue, movement } from "@/lib/findings";
import type { Unit } from "@/lib/types";

type Point = { year: number; value: number };

/** Use the preceding observation, even when the series skips a year. */
export function TrendValue({
  point,
  previous,
  unit,
}: {
  point: Point;
  previous?: Point;
  unit?: Unit;
}) {
  return (
    <p className="trend-value">
      <strong>{exactValue(point.value, unit)}</strong>
      <span>{point.year}</span>
      {previous && (
        <span>
          {movement(previous.value, point.value, unit)} since {previous.year}
        </span>
      )}
    </p>
  );
}

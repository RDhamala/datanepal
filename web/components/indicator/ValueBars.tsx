import { type GraphicRow } from "./ShareChart";

export function ValueBars({
  rows,
  accent,
  ceiling,
}: {
  rows: GraphicRow[];
  accent: string;
  ceiling?: number;
}) {
  const max = ceiling ?? Math.max(1, ...rows.map((r) => r.value));
  return (
    <ol className="value-bars">
      {rows.map((r) => (
        <li key={r.label}>
          <span>{r.label}</span>
          <strong>{r.text}</strong>
          <div aria-hidden="true">
            <span style={{ width: (100 * r.value) / max + "%", background: accent }} />
          </div>
        </li>
      ))}
    </ol>
  );
}

"use client";

import { useRef, useState } from "react";
import { CopyLink } from "@/components/kit/CopyLink";
import { annualLine } from "@/lib/chart-scale";
import { SITE_ORIGIN } from "@/lib/site";

export type GraphicRow = { label: string; value: number; text: string };

// Export a self-contained, dated graphic. The host page never has to permit
// third-party frames, load scripts or rely on the live page's styles.
export function ShareChart({
  title,
  source,
  rows,
  series,
  ceiling,
}: {
  title: string;
  source: string;
  rows: GraphicRow[];
  series?: "line" | "columns";
  ceiling?: number;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const [embed, setEmbed] = useState("");
  const [ready, setReady] = useState(false);
  if (!rows.length) return null;
  const first = rows[0],
    last = rows[rows.length - 1];
  const lo = Math.min(0, ...rows.map((r) => r.value));
  const hi = ceiling ?? Math.max(0, ...rows.map((r) => r.value));
  const span = hi - lo || 1;
  const x = (r: GraphicRow) =>
    40 +
    (620 * (Number(r.label) - Number(first.label))) /
      Math.max(1, Number(last.label) - Number(first.label));
  const y = (v: number) => 300 - (186 * (v - lo)) / span;
  const height = series ? 400 : 135 + rows.length * 56;
  const description = series
    ? `${title}. ${first.label}: ${first.text}. ${last.label}: ${last.text}.`
    : `${title}. ${rows.map((r) => r.label + " " + r.text).join(", ")}.`;
  const uri = () =>
    "data:image/svg+xml;charset=utf-8," +
    encodeURIComponent(new XMLSerializer().serializeToString(ref.current!));
  const download = () => {
    const link = document.createElement("a");
    link.href = uri();
    link.download =
      "DataNepal-" + location.pathname.split("/").filter(Boolean).pop() + ".svg";
    link.click();
  };
  const copy = async () => {
    const a = document.createElement("a");
    a.href = SITE_ORIGIN + location.pathname;
    const img = document.createElement("img");
    img.alt = description;
    img.src = uri();
    img.width = 700;
    img.style.cssText = "max-width:100%;height:auto";
    a.append(img);
    setEmbed(a.outerHTML);
    setReady(false);
    try {
      await navigator.clipboard.writeText(a.outerHTML);
      setReady(true);
    } catch {
      /* The selected text is the fallback. */
    }
  };
  return (
    <div className="share-strip">
      <CopyLink label="Copy page link" />
      <details>
        <summary>Download or embed chart</summary>
        <div className="share-panel">
          <svg
            ref={ref}
            role="img"
            aria-label={description}
            viewBox={`0 0 700 ${height}`}
            width={700}
            height={height}
            fontFamily="Arial, sans-serif"
            fontSize="18"
            fill="black"
          >
            <title>{description}</title>
            <rect width="700" height={height} fill="white" />
            <text
              x="28"
              y="38"
              fontSize="21"
              fontWeight="bold"
              textLength={title.length > 54 ? 638 : undefined}
              lengthAdjust="spacingAndGlyphs"
            >
              {title}
            </text>
            {series ? (
              <g>
                <text x="40" y="82">
                  {first.label} · {first.text}
                </text>
                <text x="660" y="82" textAnchor="end">
                  {last.label} · {last.text}
                </text>
                <path d={`M35 ${y(0)}H665`} stroke="gray" />
                {series === "columns" ? (
                  rows.map((r) => (
                    <rect
                      key={r.label}
                      x={x(r) - 3}
                      y={Math.min(y(r.value), y(0))}
                      width="6"
                      height={Math.abs(y(r.value) - y(0))}
                      fill={r.value < 0 ? "gray" : "teal"}
                    />
                  ))
                ) : (
                  <g>
                    {rows.map((r) => (
                      <circle
                        key={r.label}
                        cx={x(r)}
                        cy={y(r.value)}
                        r={2.3}
                        fill="teal"
                      />
                    ))}
                    <path
                      d={annualLine(
                        rows,
                        (r) => Number(r.label),
                        x,
                        (r) => y(r.value),
                      )}
                      stroke="teal"
                      strokeWidth="4"
                      fill="none"
                    />
                  </g>
                )}
                <text x="40" y="330">
                  {first.label}
                </text>
                <text x="660" y="330" textAnchor="end">
                  {last.label}
                </text>
              </g>
            ) : (
              rows.map((r, i) => (
                <g key={i} transform={`translate(28 ${78 + i * 56})`}>
                  <text
                    textLength={r.label.length > 48 ? 455 : undefined}
                    lengthAdjust="spacingAndGlyphs"
                  >
                    {r.label}
                  </text>
                  <text x="644" textAnchor="end">
                    {r.text}
                  </text>
                  <rect y="10" width="644" height="10" fill="whitesmoke" />
                  <rect y="10" width={(644 * r.value) / span} height="10" fill="teal" />
                </g>
              ))
            )}
            <text
              x="28"
              y={height - 36}
              fontSize="16"
              textLength={source.length > 74 ? 630 : undefined}
              lengthAdjust="spacingAndGlyphs"
            >
              {source}
            </text>
            <text x="28" y={height - 13} fontSize="15">
              DataNepal · datanepal.org
            </text>
          </svg>
          <p>
            This snapshot includes the source. Check its reuse terms before publishing.
          </p>
          <button type="button" onClick={download}>
            Download SVG
          </button>
          <button type="button" onClick={copy}>
            Copy embed code
          </button>
          {embed && (
            <label>
              <span role="status">
                {ready ? "Embed code copied" : "Select and copy this HTML"}
              </span>
              <textarea readOnly onFocus={(e) => e.target.select()} value={embed} />
            </label>
          )}
        </div>
      </details>
    </div>
  );
}

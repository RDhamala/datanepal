import Link from "@/components/kit/Link";
export const metadata = { title: "Design system" };
const colors = [
  ["Ink", "#142336"],
  ["Secondary text", "#4e6175"],
  ["Links", "#185596"],
  ["Selection", "#bb2440"],
  ["Rules", "#dfe3e8"],
  ["Map", "#92b7dc"],
];
const ramp = [
  "#e3eefe",
  "#b9d5ff",
  "#89b5f5",
  "#558ee0",
  "#3069c6",
  "#174ca5",
  "#0c2c68",
];
const regions = [
  "#205c9f",
  "#c73b4a",
  "#148578",
  "#d69732",
  "#827596",
  "#458eb8",
  "#5867a5",
];
export default function DesignSystem() {
  return (
    <div className="dn-style-guide">
      <div className="dn-page-title">
        <div>DataNepal</div>
        <h1>Design system</h1>
        <p>Typography, colour and page layouts for reading Nepal’s statistics.</p>
      </div>
      <section>
        <h2>Typography</h2>
        <p>
          Georgia for titles and headline figures. Helvetica Neue or Arial for controls,
          labels and text. Use tabular figures to align values.
        </p>
        <div className="dn-specimen">National indicators</div>
        <p>16 px body text</p>
        <small>14 px sources and reference periods</small>
      </section>
      <section>
        <h2>Colour</h2>
        <div className="dn-swatches">
          {colors.map(([name, color]) => (
            <div key={name}>
              <span style={{ background: color }} />
              {name}
              <br />
              {color}
            </div>
          ))}
        </div>
        {[ramp, regions].map((row, i) => (
          <div key={i}>
            <h3>{i ? "Provinces" : "Map scale · Low to high"}</h3>
            <div className="dn-swatches">
              {row.map((color) => (
                <div key={color}>
                  <span style={{ background: color }} />
                  {color}
                </div>
              ))}
            </div>
          </div>
        ))}
        <p>
          Pair colours with labels and use line patterns for comparisons. Always provide
          a table for a chart.
        </p>
      </section>
      <section>
        <h2>Layout and spacing</h2>
        <p>
          Keep reading columns within 1,160 px. Use 18 px page margins on phones.
          Spacing follows a 4 px scale. Give controls at least 44 px of height.
        </p>
      </section>
      <section>
        <h2>Components in use</h2>
        <nav className="dn-about-links" aria-label="Component examples">
          <Link href="/">Search and district map</Link>
          <Link href="/np/karnali/humla/simkot/">Local indicators</Link>
          <Link href="/indicators/">Indicator directory</Link>
          <Link href="/compare/">Comparison charts</Link>
          <Link href="/datasets/">Source notes</Link>
        </nav>
      </section>
    </div>
  );
}

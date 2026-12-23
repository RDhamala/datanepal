# web

Static frontend. Next.js with `output: "export"` — every page is generated at
build time from the published datasets in `../publish/dist/`. The browser loads the search index and comparison UI on demand.

## Build

```bash
# from the repo root, first produce the data
python -m publish.export

cd web
npm install
npm run build      # builds pages in out/
```

`out/` is a plain directory of HTML — deployable to any static host.

## Pages

| Route | Count |
|---|---|
| `/` | 1 |
| `/np/[province]/` | 7 |
| `/np/[province]/[district]/` | 77 |

URLs are hierarchical because that is required for correctness, not style: 22
local-unit names are shared across districts, and slugs are unique only within
a parent.

## Data access

`lib/data.ts` reads Parquet from `publish/dist` at build time. Run `make data`
in the repository root first: the export is built, not stored in git. Keep the
warehouse, raw exports and revision files outside the public directory.
The site links to publisher pages through `/datasets/`. The static build
checks for data files and download links before deployment.

## Charts

The age-sex pyramid is hand-written SVG rather than a charting library — it is
one bespoke form, and shipping a chart runtime to draw 34 rectangles is not a
worthwhile trade on a static site.

Series colours are categorical slots 1 and 2, validated in both light and dark
modes (light CVD ΔE 24.7 / normal 33.6; dark 26.8 / 31.8; contrast ≥ 3:1 in
both). A legend is always present and each side is direct-labelled, so identity
is never carried by colour alone. Dark mode is a selected set of steps for the
dark surface, not an inversion.

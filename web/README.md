# DataNepal website

A Next.js static export. Every page is built ahead of time from the Parquet in
`publish/dist`, and `out/` is plain HTML any static host can serve.

## Run it

```bash
make setup && make data   # once, from the repository root

cd web
npm ci
npm run dev
```

The export is built, not stored in git, so nothing here runs without
`make data`. After changing a model, a connector or the catalog, run it again:
the site cannot see the warehouse.

| Command | What it does |
|---|---|
| `npm run build` | Builds `out/`, then checks the pages, sitemap, language tags and media |
| `npm run check` | Types, lint, formatting, palette and tests |
| `npm run targets` | Measures touch targets in the built pages |
| `npm run budget` | Checks each page type's download size |
| `npm run places` | Opens and uses every place page |

## Pages

| Route | What it is |
|---|---|
| `/` | The map, search and topics |
| `/np/` and below | Nepal, 7 provinces, 77 districts, 753 local governments. Wards are shown on their local government's page |
| `/topics/`, `/topics/[topic]/` | One page per subject |
| `/indicators/`, `/indicators/[indicator]/` | One page per measure |
| `/compare/` | Two or more places side by side |
| `/rankings/` | All 753 local governments, sorted |
| `/places/` | Every place, by province |
| `/datasets/` | Sources, licences and limits |
| `/about/` | What the site is, and the feedback form |

Addresses follow the hierarchy (`/np/bagmati/kathmandu/`) because 22 local
government names are shared between districts. A slug is unique only within its
parent.

Files named `page.dev.tsx` are design experiments. They are left out of the
public build.

## Where things are

| Path | What it holds |
|---|---|
| `app/(en)/` | Routes and stylesheets |
| `components/` | Shared parts. `kit/` has the section, heading and chart frame; `reader/` has the indicator charts |
| `datasets/<name>/` | What each dataset tells the site: its name, how deep it reaches, its search words, and any page or section of its own |
| `lib/data.ts` | The only reader of the published Parquet, at build time |
| `lib/registry.ts` | The types for `datasets/` |
| `scripts/` | Files made before the build, and the checks after it |
| `generated/` | Written by those scripts. Not in git |
| `functions/api/pilot.ts` | The feedback form's endpoint ([guide](../PILOT.md)) |

## Rules worth knowing first

- Every chart has a table of the same figures.
- Never show a projection as a census count.
- Nothing in `publish/dist` or the warehouse goes into `public/`. The build
  checks that no data file is offered for download.
- Run `npm run palette` before changing a colour.

[Charts and maps](../docs/visualization.md) covers the charts, and
[`CLAUDE.md`](../CLAUDE.md) the rest.

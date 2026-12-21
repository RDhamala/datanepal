# UI improvement plan, 21 December 2026

A review of the site as it is on `main` at `ad88845`, built with `npm run build`
and served from `web/out`, following `datanepal-visual-review`. Fourteen pages
were measured at 390 px and 1440 px in the browser, and the key templates were
screenshotted. Every number below comes from the rendered page, not the source.

This plan does not replace [ui-plan-2026-12.md](ui-plan-2026-12.md). Most of
that plan is built: the place template, chart frames with Chart/Table, the
labelled district map, dot strips, the fixed readout. This plan covers what is
still missing or has regressed, in priority order. Each item names the skills
that own it.

## What is already good

- **District and local profiles on desktop** (`/np/bagmati/dhading/`) are the
  strongest pages on the site. Census headline figures, a locator map, KPI
  tiles with a Nepal tick, and a ranked list of the district's local
  governments, all within two screens.
- **Compare** opens on a real comparison (Kathmandu vs Lalitpur), not an empty
  "pick a place" state.
- **No horizontal overflow** on any of the 14 pages at 390 px.
- **Provenance** is one short line per figure everywhere.

## Findings and proposals

### P1. Mobile place overviews have no visuals at all — DONE (step 3)

**Measured.** At 390 px, Simkot's overview is a list of nine measures. Each
shows a name, a value and a line of text naming the parent's figure. There is
no bar, dot or rank anywhere on the first two screens. On desktop the same
tiles have a bar with a Nepal tick. The bars are hidden on purpose
(`local-overview.css`, the `max-width: 760px` block hides `.lp-card .lp-track`,
from "Simplify mobile profiles"). That simplification left the most-visited
template as heading, value, sentence, nine times over: the
text-density pattern `datanepal-ui` lists as a defect.

**Proposal.** Bring back one compact visual per row on mobile without
reopening the clutter that was removed: a full-width 4 px track under each
value, with this place's value filled and the parent shown as a tick. Also add
the plain rank ("31st of 77 districts"). The rank is computed at build time
and is the one comparison a phone reader can take in at a glance.

**Needs your call.** This partly reverses a recent, deliberate decision.

**Done.** Approved and built: the track is back on phones at 4 px, and every
row ends in one line: the parent's figure, then the rank ("Humla 63.8%",
"150th lowest of 753"). The rank is counted
from the nearer end, so no reader has to work out "604th highest". On phones
the peer noun is kept for screen readers only, so the line never wraps; on
desktop it shows in full.

*Skills:* `datanepal-place-page`, `datanepal-dataviz`, `datanepal-ui`,
`datanepal-accessibility` (the track stays decorative and the rank is text).
*Files:* `components/place/LocalOverview.tsx`, `local-overview.css`.

### P2. Topic hubs lead with a national line even when the topic is local — DONE (step 5)

**Measured.** `/topics/infrastructure/` opens on "Access to electricity, 1996
to 2024", a World Bank national series. Yet 8 of the hub's 12 indicators are
census measures published for every district and local government (`v =
npdl`), and the hub has no map. The plan of record (§3.5) said census topics
lead with a map. That part was never built.

The hub also shows two electricity figures, 97.9% (World Bank, 2024,
modelled) and 92.2% (census households lit by electricity, 2021), with nothing
explaining why they differ. Readers who searched "electricity" now land on
both.

**Proposal.** For topics whose census indicators reach local level
(Infrastructure, Population, Education, Labour & Migration), lead with the
labelled district map, switchable between the topic's headline census
measures, with the ranked list beside it. Keep the national line as the
second module. On Infrastructure, add one sentence where the two electricity
figures meet: different source, year and definition (people vs households).

*Skills:* `datanepal-topic-page`, `datanepal-dataviz`, `datanepal-web-data`
(the accessor that picks a hub's map measures).
*Files:* `components/topic/TopicHub.tsx`, `app/(en)/topics/[topic]/page.tsx`,
reusing `ProvinceExplorer`/`MetricMap`.

**Done.** Infrastructure now leads with a district map of four census shares
(electric lighting, piped water, flush toilet with septic tank, internet at
home), and Labour & Migration with two (employed, abroad for paid work). The
national line follows as the second module on both. Population and Education
already led with a map and are unchanged. Under the electricity line, one
sentence says why 97.9% and 92.2% differ: people against households, modelled
access against main source of light. `metricMapFor` now maps a census
breakdown as the share it names rather than its base, which is what let a hub
map these tables at all.

### P3. Indicator pages bury "where" below "what" — DONE (step 4)

**Measured.** On `/indicators/households-by-lighting/` the sections run:
Latest figure, a five-bar national composition, then "Electric lighting by
district". The map, the view only DataNepal offers, starts below the first
screen at 1440 px and on screen five at 390 px (page height 4,749 px).

**Proposal.** For subnational indicators, put the district map and ranked list
straight after the headline figure. Move the national composition after it, or
fold it into the headline as a single parts bar.

*Skills:* `datanepal-dataviz`, `datanepal-ui`.
*Files:* `app/(en)/indicators/[indicator]/page.tsx`.

**Done.** The national composition now follows the district map and the
province comparison rather than preceding them. On census share pages the map
section starts 413 to 520 px down at every width from 390 to 1440, so its
heading and the top of the map are on the first screen. At 1440 the top-10
ranking is on the first screen too. The composition lost the tinted lead-chart
header it had shared with the national trend, since it no longer leads. Folding
it into the headline as a parts bar was not done: the five-bar chart says more
than one bar could, and it now costs nothing above the fold.

### P4. Line-chart axes label the data range, not round numbers — DONE (step 1)

**Measured.** The Infrastructure hub's line chart labels its axis 8.3%, 54.1%
and 100%. `LineCard.tsx:91` uses `[lo, (lo + hi) / 2, hi]`, so every trend
chart on the site gets arbitrary tick values. At 1440 px the same chart is
about 1,280 px wide and about 120 px tall, which flattens every slope.

**Proposal.** Round ticks (1, 2, 2.5 or 5 × 10ⁿ, at most `GRID.maxTicks`),
with percentage axes running 0 to 100 where `bounded` is set. Cap the plot's
aspect ratio, or give the frame a minimum height, so wide screens do not
flatten trends. This is a small, contained change and a good first PR.

*Skills:* `datanepal-dataviz`, `datanepal-visual-review`.
*Files:* `components/prototype/LineCard.tsx` (and `TrendExplorer` if it shares
the logic).

### P5. Touch targets and the 11 px floor

**Measured.** Links shorter than 24 px tall (the WCAG 2.2 AA minimum, 2.5.8)
appear in lists and source lines across the site. At 390 px there are 44 on
`/np/` (for example the 16 px "2079/80" year links), 56 on `/indicators/`
(22 px list links) and 4 on the homepage (the 13 px "National Statistics
Office" source link, the 15 px "Map credits"). 11 px text is used for axis
labels and metadata everywhere. It is the doctrine's `TYPE.small`, so it
stays, but no link should be set at that size.

**Proposal.** Give list and source links a 24 px hit area with padding (no
visual change). Audit 11 px links and raise them to 13 px. Add a check that
fails the build on new sub-24 px links in the built HTML, the same way the
sitemap and lang checks guard their invariants.

*Skills:* `datanepal-accessibility`.
*Files:* `components/kit/*`, `components/ui.tsx`, a new
`scripts/check-targets.mjs` (or a vitest over `out/`).

### P6. The homepage map is small for what it carries — DONE in part (step 6)

**Measured.** At 1440 px the district map fills about 60% of its column, with
77 labels at 9 px (`TYPE.micro`), many abbreviated. The legend is a thin strip
under a "Rautahat 57.8% to Kathmandu 89.2%" readout.

**Proposal.** Let the map take the full content width at ≥1280 px, with the
top-5 list overlaid or set beside it. Draw province boundaries at
`STROKE.boundaryGroup` so the 77 shapes read in seven groups. Check that the
label sequence in `datanepal-dataviz` drops fewer names once the map is
larger.

*Skills:* `datanepal-dataviz`, `datanepal-ui`, `datanepal-visual-review`.
*Files:* `components/prototype/ProvinceExplorer.tsx`, `app/(en)/page.tsx`.

**Done.** Every district map (homepage, topic hubs, indicator pages) now draws
the seven province outlines over the 77 districts at `STROKE.boundaryGroup`
in `COLOR.inkSoft`, so the map reads in seven groups. The size change was not
made, because the measurement behind it no longer holds: at 1440 the map
already labels all 77 districts at about 10 px with none abbreviated, and a
full-width map would be about 745 px tall, taller than the screen it is meant
to fill.

### P7. Long index and national pages need a way through — DONE (step 6)

**Measured.** At 390 px: `/indicators/` is 10,062 px (11.2 screens, 56
indicators under 10 topic headings), `/np/` is 9,243 px (10.3 screens) and
`/np/bagmati/` is 7,544 px (8.4 screens).

**Proposal.** A sticky in-page topic jump on `/indicators/` (the same pattern
as the place page's `SectionTabs`). On `/np/` and province pages, collapse
long ranked lists to the top 5 plus "show all N", as district pages already
do.

*Skills:* `datanepal-ui`, `datanepal-accessibility` (the jump is a `nav` of
anchor links, not a tab widget).

**Done.** `/indicators/` has the place page's sticky strip, one anchor link
per topic still shown after filtering. The strip now scrolls itself to keep
the current section in view on a phone, on every page that uses it. Nothing
was collapsed on `/np/` or the province pages: both already carry a sticky
"Jump to" topic menu, and their only ranked lists are the seven provinces,
inside a closed disclosure, and a province's districts, which the explorer
already previews with "show all".

### P8. Housekeeping

- **Stale plan of record** (done in step 1). §4 (Nepali mode) of `ui-plan-2026-12.md` is
  superseded by ADR-0014, and §2.6 (hover tooltips) by the 16 December review.
  Mark both so nobody builds from them.
- **Tinted callouts.** Indicator pages use beige callout panels for the
  headline figure and the chart header. The plan of record says no tints, and
  the place pages follow that. Pick one rule and apply it everywhere.
- **Search.** "dhadng electricity" still finds nothing: near spellings are not
  tried inside a place-plus-measure query (PR #84 left this out on purpose).
  Revisit only if pilot users hit it.
- **Performance.** The homepage is about 590 KB on mobile (pilot brief). Run a
  Lighthouse pass on the homepage, a district page and a local page, and set
  a JS budget before P2 and P6 add map code to more pages.

  **Done (step 7).** `npm run budget` (`web/scripts/check-budget.mjs`, a CI
  step after the build) checks eight templates against a gzipped total and a
  180 KB JavaScript ceiling. The budgets were set from a build with the five
  open UI PRs merged, plus about 15%. Throttled like Lighthouse's mobile
  preset (1.6 Mbps, 150 ms, 4x CPU), the homepage, Kathmandu and Simkot paint
  in under a second, with 147-168 ms of blocking time. Two findings are left
  for their own changes:
  - The Devanagari subset is 118 KB of every page's ~330 KB, preloaded by
    design. Subsetting it to the glyphs the site's names actually use is the
    largest saving available.
  - Next.js prefetches pages behind links in view: about 240 KB more on the
    homepage on a phone (557 KB transferred against 328 KB of its own). That
    gap is most of the pilot brief's 590 KB.

## Order of work

| Step | Items | Size | Why this order |
|---|---|---|---|
| 1 | P4 axis ticks, P8 stale-doc notes | small | Contained; touches every trend chart |
| 2 | P5 touch targets + build check | small | Accessibility floor; the check prevents regressions |
| 3 | P1 mobile overview visual | medium | Most-visited template; needs your decision first |
| 4 | P3 indicator page order | medium | Reorder only; components exist |
| 5 | P2 topic hub map lead | medium–large | New accessor plus layout; reuses the map |
| 6 | P6 homepage map, P7 long pages | medium | Polish after the templates settle |
| 7 | P8 performance budget | small | Before anything adds more client code |

Every step ends the same way: `npm run check`, `npm run build` (the 753-page,
sitemap and lang checks), and a visual review at 390, 768, 1280 and 1440 px.
Charts and controls also get a `datanepal-accessibility` keyboard and
screen-reader pass.

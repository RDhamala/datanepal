# Visual reference pack

Three things live here, and they are not the same kind of artefact.

- `approved/` — the **approved visual prototype**. One image, and the current
  north star for the product's visual direction.
- `current/` — **baseline screenshots of the live implementation** (22 desktop,
  7 mobile), re-captured after the December 2026 redesign landed, so that
  "what changed" is answerable later with evidence rather than memory.
- `external/` — **focused captures of six comparable products**, each held for
  one specific problem it solves well. Read them through
  [`../reference-index.md`](../reference-index.md), which states for each what
  to borrow, what to reject, and which component it should influence; the
  images alone invite copying the surface.

Verified defects in the current implementation are in
[`../current-ui-audit.md`](../current-ui-audit.md).

---

## The approved prototype

`approved/datanepal-visual-prototype.png` (1190 × 1024) shows three surfaces:
the homepage on the left, a province page and a district page on the right.

**It is a visual north star, not a pixel-perfect specification.** Match its
intent; do not match its measurements. Where the prototype and this
repository's constraints disagree, the constraints win and the disagreement
gets written down — in a commit message, or an ADR if it is structural.

### What is intentional, and should be read as direction

- **Hierarchy.** A large display title, a single clear entry point, then
  progressively denser data below. The page states what it is before it
  states what it knows.
- **Composition.** A wide, grid-driven layout that uses its full width;
  content sits in bounded cards with visible edges rather than floating in an
  undifferentiated column.
- **Search prominence.** Search is a primary element of the hero, at
  substantial width, with example queries directly beneath it — not a decorated
  input tucked into the header.
- **Map prominence.** Geography is a first-class way in. A map appears in the
  hero, again as the main "Explore Nepal" module paired with a ranked list,
  and again on each place page. Maps are navigation here, not illustration.
- **Chart prominence.** Every data module carries a chart, and the charts are
  given real area: ranked bars, sparklines inside KPI tiles, long-run lines,
  and a population pyramid. Numbers are shown with their shape.
- **Place-profile structure.** A place page opens with breadcrumb, bilingual
  title, and a KPI strip; then a dominant chart beside a "Key facts" panel;
  then a map of the place; then its child geographies, listed and linked.
  That sequence — identity, headline, distribution, geography, children — is
  the part most worth preserving.
- **Bilingual presentation.** English and Nepali shown together in titles,
  with a visible language control.

### What must not be copied

The prototype was drawn to show composition, so it fills space with values and
affordances that do not exist. Copying any of these would put a confidently
wrong number or a dead control on the site, which is the single failure mode
this platform is organised against.

- **Fabricated or wrong figures.** The hero reads "5 Indicators available"
  (the platform publishes 36). The Madhesh panel lists "753 Wards" — 753 is
  Nepal's local-unit count nationally, not Madhesh's ward count. Treat every
  number in the image as lorem ipsum.
- **"Coming soon" as a design element.** Eight of the ten topic tiles are
  labelled "Coming soon"; in the live platform all ten carry data. An empty
  state should describe real coverage, never advertise absence as a feature.
- **Functionality that does not exist.** The API button, the email-subscribe
  form, the social-media icons, and the map zoom and home controls are drawn,
  not built. Do not ship chrome for a capability that is not there.
- **Navigation that promises coverage the data cannot meet.** The place pages
  show a tab bar — Overview / Population / Economy / Government / Education /
  Health / More — for a place that has sub-national data in two of those.
  Live place pages carry a section nav listing only the sections actually
  present, which is the honest version of the same idea. Keep the prototype's
  prominence for it; do not adopt its list.
- **Figures without their status.** The prototype prints "Population (2023)
  30.9M" as a headline. Published figures carry their status and reference
  period — 2021 census is `actual`, 2023 UNFPA is `projection` — and mixing
  them silently is prohibited (see `CLAUDE.md`).
- **Its choice of examples.** Madhesh and Dhanusa are illustrative. They are
  not a statement about which places matter.

### Decoration

The prototype uses rounded cards, soft shadows, tinted topic icons and a dark
footer. Adopt these **only where they fit the brand** in `docs/brand.md` — a
reference work, not a SaaS dashboard. The test for any decorative element is
whether it helps a reader find or trust a number. Icons that merely label a
topic, and shadows that merely separate what a border already separates, fail
that test. Density and composition are what to take from the prototype; the
ornament is the most optional part of it.

### Constraints the prototype does not override

Nothing in the image relaxes any of these:

- **Real data only.** Every figure comes from the published warehouse, with a
  named publisher, reference period and retrieval date.
- **Accessibility.** Colour choices go through `npm run palette`; charts need
  non-colour encodings and reachable text alternatives; the type scale must
  stay legible at mobile widths.
- **Provenance.** Source, licence and vintage travel with the data onto the
  page. A module with no provenance does not ship.
- **Maintainability.** 753 local-government pages are generated from one
  component. A design that requires per-place handwork is not a design this
  platform can hold.

### Authority

This file plus `approved/datanepal-visual-prototype.png` are the only approved
visual reference. **Older prototypes, mockups and screenshots are not equally
authoritative** — not `docs/redesign-proposal.md` (explicitly marked
"proposal, not agreed"), and not anything in `current/`, which records what
exists rather than what is wanted. If an earlier artefact should carry weight,
document that here, with a date and a reason.

---

## The current baseline

`current/` holds the live implementation as of the capture date below. These
are evidence, not targets: they are what a redesign is measured *against*.

### Desktop — 1440 × 1000

| File | Page / section |
|---|---|
| `home-desktop-hero.png` | Homepage: hero, search, Nepal today KPIs |
| `home-desktop-map.png` | Homepage: The 77 districts — map and ranking |
| `home-desktop-trends.png` | Homepage: Over time |
| `home-desktop-vote.png` | Homepage: People and the vote |
| `home-desktop-topics.png` | Homepage: Topics grid and footer |
| `home-desktop-full.png` | Homepage, full page (4,399 px) |
| `places-desktop-map.png` | Places: national map, all 77 districts |
| `places-desktop-provinces.png` | Places: by-province listings |
| `places-desktop-full.png` | Places, full page |
| `indicators-desktop.png` / `-full.png` | Indicators index (5,735 px) |
| `datasets-desktop.png` / `-full.png` | Data catalogue |
| `about-desktop.png` / `-full.png` | About |
| `province-desktop.png` / `-full.png` | Bagmati Province (7,460 px full) |
| `dhading-desktop-overview.png` | Dhading District: top |
| `dhading-desktop-demographics.png` | Dhading: population and demographics |
| `dhading-desktop-age-sex.png` | Dhading: age and sex structure |
| `dhading-desktop-local-map.png` | Dhading: local-government map |
| `dhading-desktop-full.png` | Dhading, full page (7,884 px) |

Two October files have no December subject: `topics-desktop*.png` went with
the topics index, which now redirects to `/indicators/`, and
`home-desktop-updates-footer.png` went with the Latest-updates section — the
footer now shares the final viewport with the Topics grid. The new "People
and the vote" section gets `home-desktop-vote.png`.

### Mobile — 390 × 844, DPR 2

| File | Page / section |
|---|---|
| `home-mobile.png` / `-full.png` | Homepage (7,399 px full) |
| `places-mobile.png` | Places |
| `indicators-mobile.png` | Indicators |
| `dhading-mobile.png` | Dhading District, top |
| `dhading-mobile-age-sex.png` | Chart-heavy: population pyramid |
| `dhading-mobile-local-map.png` | Map-heavy: local-government choropleth |

Full-page captures are provided where the page stays reviewable at full
height. Where a page runs past roughly 5,000 px — the indicators index at
5,735, Dhading at 7,884, the mobile homepage at 7,399 — the sectioned
viewport captures are the ones to read, and the full-page file is there for
completeness.

### How these were captured, and how to reproduce them

```bash
cd web && npm run build && npx serve out -l 4174
```

The production export, not the dev server — the dev stylesheet has previously
differed from what ships, and a static page needs no dev overlay hidden.
Then, with Chrome DevTools MCP: desktop at `resize_page 1440 × 1000`; mobile
at `emulate viewport 390x844x2,mobile,touch` — note that `resize_page` alone
floors at roughly 500 px wide, so mobile widths need the emulation path.
Mobile files are therefore 780 px wide (390 CSS px at DPR 2). Sectioned shots
scroll to a heading's offset minus ~100 px to clear the sticky header
(~300 px on mobile, where the header stacks taller), after awaiting
`document.fonts.ready`.

**Capture date:** 16 December 2026, branch `trim-local-pages` with `main`
(`4c16346`) merged in at `ca217a7` — the state PR #38 will put on `main`.
**Data vintage:** the `publish/dist` build committed 16 December 2026
(`f7c33d1`).

The October 2026 set these replace (3 October, branch `desktop-type-scale` at
`d069834`, data of 24 August 2026) recorded the pre-redesign interface; it
remains in git history. These captures record the redesigned interface after
the December 2026 visual-review fixes, from the production build rather than
the dev server the October set used.

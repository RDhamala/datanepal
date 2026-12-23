# Visual reference

`approved/` holds the approved visual prototype, the starting point for how the
site looks. The live site has moved on since, so match new work to the page it
sits beside.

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

This file and `approved/datanepal-visual-prototype.png` are the only visual
reference kept here. The earlier plans, reviews and screenshots were removed in
December 2026 because they described versions of the site that are gone. They
remain in git history, up to commit `4dc9812`.

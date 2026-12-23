# ADR-0013: Each topic has one accent colour, held as a second channel to the palette gate

**Status:** Superseded by [ADR-0015](0015-one-chart-blue.md) · 2026-12-16

## Context

From the first version of the visualization system, this project had a rule
against per-topic colour, stated in `web/lib/viz.ts` and
`docs/visualization.md`: giving Education a green would spend the identity
channel on something the heading already says, and every future topic would
then need a colour of its own — which is how a palette becomes a rainbow.
The rule produced a site where the default series colour carried nearly
every chart.

**The redesign exposed what the rule cost.** With ten topics live and place
pages running five to seven data sections deep, every section looked alike:
one blue for population, the same blue for literacy, the same blue for
household amenities. Nothing on the page told a reader scrolling through a
6,000px place profile which domain they were in, and the December 2026
redesign review named the monotony directly. The owner called the reversal,
and it shipped on 2026-12-15 in commit `6776333` ("Give each topic its own
accent colour, and let charts move"): ten accents as
`--color-topic-<slug>`, light and dark, plus a five-step sequential ramp
for Education's maps.

**The reversal left the documentation contradicting the code.** `viz.ts`,
`docs/visualization.md` and the `datanepal-dataviz` skill still asserted
the old rule while `globals.css` documented its reversal, and the UI review
of 2026-12-16 (`docs/design/ui-review-2026-12-16.md`, §5) flagged that a
reversed design rule with no record would be re-litigated by the next
person to read the stale prose. This record is that decision written down;
the code shipped first and the argument is recorded after the fact, which
is itself worth not repeating.

## Decision

**Each of the ten topics has one accent colour, defined once in
`app/globals.css` as `--color-topic-<slug>` for both light and dark modes**
and read through `topicColor()` (`web/components/kit/topic.ts`). The names
are built at runtime (`var(--color-topic-${slug})`), so the block is
declared `@theme static`; plain `@theme` emits only variables Tailwind can
see in source and silently dropped eight of the ten.

**The accent is for three things only: the short bar that marks a section
or figure, the focal series in that topic's charts, and that topic's map
ramp.** It is not a background, not a badge, not a tint behind text, and
text never wears it. Within a chart, series identity still belongs to
`--color-series-1/2` — the population pyramid's two sexes keep their own
two colours because the sex distinction is the information there, not the
topic. (Amended 2026-12-20: women and men now have their own pair; see the
amendment below.)

**Colour is a second channel, never the only one.** A topic's name is
always printed beside its accent. This is what makes ten colours
defensible: ten accents cannot all stay 20 ΔE apart under every dichromacy,
and they do not have to, because no reader is ever asked to decode a topic
from colour alone.

**Every accent goes through the same gate as every other colour.**
`check-palette.mjs` gained `checkTopics`: each accent must reach 3:1
contrast (the WCAG floor for graphics) against both `surface` and
`surface-raised`, every pair must sit at least 18 ΔE apart, and a topic's
ramp goes through the existing monotonic-lightness test — all of it in both
modes. At adoption the closest pair is population and government at about
20 ΔE.

**Only Education has a ramp.** The decision deliberately refuses to mint
ten ramps. A topic earns a sequential ramp when it has a choropleth to
colour, and at adoption Education's literacy map is the only sub-national
surface that does; the default blue sequential remains the fallback for
everything else.

## Alternatives rejected

**Keeping the rule.** The rule's argument was real — the identity channel
is spent on something the heading states — but it priced the alternative at
zero. The cost of one colour everywhere turned out to be a site whose
sections cannot be told apart at a glance, on pages long enough that
orientation matters. The rule also predicted a rainbow; the gate and the
three-uses-only constraint are the answer to that prediction, not a denial
of it.

**Icons as the identity channel.** Rejected by the brand direction
(`docs/brand.md`, distilled in `datanepal-ui`): an icon that merely labels
a topic fails the test of making data easier to understand or DataNepal
easier to trust, and a ten-icon set carries more design surface than ten
validated colours.

**Per-topic colour without the gate.** Hand-picking ten pleasant hues was
never on the table. This project does not reason about contrast by eye
(`npm run palette` exists because a blue-on-blue pair once shipped), and a
reversal of a documented rule is exactly the change that must clear the
highest bar, not slip under it.

## Consequences

**Good.** A reader scrolling a place profile can tell the education section
from the population section before reading a heading. Education's literacy
maps read as education. The accent system scales to the section markers,
KPI rules and chart focal series without any component inventing its own
colour, and `npm run palette` fails the build if an accent drifts under
3:1 or two accents converge.

**Costs.** The identity channel is now spent, as the old rule warned: a
future need for colour to mean something else inside a topic's chart must
work around the accent. Ten colours sit near the ceiling of mutual
distinguishability, so an eleventh topic must clear 18 ΔE against all ten
existing accents in both modes — the validator makes this a hard failure,
and relaxing `TOPIC_MIN_DE` to admit a colour would be the rainbow arriving
on schedule. Dark mode doubles the surface checks, so every new accent is
really four constraints.

**Not verified.** No user evidence yet that the accents improve
orientation; the claim rests on the review's monotony finding and the
owner's judgment. Worth revisiting against real usage.

**Reversal cost.** Moderate and contained: delete the token block, point
`topicColor()` at `--color-series-1`, and the site returns to one blue
without touching data or markup structure. The cost is visual, not
structural — which is why this record exists: the decision is cheap to
reverse in code and expensive to re-litigate in argument.

## Triggers for revisiting

An eleventh topic that cannot clear 18 ΔE against the existing ten; a
second topic earning its own map ramp (at that point ramp-minting needs a
policy, not another exception); or usage evidence that readers do not, in
fact, orient by the accents.

## Amendment, 2026-12-20: women and men get their own pair

The rule above gave the two sexes `--color-series-1/2`, and that pair
turned out to collide with the accents this record introduced. Series-1
sits 7.5 ΔE from the population accent in light mode and series-2 8.2 ΔE
from education's, both under the 18 ΔE this record demands between any two
accents. So the population pyramid read as "population blue against
education orange", and on the Education page women's literacy wore the
Population colour beside a section bar that meant Education. That is the
cost named above arriving: colour meaning something else inside a topic's
chart had not worked around the accent, it had borrowed two of them.

Women and men now have `--color-women` and `--color-men`: purple and green,
a pairing used for sex in published statistics because neither hue carries
the pink/blue convention. Every chart that splits by sex uses them, in every
topic. `check-palette.mjs` gained `checkSex`, which requires of the pair, in
both modes:

- worst-case CVD separation of at least 20 ΔE, as for any two series;
- 3:1 contrast against `surface`, `surface-raised` and `surface-inset`;
- at least 20 ΔE from every topic accent, so neither can be read as a topic;
- lightness within 6 L* of each other, so neither sex reads as the heavier
  bar or the default.

The chosen values measure 23.8 ΔE (light) and 21.8 ΔE (dark) to the
nearest accent, with lightness 3.9 and 0.2 L* apart.

`--color-series-1/2` keep their other roles (a default single series, a
genuine second series). An eleventh topic accent must now clear the
women/men pair as well as the ten accents, because the check is between the
pair and every accent.

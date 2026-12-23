# ADR-0016: Every topic's charts share one blue

**Status:** Accepted · 2026-12-23 · Supersedes [ADR-0013](0013-per-topic-accent-colour.md)

## Context

ADR-0013 gave each of ten topics its own accent, to help a reader tell the
sections of a long page apart. The site was then redesigned around a map
reader whose approved drawings use one blue (`#185596`), one map ramp, a
crimson for the selected mark, and teal beside blue for women and men. The
homepage, the place reader and all 77 indicator pages follow those drawings.

That left the topic hubs and the lower half of the place pages as the only
pages with orange, brown, purple and pink charts. The same literacy map was
blue on its indicator page and orange on the Education hub, one click away. On
23 December 2026 the owner asked for designs consistent with the rest of the
site and the prototype.

## Decision

**The main series, the marker beside a chart's title and the map shades are
the same on every page.** They are `readerBlue` and `readerRamp` in
`web/components/kit/topic.ts`, and `--color-chart` in `app/globals.css`. The
ten accents, the four extra map ramps and `topicColor()` are deleted.

**Women are teal and men are blue** (`--color-women`, `--color-men`), as in the
approved pyramid, replacing ADR-0013's purple and green.

**One warm mark per chart** (amended 2026-12-23). With every mark in blue,
nothing on a chart stood out, and the owner asked whether it felt monotonous.
Marigold (`gold` in `components/kit/topic.ts`) now marks the one thing a
chart is about: the year being read, a gain between censuses, the selected
province, or actual beside allocated spending. It never colours a group or
decorates a map. Groups that are not a ranking take nine calm colours (`hues` in
the same file), always with their names. Crimson, which used to
mark any selection, now means the chosen place and nothing else. Both additions
are checked by `npm run palette`.

**Political parties keep their own colours**, from `components/reader/Seats.tsx`,
in every seat chart. There the colour identifies the thing counted.

## Alternatives rejected

**Bringing topic accents to the new pages.** It would restore consistency the
other way, and undo the design the owner approved.

**Keeping accents for the title markers only.** A marker in a colour that
appears nowhere in the chart beside it explains nothing.

## Consequences

**Good.** A measure looks the same wherever it is met, and crimson means
the chosen place everywhere, which it could not while Elections was red. A new topic
needs no new colour.

**Costs.** Sections of a place profile are told apart by their headings and the
section strip alone, the monotony ADR-0013 set out to fix. Men also share the
main series' blue, so a chart by sex always prints both names. The pair differs
in lightness, which ADR-0013's amendment had ruled out; it measures 40.6 ΔE
apart at worst under the common dichromacies.

**Not verified.** No reader has been asked which version is easier to follow.

**Reversal cost.** Moderate. The accents and their checks are in the history of
`globals.css` and `check-palette.mjs`, and each chart still takes its colour as
a prop.

## Triggers for revisiting

Evidence that readers lose their place on the place profiles, or a chart that
must show several topics at once.

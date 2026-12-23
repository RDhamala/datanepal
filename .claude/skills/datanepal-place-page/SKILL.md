---
name: datanepal-place-page
description: Use when creating or editing a Nepal/province/district/local-government/ward profile page, deciding what sections a place page should contain, adding a new topic's module to an existing place page, or changing the cross-topic information architecture of `web/app/np/**`. Owns place-page structure; for chart choice within a section use datanepal-dataviz, for interface chrome use datanepal-ui.
---

# DataNepal place pages

A place page answers **"what should I know about this place?"** — a cross-topic
profile, not a dump of every observation tied to the geography.

## Levels

`Nepal → Province → District → Local government → Ward` (wards are shown
inside their local government, not on pages of their own — ADR-0015). Don't assume other geography types share this
hierarchy: electoral constituencies and protected areas are place types with
their own parent chain, not slots in the administrative ladder (owned by
`datanepal-geography`).

## Standard flow

Full detail: [`references/place-template.md`](references/place-template.md).

1. **Identity and headline figures** — `LocalOverview`: the name in both
   languages, the map, the place switcher and the figures that matter most
2. **Topics** — one section per topic *with data for this place*
3. **Places inside it, or beside it**
4. **Sources** — compact attribution, and the line to cite the page

## Domain hierarchy — don't confuse topics with chart types

Top-level sections are **topics**: Population, Education, Households, Work,
Government & Budget, Health and so on. "Age & sex" sits inside Population, not
beside Education — never let a chart-type grouping leak into the topic list.

## Empty domains

**Do not render "Not yet covered: Economy, Elections, Health…" as a prominent
section.** Simply omit sections with no data; coverage information belongs
on the sources page, not as a headline absence on every place page. A section
decides for itself whether it has data (`shows` in `web/lib/registry.ts`);
nothing keeps a list of "expected" topics.

## Comparison is built in, not bolted on

Set a figure beside its parent and Nepal, and rank it among places of its own
level where that means something. Side-by-side comparison of chosen places is
`/compare/`, and the ranking of all 753 is `/rankings/`: link to them rather
than rebuilding them in a section.

## Reference

[`references/place-template.md`](references/place-template.md) — how the four
levels share one template, and where a new section goes.

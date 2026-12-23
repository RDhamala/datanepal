# ADR-0019: A gridded measurement may be averaged over today's boundary for years before that boundary existed

**Status:** Accepted · 2026-12-23 · Extends [ADR-0008](0008-temporal-place-identity.md)

## Context

WFP's rainfall figures start in 1981 and are keyed to the provinces and
districts of today, which date from September 2015. ADR-0008 says an observation
must attach to a place that existed when it was measured, and
`assert_observations_use_places_valid_at_period` fails the build otherwise. It
failed on 5,712 of these observations.

The rule exists to stop two things: a count taken in one geography being filed
under another, and a predecessor's total being divided among its successors by
an estimate nobody can see. Neither happens here. The satellite grid has cells
of about 5 km and knows nothing of districts. Averaging the 1985 cells that lie
inside today's Nawalparasi West measures that land in 1985, as directly as
averaging the 2025 cells measures it in 2025.

## Decision

**A dataset whose source measures a grid, and averages it over one fixed set of
boundaries for every year, may attach to today's places for any year.** Such
datasets are named one by one in the test, each with its reason. The list has
one entry, `wfp-rainfall-npl`.

**The page says so.** The note behind a rainfall chart states that every year is
measured over today's boundaries.

## Consequences

**Good.** A district has 45 years of rainfall on one unchanging area, which is
what a comparison with its long-run average needs.

**Costs.** The test no longer covers every dataset. An exempted dataset that
starts using the boundaries of each year would pass it, so the exemption is for
fixed boundaries only and has to be reviewed if WFP changes method.

## Alternatives rejected

**Publish districts from 2016 only.** Eleven years cannot show whether a monsoon
was unusual, and the 1989 to 2018 average would still need the earlier years.

**An open start on provinces and districts.** It would switch the check off for
every dataset, including a 2011 census filed under a 2015 district.

**A column on `datasets` for the exemption.** Worth having at three or four such
sources. For one, a line in the test is easier to find and to question.

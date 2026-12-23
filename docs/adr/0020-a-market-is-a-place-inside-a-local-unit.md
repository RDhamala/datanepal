# ADR-0020: A market is a place inside a local unit, and its prices stay with it

**Status:** Accepted · 2026-12-23 · Extends [ADR-0002](0002-canonical-geography-identity.md) and [ADR-0003](0003-canonical-observation-model.md)

## Context

The World Food Programme publishes what shoppers pay for 24 foods in 25 market
towns, month by month since April 2019. It is the first dataset here that is
neither about an administrative area nor about the whole country: a price
belongs to a market, and nobody published one for the municipality around it.

**The names do not line up with local units.** Ten of the 25 towns sit in a
local unit with another name or spelling. Narayanghat is in Bharatpur,
Bhairahawa is in Siddharthanagar, and WFP spells Nepalgunj where OCHA spells
Nepalganj. WFP identifies a market by a number and a pair of coordinates.

**It is also the first monthly series, and the first with one unit per food.**
Rice is priced by the kilogram, oil by the litre, eggs each.

## Decision

**1. A market is a place, of type `market`.** Its identity is WFP's own market
number, registered in `place_identifiers` under `wfp_market`. Its parent is the
local unit that contains it. It has a centre and no boundary, area or
`admin_level`, because it is not a rung on the administrative ladder.

**2. The parent comes from the coordinates, recorded in a seed.** Each of the 25
points was tested against the local-unit boundaries. Every one falls in exactly
one unit, and in the district WFP itself names. The result is
`wfp_market_crosswalk.csv`, which is reviewed rather than recomputed, so a
moved coordinate cannot silently move a market. A market missing from the seed
stays unpublished and raises a warning until somebody adds it.

**3. A price is never lent to another place.** It is stored against the market
only. A local unit or district page shows it as the price in a named town
inside it, and a place with no priced town has no food price section. It does
not get its nearest town's.

**4. The figure across towns is a middle price, and is not called national.**
WFP chose the towns; they are not a sample, and they carry no weights. The site
computes their median when it builds and names it "the middle price across the
towns surveyed". It is not published as an observation of Nepal.

**5. Prices are ordinary observations.** One indicator, `retail_food_price`, a
`food` dimension, `period_type = 'month'`, and the unit on each row. They are in
`observations`, not a table of their own.

## Alternatives considered

**Attaching prices to the local unit.** Simpler, and every existing page would
have drawn them. It would also have said that food costs Rs 80 a kilogram in
Bharatpur on the evidence of one market there.

**Matching markets to local units by name.** It fails on the ten above, and
this project does not guess at the rest.

**A separate table, as wards have.** ADR-0015 split wards off because they would
have quadrupled what every build worker loads. This adds 43,633 rows to 603,228
and about 600 a month, so the split would cost clarity and buy little.

**Dropping suspicious prices.** About 49 prices jump for one month and return,
such as cabbage at Rs 555 in one town in April 2026. We cannot tell a typing
error from a shortage, so they are published as WFP has them and the page says
that such a month may be an error.

## Consequences

**Good.** Another point source, such as a rainfall station or a border post, has
a pattern to follow. Prices can be read beside everything else known about the
place around the market.

**Costs.** Anything that lists places must decide whether it means markets.
`places()` in `web/lib/data.ts` leaves them out, as it does wards. Indicators
measured at markets cannot be ranked or mapped by the shared components, so
this one has a page template of its own.

**Not verified.** WFP does not say how many shops it asks in a town, or whether
the shops stay the same from month to month.

**Reversal cost.** Low for the pages. Moderate for the data: the market places
and 43,633 observations are in the published revision history, which is
append-only.

## Triggers for revisiting

A second publisher pricing the same towns, which would need one market with two
identifiers, or a source that prices many more markets than a build worker
should load.

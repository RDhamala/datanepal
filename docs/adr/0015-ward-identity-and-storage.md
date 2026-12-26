# ADR-0015: A ward is its local unit and a number, and ward figures live in their own table

**Status:** Accepted · 2026-12-23 · Extends [ADR-0002](0002-canonical-geography-identity.md), [ADR-0003](0003-canonical-observation-model.md) and [ADR-0008](0008-temporal-place-identity.md)

## Context

Nepal's 753 local units are divided into 6,743 wards, and the ward is the
smallest area the 2021 census reports. ADR-0008 anticipated them: "When they
land they inherit this model unchanged." Two things stood in the way.

**A ward has no published national code.** OCHA's P-codes stop at the local
unit. NSO's ward workbooks identify a ward by its unit's romanised name and a
number, and we found no open list that does better. Every future ward dataset
will need to say which ward it means, so whatever is chosen here becomes a key
other things depend on.

**Wards multiply the fact table.** The census tables loaded here come to 129
figures per ward, 869,847 rows against the 308,207 the platform publishes in
total. The site build reads `observations` and `observation_dimensions` whole
into every worker. A trial with 200 made-up rows per ward built in 8.1 GB of
memory, and one with 400 ran out.

## Decision

**1. A ward's code is its local unit's P-code and its number:**
`NP0327101:ward:5`. Its `place_id` is the usual hash, of `ward` and that code.
The code is registered in `place_identifiers` under `datanepal_ward`, marked by
its name as ours and never presented as official. If a national ward code is
published, it is added beside this one and no `place_id` changes.

**2. A ward is a place like any other.** It is in `places` with
`place_type = 'ward'`, `admin_level = 4` and its local unit as parent. Its name
is composed from the unit's name and the number, as constituencies' are, and it
has no row in `place_names`, which holds only strings a source printed. It has
no boundary, area or centre, because no nationwide ward boundary with usable
terms was found.

**3. The code means the ward the 2021 census enumerated.** Ward boundaries have
been redrawn since 2017. When one changes after the census, the existing ward
gets a `valid_to`, and its replacement gets a new code with the date appended
(`NP0327101:ward:5:2027-07-17`), even though the number on the door is the same.
`valid_from` is NULL: no source held here dates each ward, and copying the
local units' 2017 date would assert something we have not checked.

**4. Ward figures are published in `ward_observations`, not `observations`.**
Same indicators, units, periods and dimension keys, so a ward's row and its
municipality's differ only in `place_id`. It drops `observation_id`, which is
most of the main table's size, and has no companion dimension table, because
`dimension_key` already names each member.

## Alternatives considered

**NSO's own numbering.** Some ward files carry province, district and local-unit
numbers. They are positions within one publication, not a maintained code, and
the main ward tables omit them.

**Wards in `observations`.** One table is simpler to explain. It would nearly
quadruple what every build worker holds in memory for figures most pages never
show, and push the dimension file toward GitHub's 100 MB limit as further
tables arrive.

**A separate `wards` table.** It would leave `places` untouched, and then every
rule about places (one identifier table, one hierarchy, one validity model)
would need a second copy.

**OpenStreetMap ward boundaries.** ODbL, and rejected for the reason it was
rejected before (ADR-0007).

## Consequences

**Good.** Any later ward dataset has a tested key to join on. Every ward figure
is compared with the local-government figure NSO publishes in a different set of
files, for all 753 units and every category, and the build fails on a
difference of one person.

**Costs.** `places` grows from 1,027 rows to 7,770, so a consumer that wants
administrative areas must filter by `place_type`; the site's `places()` does.
Two tables now hold observations, and a query across wards and municipalities
has to union them.

**Ward figures have no revision history.** `history/observation_history.parquet`
follows `observations` only. The census is final and its totals are asserted, so
a change would fail the build rather than pass unseen, but a ward dataset that
is revised each year would need this reopened.

**Not verified.** That NSO's ward numbering in 2021 matches the numbering each
municipality uses today.

**Reversal cost.** High for the code, since anything published against it would
have to be rekeyed. Low for the storage: the two tables share a shape, and
merging them is a union.

## Triggers for revisiting

A published national ward code, a ward dataset with more than one period, or a
page that needs ward figures from enough places that reading one file is slow.

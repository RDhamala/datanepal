# ADR-0018: Disaster records are shown only where and when they can be placed

**Status:** Accepted · 2026-12-23 · Extends [ADR-0003](0003-canonical-observation-model.md)

## Context

The BIPAD portal, run by the National Disaster Risk Reduction and Management
Authority, is Nepal's register of disasters: 66,171 incidents from April 2011
to December 2026, each with a ward, a date, a kind and the losses. It looks
ready for ward and municipality pages. Reading all of it showed three problems.

**The ward is often a placeholder.** From 2011 to 2016 every record is in one of
75 wards, one for each district Nepal then had. The share in those same wards is
5.9% in 2018, between 1.1% and 3.5% from 2019 to 2022, then 57%, 56%, 32% and
62% from 2023 to 2026. A ward or municipality count for those years would show a
few places with hundreds of fires and their neighbours with none.

**What is recorded changes.** 346 people drowned in the 2018 records and none in
any later year. Snake bites go from 25 records in 2022 to 1,783 in 2026. Recorded
fires rose from 1,492 in 2017 to 2,475 in 2018.

**Nothing marks a gap.** A place with no record looks the same whether nothing
happened or nobody reported it.

The totals themselves are sound where they can be checked: 154 deaths in the
Jajarkot earthquake of November 2023, the official figure, and 248 in the floods
of late September 2024.

## Decision

**1. Nepal, provinces and districts by year from 2018,** to the last calendar
year that is over. The district is right even when the ward is a placeholder.

**2. Local governments get one total, 2018 to 2022,** the years when at most 6%
of records sit in placeholder wards. The build fails if that share passes 7%.
No ward figure is published.

**3. Seven kinds of disaster:** fire, flood, landslide, heavy rain, lightning,
wind storm and earthquake. "All" is the sum of these and never of the portal's
whole list.

**4. A place, year and kind with no record has no row.** Pages say none was
recorded. Six local governments have none, and show their district's instead.

**5. Deaths lead.** They are the steadiest record. No page calls a rise in
recorded incidents a rise in disasters.

**6. Incidents are added up before they are stored.** Only counts are requested.
Free text and the endpoint about individual victims are never read.

## Consequences

**Good.** Every figure shown is at a place the record supports, and the reasons
are tested, so a later cleaning of the register can widen the local years.

**Costs.** The 2015 earthquakes are outside the period, and pages say so. Local
pages stop at 2022 while their district runs on. Disasters outside the seven
kinds are not shown at all.

**The register is revised.** A correction can remove the last record for a place
and kind, so these indicators are listed in `expected_withdrawals`. The
connector's floor on each year and `assert_disaster_records_reconcile` guard
against a partial load instead.

**Not verified.** The register's reuse terms, which we did not find, and whether
0 houses destroyed means none or not entered.

## Alternatives rejected

**Leaving out the placeholder wards from 2023:** it would drop half of each
year's records and make every local figure too low by an unknown amount.

**Reading the place from the incident's title:** the titles repeat the
placeholder, and matching free text to places is what this project does not do.

**Every year from 2011:** recording changed in 2017, and Nawalparasi and Rukum
were each one district before then.

**The money lost:** missing from about half the records, and from more each year.

# Launch readiness review, December 2026

A principal-engineer review of the whole repository on 21 December 2026, at
`main` = `501a202` (after #99). The question was whether DataNepal is ready
for a public launch, and which real bugs stand in the way.

Scope: `ingestion/`, `transform/`, `publish/` and `catalog/`, `web/` (the data
layer, the place, indicator and topic pages, and the check scripts),
`.github/workflows/`, and the new `/api/pilot` Pages Function.

Every finding below was confirmed against the code and against
`publish/dist` or the warehouse, unless it is marked *latent* (the code path
is wrong but today's data does not trigger it) or *unverified*. Line
references are to `main` at `501a202`.

## Verdict

**Go, conditionally.** The pipeline is sound where it matters most.
Geography is exact (7 / 77 / 753, checked as equalities). The census
reconciles as an accounting identity. Partial loads fail loudly. No personal
data reaches storage. No ingestion or transform bug produced a wrong
published figure. The confirmed bugs are in provenance metadata, in four
local units' Nepali names, and in one summary panel, and each has a fix PR.

**Must happen before launch:**

1. Merge the six fix PRs (listed under "Fixes"). Two of them change
   `publish/dist`, so whichever merges second must re-run `make publish`
   rather than resolve `manifest.json` by hand.
2. Decide whether `/api/pilot` launches with the site (S1). If it does, set
   up rate limiting and an ADR for the first server-side code.

The household-size definition (H1) was decided on 21 December 2026: keep
NSO's. It no longer blocks launch.

**Can wait until after launch:** everything ranked Medium or below. The
monthly refresh staying manual (by choice) is acceptable for launch: a
failed refresh publishes nothing, so a missed month makes the site stale,
not wrong.

**The largest non-engineering risk is rights, not code.** 89% of published
observations are NSO census figures. They are published under
`nso-official-statistics`, a recorded project decision against a notice
that reads "All rights reserved". Five more sources are `gov-open`: reuse is
assumed with attribution, and no terms have been verified. All twelve sources
are `reviewed_ok`, and the reasoning is written down. For a non-commercial
open-data site that is a defensible position. For anything described as
"going to market" commercially, get NSO's written terms first.

## Fixes (one PR each, off `main`)

| # | Branch | What it fixes | Severity |
|---|---|---|---|
| F1 | `fix/nso-local-names` ([#100](https://github.com/RDhamala/datanepal/pull/100)) | Wrong Devanagari names published for 4 local units (D1) | High |
| F2 | `fix/observation-dimensions-provenance` ([#101](https://github.com/RDhamala/datanepal/pull/101)) | `observation_dimensions` credits the wrong publishers and licence (P1) | High |
| F3 | `fix/export-licence-rank` ([#102](https://github.com/RDhamala/datanepal/pull/102)) | An unranked licence hides share-alike; share-alike only read from the worst licence (P2) | High (latent) |
| F4 | `fix/nepal-domain-partitions` ([#103](https://github.com/RDhamala/datanepal/pull/103)) | Nepal's "Every domain" panel shows breakdown totals as headline figures (W1) | Medium |
| F5 | `fix/atomic-export` ([#104](https://github.com/RDhamala/datanepal/pull/104)) | A refused `make publish` leaves `publish/dist` emptied or half-written (P3) | Medium |
| F6 | `fix/targets-missing-page` ([#105](https://github.com/RDhamala/datanepal/pull/105)) | `check-targets.mjs` passes when a page it measures is missing (C1) | Low |

Each was run through `make check`, a full `npm run build` (753 local pages,
910 sitemap URLs, every page budget met) and, for F1 and F4, a look at the
built pages in a browser. The data-side PRs (F1, F2) were rebuilt with
`make build` and re-exported with `make publish`. Each commits only the
`publish/dist` files whose *contents* changed, compared with `EXCEPT ALL`.
Re-exporting reorders rows in `observations.parquet` without changing them;
those files are left out.

## Findings, by severity

### High

**D1. Wrong Nepali names for four local units.** Fixed in F1.
`transform/models/intermediate/int_local_unit_names.sql` joins the census to
NSO's name list on a key that keeps only `a-z`, so spaces are dropped. For
four keys, NSO's aliases carry different Devanagari names, and the model
kept the one that sorted first (`row_number() … order by name_ne`). Published
as a result:

- Ichchha Kamana (Chitawan) as इच्छाकमाना. NSO's exact entry is इच्छाकामना.
- Kaligandaki (Syangja) as कालिगण्डकी, which is NSO's name for Kali Gandaki
  (Gulmi). Its own entry is कालीगण्डकी.
- Shuva Kalika (Kalikot) as कालिका, which drops शुभ and duplicates Kalika
  (Rasuwa).
- Swamikartik Khapar (Bajura) as स्वामी कार्तिक, which drops खापर.

No test could see it. The uniqueness test runs after the pick, and the
ambiguity test compares names only within a parent. This breaks the
project's own rule against guessing a name.

**P1. `observation_dimensions` published under the wrong licence and
attribution.** Fixed in F2. `catalog/tables/observation_dimensions.yml`
listed COD-PS and the World Bank. In the published file, 508,367 of 570,537
rows belong to census observations, and the rest come from MoF, FCGO, ECN
and NRB CPI. The World Bank contributes none. The manifest therefore said
CC BY-IGO, crediting UNFPA and the World Bank. F2 corrects the listing. It
also makes the export refuse to publish when the datasets behind
`observations` or `observation_dimensions` are not all declared, which is
how the listing drifted unnoticed.

**P2. Licence ranking could hide share-alike.** *Latent.* Fixed in F3.
- `nso-official-statistics` is in the source schema but was missing from
  `LICENCE_RANK`. `publish/export.py:123` ranked an unranked licence as 99,
  above `unknown` and above ODbL. So it became the effective licence of
  every census table.
- Beside an ODbL source, the manifest would have said `share_alike: false`,
  and CI's share-alike guard (`ci.yml`, "Check published output") reads only
  that flag.
- Separately, share-alike was computed from the worst licence alone, and
  `unknown` outranks ODbL.

No published value changes today. The guard that enforces ADR-0007 simply
would not have fired.

**H1. Household size compares two definitions on every local page.**
*Decided 21 December 2026: keep NSO's definition. Not changed.*
- **Where:** `web/lib/place.ts:58` (`householdSizeOf`) and
  `web/components/place/PlaceProfile.tsx:243`.
- **What it does:** these divide `population` by `households` using the
  headline rows. For districts, provinces and Nepal those are
  `residence_type=all`, which includes barracks, hostels, prisons and
  hospitals. Local units only have `residence_type=household`.
- **Effect:** a local page sets its private-household size against parent
  and national markers that include institutional residents.
- **Mustang:** the district shows 14,452 / 3,674 = **3.93**. Its private
  households are 11,326 / 3,606 = **3.14**. All five of its local units sit
  between 2.82 and 3.43, so the district marker is above every one of its
  own children. Manang is 3.60 against 3.19, Kathmandu 3.75 against 3.67,
  Nepal 4.37 against 4.34.
- **Why this is a decision:** NSO's own headline, 4.37 for Nepal, uses the
  all-residence definition. Changing every level to private households makes
  the comparison honest, but it moves the district, province and national
  figures off NSO's published ones.
- **Recommendation made:** use private households at every level. It
  would have matched `householdPopulation()`, which spending per person
  already uses for the same reason.
- **Decision:** keep NSO's definition. District, province and national
  figures stay equal to NSO's published ones (Nepal 4.37), which a reader
  can check against the source. Local units can only be measured on private
  households, because NSO gives them no institutional rows. The gap between
  a local unit and its parent marker is therefore partly definitional: about
  0.03 nationally, 0.8 in Mustang, where institutional residents are 22% of
  the district. Anyone revisiting this should start from that trade-off, not
  re-derive it.

### Medium

**W1. Partition totals as headline figures on `/np/`.** Fixed in F4.
`web/lib/editorial.ts` took each topic's first three profile metrics without
filtering `PARTITION_INDICATORS`. The built page read:

- "Absent population abroad by destination 2,190,592", beside "…by reason
  2,190,592".
- "Households by amenities and assets owned 6,660,841".
- "Households by household size 6,666,937".

**P3. A refused publish destroys the previous export.** Fixed in F5.
`publish/export.py:141` deleted `publish/dist` before running any of its
refusals: a missing catalog entry, an unknown source, or an undated source.
In CI this is harmless, because the job stops before committing. Locally, it
leaves vitest and `next build` reading a partial export, and the working tree
shows every published file as deleted.

**S1. `/api/pilot` is the first server-side code, and it is unauthenticated
and not rate-limited.** *Not changed.*
- **Where:** `web/functions/api/pilot.ts`, added in #99.
- **What is right:** it is carefully scoped. It takes an allowlist of
  `page:event` pairs and a 96-byte cap. It stores no free text, URLs or
  identifiers. It is opt-in per tab, and it honours DNT and GPC.
- **Abuse:** the Origin check (`pilot.ts:53`) only stops browsers. Any script
  can POST at will, inflating counts and spending D1 writes. When the quota
  runs out the endpoint answers 503, which is harmless but costs money on a
  paid plan.
- **Static-only promise:** it also breaks the "no server, nothing to operate"
  promise in CLAUDE.md, and no ADR records that.
- **Recommendation:** add a Cloudflare rate-limiting rule on `/api/pilot`,
  and write the ADR. Or launch without the binding, since `PILOT.md` already
  says an unbound function answers 503.

**D2. The census join-totality test does not test the join the model uses.**
*Latent.* `transform/tests/assert_nso_census_join_is_total.sql:19-25` joins
on (level, district, base_name). Every census CTE in `int_observations.sql`
(for example line 282) also requires `unit_type` to agree. If a re-issued
table spells a suffix differently, the test passes while the inner join
drops that place's rows. Today the extra condition drops 0 rows in all ten
tables (queried). The fix is for the test to use the model's own join key.

**D3. COD-PS ingestion stops checking a level that vanishes.** *Latent;
mitigated.* `ingestion/sources/hdx_population.py:151` checks counts only
`if lvl in emitted_by_level`. If HDX renames one `admpop_admN` file, that
level silently loads nothing, and no dbt test pins COD-PS at 1 / 7 / 77.
- **Mitigations:** on refresh, `assert_no_published_observation_vanishes`
  would catch it as an error. CI runs that test as a warning
  (`ci.yml:79`), by design. The projection is also held from reader pages
  (`HELD_DATASETS`).
- **Fix:** make a missing level a problem in its own right.

**R1. CI's web job never sees the export the build job produces.** The
`web` job builds against the committed `publish/dist`. A PR that changes
`transform/` but forgets `make publish` passes CI with the old numbers.
CLAUDE.md warns about this, and nothing enforces it. A cheap guard: the build
job compares its manifest's row counts per table with the committed
manifest, and fails when they differ on a PR that did not touch
`publish/dist`.

### Low

- **W2. Search shows raw topic indicator counts.**
  `web/scripts/build-search-index.mjs:274` reads `topics.indicator_count`
  without the held-indicator adjustment that `topics()` applies. Search says
  "Economy · 27 indicators", and 5 have pages.
- **W3. The 22 indicators added in #97 have no reader page.**
  `HELD_PERIOD_TYPES = {"fiscal_year"}` (`web/lib/data.ts:362`) holds them,
  and nothing renders them. This is probably deliberate, but it is
  undocumented: the KIDB data is published in `publish/dist` and invisible on
  the site.
- **D4. The withdrawal seed is keyed by indicator, not period.**
  `transform/seeds/expected_withdrawals.csv` is described as able to withdraw
  "a series or a year". Keyed on (dataset, indicator), withdrawing one year
  whitelists the whole indicator against the vanished-observation guard. It
  is empty today.
- **D5. Smaller ingestion edges.**
  - `mof_transfers.py:165` keeps the first copy of a repeated code with
    `setdefault`, where the FCGO parser raises.
  - `int_observations.sql:64` labels COD-PS years up to 2021 `actual`,
    although they are UNFPA estimates. Only 2023 is loaded, correctly as
    `projection`.
  - The World Bank connector does not check `meta.pages` (safe at about 66
    rows per request).
  - `snapshot.py:81` fingerprints only absolute imports.
- **C1. `check-targets.mjs` measured the 404 page for a missing page.** Fixed
  in F6.
- **C2. `check-palette.mjs` checks a hand-copied palette, not
  `globals.css`.** The two agree today (diffed every hex both ways). A
  colour changed only in CSS would pass the check.
- **R2. A second refresh on the same day fails.** The branch is named by
  date, so `git push --force-with-lease` (`refresh-data.yml:111`) and
  `gh pr create` both refuse an existing branch or PR. The job also has no
  `timeout-minutes`, so it defaults to 6 hours. Its automated commit carries
  a `Co-Authored-By: Claude Opus 5` trailer (line 110), which misattributes
  bot commits.
- **W4. Formatting edges in `web/lib/format.ts`** (from the code, not
  rendered).
  - `formatCompact` (line 61) renders 999,600 as "1000k".
  - `formatChange` (line 106) gives "+25%" but "-25.0%".
  - Vote shares under 0.05% print as "0.0%".
- **Latent rank-by-name.** `literacyRank` (`editorial.ts:554`) finds a place
  by `name_en` among all places of its type. 22 local-unit names repeat
  nationally. It is not rendered anywhere today.

## Checked and sound

- **Personal data.** The ECN allowlist (ADR-0010) is enforced in memory and
  again when the snapshot is read. The raw constituency table carries only
  allowlisted columns. Every source asserts `contains_personal_data: false`,
  and the schema requires it to be false. No connector touches
  `voterlist.election.gov.np`.
- **Crawling.** User-Agents name the bot (`datanepal-bot`, `DataNepalBot`).
  Every connector uses the `verify()` TLS helper.
- **Loads.**
  - Every dlt resource is `replace`, so re-runs do not duplicate rows.
  - The FCGO, MoF, census and KIDB parsers fail on short reads and identity
    breaks.
  - `observations` has 308,207 rows and 308,207 distinct keys.
  - Raw and staging row counts match except for Wikidata's intended
    not-null filter.
- **Geography and census.**
  - 753 local pages and 910 sitemap URLs, both asserted as exact sets
    against the emitted HTML.
  - Local units sum to 28,925,480, plus 239,098 institutional, giving
    29,164,578.
  - Slugs are unique within each parent. The only (parent, slug) collisions
    are municipality / protected-area pairs, resolved by type.
- **Projections.** Census figures lead everywhere. The implausible 2023 COD-PS
  projection is held from reader pages while
  `assert_projection_growth_is_plausible` warns (73 of 85 places).
- **History.** Revision history is append-only, tolerance-aware, and refuses
  to write a file with two current revisions.
- **Security headers.** The CSP allows one third party (Cloudflare Web
  Analytics). Framing is denied and no secrets are in the repo. The
  `www` → apex 301 is in place.
- **Build.** `make build`: 288 data tests pass, with one deliberate warning.
  `make check`: 296 web tests and 141 Python tests pass.

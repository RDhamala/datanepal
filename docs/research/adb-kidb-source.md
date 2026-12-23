# ADB Key Indicators Database as an economy data source

**Date:** 2026-12-21 · **Status:** First slice built (21 series); see "What was built"
**Evaluated:** the Asian Development Bank's Key Indicators Database
(https://kidb.adb.org/economies/nepal) and its SDMX API
(https://kidb.adb.org/api).

## Verdict

**Ingest it through its SDMX API, but only the series that Nepal's own
agencies produced, and give each producer its own dataset.** ADB collects
these figures rather than producing them. NSO, NRB and FCGO are the
publishers, and ADB is where we got the copy. In return we get 25 fiscal
years (2000/01 onward) of national accounts, government finance and external
accounts, none of which we publish today.

Two things stood between this and publication:

1. **A rights decision on ADB's terms.** Made 2026-12-21: recorded as
   `adb-kidb-terms`, `reviewed_ok`, on the reading set out under Licence.
2. **More fiscal years in `np_fiscal_years`.** Still open. It has cited rows
   from 2075/76 (2018/19) only, and ADB's series start in 2056/57. Under
   ADR-0011 a fiscal year without a cited row cannot be published, so the
   history stays in staging until each year has a citation.

## What was built (2026-12-21)

`ingestion/sources/adb_kidb.py` loads 24 series into `raw_adb_kidb`. 21 of
them publish as 147 observations (7 fiscal years, 2075/76–2081/82) in two
datasets:

- `adb-kidb-nso` (15): real GDP growth; agriculture, industry and services
  growth and shares of GVA; GNI; private and government consumption, gross
  capital formation, exports and imports as % of GDP; gross domestic and
  national saving.
- `adb-kidb-nrb` (6): merchandise exports, imports and trade balance (NPR);
  current account (USD and % of GDP); secondary income credits (USD).

NGDP_XDC, NGDPVA_XDC and NGDPTXS_IM_XDC_PS are fetched for checking only.
`assert_adb_kidb_agrees_with_nrb` holds ADB's GDP to NRB's published GDP
for all seven overlapping years, and `assert_adb_kidb_is_total` holds the
connector's list, the `adb_kidb_series` seed and the published rows to each
other.

Since 2026-12-23 the three merchandise trade series are fetched for checking
only as well. NRB's own customs-based workbooks replaced them
(`nrb-foreign-trade`): a year fresher, and split by partner and kind of goods.
`assert_nrb_trade_agrees_with_adb` holds the two copies to each other.

Changes from the scope below, all found while building:

- **FCGO is out.** ADB's methodology field says *central* government, though
  the codes say general government. In 2081/82 total expenditure (1,513bn)
  stops equalling expenditure by function (1,181bn), when the two match in
  every earlier year, and taxes fall 38% in one year. That doesn't look like
  a figure to publish without checking it against FCGO's own statements.
- **Overall balance and direct investment are out.** ADB's overall balance
  has the opposite sign to NRB's own reporting (−4,337m in 2081/82, a year
  of large surplus), and direct investment switches from BPM5 to BPM6 sign
  in 2079/80.
- **Reserve assets are out.** It's unclear whether ADB gives a stock or a
  flow.
- **ADB's "Household final consumption (%)" is households plus NPISHs.**
  Recomputing it from NSO's components proves it, so it publishes as
  `private_consumption_pct_gdp`.
- **The API refuses `endPeriod` later than the current year**, so the
  connector asks for the current UTC year.
- **ADB's required credit is in the manifest.** The export adds "Asian
  Development Bank: Key Indicators Database Online (https://kidb.adb.org)"
  to a table's attribution wherever an `adb-kidb-terms` source feeds it. The
  credit comes from the licence; HDX, whose terms ask for nothing similar,
  still goes uncredited.

## What was checked (2026-12-21)

- **robots.txt:** `User-agent: * / Disallow:` (empty). Every path is open.
- **The API:** `GET https://kidb.adb.org/api/v5/sdmx/data/ADB,DF_KIDB/A..NEP?version=2.1&format=sdmx-csv&startPeriod=2000&endPeriod=2026`
  returns all of Nepal's annual series in one CSV. It needs no key.
  - The key order is `FREQ.INDICATOR.ECONOMY`. An empty middle field means
    "all indicators".
  - The `v3` URLs shown on the API page return 404. Use v5 with the `ADB,`
    agency prefix.
  - `startPeriod` below 2000 returns HTTP 422.
  - A key it can't match returns **HTTP 200 with an SDMX XML error body**
    ("Could not find indicators"), not an error status.
  - Indicator names come from
    `/api/v5/sdmx/structure/codelist/ADB/CL_KIDB_INDICATORS/` (SDMX-ML
    3.0, 691 codes).
- **Columns:** `INDICATOR, ECONOMY_CODE, TIME_PERIOD, OBS_VALUE, UNIT,
  UNIT_MULT, DECIMALS, FOOTNOTE, OBS_STATUS, REF_YEAR, BASE_YEAR,
  DATA_SOURCE, METHODOLOGY`. `DATA_SOURCE` names the original producer of
  every value, and that is what the dataset split hangs on.
- **Nepal coverage:** 545 indicators and 10,569 values, 2000–2025. Each
  indicator has exactly one `DATA_SOURCE` and one `REF_YEAR`; none are mixed.
- **Provinces:** `NEP_10`–`NEP_70`, but only three NSO GDP series for
  2019–2025, and those are gross value added at basic prices. We already
  publish provincial GDP at producers' prices from NRB (`nrb-provincial-gdp`),
  which is fresher. Province data is **out of scope**.

### ADB's year means the fiscal year ending in July

ADB's `TIME_PERIOD = Y` with `REF_YEAR = "Ending 15 July"` is the fiscal year
**ending** in July of Y. Checked against what we already publish:

| ADB | Value | DataNepal | Value |
|---|---|---|---|
| `NGDP_XDC` 2019 | 3,858,930.402 NPR m | `gdp_current_npr` FY 2075/76 (2018-07-17 → 2019-07-16) | 3,858,930,950,155 NPR |
| `PCPI_PC_PP_PT` 2023 | 7.74 | `cpi_inflation_fiscal_year` FY 2079/80 | 7.74 |
| `PCPI_PC_PP_PT` 2025 | 4.06 | FY 2081/82 | 4.06 |

So the mapping is: **year Y → BS fiscal year (Y+56)/(Y+57)**, with its dates
taken from `np_fiscal_years` and never computed. CPI's
`REF_YEAR = "Average of period"` also turned out to mean the fiscal year.
Every other `REF_YEAR` value has to be checked the same way before use.

ADB runs one fiscal year behind NRB: it has nothing for 2082/83 (2025/26),
which NRB already publishes. Use ADB for history and breadth, not as the
newest figure.

## Who produced the Nepal series

| `DATA_SOURCE` | Indicators | Values | In scope? |
|---|---|---|---|
| National Statistics Office | 139 | 2,994 | Yes: national accounts. Labour and population are out (below) |
| Nepal Rastra Bank | 85 | 1,947 | Yes: external sector. Monetary and prices come later |
| Financial Comptroller General Office | 46 | 960 | Yes: general government finance (GFS 2014) |
| NEA / MoEWRI / MoICS | 9 | ~140 | Later: `REF_YEAR = "annual values"` is ambiguous |
| Asian Development Bank | 28 | 677 | No. These are ratios ADB worked out from the above, plus World Bank-coded series relabelled as ADB |
| World Bank, UN, IMF, ILO, FAO, ITU, OECD, … | ~240 | ~3,800 | **No.** ADB's terms leave third-party content under its own terms. We take World Bank data directly already |

## Licence

ADB's KIDB terms of use (https://kidb.adb.org/terms, last updated 2022-08-17)
say "Unless otherwise indicated" the data may be copied, adapted and
redistributed for commercial and non-commercial use at no cost, provided that:

- users attribute it as "Asian Development Bank: Key Indicators Database
  Online (https://kidb.adb.org). Accessed on [date]";
- any sub-licence passes on the same attribution requirement (a link to the
  terms satisfies this);
- users don't imply ADB endorses the use or use ADB's logo.

There is no share-alike clause, so it sits fine beside the CC BY-IGO spine.
None of our existing licence ids fits. The proposed entry in
`seed_licences.csv`:

```
adb-kidb-terms,ADB Key Indicators Database terms of use,,https://kidb.adb.org/terms,false,true,true,true,"Attribution to ADB and its content providers, carried into any sub-licence. No endorsement or logo use. Third-party (non-ADB-member-economy) content excluded by the terms' carve-out."
```

It also needs a rank in the export's licence order. Between `cc-by-igo-3.0`
and `gov-open` is the natural place. The terms are explicit, unlike
`gov-open`, but they add obligations beyond CC BY.

**Open question for the rights decision.** The values from NSO, NRB and FCGO
came to ADB from those agencies, and our direct copies from the same agencies
are `gov-open`. Read literally, ADB's carve-out covers "third parties". The
FAQ describes member-economy data as what the KIDB holds and international
agencies' data as the part still waiting on permission. That suggests the
Nepal series are covered by ADB's grant, but it is a reading, not a statement
from ADB. Until someone decides, `rights_review_status: not_reviewed`, and the
export will hold the datasets back.

## Scope

### Datasets: one per producer, all acquired from ADB

The catalog allows one publisher per dataset, and the `DATA_SOURCE` column
gives every row's producer. So one connector and one raw table feed three
catalog entries:

| `dataset_id` | `publisher_org_id` | Content |
|---|---|---|
| `adb-kidb-nso` | `nso` | National accounts, current and constant prices |
| `adb-kidb-fcgo` | `fcgo` | General government revenue, expense, expenditure by function |
| `adb-kidb-nrb` | `nrb` | Merchandise trade (NPR), balance of payments (USD, BPM6), reserves |

All three: `acquired_from_org_id: adb` (a new row in `seed_organisations.csv`,
tier B, international_organisation), `acquisition_method: aggregator_api`,
`source_tier: A` (the tier is about who produced the data, and
these are the national producers), `licence_id: adb-kidb-terms`,
`commercial_reuse: permitted_with_attribution`,
`geographic_granularity: country`, `update_frequency: annual`,
`revises_published_values: true`, `ingestion_difficulty: easy`,
`contains_personal_data: false`. No `vintage`, because the series are revised
in place.

### First slice: about 40 series, not all 190

The filter "Ending 15 July, from NSO/NRB/FCGO, not already published" leaves
190 indicators (106 NSO, 46 FCGO, 38 NRB; 4,439 values). Every one needs a
hand-checked row in `seed_indicators.csv` with `is_additive`, unit and topic.
190 is too many to check well in one change. Start with what the Economy and
Government topic pages would actually show:

- **NSO (≈18):** GDP growth (`NGDP_R_PTX_PS`); sector shares and growth for
  agriculture, industry and services (`NGDPSO_*_XGDP_PS`, `NGDPVA_*_R_PTX_PS`);
  GNI (`NYG_XDC`); household and government final consumption, gross capital
  formation, exports and imports of goods and services, at current prices and
  as % of GDP; gross domestic and national saving (% of GDP); GDP deflator
  growth.
- **FCGO (≈12):** revenue, taxes, and taxes on income, goods and services, and
  international trade; expense; expenditure; interest; expenditure on
  education, health and social protection.
- **NRB (≈10):** merchandise exports, imports and trade balance (NPR); current
  account, secondary income credit, direct investment, overall balance and
  reserve assets (USD).

Once the pattern holds, adding the rest is a matter of adding rows to the
mapping seed.

### Deliberately excluded

- **Series we already have from the producer:** `NGDP_XDC`
  (`gdp_current_npr`, NRB) and the CPI series (`nrb-cpi`). Two datasets
  giving the same indicator, place, period and status would duplicate a
  figure. If ADB is later used to extend `gdp_current_npr` back before
  2018/19, it should cover only years the NRB dataset lacks. A uniqueness
  test on (indicator, place, period, dimensions, status) across datasets
  should enforce that.
- **Population** (`LP_*`): ADB marks its estimates for 2022–2025 `OBS_STATUS = A`.
  If we took that flag as given, they would appear as actual figures next to
  the 2021 census. We already publish population from the census, UNFPA and
  `nso_estimates`.
- **Per-capita and USD conversions of NSO series:** they depend on ADB's
  population estimates and exchange rates, not on NSO.
- **Labour force** (`LE_*`, `LUR_PT`, `LPR_*`): only 3–7 points (NLFS
  2008/2017-18), with `REF_YEAR = "Calendar Year"`. This is worth doing later
  as the survey counterpart to the World Bank's modelled ILO series, but it
  needs its own period check.
- **NRB monetary stocks** (`FMIR_*`, `REF_YEAR = "End of Period"`): these are
  stock values at mid-July, not flows over a year. They need a decision on
  how to represent an instant at the end of a fiscal year before they go in.
- **ADB-attributed ratios and every third-party series.**

### Connector: `ingestion/sources/adb_kidb.py`

- One request per producer group, with indicators listed in the key
  (`A.CODE1+CODE2+….NEP`), through `http.get` with `what="ADB KIDB …"`. A
  retry re-fetches the whole group, so a timeout can't leave half a group
  behind.
- **Treat a 200 with an error body as a failure:** reject any body that does
  not start with the expected CSV header. Look columns up by name and raise
  naming any that are missing.
- Check each row's `DATA_SOURCE` against the mapping seed's expected
  producer, and fail if ADB reattributes a series. That is upstream change,
  not something to remap quietly.
- Keep `TIME_PERIOD`, `OBS_VALUE`, `UNIT`, `UNIT_MULT`, `OBS_STATUS`,
  `REF_YEAR`, `FOOTNOTE` and `DATA_SOURCE` exactly as received. Scaling by
  10^`UNIT_MULT` to rupees and dollars happens in staging.
- **Completeness checks** taken from what the API serves today. A
  per-indicator floor, so one renamed code can't hide inside a healthy total:
  ≥ 12 values for most national accounts series, or the observed
  count minus a small margin for the shorter ones such as `GADANF_*`. A
  newest-year floor too: the newest fiscal year for core series is ≥ 2025,
  which catches a series losing its latest years, the failure the World Bank
  connector already hit.
- Register in `ingestion/run.py`, take a snapshot for CI (`make snapshots`),
  and add the raw schema to `raw_schemas` in `int_dataset_provenance`.

### Mapping seed: `transform/seeds/adb_kidb_indicators.csv`

One row per ADB code: `adb_code, dataset_id, indicator_id, unit_id,
expected_data_source, expected_ref_year, period_rule`. `period_rule` is
`fiscal_year_ending` for every series in the first slice. Staging joins this
seed and fails on any code it doesn't know. A test asserts that every seed
row's `expected_ref_year` matches what the raw rows carry.

### Staging and conforming

- `stg_adb__kidb`: rename, cast, scale by `UNIT_MULT`, and map `NPR` →
  `npr_current`. `npr_constant` is used for `_R_` series, with the base year
  recorded from `BASE_YEAR`/`FOOTNOTE`. `USD` → `usd_current`, `PCT` →
  `percent` or `percent_gdp`.
- Place: `NEP` → the country place. No crosswalk needed.
- Period: TIME_PERIOD Y → `np_fiscal_years` label `(Y+56)/(Y+57)` →
  `period_start`/`period_end` from the seed. The existing ADR-0011 test then
  checks every observation's dates against a cited row.
- Status: `A` → `actual`, `P` → `provisional`. `B` (break in series) stays
  `actual` but goes into a caveat and the footnote. `U` (low reliability)
  should fail until someone looks at it. None of the first slice carries `U`
  today.

### Tests (with `datanepal-data-quality`)

- **Checks against known figures.** ADB GDP equals NRB's published GDP for
  the overlapping fiscal years (already true to the rupee). ADB CPI equals
  `nrb-cpi`. Sum of GVA by industry + taxes less subsidies = GDP, within
  rounding.
- **No duplicates:** uniqueness of (indicator_id, place_id, period_start,
  dimension_key, status) across all datasets.
- **Fiscal-year coverage:** every ADB observation resolves to a cited
  `np_fiscal_years` row, which ADR-0011's test already does. Adding the
  seed rows is what makes 2000/01–2017/18 publishable.
- `is_additive = false` on every percent and growth-rate indicator.

## Work outside the connector

- **`np_fiscal_years` backfill: 18 rows**, 2056/57 to 2074/75, each with its
  source (NRB annual reports state the dates in their Fiscal Year note, as the
  existing rows show). Without this the first slice publishes only 2018/19
  onward, about 280 values instead of about 1,000.
- **Rights decision and licence row** (above). A short ADR is worth
  considering, because this is the first source whose terms aren't a
  standard licence and the first mirror whose rows have several producers.
- **Web wiring:** topic pages and place pages for the new indicators are a
  separate change (`datanepal-topic-page`, `datanepal-dataviz`).

## Fallback

If the API disappears (ADB's terms reserve the right to discontinue it), the
same figures exist in each producer's own publications: NRB's Database on
Nepalese Economy and Current Macroeconomic Situation, and NSO's national
accounts releases. Those are XLSX and PDF files, harder to read but
authoritative. ADB's per-economy XLSX (`data.adb.org/media/15511/download`
for Nepal) is a second copy of the same KIDB data and doesn't count as a
fallback.

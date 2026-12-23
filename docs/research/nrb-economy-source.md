# Nepal Rastra Bank as an economy data source

**Date:** 2026-12-16 · **Status:** Built since. Provincial GDP, consumer prices
and foreign trade are published; the text below is the research as written
**Evaluated:** the Database on Nepalese Economy
(https://www.nrb.org.np/database-on-nepalese-economy/) and the NSDP
(https://www.nrb.org.np/nsdp/), both pointed at by the user as the official
source of economic data.

## Verdict

**Ingest from the Database on Nepalese Economy, starting with Provincial GDP
and the monthly external-sector set; treat the NSDP as metadata and
cross-check only.** One blocker before anything publishes: NRB states no
licence anywhere on the database pages, and the site footer reads "© Nepal
Rastra Bank. All Rights Reserved." — so the catalog entry is `licence_id:
unknown` and publication needs an explicit rights decision, the way the NSO
census got one (`nso-official-statistics`).

## What the platform gains

Everything the platform publishes for the economy today is national and
annual, from the World Bank, and some of it lags: `government_debt_pct_gdp`
stops at 2021, revenue and tax at 2023. NRB closes three gaps nothing else
covers:

1. **Provincial GDP** (yearly XLSX) — the first subnational economic series.
   Seven provinces join the spine trivially; the platform's whole premise is
   place-based and the Economy topic currently has nothing below national.
2. **Monthly cadence** where the site now shows annual: foreign-exchange
   reserves, exchange rates, balance of payments (BPM6, which carries
   remittance inflows), merchandise trade, migrant workers, tourist arrivals,
   CPI ("Price", monthly).
3. **Outstanding government debt, monthly** — directly replaces the stalest
   figure on the site.

Also present, lower priority: quarterly GDP (new series), monetary survey,
interest-rate structure, daily revenue/expenditure, NEPSE index.

## The two properties

### Database on Nepalese Economy — recommend

Seven sections (Real, Financial, Fiscal, External, Survey, Real Estate, Read
Me); every data link is an XLSX under `/contents/uploads/<year>/<month>/…`.
Server-rendered HTML: each sector page lists its files directly, no
JavaScript. No API and no CSV. Upload folders shift as files are refreshed
(most currently 2026/09–2026/10), so a connector discovers current links
from the sector page rather than hard-coding file URLs. Fiscal-year labelling
is mixed (`Quarterly-GDP-2081-82Q2.xlsx` BS style beside
`Provincial_GDP_2025_26.xlsx` AD style) — reference-period parsing needs care
and `fiscalYearLabel` in `web/lib/format.ts` already handles the display
side.

### NSDP — metadata and cross-check only

An IMF e-GDDS artifact: per-indicator SDMX-ML XML files plus some XLSX, no
SDMX REST endpoint, and links scattered across four hosts (NRB, CBS/NSO,
FCGO, NEPSE, World Bank QEDS). Several SDMX files are stale — the balance of
payments XML is 2024 Q1 against the database's 2026 files. Useful for the
DSBB methodology links (per-category DQAF pages at dsbb.imf.org) and as a
structured cross-check for reserves and exchange rates; wrong as a primary
acquisition path because its freshness is worse than the XLSX database it
mirrors.

## Catalog fields, as research found them

| Field | Value |
|---|---|
| `source_tier` | A for NRB-produced series (monetary, external, interest rates: NRB is the original authoritative publisher). For National Accounts, CPI and provincial GDP the **producer is NSO** — NRB is a compiling mirror, so `publisher_org_id: nso`, `acquired_from_org_id: nrb` on those tables |
| `acquisition_method` | `official_download` (XLSX), discovered via `official_html` sector pages |
| `licence_id` | `unknown` — no statement anywhere on the database pages or Read Me; footer claims all rights reserved |
| `commercial_reuse` | `unclear` |
| `rights_review_status` | `not_reviewed` — **must move before publication**, per the NSO precedent of a recorded project assertion |
| `geographic_granularity` | `country` for nearly everything; `province` for Provincial GDP and provincial expenditure |
| `update_frequency` | `monthly` for the recommended first set (daily/quarterly/yearly sections exist) |
| `ingestion_difficulty` | `moderate` — statistical XLSX with merged headers, BS/AD period labels, shifting upload paths |
| `contains_personal_data` | `false` — all macro aggregates; the unevaluated Survey and Real Estate sections must be re-checked if ever in scope |

`robots.txt` disallows only `/wp-admin/` — both properties are open to
honest crawling. Identify the connector as DataNepal, per CLAUDE.md; the
corporate proxy means the connector uses the `_verify()` helper like every
other.

## Suggested order, when ingestion starts

1. **Provincial GDP** — smallest file, biggest structural win (subnational),
   tests assert 7 provinces and that provincial shares sum to national.
2. **Monthly external set** — forex reserves, exchange rate, BoP/BPM6
   (remittances) — plus **outstanding government debt**.
3. Revisit quarterly GDP and the monetary survey after 1–2 prove the
   XLSX-parsing pattern.

Each lands through the standard path (`datanepal-ingestion` +
`datanepal-data-quality`): staging, conform (trivial national join;
province crosswalk by name against 7 known units), `int_observations`,
mart, catalog entry. **Fail loudly on workbook shape**: these are
hand-maintained spreadsheets, and a renamed sheet or inserted header row is
exactly the partial-load failure the testing discipline exists for.

## Not recommended

- Scraping the NSDP SDMX files as a primary source (stale, multi-host).
- The Survey Data and Real Estate Data Repository sections — unevaluated,
  and the real-estate repository plausibly carries transaction-level rows;
  nothing here is recommended until someone checks them against the
  personal-data constraint.
- Guessing the licence. `unknown` until NRB answers or a rights review
  records a project assertion.

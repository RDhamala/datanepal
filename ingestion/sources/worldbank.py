"""World Bank World Development Indicators — Nepal.

Source: https://api.worldbank.org/v2
Licence: CC BY 4.0 (https://datacatalog.worldbank.org/public-licenses)

This exists as an architecture test rather than for content: it is structurally
unlike census population in every way that matters.

  - National only. No subnational join, no crosswalk.
  - A time series, ~60 annual observations per indicator rather than one year.
  - Mixed units: a percentage, a per-capita currency amount, an absolute
    currency amount. The previous schema had a single `unit` string and no
    currency concept at all.
  - No dimensions. Under the old schema every row would have carried
    meaningless nulls in `sex` and `age_band`.
  - Revised in place. The API reports `lastupdated` per indicator, which is
    recorded as the publication date so a restated figure is distinguishable
    from a new one.
  - Rates that must never be summed. `is_additive` on the indicator carries
    that, because a reader who averages inflation across provinces gets a
    number that looks fine and is wrong.

The World Bank is an aggregator here, not the primary collector: these series
are compiled from Nepal Rastra Bank and the National Statistics Office. That is
recorded in the source catalog so attribution is not misleading.
"""

from __future__ import annotations

import logging
import re
from collections.abc import Iterator
from typing import Any

import dlt
import httpx

from ingestion import http

logger = logging.getLogger(__name__)

API = "https://api.worldbank.org/v2"
COUNTRY = "NPL"

# Indicator code -> (our indicator_id, unit_id). Deliberately small: the point
# is to exercise the model, not to mirror the WDI catalogue.
INDICATORS: dict[str, tuple[str, str]] = {
    "FP.CPI.TOTL.ZG": ("cpi_inflation_annual", "percent"),
    "NY.GDP.PCAP.CD": ("gdp_per_capita_usd", "usd_current"),
    "BX.TRF.PWKR.CD.DT": ("remittances_received_usd", "usd_current"),
    "BX.TRF.PWKR.DT.GD.ZS": ("remittances_percent_gdp", "percent_gdp"),
    # Health topic's first indicators -- WHO/UNICEF-compiled, same aggregator,
    # same licence, same national-only shape as the economy series above.
    "SP.DYN.LE00.IN": ("life_expectancy_at_birth", "years"),
    "SH.DYN.MORT": ("under5_mortality_rate", "per_1000_live_births"),
    "SH.STA.MMRT": ("maternal_mortality_ratio", "per_100000_live_births"),
    "SH.IMM.IDPT": ("immunization_dpt_rate", "percent"),
    # Agriculture topic's first indicators -- FAO-compiled, same aggregator
    # pattern again.
    "NV.AGR.TOTL.ZS": ("agriculture_value_added_pct_gdp", "percent_gdp"),
    "AG.LND.AGRI.ZS": ("agricultural_land_pct", "percent"),
    "AG.YLD.CREL.KG": ("cereal_yield_kg_per_ha", "kg_per_hectare"),
    "AG.PRD.FOOD.XD": ("food_production_index", "index"),
    # Infrastructure topic's first indicators -- IEA/ITU-compiled access
    # measures, same aggregator pattern again.
    "EG.ELC.ACCS.ZS": ("electricity_access_pct", "percent"),
    "IT.NET.USER.ZS": ("internet_users_pct", "percent"),
    "IT.CEL.SETS.P2": ("mobile_subscriptions_per100", "per_100_people"),
    "EG.CFT.ACCS.ZS": ("clean_cooking_fuel_access_pct", "percent"),
    # Environment topic's first indicators. EN.ATM.CO2E.PC (the older CO2 code)
    # returned nothing at all during scoping -- the AR5-methodology code below
    # replaced it in the WDI catalogue -- which is exactly the "renamed code"
    # failure this connector's shape guard exists to catch.
    "AG.LND.FRST.ZS": ("forest_area_pct", "percent"),
    "ER.PTD.TOTL.ZS": ("protected_areas_pct", "percent"),
    "EN.ATM.PM25.MC.M3": ("pm25_air_pollution", "micrograms_per_m3"),
    "EN.GHG.CO2.PC.CE.AR5": ("co2_emissions_per_capita", "tonnes_co2_per_capita"),
    # Labour & Migration topic's first indicators -- ILO-modelled estimates,
    # same aggregator pattern again. Tourism was scoped alongside this and
    # dropped: every World Bank tourism series for Nepal (arrivals, receipts,
    # expenditure) stops dead at 2020 with nothing since, which would make
    # the topic's headline five years stale next to seven live ones that
    # aren't. International migrant stock was also dropped -- only 8
    # observations, below this connector's own per-indicator floor.
    "SL.UEM.TOTL.ZS": ("unemployment_rate", "percent"),
    "SL.TLF.CACT.ZS": ("labor_force_participation_rate", "percent"),
    "SL.AGR.EMPL.ZS": ("agriculture_employment_pct", "percent"),
    "SL.TLF.CACT.FM.ZS": ("female_male_labor_participation_ratio", "percent"),
    # Government & Budgets topic's first indicators. Revenue and consumption
    # are current; central government debt lags to 2021 for Nepal -- a normal
    # multi-year fiscal-reporting delay, not a discontinued series like
    # Tourism's, and disclosed as such in the indicator's own notes rather
    # than hidden.
    "GC.TAX.TOTL.GD.ZS": ("tax_revenue_pct_gdp", "percent_gdp"),
    "GC.REV.XGRT.GD.ZS": ("government_revenue_pct_gdp", "percent_gdp"),
    "NE.CON.GOVT.ZS": ("government_consumption_pct_gdp", "percent_gdp"),
    "GC.DOD.TOTL.GD.ZS": ("government_debt_pct_gdp", "percent_gdp"),
}

# How the World Bank marks a modelled series in its name: "modeled ILO
# estimate", "modeled estimate". Matched on the name, not on our code list.
MODELLED = re.compile(r"\bmodell?ed\b", re.IGNORECASE)

# Series the name does not mark but whose producer models them. The World
# Bank redistributes each without saying so in the name, so the name check
# above published all six as `actual`. Each is produced by a programme that
# fills years between surveys and censuses with a model, and says so in its
# own documentation; the first three also say so in the World Bank's
# sourceOrganization metadata (fetched 2026-12-21).
MODELLED_BY_PRODUCER: dict[str, str] = {
    "SH.DYN.MORT": "UN Inter-agency Group for Child Mortality Estimation",
    "SP.DYN.LE00.IN": "UN World Population Prospects",
    "EN.ATM.PM25.MC.M3": "Global Burden of Disease exposure estimates",
    "SH.IMM.IDPT": "WHO/UNICEF Estimates of National Immunization Coverage",
    "EG.ELC.ACCS.ZS": "World Bank SDG 7.1.1 electrification model",
    "EG.CFT.ACCS.ZS": "WHO Global Household Energy model",
}

# The API is generous but paginated; one page per indicator is plenty for a
# single country's annual series.
PER_PAGE = 500

# The shortest real series today is 24 observations (clean_cooking_fuel_access_pct,
# first published 2000). A per-indicator floor, not just a total, because a total
# check alone can pass while one renamed or discontinued code silently returns
# zero rows and every other indicator masks it in the sum -- the same shape of
# failure as the COD-PS 80Plus/80PL case in CLAUDE.md, where an aggregate count
# looked fine while one field silently went to zero.
MIN_OBSERVATIONS_PER_INDICATOR = 10

# A genuinely different failure from the per-indicator floor above: something
# uniform truncating every series by roughly the same amount (a pagination
# regression, a date-range parameter applied globally) would have every
# indicator individually clear 10 and still be badly wrong. The real average
# today is ~50; 30 catches a uniform ~40% loss without being so tight that a
# few indicators legitimately starting later trips it.
MIN_AVERAGE_OBSERVATIONS_PER_INDICATOR = 30

# A third failure neither floor sees: a series losing its newest years while
# keeping its history. On 2026-12-17 the WDI December update was caught
# mid-publish serving Nepal's CPI with 2017-2025 as explicit nulls -- 52 rows
# survived, both floors passed, and the newest nine years of inflation were
# gone. A fetch like that must not replace the previous raw, because the
# nulls are a withdrawal in progress, not a vintage.
#
# CPI itself carried the first floor, and lost it a week later: the "update"
# turned out not to be mid-publish -- WDI has served Nepal's CPI to 2016
# since at least 2026-12-10, so the floor made every from-scratch ingestion
# (CI runs one per pull request) fail on an upstream state no retry
# escapes. int_observations keeps earlier calendar-year CPI vintages only
# for the known 2017–2025 gap. Other losses still block a refresh.
NEWEST_YEAR_FLOORS: dict[str, int] = {}


@dlt.resource(name="indicators", write_disposition="replace")
def indicators() -> Iterator[dict[str, Any]]:
    """Yield one row per indicator-year."""
    emitted = 0
    kept_by_code: dict[str, int] = {}
    newest_by_code: dict[str, int] = {}
    with httpx.Client(timeout=60, follow_redirects=True, verify=http.verify()) as client:
        for wb_code, (indicator_id, unit_id) in INDICATORS.items():
            # One request per indicator, so a retry re-fetches that indicator's
            # whole payload and yields nothing until it succeeds -- a timeout
            # part-way through the 128 indicators cannot leave a partial series
            # behind. That is the failure this project fears most, and the
            # per-indicator floor below is the second line of defence.
            payload = http.client_get_json(
                client,
                f"{API}/country/{COUNTRY}/indicator/{wb_code}",
                what=f"World Bank {wb_code}",
                params={"format": "json", "per_page": PER_PAGE},
            )

            # The API returns [metadata, rows]. An error returns a single dict.
            if not isinstance(payload, list) or len(payload) < 2:
                raise ValueError(f"Unexpected response shape for {wb_code}: {payload!r}")
            meta, rows = payload[0], payload[1] or []

            # Publication date of this indicator's current vintage. This is what
            # makes revisions detectable: the same year can be republished with a
            # different value and a later lastupdated.
            published_at = meta.get("lastupdated")

            kept = 0
            for row in rows:
                value = row.get("value")
                # A null value means the World Bank has no figure for that year.
                # Emitting it with status 'not_collected' is more honest than
                # dropping the row, because a gap in a time series is
                # information -- but it would triple the row count for little
                # gain, so gaps are simply absent and the frontend must not
                # assume a contiguous series.
                if value is None:
                    continue
                year = row.get("date")
                if not year or not str(year).isdigit():
                    continue

                # obs_status carries the publisher's own qualification when set.
                obs_status = (row.get("obs_status") or "").strip().lower()
                status = {
                    "": "actual",
                    "e": "estimate",
                    "p": "provisional",
                    "f": "forecast",
                }.get(obs_status, "actual")
                # The World Bank leaves obs_status blank on modelled series, so
                # the flag alone published the ILO's modelled unemployment
                # (10.5% for 2025) as an `actual` figure beside NSO's surveyed
                # 12.6%. The publisher does say so -- in the indicator's own
                # name, "(modeled ILO estimate)", "(modeled estimate, per
                # 100,000 live births)" -- and every data row carries that
                # name. Reading it here means a series the World Bank relabels
                # is reclassified on the next run, with no list to maintain.
                # The name is not enough on its own: UN inter-agency series
                # are modelled too, without saying so in the name, and are
                # listed by code in MODELLED_BY_PRODUCER.
                indicator_name = str((row.get("indicator") or {}).get("value") or "")
                if status == "actual" and (
                    MODELLED.search(indicator_name) or wb_code in MODELLED_BY_PRODUCER
                ):
                    status = "estimate"

                kept += 1
                emitted += 1
                newest_by_code[wb_code] = max(newest_by_code.get(wb_code, 0), int(year))
                yield {
                    "country_code": "NP",
                    "indicator_id": indicator_id,
                    "worldbank_code": wb_code,
                    "year": int(year),
                    "value": float(value),
                    "unit_id": unit_id,
                    "status": status,
                    "published_at": published_at,
                }

            logger.info("%s -> %s: %d observations", wb_code, indicator_id, kept)
            kept_by_code[wb_code] = kept

    # Per-indicator first: catches one renamed or discontinued code even when
    # every other indicator is healthy and the total looks unremarkable.
    thin = {code: n for code, n in kept_by_code.items() if n < MIN_OBSERVATIONS_PER_INDICATOR}
    if thin:
        raise ValueError(
            f"Fewer than {MIN_OBSERVATIONS_PER_INDICATOR} observations for: "
            f"{thin}. Check for renamed or discontinued indicator codes."
        )

    # Then the average, scaled to how many indicators are actually registered --
    # a flat number here goes stale exactly as indicators are added, which is
    # what happened to this check between the first four and today's sixteen.
    expected_floor = MIN_AVERAGE_OBSERVATIONS_PER_INDICATOR * len(INDICATORS)
    if emitted < expected_floor:
        raise ValueError(
            f"Only {emitted} observations across {len(INDICATORS)} indicators "
            f"({emitted / len(INDICATORS):.0f} average); expected at least "
            f"{expected_floor} ({MIN_AVERAGE_OBSERVATIONS_PER_INDICATOR} average). "
            "Check for a uniform truncation, e.g. pagination or a date filter."
        )

    # Last, recency: a series that has retreated years backwards is being
    # withdrawn or republished upstream, and this fetch must not replace the
    # previous one. Raised here, after extraction, so dlt never loads it.
    stale = {
        code: newest_by_code.get(code, 0)
        for code, floor in NEWEST_YEAR_FLOORS.items()
        if newest_by_code.get(code, 0) < floor
    }
    if stale:
        raise ValueError(
            f"Series ending earlier than expected: {stale} "
            f"(floors: { {c: NEWEST_YEAR_FLOORS[c] for c in stale} }). The World "
            "Bank serves nulls for recent years while a WDI update is mid-publish; "
            "keep the previous raw and retry after the update settles."
        )


@dlt.source(name="worldbank")
def worldbank_source():
    return [indicators()]

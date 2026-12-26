"""Nepal's national accounts and external sector, via ADB's Key Indicators Database.

Source: https://kidb.adb.org (SDMX API at /api/v5/sdmx)
Terms:  https://kidb.adb.org/terms (reuse with attribution, carried into sub-licences)

The Asian Development Bank collects these figures; it does not produce them. Every
row names its producer in DATA_SOURCE, and this connector takes only series
that Nepal's own agencies produced:

  - National Statistics Office: national accounts (growth, sector shares,
    expenditure shares, saving, GNI);
  - Nepal Rastra Bank: merchandise trade in rupees, and the current account.

They land as two datasets, adb-kidb-nso and adb-kidb-nrb, with the agency as
publisher and ADB as where the copy came from. docs/research/adb-kidb-source.md
gives the reasoning, and the series examined and rejected.

Each series is fetched with what we expect of it: its producer, its reference
year, its unit and scale. ADB reattributing a series, rescaling it, or
changing what its year means is upstream change, and fails here rather than
loading under the old meaning.

The year. TIME_PERIOD Y with REF_YEAR "Ending 15 July" is Nepal's fiscal year
ending in July of Y, which is BS (Y+56)/(Y+57). This was checked against what
the platform already publishes from the producer: ADB's 2019 GDP is NRB's
FY 2075/76 GDP to the rupee. Staging applies the rule; dates still come only
from np_fiscal_years.

Checks before anything yields, each against something the data must satisfy
rather than against what happened to load:

  - the body is the expected SDMX-CSV header. The API answers a key it
    cannot match with HTTP 200 and an XML error body, so a status check alone
    would load nothing and succeed;
  - every requested series is present, with at least MIN_OBSERVATIONS values,
    and reaches NEWEST_AT_LEAST, so a renamed code or a series losing its
    latest years fails instead of thinning out;
  - the three sector shares of gross value added sum to 100;
  - gross value added plus taxes less subsidies equals GDP;
  - exports minus imports equals the printed trade balance.

The last three are why NGDP_XDC, NGDPVA_XDC and NGDPTXS_IM_XDC_PS are fetched
though they are not published: GDP at current prices is already published
from NRB (nrb-provincial-gdp), so ADB's copy is kept for checking only.
"""

from __future__ import annotations

import csv
import io
import logging
from collections import defaultdict
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

import dlt

from ingestion import http

logger = logging.getLogger(__name__)

API = "https://kidb.adb.org/api/v5/sdmx/data/ADB,DF_KIDB"
ECONOMY = "NEP"
# The API refuses a start before 2000 and an end after the current year.
START_PERIOD = 2000

HEADER = (
    "DATAFLOW,FREQ,INDICATOR,ECONOMY_CODE,TIME_PERIOD,OBS_VALUE,UNIT,UNIT_MULT,"
    "DECIMALS,FOOTNOTE,OBS_STATUS,REF_YEAR,BASE_YEAR,DATA_SOURCE,METHODOLOGY"
)

FISCAL_YEAR = "Ending 15 July"

# SDMX observation status. B (break in series) is a real value with a
# methodological break before it; it is kept and staging carries it. Anything
# else -- E, U (low reliability), M (missing) -- is not seen in these series
# today, and is a question for a person, not a default.
ACCEPTED_STATUS = {"A", "B", "P"}

# ADB's marker for "no figure": the cell holds an ellipsis.
MISSING = {"", "…", "..."}

# Every series has 25-26 annual values from 2000 today. The floor is per
# series, so one renamed code cannot hide inside a healthy total.
MIN_OBSERVATIONS = 20
# The newest year in ADB is FY 2024/25 (TIME_PERIOD 2025) for every series here.
NEWEST_AT_LEAST = 2025


@dataclass(frozen=True)
class Series:
    data_source: str
    unit: str
    unit_mult: str
    ref_year: str = FISCAL_YEAR


NSO = "National Statistics Office"
NRB = "Nepal Rastra Bank"

# ADB code -> what we expect of it. Grouped by producer: one request each.
SERIES: dict[str, dict[str, Series]] = {
    "nso": {
        # Published.
        "NGDP_R_PTX_PS": Series(NSO, "PCT", "0"),
        "NYG_XDC": Series(NSO, "NPR", "6"),
        "NGDPSO_AGR_XGDP_PS": Series(NSO, "PCT", "0"),
        "NGDPSO_IND_XGDP_PS": Series(NSO, "PCT", "0"),
        "NGDPSO_SER_XGDP_PS": Series(NSO, "PCT", "0"),
        "NGDPVA_R_ISIC4_A_PC_CP_A_PT": Series(NSO, "PCT", "0"),
        "NGDPVA_IND_R_PTX_PS": Series(NSO, "PCT", "0"),
        "NGDPVA_SER_R_PTX_PS": Series(NSO, "PCT", "0"),
        "NC_HFC_XGDP_PS": Series(NSO, "PCT", "0"),
        "NCGG_XGDP_PS": Series(NSO, "PCT", "0"),
        "NI_XGDP_PS": Series(NSO, "PCT", "0"),
        "NEGS_XGDP_PS": Series(NSO, "PCT", "0"),
        "NIGS_XGDP_PS": Series(NSO, "PCT", "0"),
        "NIF_GDS_XGDP_PS": Series(NSO, "PCT", "0"),
        "NIF_GNS_XGDP_PS": Series(NSO, "PCT", "0"),
        # Checks only (see the module docstring).
        "NGDP_XDC": Series(NSO, "NPR", "6"),
        "NGDPVA_XDC": Series(NSO, "NPR", "6"),
        "NGDPTXS_IM_XDC_PS": Series(NSO, "NPR", "6"),
    },
    "nrb": {
        "TXG_FOB_XDC": Series(NRB, "NPR", "6"),
        "TMG_CIF_XDC": Series(NRB, "NPR", "6"),
        "TGB_XDC": Series(NRB, "NPR", "6"),
        "BCA_BP6_USD": Series(NRB, "USD", "6"),
        "BCA_BP6_XGDP_PS": Series(NRB, "PCT", "0"),
        "BXIS_BP6_USD": Series(NRB, "USD", "6"),
    },
}

# Identity tolerances. Shares are printed to many decimals and sum to 100
# within 1e-8 today; amounts are millions printed to three decimals.
SHARE_TOLERANCE = 0.01
AMOUNT_TOLERANCE = 1.0  # NPR million


def request_url(codes: list[str], end_period: int) -> str:
    key = f"A.{'+'.join(codes)}.{ECONOMY}"
    return (
        f"{API}/{key}?version=2.1&format=sdmx-csv&startPeriod={START_PERIOD}&endPeriod={end_period}"
    )


def _number(raw: str, where: str) -> float | None:
    text = raw.strip()
    if text in MISSING:
        return None
    try:
        return float(text)
    except ValueError:
        # "<0.1" and the like occur elsewhere in the KIDB. Not in these
        # series today; if one appears, a person decides what it means.
        raise ValueError(f"{where}: OBS_VALUE {raw!r} is not a number") from None


def parse(body: str, expected: dict[str, Series]) -> list[dict[str, str]]:
    """Validate one response and return its rows as received."""
    first_line = body.lstrip("\ufeff").split("\n", 1)[0].strip()
    if first_line != HEADER:
        raise ValueError(
            f"ADB KIDB response is not the expected SDMX-CSV; it begins {body[:300]!r}"
        )
    rows = list(csv.DictReader(io.StringIO(body.lstrip("\ufeff"))))

    by_code: dict[str, list[dict[str, str]]] = defaultdict(list)
    for row in rows:
        code = row["INDICATOR"]
        where = f"{code} {row['TIME_PERIOD']}"
        if code not in expected:
            raise ValueError(f"{where}: not a requested series")
        series = expected[code]
        if row["FREQ"] != "A" or row["ECONOMY_CODE"] != ECONOMY:
            raise ValueError(f"{where}: FREQ {row['FREQ']!r}, economy {row['ECONOMY_CODE']!r}")
        for column, want in (
            ("DATA_SOURCE", series.data_source),
            ("REF_YEAR", series.ref_year),
            ("UNIT", series.unit),
            ("UNIT_MULT", series.unit_mult),
        ):
            if row[column].strip() != want:
                raise ValueError(f"{where}: {column} is {row[column]!r}, expected {want!r}")
        if row["OBS_STATUS"] not in ACCEPTED_STATUS:
            raise ValueError(
                f"{where}: OBS_STATUS {row['OBS_STATUS']!r} is not one of {ACCEPTED_STATUS}"
            )
        if not row["TIME_PERIOD"].isdigit():
            raise ValueError(f"{where}: TIME_PERIOD is not a year")
        _number(row["OBS_VALUE"], where)
        by_code[code].append(row)

    missing = sorted(set(expected) - set(by_code))
    if missing:
        raise ValueError(f"ADB KIDB returned nothing for {missing}: renamed or withdrawn codes?")
    for code, series_rows in by_code.items():
        years = [int(r["TIME_PERIOD"]) for r in series_rows]
        if len(years) != len(set(years)):
            raise ValueError(f"{code}: a year appears twice")
        valued = [r for r in series_rows if _number(r["OBS_VALUE"], code) is not None]
        if len(valued) < MIN_OBSERVATIONS:
            raise ValueError(f"{code}: {len(valued)} values, expected at least {MIN_OBSERVATIONS}")
        newest = max(int(r["TIME_PERIOD"]) for r in valued)
        if newest < NEWEST_AT_LEAST:
            raise ValueError(
                f"{code}: newest year is {newest}, expected {NEWEST_AT_LEAST} or later"
            )
    return rows


def check_identities(rows: list[dict[str, str]]) -> None:
    """Accounting identities the national accounts and trade figures must satisfy."""
    value: dict[tuple[str, str], float] = {}
    for r in rows:
        v = _number(r["OBS_VALUE"], r["INDICATOR"])
        if v is not None:
            value[(r["INDICATOR"], r["TIME_PERIOD"])] = v

    def years(*codes: str) -> list[str]:
        sets = [{y for (c, y) in value if c == code} for code in codes]
        common = set.intersection(*sets)
        if not common:
            raise ValueError(f"no year carries all of {codes}")
        return sorted(common)

    shares = ("NGDPSO_AGR_XGDP_PS", "NGDPSO_IND_XGDP_PS", "NGDPSO_SER_XGDP_PS")
    for y in years(*shares):
        total = sum(value[(c, y)] for c in shares)
        if abs(total - 100) > SHARE_TOLERANCE:
            raise ValueError(f"{y}: sector shares of GVA sum to {total}, not 100")

    for y in years("NGDPVA_XDC", "NGDPTXS_IM_XDC_PS", "NGDP_XDC"):
        gdp = value[("NGDPVA_XDC", y)] + value[("NGDPTXS_IM_XDC_PS", y)]
        if abs(gdp - value[("NGDP_XDC", y)]) > AMOUNT_TOLERANCE:
            raise ValueError(f"{y}: GVA + net taxes is {gdp}, GDP is {value[('NGDP_XDC', y)]}")

    for y in years("TXG_FOB_XDC", "TMG_CIF_XDC", "TGB_XDC"):
        balance = value[("TXG_FOB_XDC", y)] - value[("TMG_CIF_XDC", y)]
        if abs(balance - value[("TGB_XDC", y)]) > AMOUNT_TOLERANCE:
            raise ValueError(
                f"{y}: exports - imports is {balance}, trade balance is {value[('TGB_XDC', y)]}"
            )


def fetch_all(end_period: int | None = None) -> list[dict[str, Any]]:
    end = end_period or datetime.now(UTC).year
    out: list[dict[str, Any]] = []
    for group, expected in SERIES.items():
        url = request_url(list(expected), end)
        body = http.get(url, what=f"ADB KIDB {group.upper()} series", timeout=120).text
        rows = parse(body, expected)
        logger.info("ADB KIDB %s: %d rows across %d series", group, len(rows), len(expected))
        out.extend({**r, "source_url": url} for r in rows)
    check_identities(out)
    return out


@dlt.resource(name="observations", write_disposition="replace")
def observations() -> Iterator[dict[str, Any]]:
    """One row per (series, year), every column exactly as ADB sent it."""
    for r in fetch_all():
        yield {k.lower(): v for k, v in r.items()}


@dlt.source(name="adb_kidb")
def adb_kidb_source():
    return [observations()]

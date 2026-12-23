"""Population projections for Nepal's 753 local governments, 2021 to 2051 (NSO).

Source: the projection explorer on https://censusresults.nsonepal.gov.np, which
reads https://censusapi.cbs.gov.np/api/v1/population-projection/.
Licence: see catalog/sources/nso-local-projections-2021-2051.yml.

The report behind these figures (ingestion/sources/nso_projections.py) projects
local governments but prints none of them. NSO's own website serves them, one
place a request: every year, men, women and total. The host has no robots.txt.

NSO's place codes
-----------------
Provinces are 1 to 7, districts 1 to 77 across the country in NSO's census
order, and local governments 1 to n within a district. A response carries no
name, so a renumbering would be silent. What catches one: every place must
answer, the 753 must sum to the recorded national totals, and the transform
layer compares each place with its own census count and each district with the
report. Names for the codes are in transform/seeds/nso_local_projection_areas.csv.

These figures leave out people in institutions
----------------------------------------------
The 753 sum to 238,818 fewer people in 2021 than the report's national figure.
The census counted 239,098 in barracks, hostels, prisons and hospitals, reports
them by district and places them in no local government; the gap matches them
district by district.
"""

from __future__ import annotations

import logging
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from typing import Any

import dlt

from ingestion import http

logger = logging.getLogger(__name__)

API = "https://censusapi.cbs.gov.np/api/v1/population-projection/population-table"

YEARS = tuple(range(2021, 2052))

# Local governments in each district, by province, in NSO's order.
LOCAL_UNITS = (
    (9, 10, 8, 8, 10, 9, 7, 6, 8, 10, 15, 17, 12, 8),
    (18, 17, 18, 15, 20, 18, 16, 14),
    (9, 12, 5, 13, 12, 11, 4, 6, 13, 8, 9, 10, 7),
    (11, 4, 5, 6, 5, 8, 10, 8, 11, 7, 10),
    (3, 10, 9, 12, 6, 10, 7, 16, 10, 10, 8, 8),
    (8, 4, 7, 8, 9, 11, 7, 6, 10, 9),
    (9, 12, 9, 10, 7, 9, 10, 13, 9),
)

# Sums over the 753 on 23 December 2026. A finished projection does not move,
# so a difference is a new edition or a renumbering, and someone should look.
EXPECTED_TOTALS = {2021: 29_117_318, 2036: 31_019_589, 2051: 33_257_660}

# A request takes about 1.5 seconds, nearly all of it NSO's server working.
# Four at a time reads all 753 in three to five minutes, once a month.
WORKERS = 4

Area = tuple[int, int, int]


def areas() -> list[Area]:
    """Every (province, district, local government) code."""
    out: list[Area] = []
    district = 0
    for province, counts in enumerate(LOCAL_UNITS, 1):
        for count in counts:
            district += 1
            out += [(province, district, local) for local in range(1, count + 1)]
    return out


def read_area(area: Area, body: Any) -> list[dict[str, Any]]:
    """One place's response, one row a year."""
    province, district, local = area
    where = f"local government {district}/{local}"
    data = body.get("data") if isinstance(body, dict) else None
    if not isinstance(data, list):
        raise ValueError(f"{where}: no data list in the response")
    if tuple(r["year"] for r in data) != YEARS:
        raise ValueError(f"{where}: years {[r['year'] for r in data]}, expected 2021 to 2051")
    rows = []
    for r in data:
        if min(r["male"], r["female"]) <= 0 or abs(r["male"] + r["female"] - r["total"]) > 1:
            raise ValueError(f"{where}: {r['male']} male, {r['female']} female, {r['total']}")
        rows.append(
            {
                "province_code": province,
                "district_code": district,
                "local_code": local,
                "year": r["year"],
                "population_total": r["total"],
                "population_male": r["male"],
                "population_female": r["female"],
            }
        )
    return rows


def check_totals(rows: list[dict[str, Any]]) -> None:
    for year, expected in EXPECTED_TOTALS.items():
        found = sum(r["population_total"] for r in rows if r["year"] == year)
        if found != expected:
            raise ValueError(f"local governments sum to {found} in {year}, expected {expected}")


def _fetch(area: Area) -> list[dict[str, Any]]:
    province, district, local = area
    body = http.get_json(
        API,
        what=f"NSO local projection {district}/{local}",
        params={"province": province, "district": district, "municipality": local},
        timeout=60,
    )
    return read_area(area, body)


@dlt.resource(name="local_projections", write_disposition="replace")
def local_projections() -> Iterator[dict[str, Any]]:
    """One row per local government and year, by sex."""
    pool = ThreadPoolExecutor(WORKERS)
    try:
        rows = [row for found in pool.map(_fetch, areas()) for row in found]
    finally:
        # One failure or the run's deadline must not wait for the rest.
        pool.shutdown(wait=False, cancel_futures=True)
    check_totals(rows)
    logger.info("NSO local projections: %d rows", len(rows))
    yield from rows


@dlt.source(name="nso_local_projections")
def nso_local_projections_source():
    return [local_projections()]

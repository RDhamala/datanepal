"""Disaster incidents from Nepal's BIPAD portal, added up before they are stored.

BIPAD (bipadportal.gov.np) is the National Disaster Risk Reduction and
Management Authority's register of disaster incidents, most of them entered by
Nepal Police. Its public API lists each incident with a ward, a date, a hazard
and the losses recorded against it.

**Nothing about a person or a single incident is fetched beyond counts.** An
incident's title, description and street address are free text, and the API has
a separate `loss-people` endpoint about individual victims. FIELDS names every
column asked for, none of them text, and `loss-people` is never called. What is
stored is already a total for a ward, a year and a hazard.

**Where an incident happened is only sometimes known.** Every record before
late 2017 sits in one of exactly 75 wards, one for each district of the time:
the district was known and the portal needed a ward. Half the records from 2023
on do the same. The rows are loaded as published, and
`is_default_ward` in stg_bipad__incident_totals marks them.

`robots.txt` does not exist on this host; the request returns the portal's own
web page.
"""

from __future__ import annotations

import logging
import time
from collections import Counter, defaultdict
from collections.abc import Iterable, Iterator
from typing import Any

import dlt

from ingestion import http

logger = logging.getLogger(__name__)

API = "https://bipadportal.gov.np/api/v1"
PAGE = 5000
PAUSE_SECONDS = 1.0

#: What is added up, and the name each total is stored under.
LOSSES = {
    "people_death_count": "deaths",
    "people_missing_count": "missing",
    "people_injured_count": "injured",
    "infrastructure_destroyed_house_count": "houses_destroyed",
    "infrastructure_affected_house_count": "houses_damaged",
    "family_affected_count": "families_affected",
}
FIELDS = ",".join(
    ["id", "wards", "incident_on", "hazard", *(f"loss.{name}" for name in LOSSES)]
)

PROVINCES, DISTRICTS, LOCAL_UNITS = 7, 77, 753
LOCAL_TYPES = {
    "Metropolitan City",
    "Submetropolitan City",
    "Municipality",
    "Rural Municipality",
}

#: Incidents per year on 23 December 2026. Records are corrected and added
#: later, so a year may move a little; losing a twentieth of one is a partial load.
INCIDENTS_2026_12_23 = {
    2018: 4361, 2019: 4539, 2020: 3768, 2021: 4210,
    2022: 3934, 2023: 5852, 2024: 8462, 2025: 8353,
}
#: Deaths counted outside this portal: 154 in the Jajarkot earthquake of
#: 3 November 2023, and nearly 9,000 in the earthquakes of 2015.
EARTHQUAKE_DEATHS = {2015: (8_700, 9_200), 2023: (150, 165)}


def _camel(name: str) -> str:
    head, *rest = name.split("_")
    return head + "".join(part.capitalize() for part in rest)


def _results(path: str, what: str) -> list[dict[str, Any]]:
    body = http.get_json(f"{API}/{path}", what=what, timeout=180)
    results = body.get("results")
    if not isinstance(results, list):
        raise ValueError(f"{what}: the response has no list of results")
    return results


def fetch_incidents() -> Iterator[dict[str, Any]]:
    """Every incident, in id order, checked against the API's own count."""
    head = http.get_json(
        f"{API}/incident/?limit=1&count=true&fields=id", what="BIPAD incident count", timeout=180
    )
    expected = head["count"]
    seen: set[int] = set()
    for offset in range(0, expected + PAGE, PAGE):
        page = _results(
            f"incident/?limit={PAGE}&offset={offset}&ordering=id&expand=loss&fields={FIELDS}",
            f"BIPAD incidents from {offset}",
        )
        for row in page:
            # A record deleted while we read shifts the pages by one.
            if row["id"] not in seen:
                seen.add(row["id"])
                yield row
        if len(page) < PAGE:
            break
        time.sleep(PAUSE_SECONDS)
    if len(seen) < expected - 5:
        raise ValueError(f"BIPAD lists {expected} incidents and only {len(seen)} arrived")


def total(
    incidents: Iterable[dict[str, Any]],
    municipality_of: dict[int, int],
    hazards: set[int],
) -> list[dict[str, Any]]:
    """Add incidents up by ward, year and hazard. The incidents are then gone."""
    sums: dict[tuple, Counter] = defaultdict(Counter)
    for row in incidents:
        missing = {"wards", "incidentOn", "hazard", "loss"} - row.keys()
        if missing:
            raise ValueError(f"BIPAD incident {row.get('id')} lacks {sorted(missing)}")
        wards = row["wards"]
        units = {municipality_of.get(w) for w in wards}
        if len(units) != 1 or None in units:
            raise ValueError(
                f"BIPAD incident {row['id']} is in {len(units)} local units or an unknown ward"
            )
        if row["hazard"] not in hazards:
            raise ValueError(f"BIPAD incident {row['id']} has unknown hazard {row['hazard']}")
        year = int(row["incidentOn"][:4])
        # One incident can span wards of a local unit. It belongs to none of them.
        ward = wards[0] if len(wards) == 1 else None
        bucket = sums[(units.pop(), ward, year, row["hazard"])]
        bucket["incidents"] += 1
        for name, column in LOSSES.items():
            value = (row["loss"] or {}).get(_camel(name))
            if not isinstance(value, int) or value < 0:
                raise ValueError(f"BIPAD incident {row['id']}: {name} is {value!r}")
            bucket[column] += value
    return [
        {
            "row_id": f"{unit}/{ward or 'several'}/{year}/{hazard}",
            "municipality_id": unit,
            "ward_id": ward,
            "year": year,
            "hazard_id": hazard,
            **{column: bucket[column] for column in ("incidents", *LOSSES.values())},
        }
        for (unit, ward, year, hazard), bucket in sums.items()
    ]


def check_places(provinces: list, districts: list, municipalities: list) -> None:
    local = [m for m in municipalities if m["type"] in LOCAL_TYPES]
    found = (len(provinces), len(districts), len(local))
    if found != (PROVINCES, DISTRICTS, LOCAL_UNITS):
        raise ValueError(f"BIPAD lists {found} provinces, districts and local units")


def check_totals(rows: list[dict[str, Any]], earthquake_id: int) -> None:
    incidents, quake_deaths = Counter(), Counter()
    for row in rows:
        incidents[row["year"]] += row["incidents"]
        if row["hazard_id"] == earthquake_id:
            quake_deaths[row["year"]] += row["deaths"]
    for year, known in INCIDENTS_2026_12_23.items():
        if incidents[year] < 0.95 * known:
            raise ValueError(f"BIPAD has {incidents[year]} incidents for {year}, was {known}")
    for year, (low, high) in EARTHQUAKE_DEATHS.items():
        if not low <= quake_deaths[year] <= high:
            raise ValueError(f"BIPAD earthquake deaths in {year}: {quake_deaths[year]}")


@dlt.source(name="bipad_incidents")
def bipad_incidents_source() -> Iterable[Any]:
    provinces = _results("province/?limit=100", "BIPAD provinces")
    districts = _results("district/?limit=1000", "BIPAD districts")
    municipalities = _results("municipality/?limit=10000", "BIPAD local units")
    wards = _results("ward/?limit=10000&fields=id,title,municipality", "BIPAD wards")
    hazards = _results("hazard/?limit=1000", "BIPAD hazards")
    check_places(provinces, districts, municipalities)
    earthquake = next(h["id"] for h in hazards if h["titleEn"] == "Earthquake")

    rows = total(
        fetch_incidents(),
        {w["id"]: w["municipality"] for w in wards},
        {h["id"] for h in hazards},
    )
    check_totals(rows, earthquake)
    logger.info(
        "BIPAD: %s incidents in %s totals", f"{sum(r['incidents'] for r in rows):,}", len(rows)
    )

    replace = {"write_disposition": "replace"}
    yield dlt.resource(rows, name="incident_totals", primary_key="row_id", **replace)
    yield dlt.resource(
        [
            {
                "municipality_id": m["id"],
                "name_en": m["title_en"],
                "name_ne": m["title_ne"],
                "type": m["type"],
                "district_id": m["district"],
            }
            for m in municipalities
        ],
        name="municipalities",
        **replace,
    )
    yield dlt.resource(
        [
            {"district_id": d["id"], "name_en": d["title_en"], "province_id": d["province"]}
            for d in districts
        ],
        name="districts",
        **replace,
    )
    yield dlt.resource(
        [
            {
                "hazard_id": h["id"],
                "name_en": h["titleEn"],
                "name_ne": h["titleNe"],
                "kind": h["type"],
            }
            for h in hazards
        ],
        name="hazards",
        **replace,
    )

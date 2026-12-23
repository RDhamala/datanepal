"""Census 2021 kind of work, employment status and women's property (NSO).

Source: https://censusresults.nsonepal.gov.np/
Licence: see catalog/sources/nso-nphc-2021.yml.

Three longform tables, each covering Nepal, 7 provinces, 77 districts and 753
local units:

    Indv56  people who worked, by industry and sex
    Indv60  people who worked, by employment status and sex
    Hhld11  households, by whether a woman in them owns the house or land

Who the two work tables count
-----------------------------
NSO titles them "economically active population 10 years of age and above",
which reads as if they matched Indv53, the usual-activity table. They do not.
Indv53 counts 10,270,447 people usually employed, and these total 14,983,310.
Indv49 (months of economic work in the last twelve) explains the difference to
the person: 9,820,732 worked six months or more, 2,732,151 three to five and
2,430,427 one or two, which sum to exactly 14,983,310. So these tables describe
everyone aged ten and over who did any economic work in the year before the
census, seasonal and part-year work included. Their shares must never be
divided by the usual-activity table's figures. WORKERS_2021 asserts it.

The reader is a module of its own so that editing it leaves the committed
nso_census snapshot valid. Areas are shaped by that connector, so the rows
reach the spine through the same crosswalk.
"""

from __future__ import annotations

import logging
import time
from collections.abc import Iterator
from typing import Any, NamedTuple

import dlt
import httpx

from ingestion import http
from ingestion.sources.nso_census import (
    AREA_COLUMNS,
    CRAWL_DELAY_SECONDS,
    PRIVATE_HOUSEHOLDS_2021,
    SEX_MEMBERS,
    _area_key,
    _as_int,
    _check_levels,
    _fetch_longform,
    _shape_areas,
)

logger = logging.getLogger(__name__)

# 9,820,732 + 2,732,151 + 2,430,427, from Indv49. See the module docstring.
WORKERS_2021 = 14_983_310


class WorkTable(NamedTuple):
    dimension_id: str
    code_column: str
    name_column: str
    # NSO's code -> (NSO's own label, spelled as published, member id).
    members: dict[str, tuple[str, str]]


# Labels are asserted beside their codes. Reading by code alone would move
# every worker to the wrong industry, silently, if NSO ever renumbered them.
WORK_TABLES: dict[str, WorkTable] = {
    "Indv56_PopulationByIndustry": WorkTable(
        "industry",
        "ind1",
        "indname",
        {
            "0": ("Total", "all"),
            "1": ("Agriculture, forestry and fishing", "agriculture"),
            "2": ("Mining and quarrying", "mining"),
            "3": ("Manufacturing", "manufacturing"),
            "4": ("Electricity, gas, steam and air conditioning supply", "electricity_gas"),
            "5": (
                "Water supply; sewerage, waste mgmt. and remediation activities",
                "water_waste",
            ),
            "6": ("Construction", "construction"),
            "7": (
                "Wholesale and retail trade; repair of motor vehicles and motorcycles",
                "trade_repair",
            ),
            "8": ("Transportation and storage", "transport"),
            "9": ("Accommodation and food services activities", "accommodation_food"),
            "10": ("Information and communication", "information"),
            "11": ("Financial and insurance activities", "finance"),
            "12": ("Real estate business activities", "real_estate"),
            "13": ("Professional, scientific and technical activities", "professional"),
            "14": ("Administrative and support service activities", "administrative"),
            "15": ("Public administration and defense", "public_administration"),
            "16": ("Education", "education"),
            "17": ("Human health and social work activities", "health_social"),
            "18": ("Arts, entertainment and recreation", "arts"),
            "19": ("Other service activities", "other_services"),
            "20": ("Activities of households as employers", "households_employers"),
            "21": (
                "Activities of extra-territorial organizations and bodies",
                "extraterritorial",
            ),
            "99": ("Industry not stated", "not_stated"),
        },
    ),
    "Indv60_PopulationByEmploymentStatus": WorkTable(
        "employment_status",
        "empsts",
        "empstatus",
        {
            "0": ("All status", "all"),
            "1": ("Employee", "employee"),
            "2": ("Emplyer", "employer"),
            "3": ("Own accountn worker", "own_account"),
            "4": ("Family support", "family_worker"),
            "9": ("Not stated", "not_stated"),
        },
    ),
}

AGE_COLUMNS = [
    "a_10to14", "b_15to19", "c_20to24", "d_25to29", "e_30to34", "f_35to39",
    "g_40to44", "h_45to49", "i_50to54", "j_55to59", "k_60to64", "l_65pls",
]

PROPERTY_TABLE = "Hhld11_FemaleOwnershipOfFixedAsset"
PROPERTY_COLUMNS = {
    "a_HouseOnly": "house_only",
    "b_LandOnly": "land_only",
    "c_HouseAndLand": "house_and_land",
    "d_NoOwnership": "none",
    "e_notstd": "not_stated",
}


def work_rows(
    table: str, rows: list[dict[str, str]], header: list[str]
) -> Iterator[dict[str, Any]]:
    """One row per area, sex and member, checked before any is yielded."""
    spec = WORK_TABLES[table]
    expected = [
        "prov", "dist", "gapa", "sex", spec.code_column, "provname", "dname",
        "gapaname", "sexname", spec.name_column, "rowtotal", *AGE_COLUMNS,
    ]
    if header != expected:
        raise ValueError(f"NSO census {table} header changed: {header} (expected {expected})")

    cells: dict[tuple[str, str], dict[str, int]] = {}
    out: list[dict[str, Any]] = []
    seen: dict[str, int] = {}
    for row, area in _shape_areas(rows, table):
        label, member = spec.members.get(row[spec.code_column], (None, None))
        if member is None or row[spec.name_column].strip() != label:
            raise ValueError(
                f"{table}: code {row[spec.code_column]!r} is {row[spec.name_column]!r}, "
                f"expected {label!r}"
            )
        sex = SEX_MEMBERS.get(row["sexname"].strip().lower())
        if sex is None:
            raise ValueError(f"{table}: unknown sex {row['sexname']!r}")
        persons = _as_int(row["rowtotal"])
        ages = [_as_int(row[c]) for c in AGE_COLUMNS]
        if persons is None or None in ages:
            raise ValueError(f"{table}: non-numeric value in {row}")
        if sum(ages) != persons:
            raise ValueError(
                f"{table}: ages sum to {sum(ages)}, row total {persons}, "
                f"for {row['gapaname']!r} {sex} {member}"
            )
        key = _area_key(area)
        own = cells.setdefault((key, sex), {})
        if member in own:
            raise ValueError(f"{table}: {member} appears twice for {key} {sex}")
        own[member] = persons
        if member == "all":
            seen[area["level"]] = seen.get(area["level"], 0) + 1
        out.append(
            {
                "row_id": f"{table}|{key}|{sex}|{member}",
                "table_id": table,
                "dimension_id": spec.dimension_id,
                **area,
                "raw_name": row["gapaname"].strip(),
                "sex": sex,
                "member_id": member,
                "persons": persons,
            }
        )

    _check_levels(table, seen, per_area=3, institutional=True)
    if any((key, s) not in cells for key, _ in cells for s in SEX_MEMBERS.values()):
        raise ValueError(f"{table}: an area lacks a sex")
    members = {member for _, member in spec.members.values()}
    for (key, sex), own in cells.items():
        if set(own) != members:
            raise ValueError(f"{table}: {key} {sex} lacks {sorted(members - set(own))}")
        named = sum(n for m, n in own.items() if m != "all")
        if named != own["all"]:
            raise ValueError(
                f"{table}: categories sum to {named}, total {own['all']}, for {key} {sex}"
            )
    for (key, sex), own in cells.items():
        if sex == "all" and any(
            cells[(key, "male")][m] + cells[(key, "female")][m] != n for m, n in own.items()
        ):
            raise ValueError(f"{table}: male and female do not sum to all for {key}")

    national = next(
        r["persons"] for r in out
        if r["level"] == "country" and r["sex"] == "all" and r["member_id"] == "all"
    )
    if national != WORKERS_2021:
        raise ValueError(f"NSO census {table}: national total {national}, expected {WORKERS_2021}")
    logger.info("census %s: %s", table, seen)
    yield from out


def property_rows(
    rows: list[dict[str, str]], header: list[str]
) -> Iterator[dict[str, Any]]:
    """One row per area and category of women's ownership, checked first."""
    table = PROPERTY_TABLE
    expected = AREA_COLUMNS + ["rowtotal", *PROPERTY_COLUMNS]
    if header != expected:
        raise ValueError(f"NSO census {table} header changed: {header} (expected {expected})")
    seen: dict[str, int] = {}
    national: int | None = None
    out: list[dict[str, Any]] = []
    for row, area in _shape_areas(rows, table):
        total = _as_int(row["rowtotal"])
        values = {member: _as_int(row[c]) for c, member in PROPERTY_COLUMNS.items()}
        if total is None or None in values.values():
            raise ValueError(f"{table}: non-numeric value in {row}")
        if sum(values.values()) != total:
            raise ValueError(
                f"{table}: categories sum to {sum(values.values())}, "
                f"row total {total}, for {row['gapaname']!r}"
            )
        if area["level"] == "country":
            national = total
        seen[area["level"]] = seen.get(area["level"], 0) + 1
        for member, value in [("all", total), *values.items()]:
            out.append(
                {
                    "row_id": f"{table}|{_area_key(area)}|{member}",
                    "table_id": table,
                    **area,
                    "raw_name": row["gapaname"].strip(),
                    "member_id": member,
                    "households": value,
                }
            )
    _check_levels(table, seen)
    if national != PRIVATE_HOUSEHOLDS_2021:
        raise ValueError(
            f"NSO census {table}: national total {national}, expected {PRIVATE_HOUSEHOLDS_2021}"
        )
    logger.info("census %s: %s", table, seen)
    yield from out


def _session() -> httpx.Client:
    return httpx.Client(
        timeout=180,
        follow_redirects=True,
        verify=http.verify(),
        headers={"User-Agent": "DataNepalBot/1.0 (+https://datanepal.org)"},
    )


@dlt.resource(name="census_workers", write_disposition="replace", primary_key="row_id")
def census_workers() -> Iterator[dict[str, Any]]:
    """People who worked in the year before the census, by industry and status."""
    with _session() as session:
        for table in WORK_TABLES:
            rows, header = _fetch_longform(table, session)
            yield from work_rows(table, rows, header)
            time.sleep(CRAWL_DELAY_SECONDS)


@dlt.resource(
    name="census_female_property", write_disposition="replace", primary_key="row_id"
)
def census_female_property() -> Iterator[dict[str, Any]]:
    """Private households by a female member's ownership of the house or land."""
    with _session() as session:
        rows, header = _fetch_longform(PROPERTY_TABLE, session)
    yield from property_rows(rows, header)


@dlt.source(name="nso_work")
def nso_work_source():
    return [census_workers(), census_female_property()]

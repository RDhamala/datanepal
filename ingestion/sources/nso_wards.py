"""National Population and Housing Census 2021, ward tables.

Nepal's 753 local governments are divided into 6,743 wards, the smallest area
the census reports. NSO publishes them as one Excel workbook per table and
province:

    /files/ward/P{1-7}/WRD_{table}.xlsx

This is a separate source from `nso_census` because it is a separate set of
files with its own layout, and because each source has its own CI snapshot:
kept in one module, any edit here would make every pull request crawl the
whole census again (see ingestion/snapshot.py).

Layout, the same in every table: province in column A, district in B, local
unit in C, ward in D, each on a row of its own. A local unit opens with an
"All Wards" row holding its own total, followed by wards 1..N.

One local unit breaks that. In Kanchanpur the total sits under a "Dodhara
Chandani Municipality" heading with no wards, and the ten wards follow under
"Mahakali Municipality", the unit's earlier name, with no total. They add up
to that total in every table. So a total row, not a heading, is what opens a
unit here; each ward keeps the heading it was printed under, and the transform
layer resolves the old name through a committed seed.

What stops a partial load is arithmetic: within each unit the wards must run
1..N with no gap and sum to the unit's own total, column by column, in every
table, and the whole must reach 6,743 wards and the census's own national
totals.

Ward tables cover people living in households. The 239,098 people in barracks,
hostels, prisons and hospitals are reported by district and belong to no ward.
"""

from __future__ import annotations

import io
import logging
import time
from collections.abc import Iterator
from typing import Any
from urllib.parse import quote

import dlt
import httpx
import openpyxl

from ingestion import http
from ingestion.sources.nso_census import (
    CRAWL_DELAY_SECONDS,
    EXPECTED_DISTRICTS,
    EXPECTED_LOCAL_UNITS,
    PRIVATE_HOUSEHOLDS_2021,
    PROVINCES,
    SEX_MEMBERS,
    _cell_text,
    _split_type,
)

logger = logging.getLogger(__name__)

BASE = "https://censusresults.nsonepal.gov.np/files/ward/P{province}/{table}.xlsx"

# Externally known counts, asserted rather than trusted.
EXPECTED_WARDS = 6_743
# The national 29,164,578 less the 239,098 people living in institutions.
HOUSEHOLD_POPULATION_2021 = 28_925_480

POPULATION_TABLE = "WRD_Indv01-HouseholdAndPopulation"
POPULATION_HEADER = ["Number of households", "Total", "Male", "Female"]

AGE_TABLE = "WRD_Indv02-FiveYearsAgeGroupsAndSex"
AGE_HEADER = ["Five Years Age Groups", "Total", "Male", "Female"]
# NSO's bands to ours. Its four oldest fold into '80+', the top band every
# other census age table here publishes.
AGE_BANDS = {
    "All Ages": "all",
    **{f"{a:02d}-{a + 4:02d} Yrs.": f"{a}-{a + 4}" for a in range(0, 80, 5)},
    **{f"{a}-{a + 4} Yrs.": "80+" for a in range(80, 95, 5)},
    "95+ Yrs.": "80+",
}

LITERACY_TABLE = "WRD_Indv03-LiteracyByStatus"
LITERACY_HEADER = [
    "Sex",
    "Population aged 5 years & above",
    "Can read & write",
    "Can read only",
    "Can't read & write",
    "Not stated",
]
LITERACY_COLUMNS = [
    "population_5plus",
    "can_read_and_write",
    "can_read_only",
    "cannot_read_or_write",
    "literacy_not_stated",
]

# Each household table, its dimension, and NSO's printed column labels mapped
# to the members the local-government tables already use. Each is a partition
# of private households, checked on every row.
HOUSEHOLD_TABLES: dict[str, tuple[str, dict[str, str]]] = {
    "WRD_Hhld01-OwnershipOfHouse": (
        "house_ownership",
        {
            "Owned": "owned",
            "Rented": "rented",
            "Institutional*": "institutional",
            "Other": "other",
        },
    ),
    "WRD_Hhld03-OuterWallOfHouse": (
        "outer_wall_material",
        {
            "Mud bonded bricks/ stone": "mud_bonded_brick_stone",
            "Cement bonded bricks/ stone": "cement_bonded_brick_stone",
            "Wood / planks": "wood_planks",
            "Bamboo": "bamboo",
            "Unbaked bricks": "unbaked_brick",
            "Galvanized sheet": "galvanized_sheet",
            "Pre fabricated sheet": "prefabricated_sheet",
            "Other": "other",
        },
    ),
    "WRD_Hhld04-RoofOfHouse": (
        "roof_material",
        {
            "Galvanized sheet": "galvanized_sheet",
            "Reinforced cement concrete": "rcc",
            "Thatch / straw": "thatch_straw",
            "Tile": "tile",
            "Stone/ slate": "stone_slate",
            "Wood / planks": "wood_planks",
            "Mud": "mud",
            "Others": "other",
        },
    ),
    "WRD_Hhld06-SourceOfDrinkingWater": (
        "drinking_water_source",
        {
            "Tap/piped water (within premises)": "tap_piped_in_premises",
            "Tap/piped water (outside premises)": "tap_piped_outside_premises",
            "Tubewell / handpump": "tubewell_handpump",
            "Covered well/kuwa": "covered_well",
            "Uncovered well/kuwa": "uncovered_well",
            "Spout water": "spout_water",
            "River /stream": "river_stream",
            "Jar / bottle": "jar_bottle",
            "Others": "other",
        },
    ),
    "WRD_Hhld07-CookingFuel": (
        "cooking_fuel",
        {
            "Wood/ firewood": "firewood",
            "Liquefied Petroleum gas": "lp_gas",
            "Electricity": "electricity",
            "Cow dung": "cow_dung",
            "Bio gas": "biogas",
            "Kerosene": "kerosene",
            "Others": "other",
        },
    ),
    "WRD_Hhld08-LightingFuel": (
        "lighting_source",
        {
            "Electricity": "electricity",
            "Solar": "solar",
            "Kerosene": "kerosene",
            "Bio gas": "biogas",
            "Others": "other",
        },
    ),
    "WRD_Hhld09-ToiletFacility": (
        "toilet_type",
        {
            "Flush toilet (public sewerage)": "flush_public_sewerage",
            "Flush toilet (septic tank)": "flush_septic_tank",
            # Called "Ordinary toilet" in the local-government table.
            "Pit toilet": "ordinary",
            "Public toilet": "public",
            "Without toilet facility": "none",
        },
    ),
}


# ------------------------------------------------------------------ reading


def _fetch(province: int, table: str, session: httpx.Client) -> list[tuple]:
    """One workbook's rows. The hierarchy is in plain cells, so read_only is
    safe here, and some sheets carry 100,000 empty formatted rows."""
    url = BASE.format(province=province, table=quote(table))
    response = http.client_get(session, url, what=f"NSO ward {table} province {province}")
    book = openpyxl.load_workbook(io.BytesIO(response.content), data_only=True, read_only=True)
    if len(book.sheetnames) != 1:
        raise ValueError(f"{table} P{province}: expected one sheet, got {book.sheetnames}")
    return list(book.worksheets[0].iter_rows(values_only=True))


def _check_header(rows: list[tuple], expected: list[str], where: str) -> None:
    """Column labels are printed over rows 3 and 4, the lower one winning."""
    upper, lower = rows[2], rows[3]
    found = [
        _cell_text(lower[i]) or _cell_text(upper[i]) if i < len(upper) else ""
        for i in range(4, 4 + len(expected))
    ]
    if found != expected:
        raise ValueError(f"{where}: columns are {found}, expected {expected}")
    beyond = [_cell_text(c) for r in (upper, lower) for c in r[4 + len(expected):]]
    extra = [c for c in beyond if c and c not in ("Average household size", "Sex ratio",
                                                  "Literacy Rate")]
    if extra:
        raise ValueError(f"{where}: unexpected columns {extra}")


def _count(value: Any, where: str) -> int:
    """A printed count. Anything but a whole number is a changed layout."""
    if isinstance(value, bool) or not isinstance(value, int | float) or value != int(value):
        raise ValueError(f"{where}: {value!r} is not a count")
    return int(value)


def _units(rows: list[tuple], where: str) -> Iterator[dict[str, Any]]:
    """Group a sheet into local units: the total row's lines, then each ward's.

    `lines` are the cells from column E on -- one line for the flat tables,
    several where the table is broken down by sex or age beneath each ward.
    """
    district = local = None
    unit: dict[str, Any] | None = None
    lines: list[tuple] | None = None

    for row in rows[4:]:
        a, b, c, d = (_cell_text(v) for v in row[:4])
        if a in ("0", "All wards"):
            # Leftover spreadsheet scaffolding below the last ward.
            break
        if b:
            district, local, lines = b, None, None
        if c:
            local, lines = c, None
        if d in ("All Wards", "All wards", "All"):
            if unit:
                yield unit
            lines = []
            unit = {"district_name": district, "raw_name": local, "total": lines, "wards": []}
        elif d:
            if unit is None or not d.isdigit() or local is None:
                raise ValueError(f"{where}: unexpected ward cell {d!r} under {district}/{local}")
            lines = []
            unit["wards"].append(
                {"district_name": district, "raw_name": local, "ward_no": int(d), "lines": lines}
            )
        if any(_cell_text(v) for v in row[4:]):
            if lines is None:
                raise ValueError(f"{where}: figures with no ward under {district}/{local}")
            lines.append(tuple(row[4:]))
    if unit:
        yield unit


def _area(ward: dict[str, Any], province_name: str) -> dict[str, Any]:
    base, unit_type = _split_type(ward["raw_name"])
    return {
        "province_name": province_name,
        "district_name": ward["district_name"],
        "raw_name": ward["raw_name"],
        "base_name": base,
        "unit_type": unit_type,
        "ward_no": ward["ward_no"],
    }


def _ward_id(area: dict[str, Any]) -> str:
    return f"{area['district_name']}|{area['raw_name']}|{area['ward_no']}"


def _read_table(
    table: str, header: list[str], parse, session: httpx.Client
) -> Iterator[tuple[dict[str, Any], dict[Any, tuple[int, ...]]]]:
    """Every ward of one table as (area, {line key: counts}), fully checked.

    `parse(lines, where)` turns a ward's lines into counts by key. The same
    parse reads the unit's total, so the two compare key by key.
    """
    wards = units = 0
    districts: set[str] = set()
    for province_no, province_name in PROVINCES.items():
        where = f"{table} P{province_no}"
        rows = _fetch(province_no, table, session)
        _check_header(rows, header, where)
        for unit in _units(rows, where):
            name = f"{where} {unit['district_name']}/{unit['raw_name']}"
            numbers = [w["ward_no"] for w in unit["wards"]]
            if not numbers or numbers != list(range(1, len(numbers) + 1)):
                raise ValueError(f"{name}: wards are numbered {numbers}")
            total = parse(unit["total"], name)
            summed: dict[Any, list[int]] = {k: [0] * len(v) for k, v in total.items()}
            for ward in unit["wards"]:
                counts = parse(ward["lines"], f"{name} ward {ward['ward_no']}")
                if counts.keys() != total.keys():
                    raise ValueError(f"{name} ward {ward['ward_no']}: rows differ from the total's")
                for key, values in counts.items():
                    summed[key] = [s + v for s, v in zip(summed[key], values, strict=True)]
                yield _area(ward, province_name), counts
                wards += 1
            for key, values in total.items():
                if tuple(summed[key]) != values:
                    raise ValueError(
                        f"{name}: wards sum to {summed[key]} for {key}, printed total {values}"
                    )
            units += 1
            districts.add(unit["district_name"])
        time.sleep(CRAWL_DELAY_SECONDS)

    problems = [
        f"{found} {what} (expected {expected})"
        for what, found, expected in (
            ("wards", wards, EXPECTED_WARDS),
            ("local units", units, EXPECTED_LOCAL_UNITS),
            ("districts", len(districts), EXPECTED_DISTRICTS),
        )
        if found != expected
    ]
    if problems:
        raise ValueError(f"NSO {table} load is wrong: " + "; ".join(problems))
    logger.info("%s: %d wards in %d local units", table, wards, units)


def _session() -> httpx.Client:
    return httpx.Client(
        timeout=180,
        follow_redirects=True,
        verify=http.verify(),
        headers={"User-Agent": "DataNepalBot/1.0 (+https://datanepal.org)"},
    )


def _expect_total(table: str, what: str, found: int, expected: int) -> None:
    if found != expected:
        raise ValueError(f"NSO {table}: {found:,} {what}, expected {expected:,}")


# ------------------------------------------------------------------ parsing


def _single(lines: list[tuple], where: str) -> tuple:
    if len(lines) != 1:
        raise ValueError(f"{where}: {len(lines)} rows of figures, expected one")
    return lines[0]


def parse_population(lines: list[tuple], where: str) -> dict[str, tuple[int, ...]]:
    counts = tuple(_count(v, where) for v in _single(lines, where)[:4])
    if counts[1] != counts[2] + counts[3]:
        raise ValueError(f"{where}: male and female do not sum to the total: {counts}")
    return {"all": counts}


def parse_ages(lines: list[tuple], where: str) -> dict[str, tuple[int, ...]]:
    labels = [_cell_text(line[0]) for line in lines]
    if labels != list(AGE_BANDS):
        raise ValueError(f"{where}: age groups are {labels}")
    out: dict[str, tuple[int, ...]] = {}
    for label, line in zip(labels, lines, strict=True):
        counts = tuple(_count(v, where) for v in line[1:4])
        if counts[0] != counts[1] + counts[2]:
            raise ValueError(f"{where} {label}: male and female do not sum to the total")
        band = AGE_BANDS[label]
        out[band] = tuple(
            a + b for a, b in zip(out.get(band, (0, 0, 0)), counts, strict=True)
        )
    bands = [v for k, v in out.items() if k != "all"]
    if tuple(map(sum, zip(*bands, strict=True))) != out["all"]:
        raise ValueError(f"{where}: age groups do not sum to all ages")
    return out


def parse_literacy(lines: list[tuple], where: str) -> dict[str, tuple[int, ...]]:
    labels = [_cell_text(line[0]).lower() for line in lines]
    if labels != list(SEX_MEMBERS):
        raise ValueError(f"{where}: sexes are {labels}")
    out = {}
    for label, line in zip(labels, lines, strict=True):
        counts = tuple(_count(v, where) for v in line[1:6])
        if counts[0] != sum(counts[1:]):
            raise ValueError(f"{where} {label}: literacy statuses do not sum to the total")
        out[SEX_MEMBERS[label]] = counts
    if tuple(a + b for a, b in zip(out["male"], out["female"], strict=True)) != out["all"]:
        raise ValueError(f"{where}: male and female do not sum to the total")
    return out


def household_parser(members: list[str]):
    def parse(lines: list[tuple], where: str) -> dict[str, tuple[int, ...]]:
        counts = [_count(v, where) for v in _single(lines, where)[: len(members) + 1]]
        if counts[0] != sum(counts[1:]):
            raise ValueError(f"{where}: categories do not sum to the total: {counts}")
        return {m: (n,) for m, n in zip(["all", *members], counts, strict=True)}

    return parse


# ---------------------------------------------------------------- resources


@dlt.resource(name="ward_population", write_disposition="replace", primary_key="row_id")
def ward_population() -> Iterator[dict[str, Any]]:
    """Table 01: households and population by sex."""
    households = people = 0
    with _session() as session:
        for area, counts in _read_table(
            POPULATION_TABLE, POPULATION_HEADER, parse_population, session
        ):
            hh, total, male, female = counts["all"]
            households += hh
            people += total
            yield {
                "row_id": _ward_id(area),
                **area,
                "households": hh,
                "population_total": total,
                "population_male": male,
                "population_female": female,
            }
    _expect_total(POPULATION_TABLE, "people", people, HOUSEHOLD_POPULATION_2021)
    _expect_total(POPULATION_TABLE, "households", households, PRIVATE_HOUSEHOLDS_2021)


@dlt.resource(name="ward_age_sex", write_disposition="replace", primary_key="row_id")
def ward_age_sex() -> Iterator[dict[str, Any]]:
    """Table 02: population by five-year age group and sex, one row per band."""
    people = 0
    with _session() as session:
        for area, counts in _read_table(AGE_TABLE, AGE_HEADER, parse_ages, session):
            people += counts["all"][0]
            for band, (total, male, female) in counts.items():
                yield {
                    "row_id": f"{_ward_id(area)}|{band}",
                    **area,
                    "age_band": band,
                    "population_total": total,
                    "population_male": male,
                    "population_female": female,
                }
    _expect_total(AGE_TABLE, "people", people, HOUSEHOLD_POPULATION_2021)


@dlt.resource(name="ward_literacy", write_disposition="replace", primary_key="row_id")
def ward_literacy() -> Iterator[dict[str, Any]]:
    """Table 03: literacy of the population aged 5 and over, by sex."""
    with _session() as session:
        for area, counts in _read_table(LITERACY_TABLE, LITERACY_HEADER, parse_literacy, session):
            for sex, values in counts.items():
                yield {
                    "row_id": f"{_ward_id(area)}|{sex}",
                    **area,
                    "sex": sex,
                    **dict(zip(LITERACY_COLUMNS, values, strict=True)),
                }


@dlt.resource(
    name="ward_household_characteristics", write_disposition="replace", primary_key="row_id"
)
def ward_household_characteristics() -> Iterator[dict[str, Any]]:
    """Tables Hhld01, 03, 04 and 06-09: housing and household services."""
    with _session() as session:
        for table, (dimension_id, labels) in HOUSEHOLD_TABLES.items():
            households = 0
            parse = household_parser(list(labels.values()))
            for area, counts in _read_table(table, ["Total", *labels], parse, session):
                households += counts["all"][0]
                for member_id, (n,) in counts.items():
                    yield {
                        "row_id": f"{_ward_id(area)}|{dimension_id}|{member_id}",
                        **area,
                        "dimension_id": dimension_id,
                        "member_id": member_id,
                        "households": n,
                    }
            _expect_total(table, "households", households, PRIVATE_HOUSEHOLDS_2021)


@dlt.source(name="nso_wards")
def nso_wards_source():
    return [
        ward_population(),
        ward_age_sex(),
        ward_literacy(),
        ward_household_characteristics(),
    ]

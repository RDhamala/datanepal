"""Census 2021 marital status and birth registration (NSO).

Source: https://censusresults.nsonepal.gov.np/
Licence: see catalog/sources/nso-nphc-2021.yml.

Two longform tables, each covering Nepal, 7 provinces, 77 districts and 753
local units, by sex, with one institutional row per district:

    Indv10  people aged 10 and over, by five-year age group and marital status
    Indv71  children aged 0 to 5, by whether their birth is registered

and one ward table, one workbook per province:

    WRD_Indv06  children aged 5 and below by birth registration, by sex

Who each table counts
---------------------
Indv10 is everyone aged ten and over: 23,958,868, the census population less
the 5,205,710 under ten in the age table (Indv04). Indv71 is every child aged
0 to 5: its ages 0 to 4 are the age table's 2,439,283 to the person, and its
age 5 is the 568,365 the school attendance table (Indv20) holds at that age.
Both figures are asserted here and again, place by place, in dbt.

The ward table covers children living in households. NSO's 1,907 children in
barracks, hostels and hospitals count only in Indv71's district institutional
rows, so the wards sum to 3,005,741, the local units' own total.

The reader is a module of its own so that editing it leaves the committed
nso_census, nso_work and nso_wards snapshots valid. Areas are shaped by those
connectors, so the rows reach the spine through the same crosswalk.
"""

from __future__ import annotations

import logging
import time
from collections.abc import Iterator
from typing import Any

import dlt

from ingestion.sources.nso_census import (
    CRAWL_DELAY_SECONDS,
    SEX_MEMBERS,
    _area_key,
    _as_int,
    _cell_text,
    _check_levels,
    _fetch_longform,
    _shape_areas,
)
from ingestion.sources.nso_wards import _count, _read_table, _session, _ward_id

logger = logging.getLogger(__name__)

# ------------------------------------------------------------ marital status

MARITAL_TABLE = "Indv10_PopulationByMaritalStatus"

# Our member -> NSO's column.
MARITAL_COLUMNS = {
    "never_married": "a_nevrmarried",
    "married": "b_married",
    "widowed": "c_widow",
    "divorced": "d_divorced",
    "separated": "e_separated",
}

# NSO's age group code -> (its label, our band). Code 0 is the all-ages row.
MARITAL_AGES: dict[str, tuple[str, str]] = {
    "0": ("Total", "all"),
    **{
        str(i + 1): (f"{a} - {a + 4} Years", f"{a}-{a + 4}")
        for i, a in enumerate(range(10, 75, 5))
    },
    "14": ("75+ Years", "75+"),
}

# The census population aged 10 and over: 29,164,578 less the 5,205,710 aged
# 0 to 9 in the age table (Indv04), by sex.
AGED_10_PLUS_2021 = {"all": 23_958_868, "male": 11_519_621, "female": 12_439_247}

# ------------------------------------------------------- birth registration

BIRTH_TABLE = "Indv71_PopulationByBirthRegistration"
BIRTH_MEMBERS = {"0": ("Total", "all"), "1": ("Yes", "registered"), "2": ("No", "not_registered")}
BIRTH_AGE_COLUMNS = ["age0yr", "age1yr", "age2yr", "age3yr", "age4yr", "age5yr"]

# Children aged 0 to 5: the age table's 0-4 (2,439,283) plus the school
# attendance table's age 5 (568,365), each the whole population of that age.
AGED_0_TO_5_2021 = {"all": 3_007_648, "male": 1_589_674, "female": 1_417_974}

WARD_BIRTH_TABLE = "WRD_Indv06-BirthRegistration"
WARD_BIRTH_HEADER = ["Registered/ Not Registered", "Total", "Male", "Female"]
WARD_BIRTH_LINES = {"Total": "all", "Registered": "registered", "Not Registered": "not_registered"}
# AGED_0_TO_5_2021 less the 1,907 children in Indv71's institutional rows.
HOUSEHOLD_AGED_0_TO_5_2021 = 3_005_741

# One misprinted cell, the only one in the table's 6,743 wards. Dolpo Buddha
# ward 1 prints 6 girls not registered. Three sums each make it 3: the ward's
# 8 girls less 5 registered, its 5 unregistered children less 2 boys, and the
# unit's printed 12 unregistered girls less the other wards' 9. The fix applies
# only while the file still prints (5, 2, 6) there; if NSO corrects or moves
# it, the load fails and this entry must go. Rows it touches carry `erratum`.
WARD_BIRTH_ERRATA: dict[tuple[str, str], tuple[tuple[int, ...], tuple[int, ...]]] = {
    ("WRD_Indv06-BirthRegistration P6 Dolpa/Dolpo Buddha Gaunpalika ward 1", "Not Registered"):
        ((5, 2, 6), (5, 2, 3)),
}
ERRATUM_NOTE = "female not registered printed 6; 3 by the ward and unit totals"

AREA_HEADER = ["prov", "dist", "gapa", "sex"]


def _sex(row: dict[str, str], table: str) -> str:
    sex = SEX_MEMBERS.get(row["sexname"].strip().lower())
    if sex is None:
        raise ValueError(f"{table}: unknown sex {row['sexname']!r}")
    return sex


def _check_sexes(table: str, cells: dict[tuple[str, str], dict[str, int]]) -> None:
    """Every area has all three sexes, and male plus female is all."""
    for (key, sex), own in cells.items():
        if sex != "all":
            continue
        male, female = cells.get((key, "male")), cells.get((key, "female"))
        if male is None or female is None:
            raise ValueError(f"{table}: {key} lacks a sex")
        if any(male[m] + female[m] != n for m, n in own.items()):
            raise ValueError(f"{table}: male and female do not sum to all for {key}")


def marital_rows(
    rows: list[dict[str, str]], header: list[str]
) -> Iterator[dict[str, Any]]:
    """One row per area, sex and age group, checked before any is yielded."""
    table = MARITAL_TABLE
    expected = [
        *AREA_HEADER, "agegrp", "provname", "dname", "gapaname", "sexname", "agegrpname",
        "rowtotal", *MARITAL_COLUMNS.values(),
    ]
    if header != expected:
        raise ValueError(f"NSO census {table} header changed: {header} (expected {expected})")

    seen: dict[str, int] = {}
    # (area, sex) -> band -> [persons, *statuses]
    cells: dict[tuple[str, str], dict[str, list[int]]] = {}
    out: list[dict[str, Any]] = []
    for row, area in _shape_areas(rows, table):
        label, band = MARITAL_AGES.get(row["agegrp"], (None, None))
        if band is None or row["agegrpname"].strip() != label:
            raise ValueError(
                f"{table}: age group {row['agegrp']!r} is {row['agegrpname']!r}, "
                f"expected {label!r}"
            )
        sex = _sex(row, table)
        tally = [_as_int(row["rowtotal"]), *(_as_int(row[c]) for c in MARITAL_COLUMNS.values())]
        if None in tally:
            raise ValueError(f"{table}: non-numeric value in {row}")
        if sum(tally[1:]) != tally[0]:
            raise ValueError(
                f"{table}: statuses sum to {sum(tally[1:])}, total {tally[0]}, "
                f"for {row['gapaname']!r} {sex} {label}"
            )
        key = _area_key(area)
        own = cells.setdefault((key, sex), {})
        if band in own:
            raise ValueError(f"{table}: {label} appears twice for {key} {sex}")
        own[band] = tally
        if band == "all" and sex == "all":
            seen[area["level"]] = seen.get(area["level"], 0) + 1
        out.append(
            {
                "row_id": f"{table}|{key}|{sex}|{band}",
                **area,
                "raw_name": row["gapaname"].strip(),
                "sex": sex,
                "age_band": band,
                "persons": tally[0],
                **dict(zip(MARITAL_COLUMNS, tally[1:], strict=True)),
            }
        )

    _check_levels(table, seen, institutional=True)
    bands = {band for _, band in MARITAL_AGES.values()}
    for (key, sex), own in cells.items():
        if set(own) != bands:
            raise ValueError(f"{table}: {key} {sex} lacks {sorted(bands - set(own))}")
        summed = [sum(col) for col in zip(*(v for b, v in own.items() if b != "all"), strict=True)]
        if summed != own["all"]:
            raise ValueError(f"{table}: age groups do not sum to all ages for {key} {sex}")
    _check_sexes(
        table,
        {k: {str(i): n for i, n in enumerate(v["all"])} for k, v in cells.items()},
    )
    national = {
        r["sex"]: r["persons"] for r in out if r["level"] == "country" and r["age_band"] == "all"
    }
    if national != AGED_10_PLUS_2021:
        raise ValueError(f"NSO census {table}: national {national}, expected {AGED_10_PLUS_2021}")
    logger.info("census %s: %s", table, seen)
    yield from out


def birth_rows(
    rows: list[dict[str, str]], header: list[str]
) -> Iterator[dict[str, Any]]:
    """One row per area, sex and registration status, checked first."""
    table = BIRTH_TABLE
    expected = [
        *AREA_HEADER, "brthreg", "provname", "dname", "gapaname", "sexname", "brthregname",
        "rowtotal", *BIRTH_AGE_COLUMNS,
    ]
    if header != expected:
        raise ValueError(f"NSO census {table} header changed: {header} (expected {expected})")

    seen: dict[str, int] = {}
    cells: dict[tuple[str, str], dict[str, int]] = {}
    out: list[dict[str, Any]] = []
    for row, area in _shape_areas(rows, table):
        label, member = BIRTH_MEMBERS.get(row["brthreg"], (None, None))
        if member is None or row["brthregname"].strip() != label:
            raise ValueError(
                f"{table}: code {row['brthreg']!r} is {row['brthregname']!r}, expected {label!r}"
            )
        sex = _sex(row, table)
        persons = _as_int(row["rowtotal"])
        ages = [_as_int(row[c]) for c in BIRTH_AGE_COLUMNS]
        if persons is None or None in ages:
            raise ValueError(f"{table}: non-numeric value in {row}")
        if sum(ages) != persons:
            raise ValueError(f"{table}: ages sum to {sum(ages)}, total {persons}, in {row}")
        key = _area_key(area)
        own = cells.setdefault((key, sex), {})
        if member in own:
            raise ValueError(f"{table}: {member} appears twice for {key} {sex}")
        own[member] = persons
        if member == "all" and sex == "all":
            seen[area["level"]] = seen.get(area["level"], 0) + 1
        out.append(
            {
                "row_id": f"{table}|{key}|{sex}|{member}",
                **area,
                "raw_name": row["gapaname"].strip(),
                "sex": sex,
                "member_id": member,
                "persons": persons,
                # Kept apart so dbt can hold 0-4 to the age table in every place.
                "aged_0_to_4": sum(ages[:5]),
                "aged_5": ages[5],
            }
        )

    _check_levels(table, seen, institutional=True)
    members = {m for _, m in BIRTH_MEMBERS.values()}
    for (key, sex), own in cells.items():
        if set(own) != members:
            raise ValueError(f"{table}: {key} {sex} lacks {sorted(members - set(own))}")
        if own["registered"] + own["not_registered"] != own["all"]:
            raise ValueError(f"{table}: statuses do not sum to the total for {key} {sex}")
    _check_sexes(table, cells)
    national = {
        r["sex"]: r["persons"] for r in out if r["level"] == "country" and r["member_id"] == "all"
    }
    if national != AGED_0_TO_5_2021:
        raise ValueError(f"NSO census {table}: national {national}, expected {AGED_0_TO_5_2021}")
    logger.info("census %s: %s", table, seen)
    yield from out


def parse_ward_birth(lines: list[tuple], where: str) -> dict[str, tuple[int, ...]]:
    """A ward's three lines -- total, registered, not -- each by sex."""
    labels = [_cell_text(line[0]) for line in lines]
    if labels != list(WARD_BIRTH_LINES):
        raise ValueError(f"{where}: registration rows are {labels}")
    out: dict[str, tuple[int, ...]] = {}
    for label, line in zip(labels, lines, strict=True):
        counts = tuple(_count(v, where) for v in line[1:4])
        if (where, label) in WARD_BIRTH_ERRATA:
            printed, corrected = WARD_BIRTH_ERRATA[(where, label)]
            if counts != printed:
                raise ValueError(
                    f"{where} {label}: printed {counts}, the erratum expects {printed}; "
                    "NSO may have corrected it, so remove the entry"
                )
            counts = corrected
        if counts[0] != counts[1] + counts[2]:
            raise ValueError(f"{where} {label}: male and female do not sum to the total")
        out[WARD_BIRTH_LINES[label]] = counts
    if tuple(
        a + b for a, b in zip(out["registered"], out["not_registered"], strict=True)
    ) != out["all"]:
        raise ValueError(f"{where}: registered and not registered do not sum to the total")
    return out


# ---------------------------------------------------------------- resources


@dlt.resource(name="census_marital_status", write_disposition="replace", primary_key="row_id")
def census_marital_status() -> Iterator[dict[str, Any]]:
    """People aged 10 and over by marital status, sex and age group."""
    with _session() as session:
        rows, header = _fetch_longform(MARITAL_TABLE, session)
    yield from marital_rows(rows, header)


@dlt.resource(
    name="census_birth_registration", write_disposition="replace", primary_key="row_id"
)
def census_birth_registration() -> Iterator[dict[str, Any]]:
    """Children aged 0 to 5 by whether their birth is registered, and sex."""
    time.sleep(CRAWL_DELAY_SECONDS)
    with _session() as session:
        rows, header = _fetch_longform(BIRTH_TABLE, session)
    yield from birth_rows(rows, header)


@dlt.resource(
    name="ward_birth_registration", write_disposition="replace", primary_key="row_id"
)
def ward_birth_registration() -> Iterator[dict[str, Any]]:
    """Ward table 06: children aged 5 and below in households, by registration."""
    children = 0
    errata = {
        where.split(" ", 2)[2]: label for where, label in WARD_BIRTH_ERRATA
    }
    applied = set()
    with _session() as session:
        for area, counts in _read_table(
            WARD_BIRTH_TABLE, WARD_BIRTH_HEADER, parse_ward_birth, session
        ):
            children += counts["all"][0]
            here = f"{area['district_name']}/{area['raw_name']} ward {area['ward_no']}"
            fixed = WARD_BIRTH_LINES.get(errata.get(here, ""))
            if fixed:
                applied.add(here)
            for member, (total, male, female) in counts.items():
                yield {
                    "row_id": f"{_ward_id(area)}|{member}",
                    **area,
                    "member_id": member,
                    "children_total": total,
                    "children_male": male,
                    "children_female": female,
                    "erratum": ERRATUM_NOTE if member == fixed else None,
                }
    if applied != set(errata):
        raise ValueError(f"NSO {WARD_BIRTH_TABLE}: errata not applied: {set(errata) - applied}")
    if children != HOUSEHOLD_AGED_0_TO_5_2021:
        raise ValueError(
            f"NSO {WARD_BIRTH_TABLE}: {children:,} children, "
            f"expected {HOUSEHOLD_AGED_0_TO_5_2021:,}"
        )


@dlt.source(name="nso_civil_status")
def nso_civil_status_source():
    return [census_marital_status(), census_birth_registration(), ward_birth_registration()]


"""Census 2021 school and college attendance by single year of age (NSO).

Source: https://censusresults.nsonepal.gov.np/
Licence: see catalog/sources/nso-nphc-2021.yml.

One longform table, covering Nepal, 7 provinces, 77 districts and 753 local
units, by sex and each year of age from 5 to 25:

    Indv20  currently attending, attended before, never attended, not stated

Only ages 5 to 14 make an attendance rate
-----------------------------------------
NSO titles the table "population aged 5-25 years by status of school/college
attendance". From age 15 it is not that population. It leaves out everyone who
has already passed the SLC/SEE, the examination at the end of grade 10: the
companion table Indv19, which has the same totals in every cell, says so in its
title. At 15 it holds 561,800 of 607,128 people and at 18 only 361,043 of
708,386. Most of those left out went on to grade 11 or college, so attending
over total there is the rate among people who have not passed, and reads far
too low as a rate for the age.

At every age from 5 to 14 the table equals the single-year population table
(Indv03) to the person, for both sexes, in all 915 areas. Those are the
WHOLE_COHORT_AGES, the only ones a share may be published for, and
WHOLE_COHORT_2021 pins them to the population. Later ages are loaded because
NSO publishes them, and carry whole_cohort = false.

NSO also publishes attendance by ward (WRD_Indv04), as one figure for ages 5 to
25 with the same people left out. It cannot be cut at 14, so it is not loaded.

The reader is a module of its own so that editing it leaves the committed
nso_census snapshot valid. Areas are shaped by that connector, so the rows
reach the spine through the same crosswalk.
"""

from __future__ import annotations

import logging
from collections.abc import Iterator
from typing import Any

import dlt
import httpx

from ingestion import http
from ingestion.sources.nso_census import (
    _area_key,
    _as_int,
    _check_levels,
    _fetch_longform,
    _shape_areas,
)

logger = logging.getLogger(__name__)

TABLE = "Indv20_PopulationBySchoolAttendance"

AGES = range(5, 26)
WHOLE_COHORT_AGES = range(5, 15)

# Boys and girls aged 5 to 14 in the population tables, Indv03 and Indv04.
WHOLE_COHORT_2021 = {"male": 2_939_359, "female": 2_736_933}

# Our column -> the prefix of NSO's pair of columns, "_m" and "_f".
STATUS_COLUMNS = {
    "attending": "attnding",
    "attended_before": "evrattnding",
    "never_attended": "nvrattnding",
    "not_stated": "notstd",
}
SEXES = {"male": "m", "female": "f"}

HEADER = [
    "prov", "dist", "gapa", "agegrp", "provname", "dname", "gapaname", "agegrpname",
    "male", "female",
    *(f"{prefix}_{suffix}" for prefix in STATUS_COLUMNS.values() for suffix in SEXES.values()),
]

# A tally is [persons, *STATUS_COLUMNS], in that order.
Tally = list[int]


def _add(tallies: list[Tally]) -> Tally:
    return [sum(column) for column in zip(*tallies, strict=True)]


def attendance_rows(
    rows: list[dict[str, str]], header: list[str]
) -> Iterator[dict[str, Any]]:
    """One row per area, sex and year of age, checked before any is yielded."""
    if header != HEADER:
        raise ValueError(f"NSO census {TABLE} header changed: {header} (expected {HEADER})")

    seen: dict[str, int] = {}
    areas: dict[str, dict[str, Any]] = {}
    # Per area and sex: age -> tally, with NSO's own all-ages row under 0.
    cells: dict[tuple[str, str], dict[int, Tally]] = {}
    for row, area in _shape_areas(rows, TABLE):
        age = _as_int(row["agegrp"])
        label = "All Ages" if age == 0 else f"{age} Year"
        if (age != 0 and age not in AGES) or row["agegrpname"].strip() != label:
            raise ValueError(
                f"{TABLE}: age group {row['agegrp']!r} is {row['agegrpname']!r}, "
                f"expected {label!r} within 5 to 25"
            )
        key = _area_key(area)
        areas[key] = {**area, "raw_name": row["gapaname"].strip()}
        if age == 0:
            seen[area["level"]] = seen.get(area["level"], 0) + 1
        for sex, suffix in SEXES.items():
            tally = [
                _as_int(row[sex]),
                *(_as_int(row[f"{prefix}_{suffix}"]) for prefix in STATUS_COLUMNS.values()),
            ]
            if None in tally:
                raise ValueError(f"{TABLE}: non-numeric value in {row}")
            if sum(tally[1:]) != tally[0]:
                raise ValueError(
                    f"{TABLE}: statuses sum to {sum(tally[1:])}, total {tally[0]}, "
                    f"for {key} {sex} {label}"
                )
            own = cells.setdefault((key, sex), {})
            if age in own:
                raise ValueError(f"{TABLE}: {label} appears twice for {key} {sex}")
            own[age] = tally

    _check_levels(TABLE, seen, institutional=True)
    for (key, sex), own in cells.items():
        missing = {0, *AGES} - set(own)
        if missing:
            raise ValueError(f"{TABLE}: {key} {sex} lacks ages {sorted(missing)}")
        if _add([own[age] for age in AGES]) != own[0]:
            raise ValueError(f"{TABLE}: ages do not sum to the all-ages row for {key} {sex}")

    national = next(key for key, area in areas.items() if area["level"] == "country")
    # Every person is in one local unit or one district's institutions.
    leaves = [k for k, area in areas.items() if area["level"] in ("local", "institutional")]
    for sex, expected in WHOLE_COHORT_2021.items():
        for age in AGES:
            if _add([cells[(k, sex)][age] for k in leaves]) != cells[(national, sex)][age]:
                raise ValueError(
                    f"{TABLE}: local units and institutions do not sum to Nepal "
                    f"for {sex} aged {age}"
                )
        cohort = sum(cells[(national, sex)][age][0] for age in WHOLE_COHORT_AGES)
        if cohort != expected:
            raise ValueError(
                f"{TABLE}: {cohort} {sex} aged 5 to 14, expected the whole "
                f"population of that age, {expected}"
            )

    logger.info("census %s: %s", TABLE, seen)
    for (key, sex), own in cells.items():
        for age in AGES:
            persons, *statuses = own[age]
            yield {
                "row_id": f"{TABLE}|{key}|{sex}|{age}",
                **areas[key],
                "sex": sex,
                "age": age,
                "whole_cohort": age in WHOLE_COHORT_AGES,
                "persons": persons,
                **dict(zip(STATUS_COLUMNS, statuses, strict=True)),
            }


@dlt.resource(
    name="census_school_attendance", write_disposition="replace", primary_key="row_id"
)
def census_school_attendance() -> Iterator[dict[str, Any]]:
    """People aged 5 to 25 by whether they attend school or college."""
    with httpx.Client(
        timeout=180,
        follow_redirects=True,
        verify=http.verify(),
        headers={"User-Agent": "DataNepalBot/1.0 (+https://datanepal.org)"},
    ) as session:
        rows, header = _fetch_longform(TABLE, session)
    yield from attendance_rows(rows, header)


@dlt.source(name="nso_school_attendance")
def nso_school_attendance_source():
    return [census_school_attendance()]

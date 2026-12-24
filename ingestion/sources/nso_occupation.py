"""Census 2021 occupation of the people who worked (NSO).

Source: https://censusresults.nsonepal.gov.np/
Licence: see catalog/sources/nso-nphc-2021.yml.

One longform table, covering Nepal, 7 provinces, 77 districts and 753 local
units, by sex, with one institutional row per district:

    Indv55  people who worked, by occupation (the ten ISCO major groups)

It counts the same people as industry (Indv56) and employment status (Indv60):
everyone aged ten and over who did any economic work in the twelve months
before the census, 14,983,310, not the 10,270,447 usually employed. See
nso_work.py for how that total was traced. WORKERS_2021 is asserted here, and
dbt holds every place's total to its industry total.

The reader is a module of its own so that editing it leaves the committed
nso_work snapshot valid. Areas are shaped by the nso_census connector, so the
rows reach the spine through the same crosswalk.
"""

from __future__ import annotations

import logging
from collections.abc import Iterator
from typing import Any

import dlt

from ingestion.sources.nso_census import (
    SEX_MEMBERS,
    _area_key,
    _as_int,
    _check_levels,
    _fetch_longform,
    _shape_areas,
)
from ingestion.sources.nso_wards import _session
from ingestion.sources.nso_work import AGE_COLUMNS, WORKERS_2021

logger = logging.getLogger(__name__)

TABLE = "Indv55_PopulationByOccupation"

# NSO's code -> (its label, spelled as published, our member). Labels are
# asserted beside their codes, so a renumbering fails rather than moving
# every worker to the wrong occupation.
OCCUPATIONS: dict[str, tuple[str, str]] = {
    "-1": ("Total", "all"),
    "0": ("Armed forces", "armed_forces"),
    "1": ("Managers", "managers"),
    "2": ("Professionals", "professionals"),
    "3": ("Technicians and associate professional", "technicians"),
    "4": ("Office assistance", "clerical_support"),
    "5": ("Service & sale workers", "service_sales"),
    "6": ("Skilled agri.,forestry & fishery workers", "skilled_agriculture"),
    "7": ("Craft and related trades workers", "craft_trades"),
    "8": ("Plant & machine operators & assemblers", "machine_operators"),
    "9": ("Elementary occupations", "elementary"),
    "99": ("Occupation not stated", "not_stated"),
}

HEADER = [
    "prov", "dist", "gapa", "sex", "occ1", "provname", "dname", "gapaname", "sexname",
    "occname", "rowtotal", *AGE_COLUMNS,
]


def occupation_rows(
    rows: list[dict[str, str]], header: list[str]
) -> Iterator[dict[str, Any]]:
    """One row per area, sex and occupation, checked before any is yielded."""
    if header != HEADER:
        raise ValueError(f"NSO census {TABLE} header changed: {header} (expected {HEADER})")

    seen: dict[str, int] = {}
    cells: dict[tuple[str, str], dict[str, int]] = {}
    out: list[dict[str, Any]] = []
    for row, area in _shape_areas(rows, TABLE):
        label, member = OCCUPATIONS.get(row["occ1"], (None, None))
        if member is None or row["occname"].strip() != label:
            raise ValueError(
                f"{TABLE}: code {row['occ1']!r} is {row['occname']!r}, expected {label!r}"
            )
        sex = SEX_MEMBERS.get(row["sexname"].strip().lower())
        if sex is None:
            raise ValueError(f"{TABLE}: unknown sex {row['sexname']!r}")
        persons = _as_int(row["rowtotal"])
        ages = [_as_int(row[c]) for c in AGE_COLUMNS]
        if persons is None or None in ages:
            raise ValueError(f"{TABLE}: non-numeric value in {row}")
        if sum(ages) != persons:
            raise ValueError(f"{TABLE}: ages sum to {sum(ages)}, total {persons}, in {row}")
        key = _area_key(area)
        own = cells.setdefault((key, sex), {})
        if member in own:
            raise ValueError(f"{TABLE}: {member} appears twice for {key} {sex}")
        own[member] = persons
        if member == "all":
            seen[area["level"]] = seen.get(area["level"], 0) + 1
        out.append(
            {
                "row_id": f"{TABLE}|{key}|{sex}|{member}",
                **area,
                "raw_name": row["gapaname"].strip(),
                "sex": sex,
                "member_id": member,
                "persons": persons,
            }
        )

    _check_levels(TABLE, seen, per_area=3, institutional=True)
    members = {m for _, m in OCCUPATIONS.values()}
    for (key, sex), own in cells.items():
        if set(own) != members:
            raise ValueError(f"{TABLE}: {key} {sex} lacks {sorted(members - set(own))}")
        named = sum(n for m, n in own.items() if m != "all")
        if named != own["all"]:
            raise ValueError(f"{TABLE}: occupations sum to {named}, total {own['all']}, {key}")
        if sex == "all":
            male, female = cells.get((key, "male")), cells.get((key, "female"))
            if male is None or female is None or any(
                male[m] + female[m] != n for m, n in own.items()
            ):
                raise ValueError(f"{TABLE}: male and female do not sum to all for {key}")

    national = next(
        r["persons"] for r in out
        if r["level"] == "country" and r["sex"] == "all" and r["member_id"] == "all"
    )
    if national != WORKERS_2021:
        raise ValueError(f"NSO census {TABLE}: national total {national}, expected {WORKERS_2021}")
    logger.info("census %s: %s", TABLE, seen)
    yield from out


@dlt.resource(name="census_occupation", write_disposition="replace", primary_key="row_id")
def census_occupation() -> Iterator[dict[str, Any]]:
    """People who worked in the year before the census, by occupation and sex."""
    with _session() as session:
        rows, header = _fetch_longform(TABLE, session)
    yield from occupation_rows(rows, header)


@dlt.source(name="nso_occupation")
def nso_occupation_source():
    return [census_occupation()]

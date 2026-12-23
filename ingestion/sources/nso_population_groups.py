"""Census 2021 population by mother tongue and by caste/ethnicity (NSO).

Source: https://censusresults.nsonepal.gov.np/downloads/caste-ethnicity?type=data
Licence: see catalog/sources/nso-nphc-2021.yml.

Each topic is one workbook. Its "Prov_District_local level" sheet is long: an
area name on a row of its own, then one row per group reported there, headed by
the area's total. The column the name sits in gives its level:

    column A  -> Nepal or a province
    column B  -> Madhesh, in the mother tongue workbook only
    column C  -> district
    column D  -> local unit, or INSTITUTIONAL

NSO withholds small groups before publishing. A group with fewer than ten people
in an area is not listed there; its people are counted in that area's "Others".
That is not stated in the workbook. It was measured, and _check_floor asserts
it: no named group anywhere is below ten, and wherever a group's areas sum to
less than its parent the gap is at most nine people per area that omits it.
Two consequences for anyone using the rows:

  * "Others" is not one category. Its make-up differs from place to place, so
    it cannot be compared between places or summed up the hierarchy.
  * A missing group means "fewer than ten, possibly none", never zero.

The floor applies to a group's total. The male and female columns are loaded as
NSO publishes them, so either can be below ten, or zero.
"""

from __future__ import annotations

import io
import logging
import time
from collections import defaultdict
from collections.abc import Iterable, Iterator
from typing import Any, NamedTuple

import dlt
import openpyxl

from ingestion import http
from ingestion.sources.nso_census import (
    CRAWL_DELAY_SECONDS,
    EXPECTED_DISTRICTS,
    EXPECTED_LOCAL_UNITS,
    NATIONAL_POPULATION_2021,
    PROVINCES,
    _split_type,
)

logger = logging.getLogger(__name__)

URL = "https://censusresults.nsonepal.gov.np/files/caste/{file}.xlsx"
SHEET = "Prov_District_local level"
HEADER_ROW = 3
FIRST_ROW = 6

# NSO's own floor: groups smaller than this are counted in "Others".
SMALLEST_NAMED_GROUP = 10
RESIDUAL = "Others"


class Topic(NamedTuple):
    file: str
    heading: str
    total_label: str
    groups: int  # including Others, Not stated and Foreigner


TOPICS = {
    "mother_tongue": Topic("Mother_Tongues_NPHC_2021", "Mother Tongue", "All MTongues", 126),
    # "ethinicity" is NSO's spelling of the column heading.
    "caste_ethnicity": Topic("Cast_Ethinicity_NPHC_2021", "Caste/ethinicity", "All Caste", 145),
}

EXPECTED_AREAS = {
    "country": 1,
    "province": len(PROVINCES),
    "district": EXPECTED_DISTRICTS,
    "local": EXPECTED_LOCAL_UNITS,
    "institutional": EXPECTED_DISTRICTS,
}


def _text(value: Any) -> str:
    return "" if value is None else " ".join(str(value).split())


def _count(value: Any, where: str) -> int:
    if isinstance(value, bool) or not isinstance(value, int | float) or value != int(value):
        raise ValueError(f"{where}: {value!r} is not a whole number of people")
    if value < 0:
        raise ValueError(f"{where}: negative count {value}")
    return int(value)


def parse(topic: str, rows: Iterable[tuple[Any, ...]]) -> list[dict[str, Any]]:
    """One row per area, group and sex, the area's total as group 'all'."""
    spec = TOPICS[topic]
    sheet = [tuple(r) + (None,) * (8 - len(r)) for r in rows]
    header = [_text(c) for c in sheet[HEADER_ROW - 1]]
    sexes = [_text(c) for c in sheet[HEADER_ROW][5:8]]
    if header[0] != "Area" or header[4] != spec.heading or sexes != ["Total", "Male", "Female"]:
        raise ValueError(f"NSO {topic}: unexpected header {header}")

    out: list[dict[str, Any]] = []
    provinces = iter(PROVINCES.values())
    province: str | None = None
    district: str | None = None
    area: dict[str, Any] | None = None

    for number, row in enumerate(sheet[FIRST_ROW - 1 :], FIRST_ROW):
        names = [_text(c) for c in row[:4]]
        group = _text(row[4])
        where = f"NSO {topic} row {number}"

        if any(names):
            # The mother tongue sheet ends in blank rows holding a stray 0.
            if names == ["0", "", "", ""] and not group:
                area = None
                continue
            if group or sum(map(bool, names)) != 1:
                raise ValueError(f"{where}: unexpected area row {row}")
            name = "".join(names)
            unit_type: str | None
            if names[0] == "NEPAL":
                level, name, base, unit_type = "country", "Nepal", "Nepal", "country"
            elif names[0] or names[1]:
                # Headed "Koshi Province" but also "MADHESH", so the name comes
                # from the shared list and the heading is only checked.
                province, district = next(provinces, None), None
                heading = name.lower().removesuffix("province").replace(" ", "")
                if province is None or heading != province.lower().replace(" ", ""):
                    # NSO writes Sudurpashchim where the other tables have
                    # Sudur Paschim.
                    if (heading, province) != ("sudurpashchim", "Sudur Paschim"):
                        raise ValueError(f"{where}: {name!r} where {province!r} was expected")
                level, base, unit_type = "province", province, "province"
            elif names[2]:
                level, district, base, unit_type = "district", name, name, "district"
            elif name.upper() == "INSTITUTIONAL":
                level, base, unit_type = "institutional", None, None
            else:
                level = "local"
                base, unit_type = _split_type(name)
                if unit_type is None:
                    raise ValueError(f"{where}: no unit type in {name!r}")
            area = {
                "topic": topic,
                "level": level,
                "province_name": province,
                "district_name": district,
                "raw_name": name,
                "base_name": base,
                "unit_type": unit_type,
            }
            continue

        if not group or group.startswith("*"):  # blank line or the closing note
            continue
        if area is None:
            raise ValueError(f"{where}: {group!r} belongs to no area")
        both, male, female = (_count(cell, where) for cell in row[5:8])
        if male + female != both:
            raise ValueError(f"{where}: {male} male and {female} female are not {both}")
        for sex, persons in (("all", both), ("male", male), ("female", female)):
            key = (topic, area["level"], province, district, area["raw_name"], group, sex)
            out.append(
                {
                    "row_id": "|".join(str(p or "") for p in key),
                    **area,
                    "group_name": "all" if group == spec.total_label else group,
                    "sex": sex,
                    "persons": persons,
                }
            )

    _check(topic, out)
    return out


def _check(topic: str, rows: list[dict[str, Any]]) -> None:
    """Refuse a partial or reshaped load. Every figure here is known externally
    or is an identity NSO's own table must satisfy."""
    areas: dict[tuple, dict[str, int]] = defaultdict(dict)
    men: dict[tuple, dict[str, int]] = defaultdict(dict)
    for r in rows:
        if r["sex"] == "female":  # male plus female is the total, checked per row
            continue
        key = (r["level"], r["province_name"], r["district_name"], r["raw_name"])
        counted = men if r["sex"] == "male" else areas
        if r["group_name"] in counted[key]:
            raise ValueError(f"NSO {topic}: {r['group_name']!r} appears twice in {key}")
        counted[key][r["group_name"]] = r["persons"]

    counts = {
        level: sum(key[0] == level for key in areas) for level in EXPECTED_AREAS
    }
    if counts != EXPECTED_AREAS:
        raise ValueError(f"NSO {topic}: areas {counts}, expected {EXPECTED_AREAS}")

    for key, groups in [*areas.items(), *men.items()]:
        named = sum(n for g, n in groups.items() if g != "all")
        if groups.get("all") != named:
            raise ValueError(
                f"NSO {topic}: groups in {key} sum to {named:,}, total is {groups.get('all')}"
            )

    national = areas[("country", None, None, "Nepal")]
    if national["all"] != NATIONAL_POPULATION_2021:
        raise ValueError(f"NSO {topic}: national total {national['all']:,}")
    if len(national) - 1 != TOPICS[topic].groups:
        raise ValueError(
            f"NSO {topic}: {len(national) - 1} groups, expected {TOPICS[topic].groups}"
        )
    unknown = {g for groups in areas.values() for g in groups} - set(national)
    if unknown:
        raise ValueError(f"NSO {topic}: groups absent from the national list: {sorted(unknown)}")

    _check_floor(topic, areas)


def _check_floor(topic: str, areas: dict[tuple, dict[str, int]]) -> None:
    """Prove that every gap in the hierarchy is a withheld group under ten."""
    children: dict[tuple, list[dict[str, int]]] = defaultdict(list)
    for (level, province, district, _), groups in areas.items():
        small = [g for g, n in groups.items() if g != RESIDUAL and n < SMALLEST_NAMED_GROUP]
        if small:
            raise ValueError(f"NSO {topic}: {small} below {SMALLEST_NAMED_GROUP} in {district}")
        if level == "province":
            children[("country", None, None)].append(groups)
        elif level == "district":
            children[("province", province, None)].append(groups)
        elif level in ("local", "institutional"):
            children[("district", province, district)].append(groups)

    for (level, province, district, name), groups in areas.items():
        parts = children.get((level, province, district))
        if parts is None or level in ("local", "institutional"):
            continue
        for group in set(groups).union(*parts) - {RESIDUAL}:
            omitted = sum(group not in part for part in parts)
            gap = groups.get(group, 0) - sum(part.get(group, 0) for part in parts)
            if not 0 <= gap <= omitted * (SMALLEST_NAMED_GROUP - 1):
                raise ValueError(
                    f"NSO {topic}: {group!r} in {name} is {gap:,} more than its parts, "
                    f"{omitted} of which omit it"
                )


def read(topic: str) -> Iterator[dict[str, Any]]:
    """Download one topic's workbook and yield its checked rows."""
    response = http.get(
        URL.format(file=TOPICS[topic].file), what=f"NSO census {topic}", timeout=180
    )
    workbook = openpyxl.load_workbook(io.BytesIO(response.content), data_only=True)
    rows = parse(topic, workbook[SHEET].iter_rows(values_only=True))
    logger.info("census %s: %d rows", topic, len(rows))
    yield from rows


@dlt.resource(
    name="census_population_groups", write_disposition="replace", primary_key="row_id"
)
def census_population_groups() -> Iterator[dict[str, Any]]:
    """Both topics, one row per area, group and sex."""
    for position, topic in enumerate(TOPICS):
        if position:
            time.sleep(CRAWL_DELAY_SECONDS)
        yield from read(topic)


@dlt.source(name="nso_population_groups")
def nso_population_groups_source():
    return [census_population_groups()]

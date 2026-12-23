"""Census 2021 moves within Nepal, down to wards (NSO).

Source: https://censusresults.nsonepal.gov.np/
Licence: see catalog/sources/nso-nphc-2021.yml.

Five longform tables, each covering Nepal, 7 provinces, 77 districts, 753 local
units and each district's institutions, by sex and five-year age group:

    Indv22  everyone, by place of birth
    Indv25  everyone, by where they lived before the present place
    Indv27  people who moved within Nepal, by province they moved from
    Indv28  the same people, by years lived in the present place
    Indv29  the same people, by main reason for moving

and one workbook per province, Indv_MigrationLifeTime_Ward, which gives the
place of birth of the people of each of the 6,743 wards.

Two measures that must not be mixed
-----------------------------------
"Moved within Nepal" can mean born in another local unit (Indv22: 8,302,938
people) or last lived in another local unit (Indv25: 8,437,090). Someone who
left their birthplace and came back is in the second and not the first. NSO's
published internal migration rate of 29.2% is the first, over people born in
Nepal (28,420,333). Origin, reason and length of stay exist only for the
second, wards only for the first. Both national counts are pinned below.

Both count people who came from another local unit and still live here. Neither
counts moves made in a year, and neither counts anyone who has left the
country: that is the absent population, in nso_census.

What is left out
----------------
The age groups are used to check the tables and are not loaded: they would
multiply the rows by seventeen. Whether a former home was a rural or an urban
municipality (Indv25) is kept. Indv26 repeats Indv25 by ecological belt, and
Indv24 and Indv30 to Indv32 describe people from abroad.

The reader is a module of its own so that editing it leaves the committed
nso_census and nso_wards snapshots valid. Areas are shaped by nso_census, so
the rows reach the spine through the same crosswalk.
"""

from __future__ import annotations

import io
import logging
import time
from collections.abc import Iterator
from typing import Any, NamedTuple

import dlt
import httpx
import openpyxl

from ingestion import http
from ingestion.sources.nso_census import (
    CRAWL_DELAY_SECONDS,
    EXPECTED_LOCAL_UNITS,
    PROVINCES,
    SEX_MEMBERS,
    _area_key,
    _as_int,
    _cell_text,
    _check_levels,
    _fetch_longform,
    _shape_areas,
)

logger = logging.getLogger(__name__)

# Externally known, asserted rather than trusted.
POPULATION_2021 = 29_164_578
MOVED_WITHIN_NEPAL_2021 = 8_437_090
NATIVE_BORN_2021 = 28_420_333
BORN_ELSEWHERE_IN_NEPAL_2021 = 8_302_938
EXPECTED_WARDS = 6_743


class MigrationTable(NamedTuple):
    dimension_id: str
    # NSO's column -> member id. Together they partition the row total.
    columns: dict[str, str]
    national: int


PROVINCE_COLUMNS = {
    "a_Province1": "koshi",
    "b_Madhesh": "madhesh",
    "c_Bagmati": "bagmati",
    "d_Gandaki": "gandaki",
    "e_Lumbini": "lumbini",
    "f_Karnali": "karnali",
    "g_Sudurpaschim": "sudurpashchim",
    "h_Notstd": "not_stated",
}

BIRTH_TABLE = "Indv22_PopulationByPlaceOfBirth"
RESIDENCE_TABLE = "Indv25_PopulationByPlaceOfStay"

MIGRATION_TABLES: dict[str, MigrationTable] = {
    BIRTH_TABLE: MigrationTable(
        "birthplace",
        {
            "nb_samePalika": "same_local_unit",
            "nb_othrPalika": "same_district",
            "nb_othrDist_M": "other_district_mountain",
            "nb_othrDist_H": "other_district_hill",
            "nb_othrDist_T": "other_district_tarai",
            "nb_othrDist_NS": "other_district_not_stated",
            "fBorn": "abroad",
            "notstd": "not_stated",
        },
        POPULATION_2021,
    ),
    RESIDENCE_TABLE: MigrationTable(
        "previous_residence",
        {
            "samePalika": "same_local_unit",
            "othrPalika_R": "same_district_rural",
            "othrPalika_U": "same_district_urban",
            "othrPalika_NS": "same_district_not_stated",
            "othrDist_R": "other_district_rural",
            "othrDist_U": "other_district_urban",
            "othrDist_NS": "other_district_not_stated",
            "fCountry": "abroad",
        },
        POPULATION_2021,
    ),
    "Indv27_MigratedPopulationByProv": MigrationTable(
        "previous_province", PROVINCE_COLUMNS, MOVED_WITHIN_NEPAL_2021
    ),
    "Indv28_MigratedPopulationByLengthOfStay": MigrationTable(
        "length_of_stay",
        {
            "a_Below1": "under_1",
            "b_01to04": "1-4",
            "c_05to09": "5-9",
            "d_10to24": "10-24",
            "e_25to49": "25-49",
            "f_50plus": "50+",
            "g_notstd": "not_stated",
        },
        MOVED_WITHIN_NEPAL_2021,
    ),
    "Indv29_MigratedPopulationByReasonOfStay": MigrationTable(
        "reason_for_moving",
        {
            "a_work": "work",
            "b_trade": "trade",
            "c_study": "study",
            "d_marriage": "marriage",
            "e_dependnt": "dependent",
            "f_calamity": "calamity",
            "g_agri": "agriculture",
            "h_regurn": "return",  # spelled so by NSO
            "i_others": "other",
            "j_notstd": "not_stated",
        },
        MOVED_WITHIN_NEPAL_2021,
    ),
}

# Members of the two whole-population tables that make a move within Nepal.
MOVED_COLUMNS = {
    BIRTH_TABLE: [c for c in MIGRATION_TABLES[BIRTH_TABLE].columns if "othr" in c],
    RESIDENCE_TABLE: [c for c in MIGRATION_TABLES[RESIDENCE_TABLE].columns if "othr" in c],
}

ID_COLUMNS = [
    "prov", "dist", "gapa", "sex", "agegrp", "provname", "dname", "gapaname",
    "sexname", "agegrpname", "rowtotal",
]
AGE_LABELS = [
    "Total", *(f"{a:02d} - {a + 4:02d} Years" for a in range(0, 75, 5)), "75+ Years",
]


def _sum(tallies: list[list[int]]) -> list[int]:
    return [sum(column) for column in zip(*tallies, strict=True)]


def migration_rows(
    table: str, rows: list[dict[str, str]], header: list[str]
) -> Iterator[dict[str, Any]]:
    """One row per area, sex and member, checked before any is yielded."""
    spec = MIGRATION_TABLES[table]
    # Indv22 alone prints a subtotal, between the total and its first part.
    subtotal = ["allNativeBorn"] if table == BIRTH_TABLE else []
    expected = [*ID_COLUMNS, *subtotal, *spec.columns]
    if header != expected:
        raise ValueError(f"NSO census {table} header changed: {header} (expected {expected})")

    seen: dict[str, int] = {}
    areas: dict[str, dict[str, Any]] = {}
    # Per area and sex: age code -> [total, *columns].
    cells: dict[tuple[str, str], dict[int, list[int]]] = {}
    for row, area in _shape_areas(rows, table):
        age = _as_int(row["agegrp"])
        if age not in range(len(AGE_LABELS)) or row["agegrpname"].strip() != AGE_LABELS[age]:
            raise ValueError(f"{table}: age group {row['agegrp']!r} is {row['agegrpname']!r}")
        sex = SEX_MEMBERS.get(row["sexname"].strip().lower())
        if sex is None:
            raise ValueError(f"{table}: unknown sex {row['sexname']!r}")
        tally = [_as_int(row["rowtotal"]), *(_as_int(row[c]) for c in spec.columns)]
        if None in tally:
            raise ValueError(f"{table}: non-numeric value in {row}")
        key = _area_key(area)
        if sum(tally[1:]) != tally[0]:
            raise ValueError(
                f"{table}: columns sum to {sum(tally[1:])}, total {tally[0]}, for {key} {sex}"
            )
        if subtotal:
            native = _as_int(row["allNativeBorn"])
            if native != sum(int(row[c]) for c in spec.columns if c.startswith("nb_")):
                raise ValueError(f"{table}: native born do not sum for {key} {sex}")
            if area["level"] == "country" and sex == "all" and age == 0:
                if native != NATIVE_BORN_2021:
                    raise ValueError(
                        f"{table}: {native} born in Nepal, expected {NATIVE_BORN_2021}"
                    )
        own = cells.setdefault((key, sex), {})
        if age in own:
            raise ValueError(f"{table}: {AGE_LABELS[age]} appears twice for {key} {sex}")
        own[age] = tally
        if key not in areas:
            areas[key] = {**area, "raw_name": row["gapaname"].strip()}
            seen[area["level"]] = seen.get(area["level"], 0) + 1

    _check_levels(table, seen, institutional=True)
    for key in areas:
        by_sex = {}
        for sex in SEX_MEMBERS.values():
            own = cells.get((key, sex), {})
            if len(own) != len(AGE_LABELS):
                raise ValueError(f"{table}: {key} {sex} has {len(own)} age groups")
            if _sum([own[a] for a in own if a]) != own[0]:
                raise ValueError(f"{table}: ages do not sum to the total for {key} {sex}")
            by_sex[sex] = own[0]
        if _sum([by_sex["male"], by_sex["female"]]) != by_sex["all"]:
            raise ValueError(f"{table}: male and female do not sum to all for {key}")

    national = next(key for key, area in areas.items() if area["level"] == "country")
    # Every person is in one local unit or one district's institutions.
    leaves = [k for k, area in areas.items() if area["level"] in ("local", "institutional")]
    for sex in SEX_MEMBERS.values():
        if _sum([cells[(k, sex)][0] for k in leaves]) != cells[(national, sex)][0]:
            raise ValueError(
                f"{table}: local units and institutions do not sum to Nepal for {sex}"
            )
    total, *parts = cells[(national, "all")][0]
    if total != spec.national:
        raise ValueError(f"{table}: national total {total}, expected {spec.national}")
    if table in MOVED_COLUMNS:
        by_column = dict(zip(spec.columns, parts, strict=True))
        moved = sum(by_column[c] for c in MOVED_COLUMNS[table])
        known = (
            BORN_ELSEWHERE_IN_NEPAL_2021 if table == BIRTH_TABLE else MOVED_WITHIN_NEPAL_2021
        )
        if moved != known:
            raise ValueError(f"{table}: {moved} moved within Nepal, expected {known}")

    logger.info("census %s: %s", table, seen)
    for (key, sex), own in cells.items():
        for member, persons in zip(["all", *spec.columns.values()], own[0], strict=True):
            yield {
                "row_id": f"{table}|{key}|{sex}|{member}",
                "table_id": table,
                "dimension_id": spec.dimension_id,
                **areas[key],
                "sex": sex,
                "member_id": member,
                "persons": persons,
            }


# -------------------------------------------------------------------- wards

WARD_URL = (
    "https://censusresults.nsonepal.gov.np/files/ward/P{province}/"
    "Indv_MigrationLifeTime_Ward.xlsx"
)
WARD_TABLE = "Indv_MigrationLifeTime_Ward"
WARD_HEADER = [
    "Prov", "Dist", "Gapa", "Area", "Ward", "Total", "Male", "Female",
    "Non-migrant", "Internal migrant", "Foreign Born",
    # Shares of the counts beside them, not read.
    "Non-migrant", "Internal migrant", "Foreign Born",
]


def birthplace_by_unit(rows: list[dict[str, str]]) -> dict[tuple[int, int, int], dict]:
    """Indv22's local units by NSO code, folded to the ward table's columns."""
    out = {}
    for row, area in _shape_areas(rows, BIRTH_TABLE):
        if area["level"] != "local" or row["agegrp"] != "0":
            continue
        unit = out.setdefault(
            (int(row["prov"]), int(row["dist"]), int(row["gapa"])),
            {"area": {**area, "raw_name": row["gapaname"].strip()}, "sexes": {}},
        )
        unit["sexes"][SEX_MEMBERS[row["sexname"].strip().lower()]] = int(row["rowtotal"])
        if row["sex"] == "0":
            unit["counts"] = [
                int(row["nb_samePalika"]),
                sum(int(row[c]) for c in MOVED_COLUMNS[BIRTH_TABLE]),
                int(row["fBorn"]),
            ]
    return out


def ward_rows(
    province: int, sheet: list[tuple], units: dict[tuple[int, int, int], dict]
) -> Iterator[dict[str, Any]]:
    """One row per ward of a province. Each unit's wards must sum to Indv22.

    NSO prints no "not stated" column, so the three groups fall short of the
    population by the few people whose birthplace is unknown. That remainder
    is kept as its own column instead of being spread over the others.
    """
    where = f"{WARD_TABLE} P{province}"
    header = [
        _cell_text(low) or _cell_text(up) for up, low in zip(sheet[1], sheet[2], strict=True)
    ]
    if header != WARD_HEADER:
        raise ValueError(f"{where}: columns are {header}, expected {WARD_HEADER}")

    wards: dict[tuple[int, int, int], list[list[int]]] = {}
    for row in sheet[3:]:
        if not any(_cell_text(v) for v in row):
            continue
        code = tuple(_as_int(v) for v in row[:3])
        ward = _cell_text(row[4])
        if None in code:
            raise ValueError(f"{where}: no area code in {row}")
        if ward == "Total":
            if code[2]:
                wards.setdefault(code, [])
            continue
        if code not in units or code not in wards:
            raise ValueError(f"{where}: ward {ward!r} is under unknown local unit {code}")
        if ward != str(len(wards[code]) + 1):
            raise ValueError(f"{where}: ward {ward!r} of {code} is out of order")
        counts = [_as_int(v) for v in row[5:11]]
        if None in counts:
            raise ValueError(f"{where}: non-numeric value in {row}")
        total, male, female, *groups = counts
        if male + female != total or sum(groups) > total:
            raise ValueError(f"{where}: ward {ward} of {code} does not add up: {counts}")
        wards[code].append(counts)

    expected = {code for code in units if code[0] == province}
    if set(wards) != expected:
        raise ValueError(f"{where}: local units differ from Indv22: {set(wards) ^ expected}")
    for code, own in wards.items():
        unit = units[code]
        known = [*(unit["sexes"][s] for s in ("all", "male", "female")), *unit["counts"]]
        if not own or _sum(own) != known:
            raise ValueError(
                f"{where}: wards of {unit['area']['raw_name']} sum to {_sum(own)}, "
                f"Indv22 has {known}"
            )
    for code, own in wards.items():
        area = {k: v for k, v in units[code]["area"].items() if k != "level"}
        for number, (total, _, _, same, elsewhere, abroad) in enumerate(own, start=1):
            yield {
                "row_id": f"{area['district_name']}|{area['raw_name']}|{number}",
                **area,
                "ward_no": number,
                "population_total": total,
                "born_same_local_unit": same,
                "born_elsewhere_in_nepal": elsewhere,
                "born_abroad": abroad,
                "birthplace_not_stated": total - same - elsewhere - abroad,
            }


# ---------------------------------------------------------------- resources


def _session() -> httpx.Client:
    return httpx.Client(
        timeout=180,
        follow_redirects=True,
        verify=http.verify(),
        headers={"User-Agent": "DataNepalBot/1.0 (+https://datanepal.org)"},
    )


@dlt.resource(name="census_migration", write_disposition="replace", primary_key="row_id")
def census_migration() -> Iterator[dict[str, Any]]:
    """People by birthplace and former home, and movers by origin, stay and reason."""
    with _session() as session:
        for table in MIGRATION_TABLES:
            rows, header = _fetch_longform(table, session)
            yield from migration_rows(table, rows, header)
            time.sleep(CRAWL_DELAY_SECONDS)


@dlt.resource(name="ward_birthplace", write_disposition="replace", primary_key="row_id")
def ward_birthplace() -> Iterator[dict[str, Any]]:
    """People of each ward by whether they were born in its local unit."""
    found = 0
    with _session() as session:
        rows, _ = _fetch_longform(BIRTH_TABLE, session)
        units = birthplace_by_unit(rows)
        if len(units) != EXPECTED_LOCAL_UNITS:
            raise ValueError(f"{BIRTH_TABLE}: {len(units)} local units")
        for province in PROVINCES:
            time.sleep(CRAWL_DELAY_SECONDS)
            response = http.client_get(
                session,
                WARD_URL.format(province=province),
                what=f"NSO ward birthplace, province {province}",
            )
            book = openpyxl.load_workbook(
                io.BytesIO(response.content), data_only=True, read_only=True
            )
            if len(book.sheetnames) != 1:
                raise ValueError(f"{WARD_TABLE} P{province}: sheets are {book.sheetnames}")
            sheet = list(book.worksheets[0].iter_rows(values_only=True))
            for ward in ward_rows(province, sheet, units):
                found += 1
                yield ward
    if found != EXPECTED_WARDS:
        raise ValueError(f"{WARD_TABLE}: {found} wards, expected {EXPECTED_WARDS}")
    logger.info("%s: %d wards", WARD_TABLE, found)


@dlt.source(name="nso_migration")
def nso_migration_source():
    return [census_migration(), ward_birthplace()]

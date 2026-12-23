"""Nepal National Population and Housing Census 2021 — National Statistics Office.

Source: https://censusresults.nsonepal.gov.np/
Publisher: National Statistics Office (NSO), Government of Nepal
Licence: see catalog/sources/nso-nphc-2021.yml -- NSO states copyright rather
         than an open licence, and the terms recorded there are an explicit
         project decision, not an inference from the site.

Why this source rather than a republisher
----------------------------------------
This is the only route to authoritative local-level statistics for Nepal, and it
reconciles exactly:

    753 local units          28,925,480
     77 institutional rows      239,098
                             -----------
                             29,164,578   = the official 2021 census total

Two alternatives were checked and rejected on evidence. Open Data Nepal
publishes "Total population by sex (country, province, district and local
level)" whose national total is 26,494,504 -- the *2011* census -- under
`year=2016`, with a `parent_code` that is a bare 1..77 sequence rather than a
P-code. Wikidata carries a population statement for only 60 of 753 local units,
mostly 2011.

The INSTITUTIONAL rows
----------------------
Each district lists an INSTITUTIONAL row (sequence code 99) for people not
resident in a household -- barracks, hostels, prisons, hospitals. It is real
population, it is 239,098 people nationally, and it belongs to no local unit.
Dropping it silently would have made every district under-report by the
difference and quietly corrupted every per-capita figure derived from it: the
same shape as the 80Plus bug, and just as invisible to a consistency check.
So it is carried explicitly as its own dimension member and asserted.

Joining to the spine
--------------------
These tables carry no P-codes. Hierarchy is positional -- for Indv01 a sequence
code plus letter case, for Indv17 the column the name sits in. So the join runs
on (district, base name, unit type), where the type comes from the name's own
suffix and is cross-checked against the spine rather than trusted.

That reaches 751 of 753 with zero type disagreements. The remaining two are
handled by a committed crosswalk seed, not by fuzzy matching: NSO writes
"Melanchi" for Melamchi and prefixes "Manang Ngisyang". Guessing at the rest of
Nepali romanisation is exactly what this project refuses to do -- see the note
in transform/seeds/nso_name_fixes.csv.
"""

from __future__ import annotations

import csv
import io
import json
import logging
import re
import time
from collections.abc import Iterator
from typing import Any

import dlt
import httpx
import openpyxl

from ingestion import http

logger = logging.getLogger(__name__)

BASE = "https://censusresults.nsonepal.gov.np/files/province/P{province}/{table}.xlsx"

# The Nepali edition of the results site. Its translation bundle carries the
# Devanagari name of every local unit, keyed by the unit's romanised name --
# the same romanisation the XLSX tables above use.
NEPALI_PAGE = "https://censusresults.nsonepal.gov.np/np/local-level"

# nsonepal.gov.np publishes `Crawl-delay: 10`. The census subdomain serves no
# robots.txt at all, but honouring the parent domain's delay is the polite read
# of that, and 21 requests at 10 seconds is a trivial cost for a monthly job.
CRAWL_DELAY_SECONDS = 10

PROVINCES = {
    1: "Koshi",
    2: "Madhesh",
    3: "Bagmati",
    4: "Gandaki",
    5: "Lumbini",
    6: "Karnali",
    7: "Sudur Paschim",
}

# Externally known counts, asserted rather than trusted.
EXPECTED_LOCAL_UNITS = 753
EXPECTED_DISTRICTS = 77
NATIONAL_POPULATION_2021 = 29_164_578
# Private households (the base of every Hhld01-10 table), and all households
# including each institution counted as one (Indv01 and Indv02). The 6,096
# difference is the institutions themselves.
PRIVATE_HOUSEHOLDS_2021 = 6_660_841
TOTAL_HOUSEHOLDS_2021 = 6_666_937
# People reported by their household as abroad on census day (Hhld18-21).
ABSENT_ABROAD_2021 = 2_190_592

# The suffix names the unit type. Ordered longest-first: "Sub-Metropolitan City"
# ends with "Metropolitan City", and "Upa-Mahanagarpalika" contains
# "Mahanagarpalika" -- the same substring trap the Devanagari suffixes have, and
# the reason CLAUDE.md says to use the P-code type digit rather than a suffix.
# Here there is no type digit, so the suffix is all we have and the resulting
# type is cross-checked against the spine in the transform layer.
#
# "Metropolitian" is not a typo on our side. NSO spells it that way throughout.
# The dimension vocabulary uses 'all' for the total, so NSO's "Total" is mapped
# rather than passed through. A second spelling of the same member would split
# every aggregate silently.
SEX_MEMBERS = {"total": "all", "male": "male", "female": "female"}

TYPE_SUFFIXES: list[tuple[str, str]] = [
    ("Sub-Metropolitian City", "sub_metropolitan"),
    ("Sub-Metropolitan City", "sub_metropolitan"),
    ("Upa-Mahanagarpalika", "sub_metropolitan"),
    ("Upamahanagarpalika", "sub_metropolitan"),
    ("Metropolitian City", "metropolitan"),
    ("Metropolitan City", "metropolitan"),
    ("Mahanagarpalika", "metropolitan"),
    ("Rural Municipality", "rural_municipality"),
    ("Gaunpalika", "rural_municipality"),
    ("Nagarpalika", "municipality"),
    ("Municipality", "municipality"),
]



def _split_type(name: str) -> tuple[str, str | None]:
    """Split a local-unit name into its base name and unit type."""
    cleaned = " ".join(str(name).split())
    for suffix, kind in TYPE_SUFFIXES:
        if cleaned.lower().endswith(suffix.lower()):
            return cleaned[: -len(suffix)].strip(), kind
    return cleaned, None


def _fetch(province: int, table: str, session: httpx.Client) -> openpyxl.Workbook:
    url = BASE.format(province=province, table=table)
    # 7 provinces x 2 tables = 14 workbook downloads per run; each one is an
    # independent chance for the census portal to drop a connection.
    response = http.client_get(
        session, url, what=f"NSO census {table} province {province}"
    )
    # read_only would be faster but reports merged cells inconsistently, and the
    # area hierarchy in these files is expressed through merged cells.
    return openpyxl.load_workbook(io.BytesIO(response.content), data_only=True)


def _cell_text(value: Any) -> str:
    return "" if value is None else " ".join(str(value).split())


def _as_int(value: Any) -> int | None:
    if value is None or value == "":
        return None
    try:
        return int(float(value))
    except (TypeError, ValueError):
        return None


# --------------------------------------------------------------- population

@dlt.resource(name="census_population", write_disposition="replace", primary_key="row_id")
def census_population() -> Iterator[dict[str, Any]]:
    """Table Indv01: households and population by sex, every admin level.

    Layout is a sequence code in column A and a single name column in B:

        code 0  + UPPER CASE name  -> province heading
        code 0  + Title Case name  -> district heading
        code 1..N                  -> local unit within the current district
        code 99                    -> INSTITUTIONAL, not a place
    """
    counts = {"province": 0, "district": 0, "local": 0, "institutional": 0}
    national: int | None = None
    local_total = 0
    institutional_total = 0

    with httpx.Client(
        timeout=120,
        follow_redirects=True,
        verify=http.verify(),
        headers={"User-Agent": "DataNepalBot/1.0 (+https://datanepal.org)"},
    ) as session:
        for province_no, province_name in PROVINCES.items():
            workbook = _fetch(province_no, "Indv01-PopulationBySex", session)
            sheet = workbook[workbook.sheetnames[0]]
            district: str | None = None

            for row in sheet.iter_rows(min_row=6, values_only=True):
                name = _cell_text(row[1])
                if not name:
                    continue
                code = _as_int(row[0])
                households, total, male, female = (
                    _as_int(row[2]),
                    _as_int(row[3]),
                    _as_int(row[4]),
                    _as_int(row[5]),
                )

                if name == "Nepal":
                    # Present in every workbook; emit once. Publishing it is not
                    # decoration -- assert_population_hierarchy_sums compares
                    # each level against the national figure, and without a
                    # country row that test passes vacuously.
                    if national is None:
                        national = total
                        yield {
                            "row_id": "country|Nepal",
                            "level": "country",
                            "province_name": None,
                            "district_name": None,
                            "raw_name": "Nepal",
                            "base_name": "Nepal",
                            "unit_type": "country",
                            "households": households,
                            "population_total": total,
                            "population_male": male,
                            "population_female": female,
                        }
                    continue
                if code is None:
                    continue

                if code == 0:
                    if name.isupper():
                        counts["province"] += 1
                        district = None
                        yield {
                            "row_id": f"prov|{province_name}",
                            "level": "province",
                            "province_name": province_name,
                            "district_name": None,
                            "raw_name": province_name,
                            "base_name": province_name,
                            "unit_type": "province",
                            "households": households,
                            "population_total": total,
                            "population_male": male,
                            "population_female": female,
                        }
                    else:
                        district = name
                        counts["district"] += 1
                        yield {
                            "row_id": f"dist|{province_name}|{name}",
                            "level": "district",
                            "province_name": province_name,
                            "district_name": name,
                            "raw_name": name,
                            "base_name": name,
                            "unit_type": "district",
                            "households": households,
                            "population_total": total,
                            "population_male": male,
                            "population_female": female,
                        }
                    continue

                if name.upper() == "INSTITUTIONAL" or code == 99:
                    counts["institutional"] += 1
                    institutional_total += total or 0
                    # Attached to the district, because that is the only level
                    # NSO reports it at. Carried, never silently dropped.
                    yield {
                        "row_id": f"inst|{province_name}|{district}",
                        "level": "institutional",
                        "province_name": province_name,
                        "district_name": district,
                        "raw_name": "INSTITUTIONAL",
                        "base_name": None,
                        "unit_type": None,
                        "households": households,
                        "population_total": total,
                        "population_male": male,
                        "population_female": female,
                    }
                    continue

                base, unit_type = _split_type(name)
                counts["local"] += 1
                local_total += total or 0
                yield {
                    "row_id": f"local|{province_name}|{district}|{base}",
                    "level": "local",
                    "province_name": province_name,
                    "district_name": district,
                    "raw_name": name,
                    "base_name": base,
                    "unit_type": unit_type,
                    "households": households,
                    "population_total": total,
                    "population_male": male,
                    "population_female": female,
                }

            time.sleep(CRAWL_DELAY_SECONDS)

    logger.info(
        "census population: %d provinces, %d districts, %d local units, %d institutional rows",
        counts["province"], counts["district"], counts["local"], counts["institutional"],
    )

    problems: list[str] = []
    if counts["local"] != EXPECTED_LOCAL_UNITS:
        problems.append(f"{counts['local']} local units (expected {EXPECTED_LOCAL_UNITS})")
    if counts["district"] != EXPECTED_DISTRICTS:
        problems.append(f"{counts['district']} districts (expected {EXPECTED_DISTRICTS})")
    if counts["province"] != len(PROVINCES):
        problems.append(f"{counts['province']} provinces (expected {len(PROVINCES)})")
    if national != NATIONAL_POPULATION_2021:
        problems.append(f"national row {national} (expected {NATIONAL_POPULATION_2021})")
    # The reconciliation that catches a partial load, which no row count would.
    if local_total + institutional_total != NATIONAL_POPULATION_2021:
        problems.append(
            f"local {local_total:,} + institutional {institutional_total:,} "
            f"= {local_total + institutional_total:,}, expected {NATIONAL_POPULATION_2021:,}"
        )
    if problems:
        raise ValueError("NSO census population load is wrong: " + "; ".join(problems))


# ----------------------------------------------------------------- literacy

@dlt.resource(name="census_literacy", write_disposition="replace", primary_key="row_id")
def census_literacy() -> Iterator[dict[str, Any]]:
    """Table Indv17: literacy of the population aged 5 and over.

    Layout is positional rather than coded -- the column a name sits in gives its
    level, and the rows beneath it are sex then age:

        column A -> province      column D -> sex (Total/Male/Female)
        column B -> district      column E -> age ("Total", "05 Year", ...)
        column C -> local unit

    Only the age "Total" row is emitted. The single-year detail is 13,000 rows
    per province and answers nothing a place profile asks.

    The denominator is population aged 5 and over, not total population. Dividing
    literate people by total population would understate literacy everywhere by
    the size of the under-five cohort, so the base is carried as its own column
    and the rate is computed downstream from it.
    """
    seen_local = 0
    seen_district = 0

    with httpx.Client(
        timeout=180,
        follow_redirects=True,
        verify=http.verify(),
        headers={"User-Agent": "DataNepalBot/1.0 (+https://datanepal.org)"},
    ) as session:
        for province_no, province_name in PROVINCES.items():
            workbook = _fetch(province_no, "Indv17-PopulationByLiteracyStatus", session)
            sheet = workbook[workbook.sheetnames[0]]

            district: str | None = None
            local: str | None = None
            level = "province"
            sex: str | None = None

            for row in sheet.iter_rows(min_row=6, values_only=True):
                province_cell = _cell_text(row[0])
                district_cell = _cell_text(row[1])
                local_cell = _cell_text(row[2])
                sex_cell = _cell_text(row[3])
                age_cell = _cell_text(row[4])

                # A name in a column resets everything below it.
                if province_cell:
                    level, district, local = "province", None, None
                    continue
                if district_cell:
                    level, district, local = "district", district_cell, None
                    seen_district += 1
                    continue
                if local_cell:
                    # INSTITUTIONAL sits in the local-unit column here, unlike
                    # Indv01 where it has its own sequence code. Unhandled, it
                    # inflated Koshi from 137 local units to 151 and would have
                    # been counted as a place.
                    if local_cell.upper() == "INSTITUTIONAL":
                        level, local = "institutional", None
                    else:
                        level, local = "local", local_cell
                        seen_local += 1
                    continue
                if sex_cell:
                    sex = SEX_MEMBERS.get(sex_cell.lower())
                    continue

                if age_cell != "Total" or sex is None:
                    continue

                base, unit_type = (
                    _split_type(local) if level == "local" and local else (None, None)
                )
                name = {
                    "province": province_name,
                    "district": district,
                    "local": local,
                    "institutional": "INSTITUTIONAL",
                }[level]
                if name is None:
                    continue

                yield {
                    "row_id": f"{level}|{province_name}|{district}|{local}|{sex}",
                    "level": level,
                    "province_name": province_name,
                    "district_name": district,
                    "raw_name": name,
                    # Institutional rows carry no place name of their own, so
                    # base_name stays null in both tables and the crosswalk
                    # holds one row per district rather than two.
                    "base_name": (
                        base if level == "local"
                        else None if level == "institutional"
                        else name
                    ),
                    # Null for institutional in both tables, matching base_name.
                    # When these two disagreed, the crosswalk held 154 rows
                    # instead of 77 and every institutional observation was
                    # emitted twice -- 308 duplicate rows, caught by the
                    # uniqueness test rather than by anything visible.
                    "unit_type": (
                        unit_type if level == "local"
                        else None if level == "institutional"
                        else level
                    ),
                    "sex": sex,
                    # Population aged 5+, the denominator for every rate here.
                    "population_5plus": _as_int(row[5]),
                    "can_read_and_write": _as_int(row[6]),
                    "can_read_only": _as_int(row[7]),
                    "cannot_read_or_write": _as_int(row[8]),
                    "literacy_not_stated": _as_int(row[9]),
                }

            time.sleep(CRAWL_DELAY_SECONDS)

    # Three sex rows per area, so the local count is three times the units.
    logger.info(
        "census literacy: %d local rows, %d district rows", seen_local, seen_district
    )
    if seen_local != EXPECTED_LOCAL_UNITS:
        raise ValueError(
            f"NSO literacy load saw {seen_local} local units, expected {EXPECTED_LOCAL_UNITS}"
        )
    if seen_district != EXPECTED_DISTRICTS:
        raise ValueError(
            f"NSO literacy load saw {seen_district} districts, expected {EXPECTED_DISTRICTS}"
        )


# ------------------------------------------------------- longform tables
#
# NSO also publishes every census table as a "longform" CSV covering the whole
# country in one file, with numeric area codes and one column per category.
# They are the easier format to read -- no merged cells, no positional
# hierarchy -- and they are what the tables below use. The two XLSX resources
# above predate the discovery and are left alone: they reconcile, and
# rewriting a working connector buys nothing.
#
# The area codes (prov, dist, gapa) are NSO's own sequence, not P-codes, so
# rows still reach the spine by name through stg_nso__census_places. To make
# that work unchanged, each row is shaped exactly like an XLSX row: the same
# province names, the district's Title Case name, and the local unit's name
# split into base name and type by _split_type. Verified before writing this:
# all 753 (district, base name, type) keys match the XLSX tables except that
# two Nawalparasi districts are spelled differently, which a two-row seed
# reconciles in staging (transform/seeds/nso_longform_district_names.csv).

LONGFORM = "https://censusresults.nsonepal.gov.np/files/longform-dataset/{table}.csv"

AREA_COLUMNS = ["prov", "dist", "gapa", "provname", "dname", "gapaname"]

# Each household table, its dimension, and its category columns in NSO's order,
# mapped to member ids. The column list is asserted against the file's header:
# a category NSO adds, drops or renames must fail the load, because a missing
# category in a partition renormalises every share drawn from it without any
# visible sign. Labels for every member come from NSO's own results site and
# live in seed_dimension_members.csv.
HOUSEHOLD_TABLES: dict[str, tuple[str, dict[str, str]]] = {
    "Hhld06_SourceOfDrinkingWater": (
        "drinking_water_source",
        {
            "a_TapPiped1": "tap_piped_in_premises",
            "b_TapPiped2": "tap_piped_outside_premises",
            "c_Tubewell": "tubewell_handpump",
            "d_CoveredWell": "covered_well",
            "e_UncoverWell": "uncovered_well",
            "f_Spoutwater": "spout_water",
            "g_RiverStream": "river_stream",
            "h_JarBottle": "jar_bottle",
            "i_Others": "other",
        },
    ),
    "Hhld07_TypeOfCookingFuel": (
        "cooking_fuel",
        {
            "a_firewood": "firewood",
            "b_LPGas": "lp_gas",
            "c_Electricity": "electricity",
            "d_Cowdung": "cow_dung",
            "e_BioGas": "biogas",
            "f_Kerosene": "kerosene",
            "g_Others": "other",
        },
    ),
    "Hhld08_SourceOfLighting": (
        "lighting_source",
        {
            "a_Electricity": "electricity",
            "b_Solar": "solar",
            "c_Kerosene": "kerosene",
            "d_BioGas": "biogas",
            "e_Others": "other",
        },
    ),
    "Hhld09_TypeOfToiletUsed": (
        "toilet_type",
        {
            "a_FlushToilet1": "flush_public_sewerage",
            "b_FlushToilet2": "flush_septic_tank",
            "c_Ordinary": "ordinary",
            "d_Public": "public",
            "e_NoToilet": "none",
        },
    ),
}

ABSENT_TABLE = "Hhld18_AbsentPopnBySex"

INSTITUTIONAL_CODE = "99"

# Person tables published one row per area, sex and age group, with category
# columns that sum to rowtotal. Only the all-ages row (agegrp 0) is kept: the
# age bands are a distribution no page asks for yet. Columns are asserted in
# order against the header, as for the household tables, and member labels
# come from NSO's results site (seed_dimension_members.csv).
PERSON_TABLES: dict[str, tuple[str, dict[str, str]]] = {
    # Table 16: population by type of disability. Total population, so it
    # reconciles to 29,164,578. "Multiple disability" is its own category, so
    # the types are disjoint.
    "Indv16_PopulationByDisability": (
        "disability",
        {
            "a_physical": "physical",
            "b_lowvision": "low_vision",
            "c_blind": "blind",
            "d_deaf": "deaf",
            "e_hardhear": "hard_of_hearing",
            "f_deafblind": "deaf_blind",
            "g_speech": "speech",
            "h_mental": "psychosocial",
            "i_intellect": "intellectual",
            "j_hemophilia": "hemophilia",
            "k_autism": "autism",
            "l_multiple": "multiple",
            "m_nodisabl": "none",
            "n_notstd": "not_stated",
        },
    ),
    # Table 18: population aged 5+ by educational attainment (level
    # completed). Its total, 20,408,124, is not the population aged 5+ and not
    # the literate population (20,377,980); NSO's results site presents it as
    # the literate population. Shares are of the table's own total.
    "Indv18_PopulationByEduLevel": (
        "education_level",
        {
            "a_earlyedu": "early_childhood",
            "b_primary": "primary",
            "c_lowrsecndry": "lower_secondary",
            "d_upprsecndry": "upper_secondary",
            "e_slc": "slc_see",
            "f_inter": "intermediate",
            "g_graduat": "graduate",
            "h_pgraduat": "postgraduate",
            "i_other": "other",
            "j_nolevel": "no_level",
            "k_notstd": "not_stated",
        },
    ),
}
PERSON_COLUMNS = [
    "prov", "dist", "gapa", "sex", "agegrp",
    "provname", "dname", "gapaname", "sexname", "agegrpname", "rowtotal",
]

# Table 4: population by five-year age group and sex, published with age as
# rows and sex as columns (a_male, b_female). The platform's age_band
# vocabulary comes from COD-PS and tops out at 80+, so NSO's four oldest
# groups (80-84, 85-89, 90-94, 95+) fold into '80+' at ingest -- a documented
# conformance to the dimension the pyramid already draws, not a loss of the
# published total. The code->name map is asserted per row: folding by code
# alone would misassign every cohort silently if NSO ever renumbered the
# groups, which is the 80Plus failure wearing a new file format.
AGE_TABLE = "Indv04_PopulationByFiveYear"
AGE_HEADER = [
    "prov", "dist", "gapa", "agegrp",
    "provname", "dname", "gapaname", "agegrpname", "rowtotal", "a_male", "b_female",
]
AGE_GROUPS: dict[str, tuple[str, str]] = {
    "0": ("All Ages", "all"),
    "1": ("00-04 Yrs.", "0-4"),
    "2": ("05-09 Yrs.", "5-9"),
    "3": ("10-14 Yrs.", "10-14"),
    "4": ("15-19 Yrs.", "15-19"),
    "5": ("20-24 Yrs.", "20-24"),
    "6": ("25-29 Yrs.", "25-29"),
    "7": ("30-34 Yrs.", "30-34"),
    "8": ("35-39 Yrs.", "35-39"),
    "9": ("40-44 Yrs.", "40-44"),
    "10": ("45-49 Yrs.", "45-49"),
    "11": ("50-54 Yrs.", "50-54"),
    "12": ("55-59 Yrs.", "55-59"),
    "13": ("60-64 Yrs.", "60-64"),
    "14": ("65-69 Yrs.", "65-69"),
    "15": ("70-74 Yrs.", "70-74"),
    "16": ("75-79 Yrs.", "75-79"),
    "17": ("80-84 Yrs.", "80+"),
    "18": ("85-89 Yrs.", "80+"),
    "19": ("90-94 Yrs.", "80+"),
    "20": ("95+ Yrs.", "80+"),
}

# Table 53: population aged 10+ by usual economic activity, published wide by
# sex (tot_male, emp_male, ...). Employed and unemployed together are the
# "usually active": economically active for six months or more of the last
# twelve. The table has no both-sexes column, so 'all' is male + female.
ECONOMIC_TABLE = "Indv53_PopulationByEcoActivity"
ECONOMIC_ACTIVITY = {
    "emp": "employed",
    "unemp": "unemployed",
    "nua": "not_usually_active",
    "nea": "not_economically_active",
    "notstd": "not_stated",
}
ECONOMIC_SEXES = {"male": "male", "feml": "female"}
ECONOMIC_HEADER = [
    "prov", "dist", "gapa", "agegrp", "provname", "dname", "gapaname", "agegrpname",
    *[f"{c}_{s}" for c in ["tot", *ECONOMIC_ACTIVITY] for s in ECONOMIC_SEXES],
]


def _parse_longform(table: str, text: str) -> tuple[list[dict[str, str]], list[str]]:
    # The housing tables (Hhld01-05) open with a human-readable title block
    # above the CSV header; the other longform files start at the header. Find
    # the header by its first column rather than by a per-table line count.
    lines = text.splitlines()
    start = next((i for i, line in enumerate(lines) if line.startswith("prov,")), None)
    if start is None:
        raise ValueError(f"NSO census {table}: no 'prov,...' header row")
    reader = csv.DictReader(io.StringIO("\n".join(lines[start:])))
    rows = [dict(row) for row in reader]
    header = list(reader.fieldnames or [])
    # Hhld03 ends its header line with a comma, which reads as one unnamed
    # column. Drop it only after proving it carries nothing, so a real column
    # that loses its name fails here instead of vanishing.
    if header and header[-1] == "":
        if any((row.get("") or "").strip() for row in rows):
            raise ValueError(f"NSO census {table}: unnamed trailing column has data")
        header.pop()
        for row in rows:
            row.pop("", None)
    return rows, header


def _fetch_longform(
    table: str, session: httpx.Client
) -> tuple[list[dict[str, str]], list[str]]:
    response = http.client_get(
        session, LONGFORM.format(table=table), what=f"NSO census longform {table}"
    )
    # utf-8-sig: a byte-order mark would otherwise glue itself onto "prov".
    return _parse_longform(table, response.content.decode("utf-8-sig"))


def _shape_areas(rows: list[dict[str, str]], table: str) -> Iterator[tuple[dict, dict]]:
    """Yield (row, area) with each row's area shaped like an XLSX row.

    Level comes from the codes, never from the names: dist 0 is a province
    (or the country, when prov is also 0), gapa 0 is a district. A district's
    own row spells its name in capitals ("TAPLEJUNG"), so its Title Case name
    is taken from its local units' rows, which is the spelling the XLSX tables
    and the crosswalk use.
    """
    district_names: dict[tuple[str, str], str] = {}
    for row in rows:
        if row["gapa"] != "0" and row["dist"] != "0":
            district_names[(row["prov"], row["dist"])] = row["dname"].strip()

    for row in rows:
        prov, dist, gapa = row["prov"], row["dist"], row["gapa"]
        if prov == "0":
            area = {"level": "country", "province_name": None, "district_name": None,
                    "base_name": "Nepal", "unit_type": "country"}
        else:
            province = PROVINCES.get(int(prov))
            if province is None:
                raise ValueError(f"{table}: unknown province code {prov!r}")
            if dist == "0":
                area = {"level": "province", "province_name": province,
                        "district_name": None, "base_name": province,
                        "unit_type": "province"}
            else:
                district = district_names.get((prov, dist))
                if district is None:
                    raise ValueError(f"{table}: district {prov}-{dist} has no local units")
                if gapa == "0":
                    area = {"level": "district", "province_name": province,
                            "district_name": district, "base_name": district,
                            "unit_type": "district"}
                elif gapa == INSTITUTIONAL_CODE or row["gapaname"].strip() == "INSTITUTIONAL":
                    # Barracks, hostels, prisons, hospitals: one row per
                    # district in the person tables, belonging to no local
                    # unit. Code and name must agree, so a renumbering cannot
                    # turn a real municipality into an institution or back.
                    if not (gapa == INSTITUTIONAL_CODE
                            and row["gapaname"].strip() == "INSTITUTIONAL"):
                        raise ValueError(
                            f"{table}: institutional code and name disagree: "
                            f"{gapa!r} {row['gapaname']!r}"
                        )
                    area = {"level": "institutional", "province_name": province,
                            "district_name": district, "base_name": None,
                            "unit_type": "institutional"}
                else:
                    base, unit_type = _split_type(row["gapaname"])
                    if unit_type is None:
                        # The crosswalk requires a type; an untyped name would
                        # silently fail to resolve rather than fail here.
                        raise ValueError(
                            f"{table}: no unit type in {row['gapaname']!r}"
                        )
                    area = {"level": "local", "province_name": province,
                            "district_name": district, "base_name": base,
                            "unit_type": unit_type}
        yield row, area


# Housing-quality tables: the same disjoint-partition shape as Hhld06-09,
# behind a title block that _fetch_longform skips. Hhld01's "Institutional"
# is a category of *ownership* -- a dwelling owned by an institution -- and has
# nothing to do with the INSTITUTIONAL population rows of the person tables.
HOUSING_TABLES: dict[str, tuple[str, dict[str, str]]] = {
    "Hhld01_OwnershipOfHouse": (
        "house_ownership",
        {
            "a_Own": "owned",
            "b_Rented": "rented",
            "c_Institutnl": "institutional",
            "d_Other": "other",
        },
    ),
    "Hhld03_OuterwallOfHouse": (
        "outer_wall_material",
        {
            "a_MudBondBrick": "mud_bonded_brick_stone",
            "b_CmntBondBrick": "cement_bonded_brick_stone",
            "c_Wood": "wood_planks",
            "d_Bamboo": "bamboo",
            "e_UnbakeBrick": "unbaked_brick",
            "f_GalvSheet": "galvanized_sheet",
            "g_Prefab": "prefabricated_sheet",
            "h_Other": "other",
        },
    ),
    "Hhld04_RoofOfHouse": (
        "roof_material",
        {
            "a_GalvSheet": "galvanized_sheet",
            "b_Cement": "rcc",
            "c_Thatch": "thatch_straw",
            "d_Tile": "tile",
            "e_Stone": "stone_slate",
            "f_Wood": "wood_planks",
            "g_Mud": "mud",
            "h_Other": "other",
        },
    ),
}

# Households by household size (Indv02). Unlike every other Hhld table this one
# counts institutions as households -- 6,666,937 against the private 6,660,841
# -- reported as one INSTITUTIONAL row per district, like the person tables.
SIZE_TABLE = "Indv02_SizeOfPerson"
SIZE_COLUMNS: dict[str, str] = {
    "a_1person": "1",
    "b_2person": "2",
    "c_3person": "3",
    "d_4person": "4",
    "e_5person": "5",
    "f_6person": "6",
    "g_7person": "7",
    "h_8person": "8",
    "i_9person": "9_plus",
}

# Households by amenities and assets owned (Hhld10). Multi-response: a
# household owning a radio and a television is counted in both columns, so the
# facility columns do NOT sum to the row total and must never be read as a
# partition. The identity that does hold -- and is asserted per row -- is
# no-facility + at-least-one = total. "MobilePhone1" is the ordinary handset
# and "MobilePhone2" the smartphone, per the labels on NSO's results site.
FACILITY_TABLE = "Hhld10_HouseholdFacility"
FACILITY_SPLIT = {"x_NoFacility": "none", "atleastOne": "at_least_one"}
FACILITY_COLUMNS: dict[str, str] = {
    "a_Radio": "radio",
    "b_TV": "tv",
    "c_LandLinePhone": "landline_phone",
    "d_MobilePhone1": "mobile_phone_ordinary",
    "e_MobilePhone2": "mobile_phone_smart",
    "f_Computer": "computer",
    "g_Internet": "internet",
    "h_CarJeep": "car_jeep_van",
    "i_Motorcycle": "motorcycle_scooter",
    "j_Bicycle": "bicycle",
    "k_ElectricFan": "electric_fan",
    "l_Refrigerator": "refrigerator",
    "m_WashingMachine": "washing_machine",
    "n_AirConditionr": "air_conditioner",
}


def _area_key(area: dict[str, Any]) -> str:
    return "|".join(
        str(area[k]) for k in ("level", "province_name", "district_name", "base_name")
    )


def _check_levels(
    table: str, seen: dict[str, int], per_area: int = 1, institutional: bool = False
) -> None:
    expected = {
        "country": 1,
        "province": len(PROVINCES),
        "district": EXPECTED_DISTRICTS,
        "local": EXPECTED_LOCAL_UNITS,
        # The person tables carry one institutional row per district; the
        # household tables carry none. Either way the count is asserted, so a
        # table that gains or loses them is caught rather than absorbed.
        "institutional": EXPECTED_DISTRICTS if institutional else 0,
    }
    problems = [
        f"{seen.get(level, 0)} {level} rows (expected {n * per_area})"
        for level, n in expected.items()
        if seen.get(level, 0) != n * per_area
    ]
    if problems:
        raise ValueError(f"NSO census {table} load is wrong: " + "; ".join(problems))


def _partition_rows(
    table: str,
    dimension_id: str,
    categories: dict[str, str],
    rows: list[dict[str, str]],
    header: list[str],
    *,
    institutional: bool = False,
    expected_national: int = PRIVATE_HOUSEHOLDS_2021,
) -> Iterator[dict[str, Any]]:
    """One row per area and category, for a disjoint household table.

    The table's row total is carried as category 'all'. The categories are
    exhaustive and disjoint; that is asserted per row, so a file whose columns
    stop summing to its total fails the load rather than publishing a partition
    with a hole in it. The national total is asserted against the externally
    known figure, because every level being complete does not stop them all
    being short by the same cohort.
    """
    expected_header = AREA_COLUMNS + ["rowtotal", *categories]
    if header != expected_header:
        raise ValueError(
            f"NSO census {table} header changed: {header} "
            f"(expected {expected_header})"
        )
    seen: dict[str, int] = {}
    national: int | None = None
    for row, area in _shape_areas(rows, table):
        total = _as_int(row["rowtotal"])
        values = {member: _as_int(row[col]) for col, member in categories.items()}
        if total is None or any(v is None for v in values.values()):
            raise ValueError(f"{table}: non-numeric value in {row}")
        if sum(values.values()) != total:
            raise ValueError(
                f"{table}: categories sum to {sum(values.values())}, "
                f"row total {total}, for {row['gapaname']!r}"
            )
        if area["level"] == "country":
            national = total
        seen[area["level"]] = seen.get(area["level"], 0) + 1
        key = _area_key(area)
        for member, value in [("all", total), *values.items()]:
            yield {
                "row_id": f"{table}|{key}|{member}",
                "table_id": table,
                "dimension_id": dimension_id,
                **area,
                "raw_name": row["gapaname"].strip(),
                "member_id": member,
                "households": value,
            }
    _check_levels(table, seen, institutional=institutional)
    if national != expected_national:
        raise ValueError(
            f"NSO census {table}: national total {national}, "
            f"expected {expected_national}"
        )
    logger.info("census %s: %s", table, seen)


@dlt.resource(
    name="census_household_amenities", write_disposition="replace", primary_key="row_id"
)
def census_household_amenities() -> Iterator[dict[str, Any]]:
    """Households by drinking water, cooking fuel, lighting and toilet.

    These count private households only -- 6,660,841 nationally, against
    6,666,937 in Indv01, which also counts each institution as a household. The
    difference is real and is asserted downstream, not papered over.
    """
    with httpx.Client(
        timeout=120,
        follow_redirects=True,
        verify=http.verify(),
        headers={"User-Agent": "DataNepalBot/1.0 (+https://datanepal.org)"},
    ) as session:
        for table, (dimension_id, categories) in HOUSEHOLD_TABLES.items():
            rows, header = _fetch_longform(table, session)
            yield from _partition_rows(table, dimension_id, categories, rows, header)
            time.sleep(CRAWL_DELAY_SECONDS)


@dlt.resource(
    name="census_housing_quality", write_disposition="replace", primary_key="row_id"
)
def census_housing_quality() -> Iterator[dict[str, Any]]:
    """Households by housing ownership, outer-wall material and roof material.

    Tables Hhld01, Hhld03 and Hhld04: the same private-household partitions as
    the amenity tables, behind a title block the fetch skips. Hhld02
    (foundation) and Hhld05 (floor) are left alone deliberately -- wall and
    roof already carry the construction-quality signal a place profile can
    hold, and ingesting every partition NSO publishes is not the goal.
    """
    with httpx.Client(
        timeout=120,
        follow_redirects=True,
        verify=http.verify(),
        headers={"User-Agent": "DataNepalBot/1.0 (+https://datanepal.org)"},
    ) as session:
        for table, (dimension_id, categories) in HOUSING_TABLES.items():
            rows, header = _fetch_longform(table, session)
            yield from _partition_rows(table, dimension_id, categories, rows, header)
            time.sleep(CRAWL_DELAY_SECONDS)


@dlt.resource(
    name="census_household_size", write_disposition="replace", primary_key="row_id"
)
def census_household_size() -> Iterator[dict[str, Any]]:
    """Households by household size, 1 to 9-or-more members (Indv02).

    The one household table that counts institutions as households, the way
    Indv01 does: one INSTITUTIONAL row per district, a national total of
    6,666,937 rather than the private 6,660,841. The institutional rows are
    kept so the transform layer can prove each district is its local units
    plus its institutions, and are never attached to a local unit.
    """
    with httpx.Client(
        timeout=120,
        follow_redirects=True,
        verify=http.verify(),
        headers={"User-Agent": "DataNepalBot/1.0 (+https://datanepal.org)"},
    ) as session:
        rows, header = _fetch_longform(SIZE_TABLE, session)
    yield from _partition_rows(
        SIZE_TABLE,
        "household_size",
        SIZE_COLUMNS,
        rows,
        header,
        institutional=True,
        expected_national=TOTAL_HOUSEHOLDS_2021,
    )


@dlt.resource(
    name="census_household_facilities", write_disposition="replace", primary_key="row_id"
)
def census_household_facilities() -> Iterator[dict[str, Any]]:
    """Households owning each amenity or asset, radio to air conditioner.

    Table Hhld10. Multi-response, so the sum-to-total assertion the partition
    tables use would reject every row here; the identity that holds instead is
    no-facility + at-least-one = total, asserted per row, along with every
    facility count being at most the at-least-one count it is a subset of.
    """
    with httpx.Client(
        timeout=120,
        follow_redirects=True,
        verify=http.verify(),
        headers={"User-Agent": "DataNepalBot/1.0 (+https://datanepal.org)"},
    ) as session:
        rows, header = _fetch_longform(FACILITY_TABLE, session)

    expected_header = AREA_COLUMNS + ["rowtotal", *FACILITY_SPLIT, *FACILITY_COLUMNS]
    if header != expected_header:
        raise ValueError(
            f"NSO census {FACILITY_TABLE} header changed: {header} "
            f"(expected {expected_header})"
        )
    seen: dict[str, int] = {}
    national: int | None = None
    for row, area in _shape_areas(rows, FACILITY_TABLE):
        total = _as_int(row["rowtotal"])
        split = {member: _as_int(row[col]) for col, member in FACILITY_SPLIT.items()}
        values = {member: _as_int(row[col]) for col, member in FACILITY_COLUMNS.items()}
        if total is None or None in split.values() or None in values.values():
            raise ValueError(f"{FACILITY_TABLE}: non-numeric value in {row}")
        if split["none"] + split["at_least_one"] != total:
            raise ValueError(
                f"{FACILITY_TABLE}: none {split['none']} + at least one "
                f"{split['at_least_one']} != total {total}, for {row['gapaname']!r}"
            )
        over = [m for m, v in values.items() if v > split["at_least_one"]]
        if over:
            raise ValueError(
                f"{FACILITY_TABLE}: {over} exceed the at-least-one count "
                f"for {row['gapaname']!r}"
            )
        if area["level"] == "country":
            national = total
        seen[area["level"]] = seen.get(area["level"], 0) + 1
        key = _area_key(area)
        for member, value in [("all", total), *split.items(), *values.items()]:
            yield {
                "row_id": f"{FACILITY_TABLE}|{key}|{member}",
                "table_id": FACILITY_TABLE,
                "dimension_id": "household_facility",
                **area,
                "raw_name": row["gapaname"].strip(),
                "member_id": member,
                "households": value,
            }
    _check_levels(FACILITY_TABLE, seen)
    if national != PRIVATE_HOUSEHOLDS_2021:
        raise ValueError(
            f"NSO census {FACILITY_TABLE}: national total {national}, "
            f"expected {PRIVATE_HOUSEHOLDS_2021}"
        )
    logger.info("census %s: %s", FACILITY_TABLE, seen)


@dlt.resource(
    name="census_absent_population", write_disposition="replace", primary_key="row_id"
)
def census_absent_population() -> Iterator[dict[str, Any]]:
    """Population absent abroad, by sex, for every area.

    Table Hhld18: people who usually live in the household but were abroad on
    census day, as reported by the household. Only the all-ages total is kept;
    the age bands are a distribution nobody's place page asks for yet, and
    keeping them would be ingesting for its own sake.

    This is not "emigration". It counts people still reported as household
    members, and a household that left entirely reports nobody.
    """
    with httpx.Client(
        timeout=120,
        follow_redirects=True,
        verify=http.verify(),
        headers={"User-Agent": "DataNepalBot/1.0 (+https://datanepal.org)"},
    ) as session:
        rows, header = _fetch_longform(ABSENT_TABLE, session)

    required = AREA_COLUMNS + ["sex", "sexname", "rowtotal"]
    missing = [c for c in required if c not in header]
    if missing:
        raise ValueError(f"NSO census {ABSENT_TABLE} lost columns {missing}")

    seen: dict[str, int] = {}
    for row, area in _shape_areas(rows, ABSENT_TABLE):
        sex = SEX_MEMBERS.get(row["sexname"].strip().lower())
        if sex is None:
            raise ValueError(f"{ABSENT_TABLE}: unknown sex {row['sexname']!r}")
        value = _as_int(row["rowtotal"])
        if value is None:
            raise ValueError(f"{ABSENT_TABLE}: non-numeric total in {row}")
        seen[area["level"]] = seen.get(area["level"], 0) + 1
        yield {
            "row_id": f"{_area_key(area)}|{sex}",
            **area,
            "raw_name": row["gapaname"].strip(),
            "sex": sex,
            "absent_abroad": value,
        }
    _check_levels(ABSENT_TABLE, seen, per_area=3)
    logger.info("census %s: %s", ABSENT_TABLE, seen)


# Where the absent population went and why, by sex (Hhld19 and Hhld20). The
# same column shape as the person tables, with the absent population as the
# row total. Hhld21 also publishes the country split (crossed with reason
# instead of age) and agrees with Hhld19 to the person on every national
# figure; Hhld19 is used because only one copy is needed and its all-ages row
# matches how Hhld18 is already read. NSO groups countries into regions --
# India, then SAARC excluding it, ASEAN, the Middle East and so on -- and the
# Nepali edition titles the axis "(gone-to) country", i.e. destination.
ABSENT_DETAIL_TABLES: dict[str, tuple[str, dict[str, str]]] = {
    "Hhld19_AbsentPopnByCountry": (
        "absence_country",
        {
            "a_india": "india",
            "b_saarc": "other_saarc",
            "c_asean": "asean",
            "d_midleast": "middle_east",
            "e_othrasian": "other_asian",
            "f_eucntry": "eu",
            "g_othreuropn": "other_european",
            "h_northamericn": "north_american",
            "i_southamericn": "south_american_caribbean",
            "j_african": "african",
            "k_pacific": "pacific",
            "l_other": "other",
            "m_notstd": "not_stated",
        },
    ),
    "Hhld20_AbsentPopnByReasonOfAbsence": (
        "absence_reason",
        {
            "a_salary": "salary_wage_job",
            "b_trade": "trade_business",
            "c_study": "study_training",
            "d_jobseek": "seeking_job",
            "e_dependnt": "dependent",
            "f_others": "other",
            "g_notstd": "not_stated",
        },
    ),
}


@dlt.resource(
    name="census_absent_characteristics",
    write_disposition="replace",
    primary_key="row_id",
)
def census_absent_characteristics() -> Iterator[dict[str, Any]]:
    """Absent population abroad by destination region and by reason, by sex.

    Only the all-ages row is kept, as for Hhld18: the age split is a
    distribution no page asks for. Categories are exhaustive and disjoint --
    someone abroad is in exactly one region and went for one recorded reason --
    so each row's categories are asserted to sum to its total, and the national
    total to the 2,190,592 Hhld18 already reconciles against: the two files
    must describe the same people.
    """
    with httpx.Client(
        timeout=120,
        follow_redirects=True,
        verify=http.verify(),
        headers={"User-Agent": "DataNepalBot/1.0 (+https://datanepal.org)"},
    ) as session:
        for table, (dimension_id, categories) in ABSENT_DETAIL_TABLES.items():
            rows, header = _fetch_longform(table, session)
            expected = PERSON_COLUMNS + list(categories)
            if header != expected:
                raise ValueError(
                    f"NSO census {table} header changed: {header} (expected {expected})"
                )
            seen: dict[str, int] = {}
            national: int | None = None
            for row, area in _shape_areas(rows, table):
                if row["agegrp"] != "0":
                    continue
                if row["agegrpname"].strip().lower() not in {"total", "all ages"}:
                    raise ValueError(
                        f"{table}: age group 0 is {row['agegrpname']!r}, not a total"
                    )
                sex = SEX_MEMBERS.get(row["sexname"].strip().lower())
                if sex is None:
                    raise ValueError(f"{table}: unknown sex {row['sexname']!r}")
                total = _as_int(row["rowtotal"])
                values = {m: _as_int(row[c]) for c, m in categories.items()}
                if total is None or any(v is None for v in values.values()):
                    raise ValueError(f"{table}: non-numeric value in {row}")
                if sum(values.values()) != total:
                    raise ValueError(
                        f"{table}: categories sum to {sum(values.values())}, "
                        f"row total {total}, for {row['gapaname']!r} {sex}"
                    )
                if area["level"] == "country" and sex == "all":
                    national = total
                seen[area["level"]] = seen.get(area["level"], 0) + 1
                for member, value in [("all", total), *values.items()]:
                    yield {
                        "row_id": f"{table}|{_area_key(area)}|{sex}|{member}",
                        "table_id": table,
                        "dimension_id": dimension_id,
                        **area,
                        "raw_name": row["gapaname"].strip(),
                        "sex": sex,
                        "member_id": member,
                        "persons": value,
                    }
            _check_levels(table, seen, per_area=3)
            if national != ABSENT_ABROAD_2021:
                raise ValueError(
                    f"NSO census {table}: national absent abroad {national}, "
                    f"expected {ABSENT_ABROAD_2021}"
                )
            logger.info("census %s: %s", table, seen)
            time.sleep(CRAWL_DELAY_SECONDS)


def _person_rows(table: str, rows: list[dict[str, str]], header: list[str]):
    dimension_id, categories = PERSON_TABLES[table]
    expected = PERSON_COLUMNS + list(categories)
    if header != expected:
        raise ValueError(f"NSO census {table} header changed: {header} (expected {expected})")
    seen: dict[str, int] = {}
    for row, area in _shape_areas(rows, table):
        if row["agegrp"] != "0":
            continue
        if row["agegrpname"].strip().lower() not in {"total", "all ages"}:
            raise ValueError(f"{table}: age group 0 is {row['agegrpname']!r}, not a total")
        sex = SEX_MEMBERS.get(row["sexname"].strip().lower())
        if sex is None:
            raise ValueError(f"{table}: unknown sex {row['sexname']!r}")
        total = _as_int(row["rowtotal"])
        values = {member: _as_int(row[col]) for col, member in categories.items()}
        if total is None or any(v is None for v in values.values()):
            raise ValueError(f"{table}: non-numeric value in {row}")
        if sum(values.values()) != total:
            raise ValueError(
                f"{table}: categories sum to {sum(values.values())}, "
                f"row total {total}, for {row['gapaname']!r} {sex}"
            )
        seen[area["level"]] = seen.get(area["level"], 0) + 1
        for member, value in [("all", total), *values.items()]:
            yield {
                "row_id": f"{table}|{_area_key(area)}|{sex}|{member}",
                "table_id": table,
                "dimension_id": dimension_id,
                **area,
                "raw_name": row["gapaname"].strip(),
                "sex": sex,
                "member_id": member,
                "persons": value,
            }
    _check_levels(table, seen, per_area=3, institutional=True)
    logger.info("census %s: %s", table, seen)


def _economic_rows(rows: list[dict[str, str]], header: list[str]):
    table = ECONOMIC_TABLE
    if header != ECONOMIC_HEADER:
        raise ValueError(
            f"NSO census {table} header changed: {header} (expected {ECONOMIC_HEADER})"
        )
    seen: dict[str, int] = {}
    for row, area in _shape_areas(rows, table):
        if row["agegrp"] != "0":
            continue
        if row["agegrpname"].strip().lower() != "total":
            raise ValueError(f"{table}: age group 0 is {row['agegrpname']!r}, not a total")
        by_sex: dict[str, dict[str, int]] = {}
        for suffix, sex in ECONOMIC_SEXES.items():
            total = _as_int(row[f"tot_{suffix}"])
            values = {m: _as_int(row[f"{c}_{suffix}"]) for c, m in ECONOMIC_ACTIVITY.items()}
            if total is None or any(v is None for v in values.values()):
                raise ValueError(f"{table}: non-numeric value in {row}")
            if sum(values.values()) != total:
                raise ValueError(
                    f"{table}: activities sum to {sum(values.values())}, "
                    f"{sex} total {total}, for {row['gapaname']!r}"
                )
            by_sex[sex] = {"all": total, **values}
        by_sex["all"] = {m: by_sex["male"][m] + by_sex["female"][m] for m in by_sex["male"]}
        seen[area["level"]] = seen.get(area["level"], 0) + 1
        for sex, members in by_sex.items():
            for member, value in members.items():
                yield {
                    "row_id": f"{table}|{_area_key(area)}|{sex}|{member}",
                    "table_id": table,
                    "dimension_id": "economic_activity",
                    **area,
                    "raw_name": row["gapaname"].strip(),
                    "sex": sex,
                    "member_id": member,
                    "persons": value,
                }
    _check_levels(table, seen, institutional=True)
    logger.info("census %s: %s", table, seen)


@dlt.resource(
    name="census_age_sex", write_disposition="replace", primary_key="row_id"
)
def census_age_sex() -> Iterator[dict[str, Any]]:
    """Population by five-year age group and sex, for every area.

    Table Indv04. One output row per area, age band and sex, with NSO's four
    oldest groups folded into '80+' (see AGE_GROUPS). The 'All Ages' row is
    carried as band 'all' so staging can test against it; the transform layer
    publishes only the real bands, because every all-ages total this table
    could add is already published from Indv01.

    Three reconciliations are asserted per load, because this is the table the
    80Plus bug lived in: male + female equals the row total on every row, the
    bands sum to the all-ages row for every area, and local units plus
    institutional rows sum to the national 29,164,578.
    """
    with httpx.Client(
        timeout=120,
        follow_redirects=True,
        verify=http.verify(),
        headers={"User-Agent": "DataNepalBot/1.0 (+https://datanepal.org)"},
    ) as session:
        rows, header = _fetch_longform(AGE_TABLE, session)

    if header != AGE_HEADER:
        raise ValueError(
            f"NSO census {AGE_TABLE} header changed: {header} (expected {AGE_HEADER})"
        )

    seen: dict[str, int] = {}
    national: int | None = None
    local_total = 0
    institutional_total = 0
    # Per area: the all-ages row, and the bands accumulated (80+ folds here).
    totals: dict[str, dict[str, int]] = {}
    banded: dict[str, dict[tuple[str, str], int]] = {}
    areas: dict[str, dict[str, Any]] = {}

    for row, area in _shape_areas(rows, AGE_TABLE):
        expected = AGE_GROUPS.get(row["agegrp"])
        if expected is None or row["agegrpname"].strip() != expected[0]:
            raise ValueError(
                f"{AGE_TABLE}: age group {row['agegrp']!r} is "
                f"{row['agegrpname']!r}, expected {expected and expected[0]!r}"
            )
        band = expected[1]
        total, male, female = (
            _as_int(row["rowtotal"]), _as_int(row["a_male"]), _as_int(row["b_female"])
        )
        if total is None or male is None or female is None:
            raise ValueError(f"{AGE_TABLE}: non-numeric value in {row}")
        if male + female != total:
            raise ValueError(
                f"{AGE_TABLE}: male {male} + female {female} != total {total} "
                f"for {row['gapaname']!r} age group {row['agegrp']}"
            )

        key = _area_key(area)
        areas[key] = {**area, "raw_name": row["gapaname"].strip()}
        if band == "all":
            seen[area["level"]] = seen.get(area["level"], 0) + 1
            totals[key] = {"all": total, "male": male, "female": female}
            if area["level"] == "country":
                national = total
            elif area["level"] == "local":
                local_total += total
            elif area["level"] == "institutional":
                institutional_total += total
        else:
            acc = banded.setdefault(key, {})
            for sex, value in (("all", total), ("male", male), ("female", female)):
                acc[(band, sex)] = acc.get((band, sex), 0) + value

    _check_levels(AGE_TABLE, seen, institutional=True)
    problems: list[str] = []
    if national != NATIONAL_POPULATION_2021:
        problems.append(f"national row {national} (expected {NATIONAL_POPULATION_2021})")
    if local_total + institutional_total != NATIONAL_POPULATION_2021:
        problems.append(
            f"local {local_total:,} + institutional {institutional_total:,} "
            f"= {local_total + institutional_total:,}, "
            f"expected {NATIONAL_POPULATION_2021:,}"
        )
    if set(banded) != set(totals):
        problems.append(
            f"{len(totals)} areas have an all-ages row but "
            f"{len(banded)} have age bands"
        )
    for key, bands in banded.items():
        for sex in ("all", "male", "female"):
            band_sum = sum(v for (b, s), v in bands.items() if s == sex)
            if band_sum != totals.get(key, {}).get(sex):
                problems.append(
                    f"{key} {sex}: bands sum to {band_sum}, "
                    f"all-ages row is {totals.get(key, {}).get(sex)}"
                )
    if problems:
        raise ValueError(f"NSO census {AGE_TABLE} load is wrong: " + "; ".join(problems))

    logger.info("census %s: %s", AGE_TABLE, seen)
    for key, area in areas.items():
        members: list[tuple[str, str, int]] = [
            ("all", sex, value) for sex, value in totals[key].items()
        ] + [(band, sex, value) for (band, sex), value in banded[key].items()]
        for band, sex, value in members:
            yield {
                "row_id": f"{AGE_TABLE}|{key}|{band}|{sex}",
                "level": area["level"],
                "province_name": area["province_name"],
                "district_name": area["district_name"],
                "base_name": area["base_name"],
                "unit_type": area["unit_type"],
                "raw_name": area["raw_name"],
                "age_band": band,
                "sex": sex,
                "persons": value,
            }


@dlt.resource(
    name="census_person_characteristics", write_disposition="replace", primary_key="row_id"
)
def census_person_characteristics() -> Iterator[dict[str, Any]]:
    """Population by disability, educational attainment and economic activity.

    One row per area, table, sex and category, the row total carried as member
    'all'. Every row's categories are asserted to sum to its total and every
    level to be complete, including one institutional row per district: those
    people live in no local unit, and are kept so staging can prove that each
    district equals its local units plus its institutions.
    """
    with httpx.Client(
        timeout=120,
        follow_redirects=True,
        verify=http.verify(),
        headers={"User-Agent": "DataNepalBot/1.0 (+https://datanepal.org)"},
    ) as session:
        for table in PERSON_TABLES:
            rows, header = _fetch_longform(table, session)
            yield from _person_rows(table, rows, header)
            time.sleep(CRAWL_DELAY_SECONDS)
        rows, header = _fetch_longform(ECONOMIC_TABLE, session)
        yield from _economic_rows(rows, header)


# ---------------------------------------------------------------- religion

# Religion is not in the longform dataset. NSO publishes it as one workbook on
# the results site's downloads page, covering every level in a single sheet.
RELIGION_URL = "https://censusresults.nsonepal.gov.np/files/caste/Religion_NPHC_2021.xlsx"
RELIGION_TABLE = "Religion_NPHC_2021"
RELIGION_SHEET = "Prov_District_local level"
RELIGION_FIRST_COLUMN = 7

# NSO's column heading -> member id, with NSO's published national count. The
# counts are asserted: every area being present and summing to its own total
# would not notice two swapped columns.
RELIGIONS: dict[str, tuple[str, int]] = {
    "Hindu": ("hindu", 23_677_744),
    "Bouddha": ("bouddha", 2_393_549),
    "Islam": ("islam", 1_483_066),
    "Kirat": ("kirat", 924_204),
    "Christian": ("christian", 512_313),
    "Prakriti": ("prakriti", 102_048),
    "Bon": ("bon", 67_223),
    "Jain": ("jain", 2_398),
    "Bahai": ("bahai", 537),
    "Sikha": ("sikha", 1_496),
}

SMALL_GROUP = 10
SMALL_GROUPS_MEMBER = "small_groups"


def _combine_small_groups(values: dict[str, int]) -> set[str]:
    """The members to publish only as one combined figure, usually none.

    A row saying that three people in a named village hold a named religion is
    an aggregate in form only. Where any group counts 1 to 9 people, every group
    under 10 is combined, zeros included: listing the zeros would leave the
    small group as the only one unlisted. At least two groups are always
    combined, because one on its own is the total minus the rest.
    """
    if not any(0 < v < SMALL_GROUP for v in values.values()):
        return set()
    ranked = sorted(values, key=lambda m: values[m])
    count = max(2, sum(v < SMALL_GROUP for v in values.values()))
    return set(ranked[:count])


def _religion_areas(sheet: Any) -> Iterator[tuple[dict[str, Any], dict[str, list[int]]]]:
    """Each area in the sheet with its [total, *religions] row for each sex.

    An area is a name on its own row, whose column gives its level, followed by
    a Total, a Male and a Female row.
    """
    rows = [list(r) for r in sheet.iter_rows(values_only=True)]
    header = [_cell_text(c) for c in rows[3][RELIGION_FIRST_COLUMN:]]
    if _cell_text(rows[2][RELIGION_FIRST_COLUMN - 1]) != "Total Population" or header != list(
        RELIGIONS
    ):
        raise ValueError(f"NSO census {RELIGION_TABLE} header changed: {header}")

    # This sheet writes "SUDURPASCHIM"; the population tables write two words.
    provinces = {name.upper().replace(" ", ""): name for name in PROVINCES.values()}
    province = district = None
    area: dict[str, Any] | None = None
    sexes: dict[str, list[int]] = {}
    for row in rows[4:]:
        names = [(i, _cell_text(c)) for i, c in enumerate(row[:4]) if _cell_text(c)]
        if names:
            if area is not None:
                yield area, sexes
            (column, name), sexes = names[0], {}
            base, unit_type = name, None
            if column == 0:
                level, base = "country", "Nepal"
                unit_type = "country"
            elif column == 1:
                level, base = "province", provinces[name.upper().replace(" ", "")]
                province, district, unit_type = base, None, "province"
            elif column == 2:
                level, district, unit_type = "district", name, "district"
            elif name.upper() == "INSTITUTIONAL":
                level, base = "institutional", None
            else:
                level = "local"
                base, unit_type = _split_type(name)
                if unit_type is None:
                    raise ValueError(f"{RELIGION_TABLE}: no unit type in {name!r}")
            area = {
                "level": level,
                "province_name": province,
                "district_name": district,
                "base_name": base,
                "unit_type": unit_type,
                "raw_name": name,
            }
        sex = _cell_text(row[4]).lower()
        if sex:
            values = [_as_int(c) for c in row[RELIGION_FIRST_COLUMN - 1 :][: len(RELIGIONS) + 1]]
            if area is None or sex not in SEX_MEMBERS or sex in sexes or None in values:
                raise ValueError(f"{RELIGION_TABLE}: unexpected row {row}")
            sexes[SEX_MEMBERS[sex]] = values
    if area is not None:
        yield area, sexes


@dlt.resource(name="census_religion", write_disposition="replace", primary_key="row_id")
def census_religion() -> Iterator[dict[str, Any]]:
    """Population by religion, both sexes together, every admin level.

    All of NSO's figures are checked before any is combined: categories sum to
    each total, male plus female is the total, and every level sums to the one
    above. Only then are groups of under ten people combined, and only the
    combined figure leaves this function. The split by sex is checked and
    dropped, since it would divide the same small groups again.
    """
    with httpx.Client(
        timeout=120,
        follow_redirects=True,
        verify=http.verify(),
        headers={"User-Agent": "DataNepalBot/1.0 (+https://datanepal.org)"},
    ) as session:
        response = http.client_get(session, RELIGION_URL, what="NSO census religion")
        time.sleep(CRAWL_DELAY_SECONDS)
    workbook = openpyxl.load_workbook(io.BytesIO(response.content), data_only=True)

    members = [member for member, _ in RELIGIONS.values()]
    seen: dict[str, int] = {}
    problems: list[str] = []
    areas: list[tuple[dict[str, Any], list[int]]] = []
    # Reported by the parent, and summed from its children.
    reported: dict[tuple, list[int]] = {}
    summed: dict[tuple, list[int]] = {}
    for area, sexes in _religion_areas(workbook[RELIGION_SHEET]):
        level = area["level"]
        seen[level] = seen.get(level, 0) + 1
        key = _area_key(area)
        if set(sexes) != set(SEX_MEMBERS.values()):
            raise ValueError(f"{RELIGION_TABLE}: {key} has rows {sorted(sexes)}")
        for sex, (total, *values) in sexes.items():
            if sum(values) != total:
                problems.append(f"{key} {sex}: categories sum to {sum(values)}, total {total}")
        both = [m + f for m, f in zip(sexes["male"], sexes["female"], strict=True)]
        if both != sexes["all"]:
            problems.append(f"{key}: male and female do not sum to the total")

        path = (area["province_name"], area["district_name"])
        own, parent = {
            "country": ((), None),
            "province": (path[:1], ()),
            "district": (path, path[:1]),
        }.get(level, (None, path))
        if own is not None:
            reported[own] = sexes["all"]
        if parent is not None:
            so_far = summed.setdefault(parent, [0] * len(both))
            summed[parent] = [a + b for a, b in zip(so_far, sexes["all"], strict=True)]
        areas.append((area, sexes["all"]))

    _check_levels(RELIGION_TABLE, seen, institutional=True)
    for key, values in reported.items():
        if summed.get(key) != values:
            problems.append(f"{key or 'Nepal'} is not the sum of its parts")
    expected = [NATIONAL_POPULATION_2021, *(count for _, count in RELIGIONS.values())]
    if reported.get(()) != expected:
        problems.append(f"national row {reported.get(())}, expected {expected}")
    if problems:
        raise ValueError(f"NSO census {RELIGION_TABLE} load is wrong: " + "; ".join(problems[:20]))
    logger.info("census %s: %s", RELIGION_TABLE, seen)

    for area, (total, *counts) in areas:
        values = dict(zip(members, counts, strict=True))
        published: dict[str, int | None] = {"all": total}
        # Institutional rows are never published. Their total is all staging
        # needs to reconcile each district.
        if area["level"] != "institutional":
            hidden = _combine_small_groups(values)
            published |= {m: None if m in hidden else v for m, v in values.items()}
            if hidden:
                published[SMALL_GROUPS_MEMBER] = sum(values[m] for m in hidden)
        for member, persons in published.items():
            yield {
                "row_id": f"{RELIGION_TABLE}|{_area_key(area)}|{member}",
                **area,
                "member_id": member,
                "persons": persons,
                "is_combined": persons is None,
            }


# The romanised unit-type suffixes NSO appends to a local unit's name. Used
# only to recognise which translation keys are place names rather than UI
# strings -- never to classify a unit, which goes by the P-code type digit.
_UNIT_SUFFIX = re.compile(
    r"\s(?:gaunpalika|gaupalika|nagarpalika|municipality"
    r"|(?:sub[-\s]?)?metropolit(?:i)?an\s+city)\s*$",
    re.IGNORECASE,
)


@dlt.resource(name="local_unit_names", write_disposition="replace", primary_key="name_en")
def local_unit_names() -> Iterator[dict[str, Any]]:
    """Yield the Devanagari name of every local unit, from NSO's Nepali site.

    Why this source rather than Wikidata
    ------------------------------------
    Wikidata reaches 64% of local units and is community-maintained. NSO is the
    publisher of record for Nepal's statistics and has all 753, so it outranks
    Wikidata on authority -- and on something more practical: it keys each name
    by the unit's *romanised* name, in the same romanisation as the census
    tables this connector already loads. That turns a cross-source
    transliteration problem into a join on a string both sides already agree
    on, which is the whole reason the local-unit gap was still open.

    NSO even publishes the alias set itself: "Phaktanglung Gaunpalika" and
    "Phaktanlung Gaunpalika" both map to फक्ताङ्लुङ्ग, so a spelling the census
    tables use is matched even when it is not the spelling the site prefers.

    Why the embedded bundle rather than a file
    ------------------------------------------
    NSO publishes no Nepali-language data file. Checked: the per-province XLSX
    tables and the longform CSVs are romanised throughout, and the COD's
    multilingual name columns are empty. The names exist only in the site's
    own translation bundle, which is served inside the page as JSON -- read
    from the HTML rather than from /_next/data/<buildId>/, because the build
    ID changes on every NSO deploy and the page path does not.

    Known defects are not corrected here. They are excluded downstream in
    transform/seeds/nso_name_exclusions.csv with a reason each, because
    repairing a publisher's value is a guess wearing a tidy jumper.
    """
    with httpx.Client(
        timeout=120,
        follow_redirects=True,
        verify=http.verify(),
        headers={"User-Agent": "DataNepalBot/1.0 (+https://datanepal.org)"},
    ) as session:
        response = http.client_get(session, NEPALI_PAGE, what="NSO Nepali local-level page")

    match = re.search(
        r'id="__NEXT_DATA__"[^>]*>(.*?)</script>', response.text, re.DOTALL
    )
    if not match:
        raise ValueError(
            "No __NEXT_DATA__ payload on NSO's Nepali local-level page; "
            "the site has been rebuilt and this connector needs rechecking."
        )

    store = (
        json.loads(match.group(1))["props"]["pageProps"]["_nextI18Next"]
        ["initialI18nStore"]["np"]["common"]
    )

    emitted = 0
    for name_en, name_ne in store.items():
        if not isinstance(name_ne, str) or not _UNIT_SUFFIX.search(name_en):
            continue
        emitted += 1
        yield {
            "name_en": name_en.strip(),
            # Collapse runs of whitespace: NSO's values carry a double space
            # before the unit type for most rural municipalities.
            "name_ne": re.sub(r"\s+", " ", name_ne).strip(),
        }

    logger.info("census names: %d local-unit name aliases", emitted)
    # 753 units plus NSO's own spelling aliases. A short read means the bundle
    # changed shape, which would silently shrink name coverage rather than fail.
    if emitted < EXPECTED_LOCAL_UNITS:
        raise ValueError(
            f"NSO Nepali bundle yielded {emitted} local-unit names, "
            f"expected at least {EXPECTED_LOCAL_UNITS}"
        )


@dlt.source(name="nso_census")
def nso_census_source():
    return [
        census_population(),
        census_literacy(),
        census_household_amenities(),
        census_housing_quality(),
        census_household_size(),
        census_household_facilities(),
        census_absent_population(),
        census_absent_characteristics(),
        census_age_sex(),
        census_person_characteristics(),
        census_religion(),
        local_unit_names(),
    ]

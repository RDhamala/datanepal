"""Population projections for Nepal, 2021 to 2051 (NSO).

Source: https://censusresults.nsonepal.gov.np/downloads/thematic?type=report
Licence: see catalog/sources/nso-projections-2021-2051.yml.

"Population Projections for Nepal 2021-2051", Thematic Report VIII of the 2021
census, published in 2025. The report is a PDF; NSO offers no table file of it.
Its annexes hold what is read here:

    Annex 2, 5, 8   Nepal by sex, every year, high, medium and low scenarios
    Annex 6         Nepal by age and sex, every year, medium scenario
    Annex 11        7 provinces by age and sex, every fifth year, medium
    Annex 12        77 districts by age and sex, every fifth year, medium

The report projects local governments and wards too but does not print them, and
says that those figures need cautious interpretation.

The 2021 column is not the census
---------------------------------
NSO starts from the census count smoothed by age and corrected for young
children it missed: 29,356,136 people in the medium scenario against the
29,164,578 counted. The high and low annexes print a slightly different start,
29,368,020. It is loaded, so that the reading can be checked against it, and
staging drops it: a second 2021 population beside the census is a trap.

One misprint is put right
------------------------
Annex 6 prints its 2051 columns with men and women exchanged: 17,275,166 men,
where Annex 5 and the sum of the seven provinces both have 17,275,166 women.
The columns are exchanged back, for that year only, and read_report then holds
the result against both. If NSO corrects the page, that check fails.

Every sum in the report, by sex, by age and by area, comes within one person of
its printed total, so a misread digit cannot pass.
"""

from __future__ import annotations

import io
import logging
import re
from collections.abc import Iterator
from typing import Any

import dlt

from ingestion import http

logger = logging.getLogger(__name__)

REPORT = (
    "https://censusresults.nsonepal.gov.np/files/result-folder/"
    "Population%20Projections%20for%20Nepal.pdf"
)

YEARS = tuple(range(2021, 2052))
FIVE_YEARS = tuple(range(2021, 2052, 5))
AGES = (
    *(f"{low:02d}-{low + 4:02d}" for low in range(0, 85, 5)),
    "85+",
)

# Annex 6's year with the men's and women's columns exchanged.
SWAPPED_YEAR = 2051

# Annex number -> scenario, for the tables of Nepal by year.
SCENARIOS = {2: "high", 5: "medium", 8: "low"}

# Printed in the report's own text and summary annexes, not only in the tables
# read here: 29.4 million in 2021 and 33.5 million in 2051.
EXPECTED_NATIONAL = {
    ("high", 2021): 29_368_020,
    ("high", 2051): 34_485_224,
    ("medium", 2021): 29_356_136,
    ("medium", 2026): 30_034_040,
    ("medium", 2051): 33_536_989,
    ("low", 2021): 29_368_020,
    ("low", 2051): 30_436_189,
}

PROVINCES = (
    "Koshi", "Madhesh", "Bagmati", "Gandaki", "Lumbini", "Karnali", "Sudurpashchim",
)
# Districts are printed in province order.
DISTRICTS_PER_PROVINCE = (14, 8, 13, 11, 12, 10, 9)

ROUNDING = 1

NUMBER = r"\d{1,3}(?:,\d{3})*"
TRIPLE = re.compile(NUMBER)
ANNEX = re.compile(r"Annex\s*(\d+)\s*:")
YEAR_ROW = re.compile(rf"^(20\d\d)\*?\s+({NUMBER})\s+({NUMBER})\s+({NUMBER})$")
YEARS_HEADER = re.compile(r"^2\d{3}\*?(?: 2\d{3})+$")
AGE_ROW = re.compile(r"^(Total|\d\d-\d\d|85\+)\s+(\d.*)$")

Cell = tuple[int, int, int]


def _pages(data: bytes) -> list[str]:
    from pypdf import PdfReader

    return [p.extract_text() or "" for p in PdfReader(io.BytesIO(data)).pages]


def _by_annex(pages: list[str]) -> dict[int, list[str]]:
    """Each annex's lines. A page without a heading continues the one before."""
    first = next((i for i, page in enumerate(pages) if page.strip().endswith("ANNEX")), None)
    if first is None:
        raise ValueError("projections report: no page opens the annexes")
    found: dict[int, list[str]] = {}
    current = None
    for page in pages[first:]:
        heading = ANNEX.search(page)
        if heading:
            current = int(heading.group(1))
        if current is not None:
            found.setdefault(current, []).extend(line.strip() for line in page.splitlines())
    return found


def _number(text: str) -> int:
    return int(text.replace(",", ""))


def _check_sexes(where: str, cell: Cell) -> None:
    total, male, female = cell
    if abs(male + female - total) > ROUNDING:
        raise ValueError(f"{where}: {male} male and {female} female, total {total}")


def read_yearly(lines: list[str], scenario: str) -> dict[int, Cell]:
    """Nepal by sex for every year, one row a year."""
    out: dict[int, Cell] = {}
    for line in lines:
        match = YEAR_ROW.match(line)
        if not match:
            continue
        year = int(match.group(1))
        if year in out:
            raise ValueError(f"{scenario} scenario prints {year} twice")
        out[year] = tuple(_number(match.group(i)) for i in (2, 3, 4))  # type: ignore[assignment]
        _check_sexes(f"Nepal {scenario} {year}", out[year])
    if tuple(sorted(out)) != YEARS:
        raise ValueError(f"{scenario} scenario has years {sorted(out)}, expected 2021 to 2051")
    for (named, year), expected in EXPECTED_NATIONAL.items():
        if named == scenario and out[year][0] != expected:
            raise ValueError(f"Nepal {scenario} {year} is {out[year][0]}, expected {expected}")
    return out


def read_by_age(
    lines: list[str], *, names: bool
) -> list[tuple[str, dict[tuple[int, str], Cell]]]:
    """Blocks of a Total row and 18 age rows, three columns a year.

    With `names`, the line above each Total row is the place. Without, every
    block is Nepal and the header gives it other years.
    """
    blocks: list[tuple[str, dict[tuple[int, str], Cell]]] = []
    years: tuple[int, ...] = ()
    expected: list[str] = []
    before = ""
    for line in lines:
        if YEARS_HEADER.match(line):
            years = tuple(int(y.rstrip("*")) for y in line.split())
        row = AGE_ROW.match(line)
        if row:
            age = row.group(1)
            if age == "Total":
                if expected:
                    raise ValueError(f"{blocks[-1][0]}: ages {expected} missing")
                blocks.append((before if names else "Nepal", {}))
                expected = list(AGES)
            elif not expected or age != expected.pop(0):
                raise ValueError(f"age {age} is out of order after {blocks[-1:]!r:.80}")
            place, cells = blocks[-1]
            # Numbers are read by their thousands separators, not by spaces:
            # NSO's layout runs two together in places.
            values = [_number(n) for n in TRIPLE.findall(row.group(2))]
            if len(values) != 3 * len(years) or not years:
                raise ValueError(f"{place} {age}: {len(values)} figures for years {years}")
            for i, year in enumerate(years):
                cell: Cell = tuple(values[3 * i : 3 * i + 3])  # type: ignore[assignment]
                _check_sexes(f"{place} {age} {year}", cell)
                cells[(year, age)] = cell
        before = line or before
    if expected:
        raise ValueError(f"{blocks[-1][0]}: ages {expected} missing")
    for place, cells in blocks:
        for year in {y for y, _ in cells}:
            _check_sum(
                f"{place} {year}, all ages",
                cells[(year, "Total")],
                [cells[(year, age)] for age in AGES],
            )
    return blocks


def _check_sum(where: str, total: Cell, parts: list[Cell]) -> None:
    for i, sex in enumerate(("total", "male", "female")):
        summed = sum(p[i] for p in parts)
        if abs(summed - total[i]) > ROUNDING:
            raise ValueError(f"{where}: {sex} sums to {summed}, printed {total[i]}")


def read_report(pages: list[str]) -> list[dict[str, Any]]:
    annexes = _by_annex(pages)
    missing = {*SCENARIOS, 6, 11, 12} - set(annexes)
    if missing:
        raise ValueError(f"projections report: annexes {sorted(missing)} not found")

    yearly = {s: read_yearly(annexes[n], s) for n, s in SCENARIOS.items()}
    nepal: dict[tuple[int, str], Cell] = {}
    for _, cells in read_by_age(annexes[6], names=False):
        if nepal.keys() & cells.keys():
            raise ValueError("Annex 6 prints a year twice")
        for (year, age), (total, male, female) in cells.items():
            swapped = year == SWAPPED_YEAR
            nepal[(year, age)] = (total, female, male) if swapped else (total, male, female)
    if {y for y, _ in nepal} != set(YEARS):
        raise ValueError(f"Annex 6 has years {sorted({y for y, _ in nepal})}")
    for year in YEARS:
        _check_sum(f"Nepal {year}, Annex 6", yearly["medium"][year], [nepal[(year, "Total")]])

    provinces = read_by_age(annexes[11], names=True)
    if tuple(name for name, _ in provinces) != PROVINCES:
        raise ValueError(f"Annex 11 has {[n for n, _ in provinces]}, expected {PROVINCES}")
    districts = read_by_age(annexes[12], names=True)
    if len(districts) != 77 or len({name for name, _ in districts}) != 77:
        raise ValueError(f"Annex 12 has {len(districts)} districts, expected 77")

    rows: list[dict[str, Any]] = []

    def add(level: str, province: str, district: str, scenario: str,
            year: int, age: str, cell: Cell) -> None:
        rows.append(
            {
                "level": level,
                "province": province,
                "district": district,
                "scenario": scenario,
                "year": year,
                "age_group": age,
                "population_total": cell[0],
                "population_male": cell[1],
                "population_female": cell[2],
            }
        )

    for scenario in ("high", "low"):
        for year, cell in yearly[scenario].items():
            add("country", "", "", scenario, year, "Total", cell)
    for (year, age), cell in nepal.items():
        add("country", "", "", "medium", year, age, cell)

    keys = [(year, age) for year in FIVE_YEARS for age in ("Total", *AGES)]
    for name, cells in (*provinces, *districts):
        if set(cells) != set(keys):
            raise ValueError(f"{name}: years {sorted({y for y, _ in cells})}")
    for key in keys:
        _check_sum(f"Nepal {key}, by province", nepal[key], [c[key] for _, c in provinces])

    at = 0
    for (province, own), count in zip(provinces, DISTRICTS_PER_PROVINCE, strict=True):
        within = districts[at : at + count]
        at += count
        # Also what proves each district is under the right province.
        for key in keys:
            _check_sum(f"{province} {key}, by district", own[key], [c[key] for _, c in within])
            add("province", province, "", "medium", *key, own[key])
            for district, cells in within:
                add("district", province, district, "medium", *key, cells[key])
    return rows


@dlt.resource(name="population_projections", write_disposition="replace")
def population_projections() -> Iterator[dict[str, Any]]:
    """One row per place, scenario, year and age group, by sex."""
    data = http.get(REPORT, what="NSO population projections report", timeout=300).content
    rows = read_report(_pages(data))
    logger.info("NSO population projections: %d rows", len(rows))
    yield from rows


@dlt.source(name="nso_projections")
def nso_projections_source():
    return [population_projections()]

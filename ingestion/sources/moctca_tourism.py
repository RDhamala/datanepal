"""Nepal's tourism statistics, from the Ministry of Culture, Tourism & Civil Aviation.

MoCTCA publishes "Nepal Tourism Statistics" each year as one workbook of about
fifty sheets. It brings together figures from the Department of Immigration
(arrivals), the Department of National Parks and Wildlife Conservation (park
visitors), the Department of Tourism and the Nepal Mountaineering Association
(expeditions) and Nepal Rastra Bank (earnings). Seven tables are read here:

  - arrivals by year since 1964, by air and by land, and the average stay;
  - arrivals by month since 1995;
  - arrivals by nationality, the 18 countries the sheet names and the rest;
  - arrivals by purpose of visit;
  - foreign visitors to each national park, reserve and conservation area;
  - mountaineering teams and climbers, by the body that issued the permit;
  - foreign exchange earnings from tourism, by fiscal year.

All of it is national. The workbook is typed by hand, so every row is found
by its printed label and checked before anything loads:

  - the edition's newest year must be the year expected, and every year from
    the first must be there once;
  - air and land must sum to total arrivals, months to the year, nationalities
    and purposes to the year's total, and each of those totals must equal the
    arrivals table's;
  - every protected area's 2025 figure must equal the sum of its months on a
    separate sheet;
  - climbers by sex must sum to climbers, and both expedition sheets must agree
    with the fact sheet's national totals;
  - published figures known from elsewhere must be what is read: 1,197,191
    arrivals in 2019 and 1,147,548 in 2024 (the 2024 edition), and 2,766
    climbers on Department of Tourism permits in 2025.

Faults in MoCTCA's own sheets are named, not tolerated in general:

  - nationalities do not sum to the total before 2017 (the 2015 row has
    204,469 for the United Kingdom, about ten times its share), so only 2017
    on is read. In 2024 they sum to 20 more than the total; that year is kept
    as printed;
  - purposes are split eight ways until 2016 and four ways after, so only 2017
    on is read. The 2025 edition's fact sheet swaps trekking and pilgrimage
    for 2024. The table is read, which agrees with the 2024 edition's text;
  - parks sum to more than the printed total in 2019 (by 741), 2020 (1,103),
    2023 (3) and 2024 (4). Each area and the total are kept as printed;
  - four areas were not counted in 2016 and 2017 ("NA"), so they have no
    figure for those years, and the total for those years leaves them out;
  - earnings for 2082/83 cover six months only and are not read;
  - the "Length of stay" sheet stars 2025's average stay (16.34*) and says
    nowhere what the star means. Elsewhere in the workbook it marks part of a
    year, so the figure is not published as an actual one: 2025's stay is
    left out until an edition prints it plainly. A star on any other year
    fails the load rather than being guessed at.
"""

from __future__ import annotations

import io
import logging
import re
import time
from collections.abc import Iterator
from typing import Any

import dlt
import openpyxl

from ingestion import http

logger = logging.getLogger(__name__)

PAGE = "https://tourism.gov.np/content/711/nepal-tourism-statistics-2025/"
FILE = re.compile(
    r'https://giwmscdnone\.gov\.np/media/files/Nepal%20Tourism%20Statistics%202025[^"]*\.xlsx'
)
# robots.txt on tourism.gov.np asks for ten seconds between requests.
CRAWL_DELAY_SECONDS = 10

NEWEST_YEAR = 2025
NEWEST_FISCAL_YEAR = "2081/82"

# Figures published elsewhere. Arrivals for 2024 are the 2024 edition's
# (Nepal Tourism Statistics 2024, fact sheet 1); 2019 is the record before the
# pandemic, as every edition since prints it.
KNOWN_ARRIVALS = {2019: 1_197_191, 2024: 1_147_548}
KNOWN_DOT_CLIMBERS_2025 = 2_766

# Years whose average stay the "Length of stay" sheet marks with an unexplained
# star. Held from publication, not stripped of the star and loaded as actual.
STAY_STARRED = {2025}

# Printed labels -> (our id, the name we publish). Labels are compared with
# everything but letters removed, lower case. Names are the source's own, as
# printed on one of its two park sheets, with only spaces and capitals
# mended ("SheyPhoksundo", "Conservation ARea"). Where the sheets disagree
# ("Lamtang" and "Langtang", "Shukla Phata" and "Shuklaphanta") the one is
# taken that the other sheet or the 2024 edition confirms. Nothing is
# respelt: the Department of National Parks and Wildlife Conservation writes
# Api Nampa, Kangchenjunga and Gaurishankar, and calls Parsa and Shuklaphanta
# national parks since 2017; the sheets do not, so neither do we.
PROTECTED_AREAS = {
    "chitwannationalpark": ("chitwan", "Chitwan National Park"),
    "bardiyanationalpark": ("bardiya", "Bardiya National Park"),
    "langtangnationalpark": ("langtang", "Langtang National Park"),
    "lamtangnationalpark": ("langtang", "Langtang National Park"),
    "sagarmathanationalpark": ("sagarmatha", "Sagarmatha National Park"),
    "raranationalpark": ("rara", "Rara National Park"),
    "sheyphoksundonationalpark": ("shey_phoksundo", "Shey Phoksundo National Park"),
    "shyphoksundonationalpark": ("shey_phoksundo", "Shey Phoksundo National Park"),
    "khaptadnationalpark": ("khaptad", "Khaptad National Park"),
    "makalubarunnationalpark": ("makalu_barun", "Makalu Barun National Park"),
    "shivapurinagarjunnationalpark": ("shivapuri_nagarjun", "Shivapuri Nagarjun National Park"),
    "shivpurinagarjunnationalpark": ("shivapuri_nagarjun", "Shivapuri Nagarjun National Park"),
    "bankenationalpark": ("banke", "Banke National Park"),
    "shuklaphatawildlifereserve": ("shuklaphanta", "Shuklaphanta Wildlife Reserve"),
    "shuklaphantawildlifereserve": ("shuklaphanta", "Shuklaphanta Wildlife Reserve"),
    "koshitappuwildlifereserve": ("koshi_tappu", "Koshi Tappu Wildlife Reserve"),
    "parsawildlifereserve": ("parsa", "Parsa Wildlife Reserve"),
    "dhorpatanhuntingreserve": ("dhorpatan", "Dhorpatan Hunting Reserve"),
    "krishnasarconservationarea": ("krishnasar", "Krishnasar Conservation Area"),
    "apinappaconsersationarea": ("api_nampa", "Apinappa Conservation Area"),
    "apinappaconservationarea": ("api_nampa", "Apinappa Conservation Area"),
    "kanchanjungaconservationarea": ("kanchenjunga", "Kanchanjunga Conservation Area"),
    "kanchanjunghaconservationarea": ("kanchenjunga", "Kanchanjunga Conservation Area"),
    "annapurnaconservationarea": ("annapurna", "Annapurna Conservation Area"),
    "manasluconservationarea": ("manaslu", "Manaslu Conservation Area"),
    "gaurishankerconservationarea": ("gaurishankar", "Gaurishanker Conservation Area"),
    "guorishankarconservationarea": ("gaurishankar", "Gaurishanker Conservation Area"),
}
PROTECTED_AREA_COUNT = 20
FIRST_PARK_YEAR = 2016
# (area, year) printed "NA": not counted, which is not zero.
PARK_NOT_COUNTED = {
    (area, year)
    for area in ("shivapuri_nagarjun", "shuklaphanta", "koshi_tappu", "krishnasar")
    for year in (2016, 2017)
}
# Year -> the sum of the areas less the printed total.
PARK_TOTAL_GAPS = {2019: 741, 2020: 1103, 2023: 3, 2024: 4}

NATIONALITIES = {
    "australia": "australia",
    "bangladesh": "bangladesh",
    "canada": "canada",
    "china": "china",
    "france": "france",
    "germany": "germany",
    "india": "india",
    "italy": "italy",
    "japan": "japan",
    "southkorea": "south_korea",
    "malaysia": "malaysia",
    "myanmar": "myanmar",
    "netherlands": "netherlands",
    "spain": "spain",
    "srilanka": "sri_lanka",
    "thailand": "thailand",
    "usa": "united_states",
    "uk": "united_kingdom",
    "others": "other_countries",
}
FIRST_NATIONALITY_YEAR = 2017
NATIONALITY_TOTAL_GAPS = {2024: 20}

PURPOSES = {
    "holidaypleasure": "holiday",
    "trekkingmountaineering": "trekking_mountaineering",
    "pilgrimage": "pilgrimage",
    "others": "other",
}
FIRST_PURPOSE_YEAR = 2017
PURPOSE_TOTAL_GAPS = {2019: 6}

MONTHS = ("jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec")


def _letters(text: Any) -> str:
    return re.sub(r"[^a-z]", "", str(text or "").lower())


def _number(cell: Any, where: str) -> float:
    """A number, or a fault. Thousands separators and stray spaces are read."""
    if isinstance(cell, str):
        text = cell.replace("\xa0", "").replace(",", "").strip()
        if re.fullmatch(r"-?\d+(\.\d+)?", text):
            return float(text)
    if isinstance(cell, bool) or not isinstance(cell, (int, float)):
        raise ValueError(f"{where}: expected a number, found {cell!r}")
    return float(cell)


def _rows(wb: openpyxl.Workbook, sheet: str) -> list[tuple]:
    if sheet not in wb.sheetnames:
        raise ValueError(f"workbook has no sheet {sheet!r}; it has {wb.sheetnames}")
    return [tuple(r) for r in wb[sheet].iter_rows(values_only=True)]


def _title(rows: list[tuple], sheet: str, *words: str) -> None:
    title = _letters(rows[0][0])
    for word in words:
        if _letters(word) not in title:
            raise ValueError(f"{sheet}: title {rows[0][0]!r} no longer says {word!r}")


def _year(cell: Any) -> int | None:
    if isinstance(cell, (int, float)) and not isinstance(cell, bool) and 1900 < cell < 2100:
        return int(cell)
    return None


def _check_years(years: list[int], first: int, where: str) -> None:
    if years != list(range(first, NEWEST_YEAR + 1)):
        raise ValueError(f"{where}: years are {years}, expected {first} to {NEWEST_YEAR}")


def _close(a: float, b: float, what: str, gap: float = 0.0) -> None:
    if abs(a - b - gap) > 0.5:
        raise ValueError(f"{what}: {a:,.0f} against {b:,.0f}")


def _unstarred_stay(wb, stay: dict[int, float]) -> dict[int, float]:
    """Average stay less the years the "Length of stay" sheet stars.

    That sheet repeats the stay from 1975, in two blocks of columns, and marks
    a year with a star it does not explain. Every unstarred year must agree
    with the arrivals sheet; a starred one must be named in STAY_STARRED.
    """
    sheet = "Length of stay"
    rows = _rows(wb, sheet)
    _title(rows, sheet, "length of stay")
    starred: set[int] = set()
    seen: list[int] = []
    for row in rows[2:]:
        for at in (0, 3):
            year = _year(row[at]) if len(row) > at else None
            if year is None:
                continue
            where, value = f"{sheet} {year}", str(row[at + 2]).strip()
            seen.append(year)
            if value.endswith("*"):
                starred.add(year)
                value = value[:-1]
            if abs(_number(value, where) - stay[year]) > 0.005:
                raise ValueError(f"{where}: {value} against {stay[year]} on Tourist_Arrival")
    if sorted(seen) != list(range(1975, NEWEST_YEAR + 1)):
        raise ValueError(f"{sheet}: years are {sorted(seen)}")
    if starred != STAY_STARRED:
        raise ValueError(f"{sheet}: starred years are {sorted(starred)}, expected {STAY_STARRED}")
    return {year: v for year, v in stay.items() if year not in starred}


def read_arrivals(wb) -> tuple[dict[int, dict[str, float]], dict[int, float]]:
    """Year -> total, air and land; year -> average stay in days."""
    sheet = "Tourist_Arrival"
    rows = _rows(wb, sheet)
    _title(rows, sheet, "tourist arrival", "length of stay")
    head = [_letters(c) for c in rows[1]]
    if head[:8] != ["year", "total", "", "byair", "", "byland", "", "averagelengthofstay"]:
        raise ValueError(f"{sheet}: header is {rows[1]}")
    arrivals: dict[int, dict[str, float]] = {}
    stay: dict[int, float] = {}
    for row in rows[3:]:
        year = _year(row[0])
        if year is None:
            continue
        where = f"{sheet} {year}"
        figures = {
            "all": _number(row[1], where),
            "air": _number(row[3], where),
            "land": _number(row[5], where),
        }
        _close(figures["air"] + figures["land"], figures["all"], f"{where}: air and land")
        arrivals[year] = figures
        if str(row[7]).strip() != "NA":
            if "*" in str(row[7]):
                raise ValueError(f"{where}: average stay {row[7]!r} is starred")
            stay[year] = _number(row[7], where)
    _check_years(list(arrivals), 1964, sheet)
    _check_years(list(stay), 1974, f"{sheet} average stay")
    stay = _unstarred_stay(wb, stay)
    for year, known in KNOWN_ARRIVALS.items():
        if arrivals[year]["all"] != known:
            raise ValueError(
                f"{sheet}: {year} arrivals {arrivals[year]['all']:,.0f}, published {known:,}"
            )
    return arrivals, stay


def read_months(wb, arrivals) -> dict[tuple[int, int], float]:
    sheet = "Tourist Arrival_month"
    rows = _rows(wb, sheet)
    _title(rows, sheet, "tourist arrival by month")
    head = [_letters(c)[:3] for c in rows[1][:14]]
    if head != ["yea", *MONTHS, "tot"]:
        raise ValueError(f"{sheet}: header is {rows[1]}")
    out = {}
    years = []
    for row in rows[2:]:
        year = _year(row[0])
        if year is None:
            continue
        values = [_number(c, f"{sheet} {year}") for c in row[1:14]]
        _close(sum(values[:12]), values[12], f"{sheet} {year}: months")
        _close(values[12], arrivals[year]["all"], f"{sheet} {year}: against yearly arrivals")
        out.update({(year, m + 1): v for m, v in enumerate(values[:12])})
        years.append(year)
    _check_years(years, 1995, sheet)
    return out


def read_nationalities(wb, arrivals) -> dict[tuple[int, str], float]:
    sheet = "Tourist Arrival_Nationalities"
    rows = _rows(wb, sheet)
    _title(rows, sheet, "major nationalities")
    years = [_year(c) for c in rows[1][1:]]
    years = [y for y in years if y is not None]
    _check_years(years, 2014, sheet)
    columns = {y: i + 1 for i, y in enumerate(years) if y >= FIRST_NATIONALITY_YEAR}
    out: dict[tuple[int, str], float] = {}
    total = None
    seen = set()
    for row in rows[2:]:
        label = _letters(row[0])
        if label == "total":
            total = row
        elif label in NATIONALITIES:
            seen.add(NATIONALITIES[label])
            for year, col in columns.items():
                out[(year, NATIONALITIES[label])] = _number(row[col], f"{sheet} {row[0]} {year}")
        elif label:
            raise ValueError(f"{sheet}: unexpected row {row[0]!r}")
    if seen != set(NATIONALITIES.values()) or total is None:
        raise ValueError(f"{sheet}: rows missing: {set(NATIONALITIES.values()) - seen}")
    for year, col in columns.items():
        printed = _number(total[col], f"{sheet} total {year}")
        _close(printed, arrivals[year]["all"], f"{sheet} {year}: total against arrivals")
        named = sum(v for (y, _), v in out.items() if y == year)
        _close(
            named, printed, f"{sheet} {year}: nationalities", NATIONALITY_TOTAL_GAPS.get(year, 0)
        )
        out[(year, "all")] = printed
    return out


def read_purposes(wb, arrivals) -> dict[tuple[int, str], float]:
    sheet = "Tourist Arrival_Purpose"
    rows = _rows(wb, sheet)
    _title(rows, sheet, "purpose of visit")
    head = [_letters(c) for c in rows[1][:10]]
    expected = [
        "year",
        "holidaypleasure",
        "trekkingmountaineering",
        "business",
        "pilgrimage",
        "official",
        "convconf",
        "others",
        "notspecified",
        "total",
    ]
    if head != expected:
        raise ValueError(f"{sheet}: header is {rows[1][:10]}")
    cols = {member: head.index(label) for label, member in PURPOSES.items()}
    out: dict[tuple[int, str], float] = {}
    years = []
    for row in rows[2:]:
        year = _year(row[0])
        if year is None or year < FIRST_PURPOSE_YEAR:
            continue
        where = f"{sheet} {year}"
        for skipped in ("business", "official", "convconf", "notspecified"):
            if row[head.index(skipped)] is not None:
                raise ValueError(f"{where}: {skipped} is no longer empty; purposes changed")
        values = {m: _number(row[c], where) for m, c in cols.items()}
        printed = _number(row[9], where)
        _close(sum(values.values()), printed, f"{where}: purposes", PURPOSE_TOTAL_GAPS.get(year, 0))
        _close(printed, arrivals[year]["all"], f"{where}: total against arrivals")
        out.update({(year, m): v for m, v in values.items()})
        out[(year, "all")] = printed
        years.append(year)
    _check_years(years, FIRST_PURPOSE_YEAR, sheet)
    return out


def read_parks(wb) -> tuple[dict[tuple[int, str], float], dict[str, str]]:
    """(year, area) -> foreign visitors, 'all' the printed total; area -> name."""
    sheet = "FV_National Park"
    rows = _rows(wb, sheet)
    _title(rows, sheet, "foreign visitors", "national parks")
    years = [_year(c) for c in rows[1][1:]]
    years = [y for y in years if y is not None]
    _check_years(years, FIRST_PARK_YEAR, sheet)
    out: dict[tuple[int, str], float] = {}
    names: dict[str, str] = {}
    total = None
    for row in rows[2:]:
        label = _letters(row[0])
        if label == "total":
            total = row
            continue
        if not label:
            continue
        if label not in PROTECTED_AREAS:
            raise ValueError(f"{sheet}: unknown protected area {row[0]!r}")
        area, name = PROTECTED_AREAS[label]
        if area in names:
            raise ValueError(f"{sheet}: {name} appears twice")
        names[area] = name
        for i, year in enumerate(years):
            cell = row[i + 1]
            if (area, year) in PARK_NOT_COUNTED:
                if str(cell).strip() != "NA":
                    raise ValueError(f"{sheet}: {name} {year} is now {cell!r}, was NA")
                continue
            out[(year, area)] = _number(cell, f"{sheet} {name} {year}")
    if len(names) != PROTECTED_AREA_COUNT or total is None:
        raise ValueError(f"{sheet}: {len(names)} areas, expected {PROTECTED_AREA_COUNT}")
    for i, year in enumerate(years):
        printed = _number(total[i + 1], f"{sheet} total {year}")
        areas = sum(v for (y, _), v in out.items() if y == year)
        _close(areas, printed, f"{sheet} {year}: areas", PARK_TOTAL_GAPS.get(year, 0))
        out[(year, "all")] = printed

    # The newest year again, month by month, on a sheet of its own.
    sheet = "Foreigners visited_national par"
    rows = _rows(wb, sheet)
    _title(rows, sheet, str(NEWEST_YEAR))
    seen = set()
    for row in rows[2:]:
        label = _letters(row[0])
        if not label:
            continue
        if label == "grandtotal":
            area = "all"
        elif label in PROTECTED_AREAS:
            area = PROTECTED_AREAS[label][0]
        else:
            raise ValueError(f"{sheet}: unknown protected area {row[0]!r}")
        months = [_number(c, f"{sheet} {row[0]}") for c in row[1:14]]
        _close(sum(months[:12]), months[12], f"{sheet} {row[0]}: months")
        _close(months[12], out[(NEWEST_YEAR, area)], f"{sheet} {row[0]}: against {NEWEST_YEAR}")
        seen.add(area)
    if seen != set(names) | {"all"}:
        raise ValueError(f"{sheet}: areas differ by {seen ^ (set(names) | {'all'})}")
    return out, names


def read_expeditions(wb) -> dict[tuple[str, str, str], float]:
    """(measure, permit authority, sex) -> count, for NEWEST_YEAR."""
    out: dict[tuple[str, str, str], float] = {}

    sheet = "Expedition team& members"
    rows = _rows(wb, sheet)
    _title(rows, sheet, "expedition team", str(NEWEST_YEAR))
    if [_letters(c) for c in rows[1][2:6]] != ["team", "male", "female", "total"]:
        raise ValueError(f"{sheet}: header is {rows[1]}")
    peaks = [r for r in rows[2:] if isinstance(r[0], int)]
    total = next(r for r in rows if _letters(r[0]) == "total")
    for col, key in (
        (2, ("teams", "all")),
        (3, ("climbers", "male")),
        (4, ("climbers", "female")),
        (5, ("climbers", "all")),
    ):
        printed = _number(total[col], f"{sheet} total")
        _close(sum(_number(r[col], sheet) for r in peaks), printed, f"{sheet}: peaks, column {col}")
        out[(key[0], "dot", key[1])] = printed
    climbers = out[("climbers", "dot", "all")]
    if climbers != KNOWN_DOT_CLIMBERS_2025:
        raise ValueError(f"{sheet}: {climbers:,.0f} climbers, expected {KNOWN_DOT_CLIMBERS_2025:,}")

    sheet = "Expedition team by country"
    rows = _rows(wb, sheet)
    grand = next(r for r in rows if _letters(r[1]) == "grandtotal")
    _close(_number(grand[2], sheet), out[("teams", "dot", "all")], f"{sheet}: teams")
    _close(_number(grand[5], sheet), out[("climbers", "dot", "all")], f"{sheet}: climbers")

    sheet = "Climbers and Royalty"
    rows = _rows(wb, sheet)
    _title(rows, sheet, "nma", str(NEWEST_YEAR))
    if [_letters(c) for c in rows[2][3:5]] != ["male", "female"]:
        raise ValueError(f"{sheet}: header is {rows[1:3]}")
    peaks = [r for r in rows[3:] if isinstance(r[0], int)]
    total = next(r for r in rows if _letters(r[1]) == "total")
    for col, key in (
        (2, ("teams", "all")),
        (3, ("climbers", "male")),
        (4, ("climbers", "female")),
        (5, ("climbers", "all")),
    ):
        printed = _number(total[col], f"{sheet} total")
        _close(sum(_number(r[col], sheet) for r in peaks), printed, f"{sheet}: peaks, column {col}")
        out[(key[0], "nma", key[1])] = printed

    for authority in ("dot", "nma"):
        _close(
            out[("climbers", authority, "male")] + out[("climbers", authority, "female")],
            out[("climbers", authority, "all")],
            f"{authority} climbers by sex",
        )
    for measure, _, sex in list(out):
        out[(measure, "all", sex)] = out[(measure, "dot", sex)] + out[(measure, "nma", sex)]

    # The fact sheet's national totals: "Total Team" and "Total Person".
    rows = _rows(wb, "FACT SHEET")
    facts = {_letters(r[0]): r for r in rows if r and r[0]}
    for label, measure in (("totalteam", "teams"), ("totalperson", "climbers")):
        row = facts.get(label)
        if row is None:
            raise ValueError(f"FACT SHEET: no {label!r} row")
        # Columns are 2024 then 2025.
        _close(_number(row[2], "FACT SHEET"), out[(measure, "all", "all")], f"FACT SHEET {label}")
    return out


FY = re.compile(r"^(\d{4})/(\d{2})\s*\((\d{4})/(\d{2})\)\s*(\*?)$")


def read_earnings(wb) -> dict[str, dict[str, float]]:
    """Fiscal year (BS) -> earnings in NPR million and US$ million."""
    sheet = "Income_Tourism"
    rows = _rows(wb, sheet)
    _title(rows, sheet, "foreign income from tourism")
    head = [_letters(c) for c in rows[2][1:4]]
    if head != ["nprmillion", "annualaverageexchangerate", "usmillion"]:
        raise ValueError(f"{sheet}: header is {rows[2]}")
    out: dict[str, dict[str, float]] = {}
    for row in rows[3:]:
        m = FY.match(str(row[0] or "").strip())
        if not m:
            continue
        bs, star = f"{m.group(1)}/{m.group(2)}", m.group(5)
        if int(m.group(1)) - 57 != int(m.group(3)):
            raise ValueError(f"{sheet}: {row[0]!r} pairs the wrong years")
        if star:
            continue  # part of a year
        where = f"{sheet} {bs}"
        npr, rate, usd = (_number(c, where) for c in row[1:4])
        # NPR / rate = US$, to the sheet's rounding of the rate.
        if abs(npr / rate - usd) > usd * 0.01 + 0.2:
            raise ValueError(f"{where}: Rs {npr} at {rate} is not US$ {usd}")
        out[bs] = {"npr_mn": npr, "usd_mn": usd}
    if max(out) != NEWEST_FISCAL_YEAR or min(out) != "2057/58" or len(out) != 25:
        raise ValueError(f"{sheet}: fiscal years {min(out)} to {max(out)}, {len(out)} of them")
    return out


def records(content: bytes) -> list[dict[str, Any]]:
    wb = openpyxl.load_workbook(io.BytesIO(content), data_only=True)
    arrivals, stay = read_arrivals(wb)
    rows: list[dict[str, Any]] = []

    def add(measure, period, value, unit, breakdown=None, member="all", month=None, sheet=""):
        rows.append(
            {
                "measure": measure,
                "period": str(period),
                "month": month,
                "breakdown": breakdown,
                "member": member,
                "member_name": None,
                "sex": None,
                "value": value,
                "unit": unit,
                "sheet": sheet,
            }
        )

    for year, figures in arrivals.items():
        for mode, v in figures.items():
            add("arrivals", year, v, "persons", "entry_mode", mode, sheet="Tourist_Arrival")
    for year, v in stay.items():
        add("average_stay", year, v, "days", sheet="Tourist_Arrival")
    for (year, month), v in read_months(wb, arrivals).items():
        add("arrivals", year, v, "persons", "entry_mode", "all", month, "Tourist Arrival_month")
    for (year, member), v in read_nationalities(wb, arrivals).items():
        add(
            "arrivals",
            year,
            v,
            "persons",
            "nationality",
            member,
            sheet="Tourist Arrival_Nationalities",
        )
    for (year, member), v in read_purposes(wb, arrivals).items():
        add(
            "arrivals", year, v, "persons", "visit_purpose", member, sheet="Tourist Arrival_Purpose"
        )
    parks, names = read_parks(wb)
    for (year, area), v in parks.items():
        add(
            "protected_area_visitors",
            year,
            v,
            "persons",
            "protected_area",
            area,
            sheet="FV_National Park",
        )
        rows[-1]["member_name"] = names.get(area)
    for (measure, authority, sex), v in read_expeditions(wb).items():
        rows.append(
            {
                "measure": f"expedition_{measure}",
                "period": str(NEWEST_YEAR),
                "month": None,
                "breakdown": "permit_authority",
                "member": authority,
                "member_name": None,
                "sex": sex,
                "value": v,
                "unit": "count" if measure == "teams" else "persons",
                "sheet": "Expedition team& members; Climbers and Royalty",
            }
        )
    for fy, figures in read_earnings(wb).items():
        add("tourism_earnings", fy, figures["npr_mn"], "npr_mn", sheet="Income_Tourism")
        add("tourism_earnings", fy, figures["usd_mn"], "usd_mn", sheet="Income_Tourism")
    return rows


def resolve_file_url() -> str:
    page = http.get(PAGE, what="MoCTCA Nepal Tourism Statistics 2025 page").text
    found = sorted(set(FILE.findall(page)))
    if len(found) != 1:
        raise ValueError(
            f"{PAGE} links {len(found)} tourism statistics workbooks, expected 1: {found}"
        )
    return found[0]


@dlt.resource(name="tourism_figures", write_disposition="replace")
def tourism_figures() -> Iterator[dict[str, Any]]:
    """One row per measure, period, breakdown and member."""
    url = resolve_file_url()
    time.sleep(CRAWL_DELAY_SECONDS)
    content = http.get(url, what="Nepal Tourism Statistics 2025 workbook", timeout=120).content
    rows = records(content)
    logger.info("MoCTCA tourism: %d rows from %s", len(rows), url)
    for r in rows:
        yield {**r, "source_url": url}


@dlt.source(name="moctca_tourism")
def moctca_tourism_source():
    return [tourism_figures()]

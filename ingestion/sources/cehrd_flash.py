"""CEHRD's Flash I report annexes: schools, students and teachers by local government.

Source: https://cehrd.gov.np (Centre for Education and Human Resource
Development, Ministry of Education, Science and Technology)
Licence: see catalog/sources/cehrd-flash.yml.

Flash I is the start-of-year school census that every school enters into the
ministry's IEMIS. Its annexes are spreadsheets with one row per local
government (753), district (77), province (7) and Nepal, and they are already
aggregates: no school, pupil or teacher is named anywhere in them.

Only two editions are published as spreadsheets: 2081 (academic year
2024/25) and 2082 (2025/26). The pages for 2074 to 2080 carry a PDF report or
nothing, so those years are not read.

Read here, from four annexes of each edition:

- 2.1 schools, by community and institutional management
- 4.1-4.3 students in grades 1-12, by grade band, sex and management
- 11.1-11.2 teachers, by grade band, sex and management

Not read: Annex 7's enrolment rates and Annex 12's students per teacher.
Annex 12's place names are out of step with its figures in some districts
(Sangurigadhi carries Sahidbhumi's ratio), and the ratio follows from 4.2 and
11 anyway. Why the rates are held is in docs/cehrd-flash.md, with the teacher
figures that are read but not published.

The annexes carry no codes, only CEHRD's English names, so places are matched
in transform/ (int_cehrd_flash_places), never here. Columns are found by their
headings, never by position, and every figure is checked before anything is
written: each table must have exactly 753 local governments, 77 districts and
7 provinces, the local rows must add up to their district's, province's and
Nepal's own rows, and Nepal's must be the totals the edition's report prints.
"""

from __future__ import annotations

import hashlib
import io
import re
import time
from collections import defaultdict
from collections.abc import Iterator
from typing import Any
from urllib.parse import unquote

import dlt
import openpyxl

from ingestion import http

EDITIONS = {
    # Edition year (BS): the page that lists its annex spreadsheets.
    "2081": "https://cehrd.gov.np/content/14541/annex-file/",
    "2082": "https://cehrd.gov.np/content/15831/flash-i-report-2082/",
}
ACADEMIC_YEAR = {"2081": "2024/25", "2082": "2025/26"}
# cehrd.gov.np's robots.txt asks for ten seconds between requests. The
# spreadsheets themselves come from the government's file host, which asks
# nothing.
PAGE_PAUSE_SECONDS = 10

# The annexes read, by number, and the word their file name carries.
ANNEXES = {"2": "School", "4": "Enrollment", "11": "Teachers"}
TABLES = ("2.1", "4.1", "4.2", "4.3", "11.1", "11.2")

LINK = re.compile(r'href="(https://giwmscdnone\.gov\.np/media/files/Annex%20(\d+)[^"]*\.xlsx)"')

EXPECTED = {"local": 753, "district": 77, "province": 7, "country": 1}

GRADES_BASIC = [("grades_1_5", "Basic (1-5)"), ("grades_6_8", "Basic (6-8)")]
GRADES_SECONDARY = [("grades_9_10", "Secondary (9-10)"), ("grades_11_12", "Secondary (11-12)")]
STUDENT_GRADES = [
    ("grades_1_5", "G1-5"),
    ("grades_6_8", "G6-8"),
    ("grades_9_10", "G9-10"),
    ("grades_11_12", "G11-12"),
]
TEACHER_SEX = [("female", "F"), ("male", "M"), ("all", "T")]
STUDENT_SEX = [("female", "Girls"), ("male", "Boys"), ("all", "Total")]

# Nepal's totals as each edition's report prints them (Key findings 1 to 4),
# so a misread column fails here rather than reaching a page. Keys are
# (indicator, school_level, management, sex). Teacher counts DataNepal does not
# publish are not asserted: see docs/cehrd-flash.md.
REPORTED = {
    "2082": {
        ("schools", "all", "all", "all"): 35_951,
        ("schools", "all", "community", "all"): 27_010,
        ("schools", "all", "institutional", "all"): 8_941,
        ("students", "grades_1_5", "all", "all"): 3_554_904,
        ("students", "grades_1_5", "all", "female"): 1_669_129,
        ("students", "grades_1_5", "community", "all"): 2_045_375,
        ("students", "grades_1_5", "institutional", "all"): 1_509_529,
        ("students", "grades_6_8", "all", "all"): 1_819_368,
        ("students", "grades_6_8", "community", "all"): 1_213_071,
        ("students", "grades_9_10", "all", "all"): 968_430,
        ("students", "grades_9_10", "community", "all"): 690_851,
        ("students", "grades_11_12", "all", "all"): 698_123,
        ("students", "grades_11_12", "community", "all"): 434_358,
        ("teachers", "grades_1_5", "community", "all"): 105_098,
        ("teachers", "grades_6_8", "community", "all"): 36_344,
        ("teachers", "grades_9_10", "community", "all"): 35_459,
        ("teachers", "grades_11_12", "community", "all"): 8_749,
    },
    "2081": {
        ("schools", "all", "all", "all"): 35_447,
        ("schools", "all", "community", "all"): 27_298,
        ("schools", "all", "institutional", "all"): 8_149,
        ("students", "grades_1_5", "all", "all"): 3_514_928,
        ("students", "grades_1_5", "all", "female"): 1_670_143,
        # This report's community column leaves religious schools out, and
        # the annex, like the 2082 report, counts them in. Community here is
        # the report's community plus its religious column.
        ("students", "grades_1_5", "community", "all"): 2_080_910 + 106_539,
        ("students", "grades_1_5", "institutional", "all"): 1_327_479,
        ("students", "grades_6_8", "all", "all"): 1_832_140,
        ("students", "grades_6_8", "community", "all"): 1_262_550 + 11_604,
        ("students", "grades_9_10", "all", "all"): 989_885,
        ("students", "grades_9_10", "community", "all"): 726_994 + 2_575,
        ("students", "grades_11_12", "all", "all"): 673_855,
        ("students", "grades_11_12", "community", "all"): 450_893 + 664,
    },
}

COLUMNS = [
    "row_id",
    "edition",
    "academic_year",
    "annex_table",
    "row_number",
    "row_index",
    "row_level",
    "province_name",
    "district_name",
    "local_name",
    "indicator",
    "school_level",
    "management",
    "sex",
    "value",
    "value_text",
    "source_column",
    "source_url",
]


def _clean(cell: Any) -> str | None:
    if cell is None:
        return None
    text = re.sub(r"\s+", " ", str(cell)).strip()
    return text or None


def header_paths(rows: list[tuple]) -> tuple[int, list[tuple[str, ...]]]:
    """Each column's heading as a tuple of its merged header cells, top first.

    Returns the index of the first data row too. Merged cells read as one value
    then blanks, so a blank takes the value to its left -- unless the heading
    above it changed there, which is where a new group starts.
    """
    head = next(
        (
            i
            for i, r in enumerate(rows[:8])
            if any(_clean(c) in ("Local Level", "Local Level Name") for c in r)
        ),
        None,
    )
    if head is None:
        raise ValueError("no 'Local Level' heading in the first eight rows")
    first = head + 1
    while first < len(rows) and not any(isinstance(c, int | float) for c in rows[first][3:]):
        first += 1
    # The row above the headings holds the table's title or, in Annex 4, the
    # three student groups.
    band = [rows[head - 1]] if head else []
    levels = [[_clean(c) for c in r] for r in band + rows[head:first]]
    width = max(len(r) for r in rows[head:first])
    filled: list[list[str | None]] = []
    for depth, row in enumerate(levels):
        out, current = [], None
        for j in range(width):
            value = row[j] if j < len(row) else None
            if value is not None:
                current = value
            elif depth and j and filled[depth - 1][j] != filled[depth - 1][j - 1]:
                current = None
            out.append(current)
        filled.append(out)
    paths = [tuple(x for x in (f[j] for f in filled) if x) for j in range(width)]
    return first, paths


def find(paths: list[tuple[str, ...]], *parts: str, first: str | None = None) -> int:
    """The one column whose heading contains `parts` in order.

    `first`, a regular expression, must match the heading's top cell.
    """
    hits = []
    for j, path in enumerate(paths):
        if first and not (path and re.match(first, path[0])):
            continue
        k = 0
        for segment in path:
            if k < len(parts) and segment == parts[k]:
                k += 1
        if k == len(parts):
            hits.append(j)
    if len(hits) != 1:
        raise ValueError(f"heading {' / '.join(parts)!r} matched {len(hits)} columns, expected 1")
    return hits[0]


def selections(table: str, paths: list[tuple[str, ...]]) -> list[tuple[int, dict[str, str]]]:
    """The columns read from one annex table, and what each one is."""
    out: list[tuple[int, dict[str, str]]] = []

    def take(j: int, **what: str) -> None:
        out.append((j, {"school_level": "all", "management": "all", "sex": "all", **what}))

    if table == "2.1":
        for management, label in [
            ("all", "Total Schools By Unit"),
            ("community", "Community Schools by Unit"),
            ("institutional", "Institutional Schools by Unit"),
        ]:
            take(find(paths, label, "Total Schools"), indicator="schools", management=management)
    elif table in ("4.1", "4.2", "4.3"):
        management = {"4.1": "all", "4.2": "community", "4.3": "institutional"}[table]
        for level, grades in STUDENT_GRADES:
            for sex, label in STUDENT_SEX:
                j = find(paths, grades, label, first=r"Total Number of students in ")
                take(j, indicator="students", school_level=level, management=management, sex=sex)
    elif table in ("11.1", "11.2"):
        for level, label in GRADES_BASIC if table == "11.1" else GRADES_SECONDARY:
            for sex, code in TEACHER_SEX:
                for management, parts in [
                    ("community", ("Total Teachers", code)),
                    ("institutional", ("Institutional Schools", "Private Sources", code)),
                    ("all", ("All Schools", "All Teachers", code)),
                ]:
                    take(
                        find(paths, label, *parts),
                        indicator="teachers",
                        school_level=level,
                        management=management,
                        sex=sex,
                    )
    else:
        raise ValueError(f"no reading defined for annex table {table}")
    return out


def table_number(title: str) -> str:
    match = re.match(r"Annex (\d+\.\d+)", title.strip())
    if not match:
        raise ValueError(f"unexpected sheet name {title!r}")
    return match.group(1)


def read_workbook(content: bytes, edition: str, url: str) -> list[dict[str, Any]]:
    """Every figure this connector reads from one annex spreadsheet."""
    book = openpyxl.load_workbook(io.BytesIO(content), read_only=True, data_only=True)
    out: list[dict[str, Any]] = []
    for sheet in book.worksheets:
        table = table_number(sheet.title)
        if table not in TABLES:
            continue
        rows = list(sheet.iter_rows(values_only=True))
        first, paths = header_paths(rows)
        district_col = find(paths, "District")
        province_col = next(j for j, p in enumerate(paths) if p and p[-1].startswith("Province"))
        local_col = next(j for j, p in enumerate(paths) if p and p[-1].startswith("Local Level"))
        chosen = selections(table, paths)
        index = 0
        for n, row in enumerate(rows[first:], start=first + 1):
            province = _clean(row[province_col])
            district = _clean(row[district_col])
            local = _clean(row[local_col])
            if not province:
                continue
            index += 1
            if province == "Nepal":
                level = "country"
            else:
                level = "local" if local else "district" if district else "province"
            for j, what in chosen:
                cell = row[j] if j < len(row) else None
                number = (
                    cell if isinstance(cell, int | float) and not isinstance(cell, bool) else None
                )
                out.append(
                    {
                        "edition": edition,
                        "academic_year": ACADEMIC_YEAR[edition],
                        "annex_table": table,
                        "row_number": n,
                        "row_index": index,
                        "row_level": level,
                        "province_name": province,
                        "district_name": district,
                        "local_name": local,
                        "value": float(number) if number is not None else None,
                        "value_text": None if number is not None else _clean(cell),
                        "source_column": " / ".join(paths[j][1:]),
                        "source_url": url,
                        **what,
                    }
                )
    return out


def held(r: dict[str, Any]) -> bool:
    """Figures read but never published, for reasons in docs/cehrd-flash.md.

    Private-school teachers (2082 repeats 2081, so their all-schools total
    is off by the same amount), and every 2081 teacher figure (female plus male
    differs from the total in 1,558 rows of table 11.1).
    """
    return r["indicator"] == "teachers" and (
        r["management"] != "community" or r["edition"] == "2081"
    )


def breakdowns_add_up(rows: list[dict[str, Any]], edition: str) -> None:
    """Female plus male is all, and community plus institutional is all.

    The registry says each dimension's 'all' is its members' sum, so a place
    whose parts do not add up fails here rather than publishing two totals.
    Checked for every published figure; held() names the ones that are not.
    """
    cells = {
        (r["row_index"], r["indicator"], r["school_level"], r["management"], r["sex"]): r
        for r in rows
        if not held(r)
    }
    wrong = []
    for (row, indicator, level, management, sex), r in cells.items():
        for parts, whole in (
            ([("female", management), ("male", management)], sex == "all"),
            ([(sex, "community"), (sex, "institutional")], management == "all"),
        ):
            got = [cells.get((row, indicator, level, m, x)) for x, m in parts]
            if not whole or None in got:
                continue
            if abs(sum(g["value"] for g in got) - r["value"]) > 0.5:
                wrong.append(
                    f"{r['local_name'] or r['district_name'] or r['province_name']} "
                    f"(annex {r['annex_table']}, {indicator}, {level}, {management}, {sex}): "
                    f"{' + '.join(str(int(g['value'])) for g in got)} is not {int(r['value'])}"
                )
    if wrong:
        raise ValueError(
            f"Flash {edition}: {len(wrong)} breakdowns do not add up to their total, "
            f"e.g. {'; '.join(wrong[:3])}"
        )


def check(rows: list[dict[str, Any]], edition: str) -> None:
    """Refuse an edition that is incomplete, does not add up, or misreads Nepal."""
    tables = {r["annex_table"] for r in rows}
    if tables != set(TABLES):
        raise ValueError(f"Flash {edition}: tables {sorted(tables)}, expected {list(TABLES)}")
    # Every table lists the same places in the same rows. Annex 12 did not,
    # and its figures sat beside the wrong names. Names alone cannot show it:
    # the tables spell some places differently ("Bhokraha Narsing" and
    # "Bhokraha Narsingh"), and provinces too ("Sudurpaschim"). So the
    # district must agree row by row here, folded as transform/ folds names,
    # and transform/ checks that each row's spellings resolve to the same
    # place in every table (assert_cehrd_flash_rows_agree).
    order: dict[str, dict[int, tuple]] = defaultdict(dict)
    for r in rows:
        district = re.sub(r"[^a-z0-9]", "", (r["district_name"] or "").lower())
        order[r["annex_table"]][r["row_index"]] = (district, r["row_level"])
    for table in TABLES[1:]:
        if order[table] != order[TABLES[0]]:
            row = next(
                n
                for n in sorted(set(order[table]) | set(order[TABLES[0]]))
                if order[table].get(n) != order[TABLES[0]].get(n)
            )
            raise ValueError(
                f"Flash {edition}: row {row} of annex {table} is {order[table].get(row)}, "
                f"of annex {TABLES[0]} {order[TABLES[0]].get(row)}"
            )
    for table in TABLES:
        places: dict[str, set] = defaultdict(set)
        for r in rows:
            if r["annex_table"] == table:
                places[r["row_level"]].add(
                    (r["province_name"], r["district_name"], r["local_name"])
                )
        counts = {level: len(places[level]) for level in EXPECTED}
        if counts != EXPECTED:
            raise ValueError(f"Flash {edition} annex {table}: {counts}, expected {EXPECTED}")

    def key(r: dict[str, Any]) -> tuple:
        return (r["annex_table"], r["indicator"], r["school_level"], r["management"], r["sex"])

    for r in rows:
        if r["value"] is None or r["value"] < 0 or r["value"] != int(r["value"]):
            raise ValueError(
                f"Flash {edition} annex {r['annex_table']} row {r['row_number']}: "
                f"{r['source_column']} is {r['value_text'] or r['value']!r}, not a count"
            )
    # Local governments add up to their district, districts to their province,
    # provinces to Nepal: the files' own subtotals, checked one by one.
    sums: dict[tuple, float] = defaultdict(float)
    own: dict[tuple, float] = {}
    for r in rows:
        k = key(r)
        if r["row_level"] == "local":
            sums[(*k, "district", r["province_name"], r["district_name"])] += r["value"]
        elif r["row_level"] == "district":
            own[(*k, "district", r["province_name"], r["district_name"])] = r["value"]
            sums[(*k, "province", r["province_name"])] += r["value"]
        elif r["row_level"] == "province":
            own[(*k, "province", r["province_name"])] = r["value"]
            sums[(*k, "country")] += r["value"]
        else:
            own[(*k, "country")] = r["value"]
    wrong = sorted(k for k in own if abs(own[k] - sums.get(k, 0)) > 0.5)
    if wrong:
        raise ValueError(f"Flash {edition}: {len(wrong)} subtotals do not add up, e.g. {wrong[:3]}")
    breakdowns_add_up(rows, edition)
    # Nepal's totals, against the report.
    national = {
        (r["indicator"], r["school_level"], r["management"], r["sex"]): r["value"]
        for r in rows
        if r["row_level"] == "country"
    }
    for k, expected in REPORTED[edition].items():
        if national.get(k) != expected:
            raise ValueError(
                f"Flash {edition}: Nepal {k} is {national.get(k)}, the report prints {expected}"
            )


def annex_links(page: str) -> dict[str, list[str]]:
    """The annex spreadsheets an edition's page lists, by annex number."""
    links: dict[str, list[str]] = defaultdict(list)
    for url, number in LINK.findall(page):
        if number in ANNEXES and url not in links[number]:
            links[number].append(url)
    missing = sorted(set(ANNEXES) - set(links), key=int)
    if missing:
        raise ValueError(f"no spreadsheet for annex {', '.join(missing)} on the page")
    return links


def read_edition(edition: str) -> list[dict[str, Any]]:
    page = http.get(EDITIONS[edition], what=f"Flash I {edition} annex page", timeout=60).text
    out: list[dict[str, Any]] = []
    for number, urls in sorted(annex_links(page).items(), key=lambda x: int(x[0])):
        if ANNEXES[number] not in unquote(urls[0]):
            raise ValueError(f"annex {number} link does not name {ANNEXES[number]}: {urls[0]}")
        files = [
            http.get(u, what=f"Flash I {edition} annex {number}", timeout=180).content for u in urls
        ]
        # Annex 11 of 2082 is listed twice under two file names. Read it only
        # if every copy is the same file.
        if len({hashlib.sha256(f).hexdigest() for f in files}) != 1:
            raise ValueError(
                f"Flash {edition} lists {len(files)} different files for annex {number}"
            )
        out += read_workbook(files[0], edition, urls[0])
    check(out, edition)
    return out


def with_ids(rows: list[dict[str, Any]]) -> Iterator[dict[str, Any]]:
    for r in rows:
        r["row_id"] = "|".join(
            str(r[c])
            for c in (
                "edition",
                "annex_table",
                "row_number",
                "indicator",
                "school_level",
                "management",
                "sex",
            )
        )
        yield {c: r[c] for c in COLUMNS}


@dlt.resource(name="flash_figures", write_disposition="replace", primary_key="row_id")
def flash_figures():
    rows: list[dict[str, Any]] = []
    for n, edition in enumerate(sorted(EDITIONS)):
        if n:
            time.sleep(PAGE_PAUSE_SECONDS)
        rows += read_edition(edition)
    yield from with_ids(rows)


@dlt.source(name="cehrd_flash")
def cehrd_flash_source():
    return flash_figures()

"""Department of Customs' Foreign Trade Statistics: trade by partner and by HS chapter.

Each month the Department of Customs posts a workbook of the fiscal year so
far, "Nepal Foreign Trade Statistics ... Based on First Five Month
(Shrawan-Mangsir) of FY 2083/84", on one page per fiscal year. Every month's
workbook stays on the page, so the page holds the year to date at the end of
every month so far. This connector reads three of its ten tables:

- Table 1, Foreign Trade Direction: total imports and exports, which are the
  figures Customs states for the whole of its tables and the ones they are
  checked against;
- Table 2, by chapter of the Harmonized System (HS);
- Table 3, by partner country, as Customs names it, plus three groups it
  prints that are not countries: "Many Countries", "Not_Specified" and
  "Other Countries" (each trading less than Rs 100 thousand).

The rest (single commodities, duty rates, customs offices) is left. Values are
printed in thousands of rupees and yielded as printed.

Checks, all before anything yields:

- each workbook's own title names the fiscal year of the page it is on, and
  the months it covers, as "First N Month(s) (Shrawan-<month>)": the month
  count is taken from the Nepali month name, which must agree with N;
- the months found on a page run 1, 2, ... with no gap or repeat;
- tables are found by sheet name and their columns by header name, so a
  moved column fails with the missing name rather than reading the wrong one;
- every HS chapter is two digits, and a chapter appears once;
- chapters and partners each sum to the table's printed Total row, and that
  Total to Table 1's figure for the year, to a rupee in a thousand;
- the newest fiscal year has at least one month, so a page that lost its
  files fails rather than publishing nothing.

The pages are pinned in FISCAL_YEAR_PAGES: Customs gives them unreadable
slugs ("/content/1139/ftskkksss/") and its search is broken, so they cannot
be found by name. The home page's menu lists one category per fiscal year;
a year newer than any pinned one fails the run, naming it, so the new year's
page is added rather than missed.

customs.gov.np's robots.txt sets Crawl-delay: 10 and disallows nothing; the
workbooks are on giwmscdnone.gov.np, the government's file host, which has no
robots.txt. Requests to customs.gov.np are ten seconds apart.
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

HOME = "https://www.customs.gov.np/"
# Fiscal year (BS) -> the page that lists its monthly workbooks.
FISCAL_YEAR_PAGES = {
    "2083/84": "https://www.customs.gov.np/content/1139/ftskkksss/",
}
CRAWL_DELAY = 10.0

WORKBOOK = re.compile(
    r'href="(https://giwmscdnone\.gov\.np/media/files/FTS[^"]*\.xlsx)"', re.IGNORECASE
)
MENU_YEAR = re.compile(r'href="/category/(?:fts|foreign-trade-statistics)-?(\d{4})-(\d{3})')
TITLE = re.compile(
    r"Based on\s+First\s+(?:(\w+)\s+)?Months?\s*"
    r"\(\s*Shrawan(?:\s*-\s*(\w+))?\s*\)\s+of\s+FY\s+(\d{4}/\d{2})",
    re.IGNORECASE,
)
NUMBER_WORDS = {
    w: i + 1
    for i, w in enumerate("one two three four five six seven eight nine ten eleven twelve".split())
}
# Nepali months as Customs spells them in Latin letters, in fiscal-year order.
MONTHS = {
    "shrawan": 1,
    "bhadra": 2,
    "asoj": 3,
    "ashwin": 3,
    "kartik": 4,
    "mangsir": 5,
    "poush": 6,
    "push": 6,
    "magh": 7,
    "falgun": 8,
    "fagun": 8,
    "chaitra": 9,
    "baisakh": 10,
    "baishakh": 10,
    "jestha": 11,
    "ashadh": 12,
    "asar": 12,
}

DIRECTION = "1_Trade_Direction"
CHAPTERS = "2_Trade_Balance_Chapter"
PARTNERS = "3_Trade_Balance_Country"
FLOWS = {"imports": "Imports_Value", "exports": "Exports_Value"}

# Rs thousand. The tables are sums of floating-point values from ASYCUDA, and
# agree with Table 1 to a fraction of a thousand.
RELATIVE_TOLERANCE = 1e-6

# Rs thousand, imports for the year so far. Wide on purpose: this is for units.
PLAUSIBLE_MONTHLY_IMPORTS = (50_000_000, 400_000_000)


class CustomsShapeError(ValueError):
    """A workbook is not shaped as this connector expects."""


def _text(cell: Any) -> str:
    return "" if cell is None else " ".join(str(cell).split())


def _number(cell: Any, where: str) -> float:
    if isinstance(cell, (int, float)) and not isinstance(cell, bool):
        return float(cell)
    raise CustomsShapeError(f"{where}: expected a number, found {cell!r}")


def _close(a: float, b: float, what: str) -> None:
    if abs(a - b) > RELATIVE_TOLERANCE * max(abs(a), abs(b), 1.0):
        raise CustomsShapeError(f"{what}: {a:,.3f} against {b:,.3f}")


def months_covered(title: str, fiscal_year: str) -> int:
    """How many months a workbook covers, from its own title; checked twice."""
    m = TITLE.search(title)
    if not m:
        raise CustomsShapeError(f"title does not name its months: {title!r}")
    count_word, last, year = (
        (m.group(1) or "").lower(),
        (m.group(2) or "shrawan").lower(),
        m.group(3),
    )
    if year != fiscal_year:
        raise CustomsShapeError(f"workbook is for FY {year}, on the page for FY {fiscal_year}")
    if last not in MONTHS:
        raise CustomsShapeError(f"unknown Nepali month {last!r} in {title!r}")
    month = MONTHS[last]
    if count_word.isdigit():
        count = int(count_word)
    elif count_word in NUMBER_WORDS:
        count = NUMBER_WORDS[count_word]
    elif count_word == "month" or count_word == "":
        count = 1
    else:
        raise CustomsShapeError(f"cannot read the month count {count_word!r} in {title!r}")
    if count != month:
        raise CustomsShapeError(f"title says {count} months but ends in {last}: {title!r}")
    return month


def _header(rows: list[tuple], sheet: str, first: str) -> tuple[int, dict[str, int]]:
    """The header row (its first cell reads `first`) and each column's index by name."""
    for i, row in enumerate(rows[:10]):
        if row and _text(row[0]) == first:
            return i, {_text(c): j for j, c in enumerate(row) if _text(c)}
    raise CustomsShapeError(f"{sheet}: no header row starting {first!r}")


def _columns(names: dict[str, int], wanted: list[str], sheet: str) -> dict[str, int]:
    missing = [w for w in wanted if w not in names]
    if missing:
        raise CustomsShapeError(f"{sheet}: missing columns {missing}; found {sorted(names)}")
    return {w: names[w] for w in wanted}


def read_direction(wb, fiscal_year: str) -> dict[str, float]:
    """Table 1's imports and exports for the year so far, Rs thousand."""
    if DIRECTION not in wb.sheetnames:
        raise CustomsShapeError(f"no sheet {DIRECTION}; found {wb.sheetnames}")
    rows = list(wb[DIRECTION].iter_rows(values_only=True))
    at, names = _header(rows, DIRECTION, "SN")
    year_cols = [j for n, j in names.items() if n.startswith(f"FY {fiscal_year}")]
    if len(year_cols) != 1:
        raise CustomsShapeError(
            f"{DIRECTION}: no single column for FY {fiscal_year}: {sorted(names)}"
        )
    col = year_cols[0]
    out: dict[str, float] = {}
    for row in rows[at + 1 :]:
        label = _text(row[1]) if len(row) > 1 else ""
        for flow in FLOWS:
            if label.lower().startswith(f"{flow} (rs.in `000)"):
                out[flow] = _number(row[col], f"{DIRECTION} {label}")
    if set(out) != set(FLOWS):
        raise CustomsShapeError(f"{DIRECTION}: found {sorted(out)}, expected imports and exports")
    return out


def _table(wb, sheet: str, first: str, key: str, label: str | None) -> tuple[list[dict], dict]:
    if sheet not in wb.sheetnames:
        raise CustomsShapeError(f"no sheet {sheet}; found {wb.sheetnames}")
    rows = list(wb[sheet].iter_rows(values_only=True))
    at, names = _header(rows, sheet, first)
    wanted = [key, *([label] if label else []), *FLOWS.values()]
    cols = _columns(names, wanted, sheet)
    parts, total = [], None
    for row in rows[at + 1 :]:
        name = _text(row[cols[key]])
        if name == "Total" or (label and _text(row[cols[label]]) == "Total"):
            total = {f: _number(row[cols[c]], f"{sheet} Total {f}") for f, c in FLOWS.items()}
            continue
        if not name:
            if any(c is not None for c in row):
                raise CustomsShapeError(f"{sheet}: a row with no {key}: {row}")
            continue
        parts.append(
            {
                "key": name,
                "label": _text(row[cols[label]]) if label else name,
                **{f: _number(row[cols[c]], f"{sheet} {name} {f}") for f, c in FLOWS.items()},
            }
        )
    if total is None:
        raise CustomsShapeError(f"{sheet}: no Total row")
    return parts, total


def read_workbook(content: bytes, fiscal_year: str) -> tuple[int, list[dict[str, Any]]]:
    """One month's workbook: its month number and its rows, checked."""
    wb = openpyxl.load_workbook(io.BytesIO(content), read_only=True, data_only=True)
    title = " ".join(_text(c) for c in next(wb[DIRECTION].iter_rows(values_only=True)))
    month = months_covered(title, fiscal_year)
    stated = read_direction(wb, fiscal_year)

    chapters, chapter_total = _table(wb, CHAPTERS, "Chapter", "Chapter", "Description")
    # The SN column of the partner table is not read: the partner's name is the key.
    partners, partner_total = _table(wb, PARTNERS, "SN", "Partner Countries", None)

    bad = [c["key"] for c in chapters if not re.fullmatch(r"\d{2}", c["key"])]
    if bad:
        raise CustomsShapeError(f"{CHAPTERS}: chapters not two digits: {bad}")
    for parts, sheet in ((chapters, CHAPTERS), (partners, PARTNERS)):
        keys = [p["key"] for p in parts]
        if len(keys) != len(set(keys)):
            raise CustomsShapeError(f"{sheet}: repeated rows in FY {fiscal_year} month {month}")
    for flow in FLOWS:
        where = f"FY {fiscal_year} month {month} {flow}"
        _close(chapter_total[flow], stated[flow], f"{where}: chapter Total against Table 1")
        _close(partner_total[flow], stated[flow], f"{where}: partner Total against Table 1")
        _close(sum(c[flow] for c in chapters), stated[flow], f"{where}: chapters against Table 1")
        _close(sum(p[flow] for p in partners), stated[flow], f"{where}: partners against Table 1")
    low, high = PLAUSIBLE_MONTHLY_IMPORTS
    if not low * month <= stated["imports"] <= high * month:
        raise CustomsShapeError(
            f"FY {fiscal_year} month {month}: imports of Rs {stated['imports']:,.0f} thousand "
            "are implausible; check the unit"
        )

    out = [
        {"breakdown": "total", "code": "all", "label": "Total", "flow": f, "value": v}
        for f, v in stated.items()
    ]
    for kind, parts in (("chapter", chapters), ("partner", partners)):
        for p in parts:
            for flow in FLOWS:
                out.append(
                    {
                        "breakdown": kind,
                        "code": p["key"],
                        "label": p["label"],
                        "flow": flow,
                        "value": p[flow],
                    }
                )
    return month, out


def newest_menu_year(home: str) -> str | None:
    """The newest fiscal year in the home page's trade statistics menu, as 2083/84."""
    years = {f"{a}/{b[-2:]}" for a, b in MENU_YEAR.findall(home)}
    return max(years) if years else None


def workbook_urls(page: str) -> list[str]:
    return list(dict.fromkeys(WORKBOOK.findall(page)))


def records(pages: dict[str, str], fetch_workbook) -> list[dict[str, Any]]:
    """Every month of every pinned fiscal year, checked month against month."""
    out: list[dict[str, Any]] = []
    for fiscal_year, page in pages.items():
        months: dict[int, str] = {}
        for url in workbook_urls(page):
            month, rows = read_workbook(fetch_workbook(url), fiscal_year)
            if month in months:
                raise CustomsShapeError(
                    f"FY {fiscal_year}: month {month} twice, in {months[month]} and {url}"
                )
            months[month] = url
            out.extend(
                {**r, "fiscal_year": fiscal_year, "month_number": month, "source_url": url}
                for r in rows
            )
        if not months:
            raise CustomsShapeError(f"FY {fiscal_year}: no workbooks on its page")
        if sorted(months) != list(range(1, max(months) + 1)):
            raise CustomsShapeError(f"FY {fiscal_year}: months {sorted(months)} have a gap")
        logger.info("Customs FY %s: months 1 to %d", fiscal_year, max(months))
    return out


@dlt.resource(name="trade_values", write_disposition="replace")
def trade_values() -> Iterator[dict[str, Any]]:
    home = http.get(HOME, what="Department of Customs home page").text
    newest = newest_menu_year(home)
    if newest is None:
        raise CustomsShapeError("the home page lists no foreign trade statistics years")
    if newest > max(FISCAL_YEAR_PAGES):
        raise CustomsShapeError(
            f"Customs lists FY {newest}, newer than any page in FISCAL_YEAR_PAGES: add its page"
        )
    pages = {}
    for fiscal_year, url in FISCAL_YEAR_PAGES.items():
        time.sleep(CRAWL_DELAY)
        pages[fiscal_year] = http.get(url, what=f"Customs page for FY {fiscal_year}").text

    def fetch_workbook(url: str) -> bytes:
        return http.get(url, what="Customs trade workbook", timeout=300).content

    yield from records(pages, fetch_workbook)


@dlt.source(name="customs_trade")
def customs_trade_source():
    return [trade_values()]

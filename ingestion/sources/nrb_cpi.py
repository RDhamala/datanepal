"""National consumer price inflation from Nepal Rastra Bank.

NRB compiles Nepal's National Consumer Price Index (rebased to 2023/24 = 100,
with household weights from NSO's fourth Nepal Living Standards Survey) and
publishes it on the Real Sector page of its Database on Nepalese Economy. The
"Consumer price index" workbook's CPI_National sheet carries one row per
fiscal year since 1972/73: the annual average index and its percentage change,
overall and for food and beverages and for non-food and services.

This connector ingests the annual percentage change -- annual average
consumer price inflation by Nepal's fiscal year, the figure NRB and the
government report. It exists because the World Bank's calendar-year series
(FP.CPI.TOTL.ZG, compiled from the same NRB index) began returning Nepal only
to 2016 on 2026-12-17; NRB is the original publisher, current to 2025/26.

The workbook is a hand-kept spreadsheet, so it is read by printed label and
asserted before anything yields:

- the file URL is resolved from the Real Sector page, never hard-coded,
  because NRB re-uploads under a new dated path;
- the sheet's title and its column headers must be the ones below, in order;
- fiscal years must run contiguously from 1972/73, with no gap or repeat;
- the base year's index must be 100 in all three groups;
- every printed percentage change must agree with the change computed from
  the printed index, to the 0.01 point NRB rounds to -- which catches a
  shifted column or a misread row in a way a range check cannot. The one
  exception is 2008/09-2013/14, the 2005/06-base era: there the printed
  changes are the figures NRB published at the time, while the index has
  since been chained onto later bases, and the two differ by up to 0.29
  points (food, 2009/10). Those years are held to 0.3 points, by name, so
  the window cannot widen silently. The printed change is what is
  published, as NRB reports it;
- the newest fiscal year must be no older than 2024/25, so a stale workbook
  fails rather than quietly freezing the series.

Fiscal years are printed in the Gregorian form (2024/25); the Bikram Sambat
label (2081/82) that np_fiscal_years is keyed by is the start year plus 57,
the same rule the provincial GDP workbook prints beside each column.
"""

from __future__ import annotations

import io
import logging
import re
from collections.abc import Iterator
from typing import Any

import dlt
import openpyxl

from ingestion import http

logger = logging.getLogger(__name__)

PAGE = "https://www.nrb.org.np/database-on-nepalese-economy/real-sector/"
FILE_HREF = re.compile(
    r'href="(https://www\.nrb\.org\.np/contents/uploads/[^"]*Consumer-Price-Index[^"]*\.xlsx)"'
)

SHEET = "CPI_National"
TITLE = "National Consumer Price Index"
BASE = re.compile(r"^\(\s*(\d{4}/\d{2})\s*=\s*100\s*\)$")
GROUPS = ("Overall", "Food and Beverages", "Non-Food and Services")
GROUP_IDS = ("all", "food_beverages", "non_food_services")
FIRST_YEAR = "1972/73"
NEWEST_AT_LEAST = "2024/25"
FISCAL_YEAR = re.compile(r"^(\d{4})/(\d{2})$")
ROUNDING = 0.006  # NRB prints most changes to two decimals
# Printed changes from the 2005/06-base era, against an index chained since.
CHAINED_ERA = {"2008/09", "2009/10", "2010/11", "2011/12", "2012/13", "2013/14"}
CHAINED_ERA_TOLERANCE = 0.3


def resolve_file_url() -> str:
    page = http.get(PAGE, what="NRB Real Sector page").text
    urls = sorted(set(FILE_HREF.findall(page)))
    if len(urls) != 1:
        raise ValueError(f"Real Sector page lists {len(urls)} CPI workbooks, expected 1: {urls}")
    return urls[0]


def _bs(ad: str) -> str:
    m = FISCAL_YEAR.match(ad)
    if not m:
        raise ValueError(f"fiscal year {ad!r} is not YYYY/YY")
    start = int(m.group(1))
    if (start + 1) % 100 != int(m.group(2)):
        raise ValueError(f"fiscal year {ad!r} does not span consecutive years")
    return f"{start + 57}/{(start + 58) % 100:02d}"


def read_table(content: bytes) -> tuple[list[dict[str, Any]], str]:
    workbook = openpyxl.load_workbook(io.BytesIO(content), read_only=True, data_only=True)
    if SHEET not in workbook.sheetnames:
        raise ValueError(f"workbook sheets are {workbook.sheetnames}, expected {SHEET!r}")
    rows = [tuple(r[:7]) for r in workbook[SHEET].iter_rows(values_only=True)]

    title = str(rows[0][0] or "").strip().rstrip("*").strip()
    if title != TITLE:
        raise ValueError(f"sheet title reads {rows[0][0]!r}, expected {TITLE!r}")
    base_match = BASE.match(str(rows[1][0] or "").strip())
    if not base_match:
        raise ValueError(f"base-year row reads {rows[1][0]!r}")
    base = base_match.group(1)
    head, sub = rows[2], [str(c or "").strip() for c in rows[3]]
    if str(head[0]).strip() != "Fiscal Year" or str(head[1]).strip() != "Index":
        raise ValueError(f"header row reads {head}")
    if str(head[4]).strip() != "% Change" or tuple(sub[1:4]) != GROUPS or tuple(sub[4:7]) != GROUPS:
        raise ValueError(f"column headers read {head} / {sub}")

    table: list[tuple[str, list[float], list[Any]]] = []
    for r in rows[4:]:
        if r[0] is None:
            break
        table.append((str(r[0]).strip(), [float(x) for x in r[1:4]], list(r[4:7])))

    years = [t[0] for t in table]
    if years[0] != FIRST_YEAR:
        raise ValueError(f"series starts {years[0]}, expected {FIRST_YEAR}")
    for a, b in zip(years, years[1:], strict=False):
        if int(b[:4]) != int(a[:4]) + 1:
            raise ValueError(f"fiscal years jump from {a} to {b}")
    if years[-1] < NEWEST_AT_LEAST:
        raise ValueError(f"newest fiscal year is {years[-1]}, expected {NEWEST_AT_LEAST} or later")
    base_row = next((t for t in table if t[0] == base), None)
    if base_row is None or any(abs(v - 100) > 1e-6 for v in base_row[1]):
        raise ValueError(f"base year {base} does not index to 100: {base_row}")

    out: list[dict[str, Any]] = []
    for (year, index, change), (_, prev, _) in zip(table[1:], table, strict=False):
        for g, group_id in enumerate(GROUP_IDS):
            printed = change[g]
            if not isinstance(printed, (int, float)):
                raise ValueError(f"{year} {GROUPS[g]}: % change cell holds {printed!r}")
            computed = (index[g] / prev[g] - 1) * 100
            tolerance = CHAINED_ERA_TOLERANCE if year in CHAINED_ERA else ROUNDING
            if abs(computed - printed) > tolerance:
                raise ValueError(
                    f"{year} {GROUPS[g]}: printed change {printed} but the index moved "
                    f"{computed:.3f}% -- a shifted column or misread row"
                )
            out.append(
                {
                    "fiscal_year_ad": year,
                    "fiscal_year": _bs(year),
                    "cpi_group": group_id,
                    "index_value": index[g],
                    "pct_change": float(printed),
                    "base_year": base,
                }
            )
    return out, base


@dlt.resource(name="cpi_national", write_disposition="replace")
def cpi_national() -> Iterator[dict[str, Any]]:
    """Annual average CPI and its % change: one row per (fiscal year, group)."""
    url = resolve_file_url()
    content = http.get(url, what="NRB Consumer price index workbook", timeout=300).content
    records, base = read_table(content)
    logger.info("NRB CPI (base %s): %d rows from %s", base, len(records), url)
    for r in records:
        yield {**r, "source_url": url}


@dlt.source(name="nrb_cpi")
def nrb_cpi_source():
    return [cpi_national()]

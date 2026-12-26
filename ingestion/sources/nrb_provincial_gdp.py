"""Provincial GDP from Nepal Rastra Bank's Database on Nepalese Economy.

NRB's Real Sector page publishes one XLSX of provincial annual national
accounts (produced by NSO, compiled and disseminated by NRB -- the catalog
records NSO as publisher and NRB as where this copy was acquired). Its
Table 1 carries gross value added by industrial division at current prices
per province, closed by "Taxes less subsidies on products" and "Gross
Domestic Product (GDP)" rows, plus a national block headed "Total GVA".
That GDP row -- GDP at producers' prices, current prices, million rupees --
is what this connector ingests: the platform's first subnational economic
series.

The workbook is a hand-maintained statistical spreadsheet, which is exactly
the shape that drifts silently, so everything is located by its printed
label and asserted before anything yields:

- the file URL is resolved from the Real Sector page, never hard-coded,
  because NRB re-uploads under a new dated path on refresh;
- the block headers must be exactly the seven provinces and "Total GVA",
  in order -- a renamed or added block is a raise, not a remap;
- each column's Bikram Sambat year must agree with the Gregorian label
  printed under it (2075/76 is 2018/19: BS minus 57), which catches a
  shifted header row the way positional reads cannot;
- every block must carry the same fiscal years;
- the seven provinces must sum to the national block's figure, each year;
- the national GDP for the newest year must land between Rs 3 and 20
  trillion. That bound is deliberately wide -- revisions move these values
  -- but it is fatal to the failure that matters: a silent change of unit
  (billions, or thousands) misses it by orders of magnitude.

Fiscal years reach real dates through transform/seeds/np_fiscal_years.csv,
which is cited, never computed; a year the seed does not hold drops out of
the join and the mart's completeness test fails the build.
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
    r'href="(https://www\.nrb\.org\.np/contents/uploads/[^"]*Provincial_GDP[^"]*\.xlsx)"'
)

SHEET = "Tables"
TABLE_TITLE = "Table 1: Provincial  Annual Gross Value Added by Industrial Division"
TABLE_BASIS = "(at current prices"
GDP_ROW_LABEL = "Gross Domestic Product (GDP)"

# The seven provinces as NRB spells them (not as the spine does -- the
# crosswalk seed owns that mapping), then the national block.
EXPECTED_BLOCKS = (
    "Koshi",
    "Madhes",
    "Bagamati",
    "Gandaki",
    "Lumbini",
    "Karnali",
    "Sudur Pashchim",
    "Total GVA",
)

BS_YEAR = re.compile(r"^(\d{4}/\d{2})\s*([RP]?)$")
AD_YEAR = re.compile(r"^(\d{4})/\d{2}$")

# Rupees, millions. Any year's national GDP outside this range means the
# file's unit or layout moved, not that Nepal's economy did.
NATIONAL_GDP_MN_RANGE = (3_000_000, 20_000_000)


def resolve_file_url() -> str:
    page = http.get(PAGE, what="NRB Real Sector page").text
    urls = sorted(set(FILE_HREF.findall(page)))
    if len(urls) != 1:
        raise ValueError(
            f"Real Sector page lists {len(urls)} Provincial GDP workbooks, expected 1: {urls}"
        )
    return urls[0]


def read_table(content: bytes) -> tuple[list[dict[str, Any]], str]:
    workbook = openpyxl.load_workbook(io.BytesIO(content), read_only=True, data_only=True)
    if SHEET not in workbook.sheetnames:
        raise ValueError(f"workbook sheets are {workbook.sheetnames}, expected {SHEET!r}")
    rows = list(workbook[SHEET].iter_rows(values_only=True))

    title_at = next(
        (
            i
            for i, r in enumerate(rows)
            if isinstance(r[0], str) and r[0].strip().startswith(TABLE_TITLE)
        ),
        None,
    )
    if title_at is None:
        raise ValueError(f"no row starts with {TABLE_TITLE!r}")
    basis = rows[title_at + 1][0]
    if not (isinstance(basis, str) and basis.strip().startswith(TABLE_BASIS)):
        raise ValueError(f"row under the title reads {basis!r}, expected {TABLE_BASIS!r}…")
    vintage = rows[title_at][0].strip().rsplit(",", 1)[-1].strip()

    header = rows[title_at + 2]
    blocks = [(j, str(c).strip()) for j, c in enumerate(header) if c not in (None, "")]
    if blocks[0][1] != "Industrial Classification":
        raise ValueError(f"header row starts {blocks[:1]}, not Industrial Classification")
    names = tuple(name for _, name in blocks[1:])
    if names != EXPECTED_BLOCKS:
        raise ValueError(f"blocks are {names}, expected {EXPECTED_BLOCKS}")
    starts = [j for j, _ in blocks[1:]]
    widths = [b - a for a, b in zip(starts, starts[1:], strict=False)]
    widths.append(widths[-1])  # the national block is as wide as the others

    bs_row, ad_row = rows[title_at + 3], rows[title_at + 4]
    years: list[tuple[int, str, str]] = []  # (column, fiscal_year, flag)
    for start, width, name in zip(starts, widths, EXPECTED_BLOCKS, strict=True):
        block_years = []
        for j in range(start, start + width):
            bs = BS_YEAR.match(str(bs_row[j]).strip() if bs_row[j] is not None else "")
            ad = AD_YEAR.match(str(ad_row[j]).strip() if ad_row[j] is not None else "")
            if not bs or not ad:
                raise ValueError(f"column {j} ({name}): year labels {bs_row[j]!r}/{ad_row[j]!r}")
            if int(bs.group(1)[:4]) - 57 != int(ad.group(1)):
                raise ValueError(
                    f"column {j} ({name}): BS {bs.group(1)} printed over AD {ad.group(1)}"
                )
            block_years.append((j, bs.group(1), bs.group(2)))
        if [y[1:] for y in block_years] != [y[1:] for y in years[: len(block_years)]] and years:
            raise ValueError(f"{name}'s fiscal years differ from the first block's")
        if not years:
            years = block_years
        if name == EXPECTED_BLOCKS[0] and len(block_years) < 8:
            raise ValueError(f"only {len(block_years)} fiscal years, expected at least 8")

    gdp_at = next(
        (
            i
            for i, r in enumerate(rows[title_at:], title_at)
            if isinstance(r[1], str) and r[1].strip() == GDP_ROW_LABEL
        ),
        None,
    )
    if gdp_at is None:
        raise ValueError(f"no row labelled {GDP_ROW_LABEL!r} under the title")

    n_years = len(years)
    out: list[dict[str, Any]] = []
    for start, name in zip(starts, EXPECTED_BLOCKS, strict=True):
        for k in range(n_years):
            j = start + k
            fiscal_year, flag = years[k][1], years[k][2]
            value = rows[gdp_at][j]
            if not isinstance(value, (int, float)):
                raise ValueError(f"{name} {fiscal_year}: GDP cell holds {value!r}")
            out.append(
                {
                    "block": name,
                    "fiscal_year": fiscal_year,
                    "flag": flag,
                    "gdp_mn_npr": float(value),
                    "table_vintage": vintage,
                }
            )

    check_reconciliation(out)
    return out, vintage


def check_reconciliation(records: list[dict[str, Any]]) -> None:
    by_year: dict[str, dict[str, float]] = {}
    for r in records:
        by_year.setdefault(r["fiscal_year"], {})[r["block"]] = r["gdp_mn_npr"]
    for fiscal_year, values in by_year.items():
        national = values["Total GVA"]
        provincial = sum(v for k, v in values.items() if k != "Total GVA")
        if abs(provincial - national) > max(1.0, national * 1e-6):
            raise ValueError(
                f"{fiscal_year}: provinces sum to Rs {provincial:,.1f}M "
                f"against a national Rs {national:,.1f}M"
            )
    newest = max(by_year)
    low, high = NATIONAL_GDP_MN_RANGE
    if not low <= by_year[newest]["Total GVA"] <= high:
        raise ValueError(
            f"national GDP {newest} is Rs {by_year[newest]['Total GVA']:,.0f}M, "
            f"outside Rs {low:,}M..{high:,}M -- a unit or layout change, look at the file"
        )


@dlt.resource(name="provincial_gdp", write_disposition="replace")
def provincial_gdp() -> Iterator[dict[str, Any]]:
    """GDP at producers' prices, current prices, million rupees: one row per
    (fiscal year, province or national block)."""
    url = resolve_file_url()
    content = http.get(url, what="NRB Provincial GDP workbook", timeout=300).content
    records, vintage = read_table(content)
    logger.info("NRB provincial GDP %s: %d rows from %s", vintage, len(records), url)
    for r in records:
        yield {**r, "source_url": url}


@dlt.source(name="nrb_provincial_gdp")
def nrb_provincial_gdp_source():
    return [provincial_gdp()]

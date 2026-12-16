"""Federal money actually released to Nepal's 753 local governments, from FCGO.

The Financial Comptroller General Office publishes an annual consolidated
financial statement (एकीकृत वित्तीय विवरण) covering the federal, province and
local governments. Its annex 2.12 is the federal ledger by budget sub-head.
That ledger's local-government section has one row per local government,
keyed by the same eight-digit MoF code as the transfer book, with: original
budget, virement in and out, net budget, amount released (निकासा), amount
spent (खर्च), unspent budget, and source transfer in and out.

What we publish is the RELEASE, as status 'actual' (ADR-0011): the money
that actually left the federal treasury for each local government, set
against the allocation the MoF book records for the same flow. For a grant,
released and spent are the same number, since the federal government spends
a transfer by releasing it.

Rows are read by code, which survives the PDF's legacy font, and reach the
spine through transform/seeds/mof_budget_code_crosswalk.csv. Nothing here
reads a name.

Shape guards, each a raise rather than a warning:

- exactly 753 codes, one row each;
- every row satisfies the ledger's identities (net = original + virement in
  - virement out + source in - source out; unspent = net - spent);
- the released total equals the figure printed in a different annex of the
  same statement (3.5), so a ledger that lost a page fails;
- the original-budget total is within 0.1% of the MoF book's total for the
  same year, a figure published by a different office.

Only 2081/82 is ingested. In the 2080/81 statement the ledger pages are
scanned images with no text layer, and 2079/80 needs a cited fiscal-year
date that np_fiscal_years does not hold yet.
"""

from __future__ import annotations

import io
import logging
import re
import time
from collections.abc import Iterator
from dataclasses import dataclass
from typing import Any

import dlt

from ingestion import http

logger = logging.getLogger(__name__)

CDN = "https://giwmscdnone.gov.np/media/pdf_upload/"

# Listed on https://fcgo.gov.np/category/con-fin-statements/
STATEMENTS = {
    "2081/82": CDN + "2081.82_tqnktsw_kjmqech.pdf",
}

REQUEST_PAUSE_SECONDS = 10  # fcgo.gov.np and mof.gov.np ask for Crawl-delay: 10
EXPECTED_UNITS = 753

COLUMNS = (
    "original_budget",
    "virement_in",
    "virement_out",
    "net_budget",
    "released",
    "spent",
    "unspent",
    "source_transfer_in",
    "source_transfer_out",
)

# Rupees. The released total is printed in annex 3.5 of the same statement
# (पालिका अनुसारको बजेट र वित्तीय हस्तान्तरणको विवरण); the original budget is
# the MoF transfer book's grand total, Rs 3,124,261 lakh.
EXPECTED_TOTALS = {
    "2081/82": {
        "released": (272_607_525_832.37, 1.0),
        "original_budget": (312_426_100_000, 312_426_100_000 * 0.001),
    },
}

ROW = re.compile(r"^\s*\d+\s+(801\d{5})\s+(.*)$")
# Amounts always carry two decimals. Adjacent cells are sometimes printed
# with no space between them ("12,305,583.000.00"), which this still splits.
AMOUNT = re.compile(r"-?\d[\d,]*\.\d{2}")


@dataclass(frozen=True)
class Row:
    code: str
    amounts: tuple[float, ...]

    def __getitem__(self, column: str) -> float:
        return self.amounts[COLUMNS.index(column)]


def parse(pages: list[str], expected: int = EXPECTED_UNITS) -> list[Row]:
    rows: dict[str, Row] = {}
    for text in pages:
        for line in text.split("\n"):
            m = ROW.match(line)
            if not m:
                continue
            amounts = [float(a.replace(",", "")) for a in AMOUNT.findall(m.group(2))]
            if len(amounts) != len(COLUMNS):
                continue
            code = m.group(1)
            if code in rows:
                raise ValueError(f"code {code} appears twice in the ledger")
            rows[code] = Row(code, tuple(amounts))
    out = sorted(rows.values(), key=lambda r: r.code)
    check_identities(out, expected)
    return out


def check_identities(rows: list[Row], expected: int = EXPECTED_UNITS) -> None:
    if len(rows) != expected:
        raise ValueError(f"ledger has {len(rows)} local-government rows, expected {expected}")
    for r in rows:
        net = (
            r["original_budget"]
            + r["virement_in"]
            - r["virement_out"]
            + r["source_transfer_in"]
            - r["source_transfer_out"]
        )
        if abs(net - r["net_budget"]) >= 1:
            raise ValueError(f"{r.code}: net budget {r['net_budget']} is not {net}")
        if abs(r["net_budget"] - r["spent"] - r["unspent"]) >= 1:
            raise ValueError(f"{r.code}: net budget minus spent is not the unspent budget")
        if r["released"] < 0 or r["released"] > r["net_budget"] + 1:
            raise ValueError(f"{r.code}: released {r['released']} outside 0..net budget")


def check_totals(fiscal_year: str, rows: list[Row]) -> None:
    for column, (want, tolerance) in EXPECTED_TOTALS[fiscal_year].items():
        got = sum(r[column] for r in rows)
        if abs(got - want) > tolerance:
            raise ValueError(f"{fiscal_year} {column} totals Rs {got:,.2f}, stated Rs {want:,.2f}")


def read_statement(data: bytes) -> list[Row]:
    from pypdf import PdfReader

    return parse([p.extract_text() or "" for p in PdfReader(io.BytesIO(data)).pages])


@dlt.resource(name="local_releases", write_disposition="replace")
def local_releases() -> Iterator[dict[str, Any]]:
    """One row per (fiscal year, local government), amounts in rupees."""
    statements: dict[str, list[Row]] = {}
    for n, (fiscal_year, url) in enumerate(STATEMENTS.items()):
        if n:
            time.sleep(REQUEST_PAUSE_SECONDS)
        data = http.get(url, what=f"FCGO statement {fiscal_year}", timeout=300).content
        rows = read_statement(data)
        check_totals(fiscal_year, rows)
        statements[fiscal_year] = rows
        logger.info("FCGO %s: %d local governments", fiscal_year, len(rows))

    # Only after every statement has passed: a failure part-way yields nothing.
    for fiscal_year, rows in statements.items():
        for r in rows:
            yield {
                "fiscal_year": fiscal_year,
                "budget_code": r.code,
                "source_url": STATEMENTS[fiscal_year],
                **dict(zip(COLUMNS, r.amounts, strict=True)),
            }


@dlt.source(name="fcgo_statements")
def fcgo_statements_source():
    return [local_releases()]

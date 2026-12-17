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

A second resource, local_accounts, reads the same statement's schedule 4.1
(अनुसुची-४.१): each local government's own consolidated-fund account --
opening balance, own revenue and revenue sharing, grants received from the
federal and province governments, total receipts, total expenditure and
closing balance. This is what local governments themselves spent, which
the federal ledger above cannot say.

Schedule 4.1 carries no code: each row is a serial number, a name and a
district, set in a legacy font that the text layer garbles (and garbles
differently from page to page), so its names are never read for identity.
Rows reach MoF codes through transform/seeds/fcgo_local_account_crosswalk.csv,
keyed by (fiscal year, serial) and built offline -- see that seed's schema
entry for how each row was settled. Shape guards here:

- exactly 753 serials, 1..753, one row each;
- every row satisfies the schedule's identities: subtotal = opening balance
  + the revenue cells; total receipts = subtotal + federal + province
  grants; closing balance = total receipts - total expenditure;
- column sums equal the schedule's printed totals, which FCGO prints partly
  in E-notation (४.३७३९८E११), so to the six figures it prints.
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


# --------------------------------------------------- schedule 4.1: accounts

DEVANAGARI_DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")
SCHEDULE_MARK = "अनुसुची-४.१"
# A row starts with its serial and a name; numeric continuation lines also
# start with digits but are followed by another digit, not a letter.
ROW_START = re.compile(r"^[०-९]{1,3} [^०-९\s-]")
# serial, name, district, then 11 or 12 amounts on ONE line: amounts are
# separated by spaces only, so a row can never swallow the next line's
# numbers (the printed total sits directly under row 753). The name may wrap
# before its comma, and the district onto a parenthetical line of its own
# ("नवलपरासी (बर्दघाट सुस्ता पूर्व)"); both are joined with spaces.
ACCOUNT_ROW = re.compile(
    r"^([०-९]{1,3}) ([^,]+),\s*([^०-९-]+?)\s*"
    r"((?:-?[०-९][०-९,]*\.?[०-९]*)(?: +-?[०-९][०-९,]*\.?[०-९]*){10,11})(?![०-९.,])"
)
TOTAL_LINE = re.compile(r"^(.*)जम्मा\s*$")
ACCOUNT_FIELDS = (
    "opening_balance",
    "own_and_shared_revenue",
    "subtotal",
    "federal_grants",
    "province_grants",
    "total_receipts",
    "total_expenditure",
    "closing_balance",
)

# Printed under the schedule, in rupees, as FCGO prints them: some cells in
# E-notation with six significant figures, so compared to that precision.
EXPECTED_ACCOUNT_TOTALS = {
    "2081/82": {
        "total_expenditure": 4.37398e11,
        "total_receipts": 4.92122e11,
        "federal_grants": 2.72144e11,
    },
}


def _amount(token: str) -> float:
    token = token.translate(DEVANAGARI_DIGITS).replace(",", "")
    return float(token.rstrip(".") or 0)


@dataclass(frozen=True)
class Account:
    serial: int
    district_text: str
    name_text: str
    values: dict[str, float]


def _account(m: re.Match[str]) -> Account:
    nums = [_amount(t) for t in m.group(4).split()]
    opening, revenue, tail = nums[0], nums[1:-6], nums[-6:]
    subtotal, federal, province, receipts, spent, closing = tail
    values = {
        "opening_balance": opening,
        # Own revenue, its adjustment, revenue sharing, public participation
        # and other. A blank cell drops out of the text layer, so the five
        # cannot be told apart reliably -- only their sum is kept.
        "own_and_shared_revenue": sum(revenue),
        "subtotal": subtotal,
        "federal_grants": federal,
        "province_grants": province,
        "total_receipts": receipts,
        "total_expenditure": spent,
        "closing_balance": closing,
    }
    serial = int(m.group(1).translate(DEVANAGARI_DIGITS))
    for label, got, want in (
        ("subtotal", subtotal, opening + sum(revenue)),
        ("total receipts", receipts, subtotal + federal + province),
        ("closing balance", closing, receipts - spent),
    ):
        if abs(got - want) >= 1:
            raise ValueError(f"schedule 4.1 row {serial}: {label} {got} is not {want}")
    return Account(serial, " ".join(m.group(3).split()), " ".join(m.group(2).split()), values)


def parse_accounts(pages: list[str], expected: int = EXPECTED_UNITS) -> list[Account]:
    """Schedule 4.1 rows, from the page that carries its mark onwards."""
    start = next((i for i, t in enumerate(pages) if SCHEDULE_MARK in t), None)
    if start is None:
        raise ValueError(f"no page carries {SCHEDULE_MARK!r}")
    rows: dict[int, Account] = {}
    for text in pages[start:]:
        buffer: list[str] = []
        for line in text.split("\n") + [""]:
            line = line.strip()
            if (ROW_START.match(line) or TOTAL_LINE.match(line) or not line) and buffer:
                m = ACCOUNT_ROW.match("\n".join(buffer))
                if m:
                    a = _account(m)
                    if a.serial in rows:
                        raise ValueError(f"schedule 4.1 serial {a.serial} appears twice")
                    rows[a.serial] = a
                buffer = []
            if ROW_START.match(line):
                buffer = [line]
            elif buffer and line:
                buffer.append(line)
        if expected in rows:
            break
    if sorted(rows) != list(range(1, expected + 1)):
        missing = sorted(set(range(1, expected + 1)) - set(rows))
        raise ValueError(
            f"schedule 4.1 has {len(rows)} rows, expected {expected}; missing {missing[:10]}"
        )
    return [rows[k] for k in sorted(rows)]


def check_account_totals(fiscal_year: str, rows: list[Account]) -> None:
    for column, want in EXPECTED_ACCOUNT_TOTALS[fiscal_year].items():
        got = sum(r.values[column] for r in rows)
        if abs(got - want) > want * 1e-5:
            raise ValueError(
                f"{fiscal_year} schedule 4.1 {column} sums to Rs {got:,.0f}, printed Rs {want:,.0f}"
            )


def read_statement(data: bytes) -> list[Row]:
    return parse(_pages(data))


def _pages(data: bytes) -> list[str]:
    from pypdf import PdfReader

    return [p.extract_text() or "" for p in PdfReader(io.BytesIO(data)).pages]


_PAGES: dict[str, list[str]] = {}


def statement_pages() -> dict[str, list[str]]:
    """Every statement's page text, fetched once per run for both resources."""
    for n, (fiscal_year, url) in enumerate(STATEMENTS.items()):
        if fiscal_year in _PAGES:
            continue
        if n:
            time.sleep(REQUEST_PAUSE_SECONDS)
        data = http.get(url, what=f"FCGO statement {fiscal_year}", timeout=300).content
        _PAGES[fiscal_year] = _pages(data)
    return _PAGES


@dlt.resource(name="local_releases", write_disposition="replace")
def local_releases() -> Iterator[dict[str, Any]]:
    """One row per (fiscal year, local government), amounts in rupees."""
    statements: dict[str, list[Row]] = {}
    for fiscal_year, pages in statement_pages().items():
        rows = parse(pages)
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


@dlt.resource(name="local_accounts", write_disposition="replace")
def local_accounts() -> Iterator[dict[str, Any]]:
    """Schedule 4.1: one row per (fiscal year, serial), amounts in rupees.
    The garbled name and district are kept for review, never joined on."""
    statements: dict[str, list[Account]] = {}
    for fiscal_year, pages in statement_pages().items():
        rows = parse_accounts(pages)
        check_account_totals(fiscal_year, rows)
        statements[fiscal_year] = rows
        logger.info("FCGO %s schedule 4.1: %d local governments", fiscal_year, len(rows))

    for fiscal_year, rows in statements.items():
        for r in rows:
            yield {
                "fiscal_year": fiscal_year,
                "serial": r.serial,
                "name_text": r.name_text,
                "district_text": r.district_text,
                "source_url": STATEMENTS[fiscal_year],
                **r.values,
            }


@dlt.source(name="fcgo_statements")
def fcgo_statements_source():
    return [local_releases(), local_accounts()]

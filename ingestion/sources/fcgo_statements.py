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

The ledger is read for 2079/80 and 2081/82 (LEDGER_YEARS). In the 2080/81
statement its pages are scanned images with no text layer, so that year has
no release. 2079/80 prints the same nine columns in another order, source
transfers before net budget (LEDGER_COLUMNS); its 753 codes sit on pages
109-131, and the other 801 codes later in the statement belong to tables
with fewer amounts, which the nine-amount rule already skips.

A second resource, local_accounts, reads the same statement's schedule 4.1
(अनुसुची-४.१): each local government's own consolidated-fund account --
opening balance, own revenue and revenue sharing, grants received from the
federal and province governments, total receipts, total expenditure and
closing balance. This is what local governments themselves spent, which
the federal ledger above cannot say.

Schedule 4.1 is read for 2079/80, 2080/81 and 2081/82. It carries no
code: each row is a serial number, a name and a district, set in a legacy
font that the text layer garbles (and garbles differently from page to
page), so its names are never read for identity. Rows reach MoF codes
through transform/seeds/fcgo_local_account_crosswalk.csv, keyed by (fiscal
year, serial) and built offline -- see that seed's schema entry for how each
row was settled. The three years print the schedule differently: Devanagari
amounts with "name, district" in 2081/82; ASCII amounts, no comma, a serial
sometimes alone on its line, negatives sometimes in parentheses, and the
heading spelt अनुसूची in the earlier two. One parser takes all of it.
Shape guards here:

- exactly 753 serials, 1..753, one row each;
- every row satisfies the schedule's identities: subtotal = opening balance
  + the revenue cells; total receipts = subtotal + federal + province
  grants; closing balance = total receipts - total expenditure;
- column sums equal the schedule's printed totals, which FCGO prints partly
  in E-notation (४.३७३९८E११), so to the six figures it prints.

A third resource, province_functions, reads the province chapter's annex
2.7 (सेवा तथा कार्यगत बजेट खर्चको प्रदेशगत विवरण): what each of the seven
province governments spent in the year, by function of government on the
COFOG classification -- ten divisions (01 general public services ... 10
social protection), the groups within each, and a total. It is read for
2079/80, 2080/81 and 2081/82. The older statements on FCGO's list cannot be
read: 2076/77 and 2078/79 are scanned images with no text layer, and
2077/78 is set in a legacy font whose text layer spells digits as letters.

The annex is read in pypdf's layout mode, which also straightens 2080/81's
rotated pages. A row is a COFOG code and eight amounts, seven provinces in
the constitutional order and their total; an amount the layout puts on the
next line is joined to its row by column. Provinces are columns, never
names: the header labels are garbled differently from page to page, so only
the first two, which every year prints cleanly, are checked, and columns
reach P-codes through transform/seeds/fcgo_province_crosswalk.csv. Shape
guards, each a raise:

- every row has exactly eight amounts, and a page whose rows carry more
  (annex 2.5 splits the same rows into current and capital) is not this
  table;
- every row's seven provinces sum to its total; each division's groups sum
  to the division; the divisions sum to the printed grand total, in every
  column, so a lost row or page fails;
- each province's total equals its total spending printed in a different
  annex of the same statement (spending by economic heading), less what it
  spent acquiring financial assets, which COFOG leaves out: in 2079/80
  Bagmati lent Rs 600M to public enterprises (heading 32142), and that is
  the whole of the gap between the two tables.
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
    "2079/80": CDN + "ab-2079-80_t7qdsfb.pdf",
    "2080/81": CDN + "ab-2080-81_bynkkcj.pdf",
    "2081/82": CDN + "2081.82_tqnktsw_kjmqech.pdf",
}
# Years whose federal ledger (annex 2.12) is read; see the module docstring.
LEDGER_YEARS = ("2079/80", "2081/82")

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

# The order each year prints the ledger's columns in.
LEDGER_COLUMNS = {
    "2079/80": (
        "original_budget",
        "virement_in",
        "virement_out",
        "source_transfer_in",
        "source_transfer_out",
        "net_budget",
        "released",
        "spent",
        "unspent",
    ),
    "2081/82": COLUMNS,
}

# Rupees. The released total is printed in annex 3.5 of the same statement
# (पालिका अनुसारको बजेट र वित्तीय हस्तान्तरणको विवरण); the original budget is
# the MoF transfer book's grand total, Rs 3,124,261 lakh.
# For 2079/80 the released total is printed on six pages of its statement
# (66, 82, 84, 157, 161, 187), and the original budget is the MoF transfer
# book's grand total, Rs 3,003,716 lakh.
EXPECTED_TOTALS = {
    "2079/80": {
        "released": (297_696_067_403.04, 1.0),
        "original_budget": (300_371_600_000, 300_371_600_000 * 0.001),
    },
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


def parse(
    pages: list[str],
    expected: int = EXPECTED_UNITS,
    printed: tuple[str, ...] = COLUMNS,
) -> list[Row]:
    """Read the ledger whose columns are printed in `printed` order.

    Rows come back in COLUMNS order whatever the printed order, so nothing
    downstream needs to know which year it is reading.
    """
    if sorted(printed) != sorted(COLUMNS):
        raise ValueError(f"printed columns {printed} are not a reordering of COLUMNS")
    order = [printed.index(c) for c in COLUMNS]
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
            rows[code] = Row(code, tuple(amounts[i] for i in order))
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


# Archived annex 2.12 rows (release, net budget in NPR), keyed by MoF code.
# Include both kinds of outlier: releases above the initial allocation and
# releases above total local spending. National totals cannot detect row swaps.
def check_releases(fiscal_year: str, rows: list[Row]) -> None:
    expected = {
        "2079/80": {
            "80102317": (298_220_200, 305_143_000),
            "80106312": (214_236_720, 223_716_000),
        },
        "2081/82": {
            "80101120": (313_507_417, 325_813_000),
            "80101131": (688_520_684.16, 826_926_500),
            "80102121": (292_929_496.22, 383_159_500),
            "80102352": (150_486_530, 213_371_000),
        },
    }
    ledger = {r.code: (r["released"], r["net_budget"]) for r in rows}
    for code, pair in expected.get(fiscal_year, {}).items():
        if ledger.get(code) != pair:
            raise ValueError(f"{fiscal_year} {code}: expected release and net budget {pair}")


# --------------------------------------------------- schedule 4.1: accounts

DEVANAGARI_DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")
# The schedule's heading, alone on its line. Both spellings are printed;
# matched whole so that schedule 4.1.2's heading does not start the scan.
SCHEDULE_MARKS = ("अनुसुची-४.१", "अनुसूची-४.१")
# A row starts with its serial, then a name -- or the serial alone, with the
# name on the next line (2079/80, 2080/81). Numeric continuation lines also
# start with digits but are followed by another digit.
ROW_START = re.compile(r"^[०-९]{1,3}(?: [^०-९\d\s-]|$)")
# Amounts in Devanagari or ASCII digits, comma-grouped or not.
_AMOUNT = r"-?[\d०-९][\d०-९,]*\.?[\d०-९]*"
# serial, name and district, then 11 or 12 amounts on ONE line: amounts are
# separated by spaces only, so a row can never swallow the next line's
# numbers (the printed total sits directly under row 753). The name and the
# district may wrap, and the district onto a parenthetical line of its own
# ("नवलपरासी (बर्दघाट सुस्ता पूर्व)"); all are joined with spaces.
ACCOUNT_ROW = re.compile(
    rf"^([०-९]{{1,3}})\s+([^\d०-९]+?)\s*({_AMOUNT}(?: +{_AMOUNT}){{10,11}})(?![\d०-९.,])"
)
# A negative printed in parentheses, "(२००.००)".
PARENTHESISED = re.compile(r"\(([\d०-९][\d०-९,]*\.?[\d०-९]*)\)")
# The printed totals: amounts, then "total" -- spelt जम्मा, or जʃा in the
# 2079/80 font's text layer.
TOTAL_LINE = re.compile(r"^(.*)(जम्मा|जʃा)\s*$")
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
    "2079/80": {
        "total_expenditure": 453_817_729_787.82,
        "total_receipts": 532_462_130_227.64,
        "federal_grants": 293_546_648_090.23,
    },
    "2080/81": {
        "total_expenditure": 423_790_272_385.53,
        "total_receipts": 484_298_327_205.67,
        "federal_grants": 262_493_126_805.93,
    },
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
    nums = [_amount(t) for t in m.group(3).split()]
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
    name, _, district = m.group(2).partition(",")
    for label, got, want in (
        ("subtotal", subtotal, opening + sum(revenue)),
        ("total receipts", receipts, subtotal + federal + province),
        ("closing balance", closing, receipts - spent),
    ):
        if abs(got - want) >= 1:
            raise ValueError(f"schedule 4.1 row {serial}: {label} {got} is not {want}")
    return Account(serial, " ".join(district.split()), " ".join(name.split()), values)


def parse_accounts(pages: list[str], expected: int = EXPECTED_UNITS) -> list[Account]:
    """Schedule 4.1 rows, from the first page carrying its heading that yields
    the whole schedule. A heading can recur on an unrelated page (2080/81
    prints it over another table on page 197), so each candidate is tried in
    order and a candidate that fails its identities or its row count is
    passed over; if every one fails, the last failure is raised."""
    starts = [
        i
        for i, t in enumerate(pages)
        if any(line.strip() in SCHEDULE_MARKS for line in t.split("\n"))
    ]
    if not starts:
        raise ValueError(f"no page carries a line reading {SCHEDULE_MARKS}")
    failure: ValueError | None = None
    for start in starts:
        try:
            return _parse_accounts_from(pages[start:], expected)
        except ValueError as e:
            failure = e
    assert failure is not None
    raise failure


def _parse_accounts_from(pages: list[str], expected: int) -> list[Account]:
    rows: dict[int, Account] = {}
    for text in pages:
        buffer: list[str] = []
        for line in text.split("\n") + [""]:
            line = line.strip()
            if (ROW_START.match(line) or TOTAL_LINE.match(line) or not line) and buffer:
                m = ACCOUNT_ROW.match(PARENTHESISED.sub(r"-\1", " ".join(buffer)))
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


def check_expenditures(fiscal_year: str, rows: list[Account]) -> None:
    """Check the schedule 4.1 serials where releases exceeded total local spending."""
    by_serial = {r.serial: r.values["total_expenditure"] for r in rows}
    checks = {
        "2079/80": {172: 278_616_948.51, 625: 165_459_609.14},
        "2081/82": {178: 258_582_942.82, 186: 133_299_458},
    }
    for serial, amount in checks.get(fiscal_year, {}).items():
        if by_serial.get(serial) != amount:
            raise ValueError(f"{fiscal_year} schedule 4.1 row {serial}: expected Rs {amount}")


# ------------------------------------------- annex 2.7: province by function

# Years whose annex 2.7 is read; see the module docstring.
PROVINCE_YEARS = ("2079/80", "2080/81", "2081/82")
PROVINCE_COLUMNS = 7
# COFOG codes: a division ("04") or a group within it ("04.5").
COFOG_ROW = re.compile(r"^\s*(?:(0[1-9]|10)(?:\.(\d))?\s|(कु\s?ल\s*ज\S*मा)(?:\s|$))")
COFOG_AMOUNT = re.compile(r"-?\d[\d,]*\.\d{2}")
GROUP_CODE_LINE = re.compile(r"(?m)^\s*(0[1-9]|10)\.\d\s")
# The two header labels every year prints in clean Unicode; the rest are
# garbled, differently from page to page, and are not read.
HEADER_START = ("कोशी", "मधेश")

# Rupees, Koshi to Sudurpashchim then the total: total spending printed in
# the province chapter's annex of spending by economic heading (2079/80 p.
# 348, 2080/81 p. 347, 2081/82 p. 371), and what each province spent on
# financial assets, which COFOG does not classify (2079/80 p. 326: Bagmati,
# heading 32142, loans to public enterprises).
EXPECTED_PROVINCE_TOTALS = {
    "2079/80": (
        30_757_781_526.72,
        26_869_870_501.53,
        46_861_969_379.77,
        23_614_883_231.65,
        30_244_154_930.83,
        22_266_875_862.58,
        24_063_094_937.73,
        204_678_630_370.81,
    ),
    "2080/81": (
        28_027_532_922.78,
        24_544_930_324.62,
        44_513_202_621.83,
        22_206_115_533.70,
        26_436_693_212.50,
        19_868_208_137.85,
        18_513_577_286.92,
        184_110_260_040.20,
    ),
    "2081/82": (
        28_182_907_392.78,
        31_233_604_831.42,
        46_403_310_635.13,
        22_892_246_073.45,
        27_891_013_542.32,
        19_997_464_301.61,
        22_202_554_724.84,
        198_803_101_501.55,
    ),
}
FINANCIAL_ASSETS = {
    "2079/80": (0, 0, 600_000_000.00, 0, 0, 0, 0, 600_000_000.00),
}


@dataclass(frozen=True)
class FunctionRow:
    code: str  # "01", "01.1", ... or "total"
    amounts: tuple[float, ...]  # seven provinces, then their total


def _function_rows(texts: list[str]) -> list[FunctionRow]:
    """Rows of annex 2.7 from its pages' layout text. A row opens at a code
    (or the grand-total label) and takes the amounts on that line and the
    lines after it until the next row; they are ordered by where they end
    on the line, which is their column."""
    rows: list[FunctionRow] = []
    code: str | None = None
    cells: list[tuple[int, float]] = []

    def close() -> None:
        if code is None:
            return
        if len(cells) != PROVINCE_COLUMNS + 1:
            raise ValueError(f"annex 2.7 row {code} has {len(cells)} amounts, expected 8")
        rows.append(FunctionRow(code, tuple(v for _, v in sorted(cells))))

    for text in texts:
        for line in text.split("\n"):
            m = COFOG_ROW.match(line)
            start = 0
            if m:
                close()
                if m.group(1):
                    code = m.group(1) + (f".{m.group(2)}" if m.group(2) else "")
                else:
                    code = "total"
                cells = []
                start = m.end()
            if code is None:
                continue
            for a in COFOG_AMOUNT.finditer(line, start):
                cells.append((a.end(), float(a.group().replace(",", ""))))
            if code == "total" and len(cells) >= PROVINCE_COLUMNS + 1:
                close()
                return rows
    close()
    return rows


def check_functions(rows: list[FunctionRow], min_divisions: int = 9) -> None:
    by_code = {}
    for r in rows:
        if r.code in by_code:
            raise ValueError(f"annex 2.7 code {r.code} appears twice")
        by_code[r.code] = r
        if abs(sum(r.amounts[:-1]) - r.amounts[-1]) >= 1:
            raise ValueError(f"annex 2.7 row {r.code}: provinces do not sum to the total")
    if "total" not in by_code:
        raise ValueError("annex 2.7 has no grand-total row")
    divisions = [c for c in by_code if len(c) == 2]
    if len(divisions) < min_divisions:
        raise ValueError(f"annex 2.7 has {len(divisions)} COFOG divisions, expected 9 or 10")
    for k in range(PROVINCE_COLUMNS + 1):
        for d in divisions:
            groups = [r.amounts[k] for c, r in by_code.items() if c.startswith(d + ".")]
            if abs(sum(groups) - by_code[d].amounts[k]) >= 1:
                raise ValueError(f"annex 2.7 division {d}, column {k + 1}: groups do not sum")
        got = sum(by_code[d].amounts[k] for d in divisions)
        if abs(got - by_code["total"].amounts[k]) >= 1:
            raise ValueError(f"annex 2.7 column {k + 1}: divisions do not sum to the total")
    orphans = [c for c in by_code if len(c) == 4 and c[:2] not in by_code]
    if orphans:
        raise ValueError(f"annex 2.7 groups without their division: {orphans}")


def check_province_totals(fiscal_year: str, rows: list[FunctionRow]) -> None:
    total = next(r for r in rows if r.code == "total").amounts
    printed = EXPECTED_PROVINCE_TOTALS[fiscal_year]
    financial = FINANCIAL_ASSETS.get(fiscal_year, (0,) * (PROVINCE_COLUMNS + 1))
    for k, (got, spent, fin) in enumerate(zip(total, printed, financial, strict=True)):
        if abs(got - (spent - fin)) >= 1:
            raise ValueError(
                f"{fiscal_year} annex 2.7 column {k + 1} totals Rs {got:,.2f}; total spending"
                f" printed elsewhere is Rs {spent:,.2f}, less Rs {fin:,.2f} of financial assets"
            )


def parse_functions(pages: list[str], layout: Any, min_divisions: int = 9) -> list[FunctionRow]:
    """Annex 2.7, from the first candidate page whose run of pages yields
    the whole table. `layout(i)` gives page i's layout text. Candidates are
    pages whose plain text carries COFOG group codes under a header that
    starts with Koshi and Madhesh; each is tried with up to three pages
    after it, and one that fails its shape is passed over."""
    candidates = [
        i
        for i, t in enumerate(pages)
        if len(GROUP_CODE_LINE.findall(t)) >= 5 and all(h in t for h in HEADER_START)
    ]
    failure: ValueError | None = None
    for start in candidates:
        texts = [layout(i) for i in range(start, min(start + 4, len(pages)))]
        header = next(
            (
                re.split(r"\s{2,}", line.strip())
                for line in texts[0].split("\n")
                if HEADER_START[0] in line
            ),
            [],
        )
        try:
            if tuple(header[:2]) != HEADER_START or len(header) != PROVINCE_COLUMNS + 1:
                raise ValueError(f"annex 2.7 header reads {header}")
            rows = _function_rows(texts)
            check_functions(rows, min_divisions)
            return rows
        except ValueError as e:
            failure = e
    raise failure or ValueError("no page looks like annex 2.7")


def read_statement(data: bytes) -> list[Row]:
    return parse(_pages(data))


def _pages(data: bytes) -> list[str]:
    from pypdf import PdfReader

    return [p.extract_text() or "" for p in PdfReader(io.BytesIO(data)).pages]


_PAGES: dict[str, list[str]] = {}
_DATA: dict[str, bytes] = {}


def statement_pages() -> dict[str, list[str]]:
    """Every statement's page text, fetched once per run for all resources."""
    for n, (fiscal_year, url) in enumerate(STATEMENTS.items()):
        if fiscal_year in _PAGES:
            continue
        if n:
            time.sleep(REQUEST_PAUSE_SECONDS)
        data = http.get(url, what=f"FCGO statement {fiscal_year}", timeout=300).content
        _DATA[fiscal_year] = data
        _PAGES[fiscal_year] = _pages(data)
    return _PAGES


def _layout(data: bytes) -> Any:
    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(data))
    return lambda i: reader.pages[i].extract_text(extraction_mode="layout") or ""


@dlt.resource(name="local_releases", write_disposition="replace")
def local_releases() -> Iterator[dict[str, Any]]:
    """One row per (fiscal year, local government), amounts in rupees."""
    statements: dict[str, list[Row]] = {}
    for fiscal_year, pages in statement_pages().items():
        if fiscal_year not in LEDGER_YEARS:
            continue
        rows = parse(pages, printed=LEDGER_COLUMNS[fiscal_year])
        check_totals(fiscal_year, rows)
        check_releases(fiscal_year, rows)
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
        check_expenditures(fiscal_year, rows)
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


@dlt.resource(name="province_functions", write_disposition="replace")
def province_functions() -> Iterator[dict[str, Any]]:
    """Annex 2.7: one row per (fiscal year, COFOG code, province column),
    amounts in rupees. Column 1-7 is a province in constitutional order and
    reaches a P-code through the crosswalk seed; the total column is not
    kept, since it is the sum of the seven."""
    statements: dict[str, list[FunctionRow]] = {}
    pages = statement_pages()
    for fiscal_year in PROVINCE_YEARS:
        rows = parse_functions(pages[fiscal_year], _layout(_DATA[fiscal_year]))
        check_province_totals(fiscal_year, rows)
        statements[fiscal_year] = rows
        logger.info("FCGO %s annex 2.7: %d COFOG rows", fiscal_year, len(rows))

    for fiscal_year, rows in statements.items():
        for r in rows:
            for column in range(PROVINCE_COLUMNS):
                yield {
                    "fiscal_year": fiscal_year,
                    "cofog_code": r.code,
                    "province_column": column + 1,
                    "amount": r.amounts[column],
                    "source_url": STATEMENTS[fiscal_year],
                }


@dlt.source(name="fcgo_statements")
def fcgo_statements_source():
    return [local_releases(), local_accounts(), province_functions()]

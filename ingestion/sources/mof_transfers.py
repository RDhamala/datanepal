"""Federal grants to Nepal's 753 local governments, from MoF's transfer book.

The Ministry of Finance publishes an annual intergovernmental fiscal transfer
book (अन्तर सरकारी वित्तीय हस्तान्तरण) with the budget speech. For every local
government it gives the equalization grant in its minimum, formula and
performance parts, and the conditional, special and complementary grants,
split into current and capital: fourteen amounts in Rs lakh, keyed by MoF's
eight-digit code.

These are ALLOCATIONS, not spending (ADR-0011). What a local government
actually receives is reported later by FCGO and differs by design.

The books are PDFs set in a legacy font that garbles Devanagari names, so rows
are read by their code, which survives intact, and reach the spine through
transform/seeds/mof_budget_code_crosswalk.csv. Nothing here reads a name.

Shape guards, each a raise rather than a warning, because a partial book would
under-report every local government's grant without any error:

- exactly 753 codes in each book, and the same 753 in every book;
- every row's fourteen amounts satisfy the book's own identities;
- each book's grant totals equal the figures stated independently of the
  book (EXPECTED_TOTALS_LAKH), so a book that agrees with itself but has lost
  a page still fails.

The 2079/80 and 2080/81 books print each row on one line rather than one
token per line, and are read by parse_lines. 2079/80 prints codes with a
ninth digit (801011013 for 80101101), always 3. 2080/81's text layer splits
an amount in two on 19 rows ("1 1,00" for "11,00"); the split is undone only
where exactly one rejoining satisfies all six of the row's identities, so a
split is repaired by the book's own arithmetic, never guessed.

The 2083/84 book is not ingested: its PDF's font carries no text mapping and
it cannot be read at all.
"""

from __future__ import annotations

import io
import itertools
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

# Listed on https://mof.gov.np/category/inter-government-financial-transfer/
BOOKS = {
    "2079/80": CDN
    + "%E0%A4%85%E0%A4%A8%E0%A5%8D%E0%A4%A4%E0%A4%B0%20%E0%A4%B8%E0%A4%B0%E0%A4%95%E0%A"
    "4%BE%E0%A4%B0%E0%A5%80%20%E0%A4%B5%E0%A4%BF%E0%A4%A4%E0%A5%8D%E0%A4%A4%E0%A5%80%"
    "E0%A4%AF%20%E0%A4%B9%E0%A4%B8%E0%A5%8D%E0%A4%A4%E0%A4%BE%E0%A4%A8%E0%A5%8D%E0%A4"
    "%A4%E0%A4%B0%E0%A4%A3%20%E0%A5%A8%E0%A5%A6%E0%A5%AD%E0%A5%AF-%E0%A5%AE%E0%A5%A6_"
    "evp65cw.pdf",
    "2080/81": CDN + "1685431681_Fiscal%20Transfer%202080_wo3vvdq.pdf",
    "2081/82": CDN + "1717162262_%E0%A4%85%E0%A4%A8%E0%A5%8D%E0%A4%A4%E0%A4%B0%20%E0%A4%B8%E0%A4%B0"
    "%E0%A4%95%E0%A4%BE%E0%A4%B0%E0%A5%80%20%E0%A4%B5%E0%A4%BF%E0%A4%A4%E0%A5%8D%E0%A4"
    "%A4%E0%A5%80%E0%A4%AF%20%E0%A4%B9%E0%A4%B8%E0%A5%8D%E0%A4%A4%E0%A4%BE%E0%A4%A8%E0"
    "%A5%8D%E0%A4%A4%E0%A4%B0%E0%A4%A3%20%E0%A5%A8%E0%A5%A6%E0%A5%AE%E0%A5%A7-%E0%A5"
    "%AE%E0%A5%A8_nbaja9d.pdf",
    "2082/83": CDN
    + "%E0%A4%B5%E0%A4%BF%E0%A4%A4%E0%A5%8D%E0%A4%A4%E0%A5%80%E0%A4%AF%20%E0%A4%B9%E0%A4"
    "%B8%E0%A5%8D%E0%A4%A4%E0%A4%BE%E0%A4%A8%E0%A5%8D%E0%A4%A4%E0%A4%B0%E0%A4%A3_s19ud4v.pdf",
}

# mof.gov.np asks for Crawl-delay: 10. The CDN states no robots.txt; it is
# MoF's, so the same pace applies.
REQUEST_PAUSE_SECONDS = 10

EXPECTED_UNITS = 753
AMOUNTS = 14
LAKH = 100_000

# Totals stated outside the book, in Rs lakh, to the precision they were
# stated. Each is checked against the sum of the book's rows.
#   2082/83: the budget speech of 29 May 2025, as reported by the Kathmandu
#     Post that day ("Provinces and local governments to receive Rs582.83
#     billion in fiscal transfers"): equalization Rs88.97bn, conditional
#     Rs211.46bn, complementary Rs10.06bn to local levels.
#   2081/82: the National Natural Resources and Fiscal Commission's
#     recommendation of Rs88bn equalization to local governments
#     (nnrfc.gov.np, fiscal_equalization_grant_081_82_NNRFC.pdf). No
#     independent conditional, special or complementary figure was found.
#   2080/81 and 2079/80: FCGO's consolidated financial statement for the same
#     year, which prints the local-government transfers' original budget as
#     Rs 295,020,200,000 (2080/81, PDF page 168) and Rs 300,371,600,000
#     (2079/80, pages 66, 82, 109 and 157). A different office's figure, to
#     the lakh.
EXPECTED_TOTALS_LAKH: dict[str, dict[str, tuple[int, int]]] = {
    "2080/81": {"total": (2_950_202, 0)},
    "2079/80": {"total": (3_003_716, 0)},
    # column -> (stated total, tolerance from rounding the statement)
    "2082/83": {
        "equalization_total": (889_700, 500),
        "conditional_total": (2_114_600, 500),
        "complementary_capital": (100_600, 500),
    },
    "2081/82": {
        "equalization_total": (880_000, 5_000),
    },
}

COLUMNS = (
    "equalization_minimum",
    "equalization_formula",
    "equalization_performance",
    "equalization_total",
    "conditional_current",
    "conditional_capital",
    "conditional_total",
    "special_current",
    "special_capital",
    "special_total",
    "complementary_capital",
    "total_current",
    "total_capital",
    "total",
)

CODE = re.compile(r"801\d{5}")
NUMBER = re.compile(r"-?[\d,]+")
SUFFIX = re.compile(r"(उप ?-? ?)?(महा)?नगरपा ?ि?लि?का|गाउँ?ं?पा ?ि?लि?का|जिल्ला")


def skeleton(name: str) -> str:
    """Devanagari consonants only, type suffix removed.

    Used only by the crosswalk check, never to join: two names either have the
    same skeleton or not.
    """
    return "".join(ch for ch in SUFFIX.sub("", name) if "क" <= ch <= "ह")


@dataclass
class Row:
    code: str
    header: str | None
    name: str
    amounts: list[int]


def parse(pages: list[str], expected: int = EXPECTED_UNITS) -> list[Row]:
    """Rows of a book, in book order, each with the district subtotal above it."""
    toks = [t.strip() for page in pages for t in page.split("\n") if t.strip()]
    rows: dict[str, Row] = {}
    header = None
    for i, t in enumerate(toks):
        if CODE.fullmatch(t):
            name, amounts, j = [], [], i + 1
            while j < len(toks) and not NUMBER.fullmatch(toks[j]):
                name.append(toks[j])
                j += 1
            while j < len(toks) and len(amounts) < AMOUNTS and NUMBER.fullmatch(toks[j]):
                amounts.append(int(toks[j].replace(",", "")))
                j += 1
            rows.setdefault(t, Row(t, header, " ".join(name), amounts))
        elif (
            # A subtotal row is rendered bold, which extracts as the label
            # twice, followed by its figures. Unit-type subtotals and the
            # province total (जम्मा, garbled to a two-consonant skeleton) are
            # not districts.
            i + 2 < len(toks)
            and toks[i + 1] == t
            and NUMBER.fullmatch(toks[i + 2])
            and not NUMBER.fullmatch(t)
            and not re.search(r"नगरपा|गाउँपा|^उप", t)
            and len(skeleton(t)) >= 2
            and skeleton(t) != "जम"
        ):
            header = t
    out = list(rows.values())
    check_identities(out, expected)
    return out


# Books printed one row per line (see the module docstring).
LINE_LAYOUT = ("2079/80", "2080/81")
LINE_ROW = re.compile(r"^(801\d{5})3?\s+(.*)$")
# Rejoining is tried only for a few extra fragments; more means a misread line.
MAX_SPLITS = 3


def _identities_hold(a: list[int]) -> bool:
    return (
        len(a) == AMOUNTS
        and a[0] + a[1] + a[2] == a[3]  # equalization
        and a[4] + a[5] == a[6]  # conditional
        and a[7] + a[8] == a[9]  # special
        and a[3] + a[4] + a[7] == a[11]  # all current
        and a[5] + a[8] + a[10] == a[12]  # all capital
        and a[11] + a[12] == a[13]  # grand total
    )


def _rejoin(tokens: list[str]) -> list[int] | None:
    """The one way to rejoin split fragments into 14 amounts that satisfy the
    row's identities, or None if there is no such way or more than one."""
    extra = len(tokens) - AMOUNTS
    if extra < 0 or extra > MAX_SPLITS:
        return None
    found: set[tuple[int, ...]] = set()
    for joins in itertools.combinations(range(len(tokens) - 1), extra):
        merged = [tokens[0]]
        for i in range(1, len(tokens)):
            if i - 1 in joins:
                merged[-1] += tokens[i]
            else:
                merged.append(tokens[i])
        amounts = [int(t.replace(",", "")) for t in merged]
        if _identities_hold(amounts):
            found.add(tuple(amounts))
    return list(found.pop()) if len(found) == 1 else None


def parse_lines(pages: list[str], expected: int = EXPECTED_UNITS) -> list[Row]:
    """Rows of a book printed one row per line: code, name, fourteen amounts."""
    rows: dict[str, Row] = {}
    for line in (ln.strip() for page in pages for ln in page.split("\n")):
        m = LINE_ROW.match(line)
        if not m:
            continue
        words = m.group(2).split()
        tokens = [w for w in words if NUMBER.fullmatch(w)]
        name = " ".join(w for w in words if not NUMBER.fullmatch(w))
        amounts = _rejoin(tokens)
        if amounts is None:
            raise ValueError(f"{m.group(1)}: no single reading of {tokens} fits the identities")
        if m.group(1) in rows:
            raise ValueError(f"code {m.group(1)} appears twice in the book")
        rows[m.group(1)] = Row(m.group(1), None, name, amounts)
    out = list(rows.values())
    check_identities(out, expected)
    return out


def check_identities(rows: list[Row], expected: int = EXPECTED_UNITS) -> None:
    if len(rows) != expected:
        raise ValueError(f"book has {len(rows)} codes, expected {expected}")
    for r in rows:
        if not _identities_hold(r.amounts):
            raise ValueError(f"{r.code}: amounts {r.amounts} break the book's identities")


def check_totals(fiscal_year: str, rows: list[Row]) -> None:
    for column, (stated, tolerance) in EXPECTED_TOTALS_LAKH.get(fiscal_year, {}).items():
        k = COLUMNS.index(column)
        got = sum(r.amounts[k] for r in rows)
        if abs(got - stated) > tolerance:
            raise ValueError(
                f"{fiscal_year} {column}: book sums to {got:,} lakh, the stated total is "
                f"{stated:,} (±{tolerance:,}). A page may be missing."
            )


def check_allocations(fiscal_year: str, rows: list[Row]) -> None:
    """Keep the archived 2081/82 transfer book checks separate from independent totals."""
    if fiscal_year != "2081/82":
        return
    # The book reports lakh. Municipal row swaps can preserve the national sum.
    totals = {r.code: r.amounts[COLUMNS.index("total")] for r in rows}
    if sum(totals.values()) != 3_124_261:
        raise ValueError(f"{fiscal_year}: review transfer book total")
    for code, want in (("80101120", 3102), ("80101131", 6655)):
        if totals.get(code) != want:
            raise ValueError(f"{fiscal_year} {code}: review allocation, expected {want} lakh")


def read_book(data: bytes, fiscal_year: str | None = None) -> list[Row]:
    from pypdf import PdfReader

    pages = PdfReader(io.BytesIO(data)).pages
    if fiscal_year in LINE_LAYOUT:
        return parse_lines([p.extract_text() or "" for p in pages])

    # In the later books each amount is a separate text object. pypdf 7's
    # plain output joins neighbouring cells. Collect the objects before
    # layout inserts spaces, without splitting or guessing any amount.
    cells: list[str] = []

    def collect(text: str, *_: Any) -> None:
        if text.strip():
            cells.append(text.strip())

    for page in pages:
        page.extract_text(visitor_text=collect)
    return parse(cells)


@dlt.resource(name="local_transfers", write_disposition="replace")
def local_transfers() -> Iterator[dict[str, Any]]:
    """One row per (fiscal year, local government), amounts in rupees."""
    books: dict[str, list[Row]] = {}
    for n, (fiscal_year, url) in enumerate(BOOKS.items()):
        if n:
            time.sleep(REQUEST_PAUSE_SECONDS)
        data = http.get(url, what=f"MoF transfer book {fiscal_year}", timeout=120).content
        rows = read_book(data, fiscal_year)
        check_totals(fiscal_year, rows)
        check_allocations(fiscal_year, rows)
        books[fiscal_year] = rows
        logger.info("MoF %s: %d local governments", fiscal_year, len(rows))

    codes = {fy: {r.code for r in rows} for fy, rows in books.items()}
    first = next(iter(codes.values()))
    if any(c != first for c in codes.values()):
        raise ValueError("the books disagree on the set of local-government codes")

    # Only after every book has passed: a failure part-way yields nothing.
    for fiscal_year, rows in books.items():
        for r in rows:
            yield {
                "fiscal_year": fiscal_year,
                "budget_code": r.code,
                "source_url": BOOKS[fiscal_year],
                **{c: a * LAKH for c, a in zip(COLUMNS, r.amounts, strict=True)},
            }


@dlt.source(name="mof_transfers")
def mof_transfers_source():
    return [local_transfers()]

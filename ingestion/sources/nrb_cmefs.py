"""Nepal Rastra Bank's Current Macroeconomic and Financial Situation tables.

Every month NRB publishes "Current Macroeconomic and Financial Situation"
(CMEFS) based on the fiscal year's data so far: an English and a Nepali
report, and an Excel workbook of about 100 tables and annexes. It is the
newest official reading of Nepal's external sector and prices -- a month or
two behind the economy, against a year or more for the international copies
the platform used before (ADB's KIDB, the World Bank).

This connector reads seven of the annexes, which carry long series, rather
than the numbered tables, which compare only this year with last:

- Annex 2, Price Statistics: the national consumer price index by month,
  overall and for food and for non-food, with its year-on-year change;
- Annex 6, Balance of Payments Indicators (Annual Series): the current
  account, the overall balance of payments and workers' remittances, in
  rupees and as a share of GDP, by fiscal year;
- Annex 7, the same (Monthly Series): fiscal-year-to-date totals at the end
  of each month;
- Annex 8 and 9, Direction of Foreign Trade, annual and monthly: merchandise
  exports, imports and the trade balance, the monthly ones year-to-date;
- Annex 10 and 11, Foreign Exchange Reserves, monthly and annual: gross
  reserves in rupees and dollars, and the months of imports they would buy.

The workbook is hand-kept, and this edition's Annex 9 ends in a row of
#REF! errors, so everything is read by printed label and checked before
anything yields:

- the workbook is found from the newest "Tables" item in the category's RSS
  feed, whose post redirects to the file; nothing is hard-coded, because
  each month is a new upload;
- each annex is found by its printed title, not its sheet name or number,
  and its column headers must read as below, located relative to its
  "Fiscal Year" cell so a table moved by a column still reads correctly;
- fiscal years must run contiguously and months must run August to July
  within each, with no gap or repeat; NRB labels a month by the Gregorian
  month its last day falls in ("mid-November" is the end of Kartik);
- the newest month in every monthly annex must be the one the edition's
  title names ("four months data of 2026/27" is November 2026), so a stale
  or partly updated workbook fails. Annex 9 alone may be one month behind,
  and only when its final row is spreadsheet errors, which are dropped;
- any other non-numeric cell in a value column fails, wherever it is;
- every monthly year-to-date series must reach, in July, the annual figure
  the annual annex prints for that year, for every complete year: the
  current account, balance of payments and remittances against Annex 6,
  trade against Annex 8, reserves against Annex 11. Two tables NRB keeps
  separately agreeing is what catches a misread row or shifted column;
- exports less imports must equal the printed trade balance in every row;
- no money series may print the same figure two months running, and in the
  reserves annex rupees over dollars -- the exchange rate -- must stay
  between Rs 60 and 200 a dollar and move less than 8% in a month (it has
  moved at most 4.1%). This edition's mid-October 2025 reserves row fails
  both: it carries figures from two other months. It is dropped by name in
  KNOWN_BAD_ROWS, with the evidence, and the connector fails once NRB
  corrects it, so the exclusion cannot outlive the error. Found by drawing
  the chart, not by any check that existed before;
- every printed year-on-year CPI change must agree with the index against
  the same month a year earlier, where the annex holds both, to 0.02
  points. The exception is the overall change in 2020/21 and 2021/22: those
  are the figures printed at the time on the 2014/15 base, beside an index
  since chained onto 2023/24, and they differ by up to 0.24 points. They are
  held to 0.3, by name. The printed change is what is published.

Values are yielded as printed: rupees and dollars in millions (reserves in
rupees in billions), shares and changes in percent. Fiscal years are printed
in the Gregorian form (2026/27), sometimes with R (revised) or P
(provisional) appended; the Bikram Sambat label (2083/84) is the start year
plus 57, and the annual annexes print both, which is checked.
"""

from __future__ import annotations

import io
import logging
import re
import xml.etree.ElementTree as ET
from collections.abc import Iterator
from dataclasses import dataclass, field
from typing import Any

import dlt
import openpyxl

from ingestion import http

logger = logging.getLogger(__name__)

FEED = "https://www.nrb.org.np/category/current-macroeconomic-situation/feed/"
TABLES_TITLE = re.compile(
    r"Current Macroeconomic and Financial Situation\s*[-–]\s*Tables\s*"
    r"\(Based on (\w+) months? data of (\d{4}/\d{2})\)",
    re.IGNORECASE,
)
MONTH_WORDS = {
    w: i + 1
    for i, w in enumerate("one two three four five six seven eight nine ten eleven twelve".split())
}
MONTHS = (
    "August September October November December January February March April May June July"
).split()
FISCAL_YEAR = re.compile(r"^(\d{4})/(\d{2})\s*([PR]?)\s*\**$")
BS_YEAR = re.compile(r"^(\d{4})/(\d{2})\s*([PR]?)\s*\**$")
# Years before this are not read: the platform dates fiscal years from 2075/76
# (2018/19), and 2016/17 gives two years of margin for the checks.
FIRST_FY = 2016
NEWEST_AT_LEAST = "2026/27"  # the edition's fiscal year; a stale feed fails
MILLION_TOLERANCE = 1.0  # rupees/dollars in millions: annual vs July agree to the rounding
CPI_TOLERANCE = 0.02  # percentage points
# Overall changes NRB printed at the time on the 2014/15 base, beside an index
# since chained onto 2023/24 = 100; they differ by up to 0.24 points. Named so
# the window cannot widen silently (the same pattern as nrb_cpi.CHAINED_ERA).
CPI_CHAINED = {(2020, "all"), (2021, "all")}
CPI_CHAINED_TOLERANCE = 0.3
# Rupee reserves over dollar reserves is the exchange rate. It has moved at
# most 4.1% in a month (spring 2020); a row whose rate jumps more than this
# has a figure from another month in it.
RATE_RANGE = (60.0, 200.0)  # rupees per dollar
RATE_STEP = 0.08
# Rows NRB printed wrongly, dropped by name with the evidence. Each must still
# fail the checks that caught it: once NRB corrects the row, the connector
# fails until the entry is removed, so an exclusion cannot outlive its error.
KNOWN_BAD_ROWS = {
    ("reserves_monthly", 2025, 3): (
        "Annex 10 prints mid-October 2025's dollar reserves as 27,966.5, which is "
        "mid-November 2026's figure, and its rupee reserves as 3,055.5, which is "
        "mid-November 2025's; the implied rate is Rs 109 a dollar against Rs 140 "
        "in the months either side (edition: four months of 2026/27)"
    ),
}


@dataclass(frozen=True)
class Annex:
    key: str
    title: str
    monthly: bool
    # (row offset from the "Fiscal Year" row, column offset from its column, expected label)
    headers: tuple[tuple[int, int, str], ...]
    # series name -> column offset from the "Fiscal Year" column
    columns: dict[str, int] = field(default_factory=dict)
    first_fy: int = FIRST_FY
    may_end_in_errors: bool = False


ANNEXES = (
    Annex(
        "prices",
        "Price Statistics",
        monthly=True,
        headers=(
            (0, 1, "Mid-Month"),
            (0, 2, "CPI (Base Year 2023/24 = 100)"),
            (1, 2, "Overall Index"),
            (1, 3, "% Change"),
            (1, 4, "Food & Beverage"),
            (1, 5, "% Change"),
            (1, 6, "Non-food & Services"),
            (1, 7, "% Change"),
        ),
        columns={
            "cpi_index_all": 2,
            "cpi_yoy_all": 3,
            "cpi_index_food": 4,
            "cpi_yoy_food": 5,
            "cpi_index_nonfood": 6,
            "cpi_yoy_nonfood": 7,
        },
        first_fy=2019,
    ),
    Annex(
        "bop_annual",
        "Balance of Payments Indicators*(Annual Series)",
        monthly=False,
        headers=(
            (0, 1, "Nepali Year"),
            (0, 2, "Rs. in million"),
            (0, 6, "As percentage of GDP"),
            (1, 3, "Current Account"),
            (1, 4, "Balance of Payments"),
            (1, 5, "Workers' Remittances"),
            (1, 7, "Current Account"),
            (1, 8, "Balance of Payments"),
            (1, 9, "Workers' Remittances"),
        ),
        columns={
            "current_account": 3,
            "bop": 4,
            "remittances": 5,
            "current_account_pct_gdp": 7,
            "bop_pct_gdp": 8,
            "remittances_pct_gdp": 9,
        },
    ),
    Annex(
        "bop_monthly",
        "Balance of Payments Indicators*(Monthly Series)",
        monthly=True,
        headers=(
            (0, 1, "Mid-Month (Cumulative)"),
            (0, 2, "Current A/C Balance"),
            (0, 5, "Workers' Remittances"),
            (1, 5, "Amount"),
            (0, 8, "BOP (-Deficit)"),
        ),
        columns={"current_account": 2, "remittances": 5, "bop": 8},
    ),
    Annex(
        "trade_annual",
        "Direction of Foreign Trade (Annual Series)",
        monthly=False,
        headers=(
            (0, 1, "Nepali Year"),
            (0, 2, "Rs. in million"),
            (1, 2, "Exports"),
            (1, 3, "Imports"),
            (1, 4, "Trade Balance"),
        ),
        columns={"exports": 2, "imports": 3, "trade_balance": 4},
    ),
    Annex(
        "trade_monthly",
        "Direction of Foreign Trade (Monthly Series)",
        monthly=True,
        headers=(
            (0, 1, "Mid-Month (Cumulative)"),
            (0, 2, "Total Exports"),
            (1, 2, "Amount"),
            (0, 4, "Total Import"),
            (1, 4, "Amount"),
            (0, 6, "Total Trade Balance"),
        ),
        columns={"exports": 2, "imports": 4, "trade_balance": 6},
        may_end_in_errors=True,
    ),
    Annex(
        "reserves_monthly",
        "Foreign Exchange Reserves (Monthly Series)",
        monthly=True,
        headers=(
            (0, 1, "Mid-Month"),
            (0, 2, "Gross Foreign Exchange Reserves (Rs. In Billion)"),
            (0, 3, "Gross Foreign Exchange Reserves (USD In Million)"),
            (0, 4, "Import Capacity in Months"),
            (1, 5, "Merchandise & Services"),
        ),
        columns={"reserves_npr_bn": 2, "reserves_usd_m": 3, "import_months": 5},
    ),
    Annex(
        "reserves_annual",
        "Foreign Exchange Reserve (Annual Series)",
        monthly=False,
        headers=(
            (0, 1, "Fiscal Year (B.S.)"),
            (0, 2, "Reserve in Billions (Rs.)"),
            (0, 3, "Reserve in Millions (USD)"),
            (1, 5, "Merchandise and Services"),
        ),
        columns={"reserves_npr_bn": 2, "reserves_usd_m": 3, "import_months": 5},
    ),
)

# monthly year-to-date annex -> (annual annex, series that must agree in July)
RECONCILE = {
    "bop_monthly": ("bop_annual", ("current_account", "bop", "remittances")),
    "trade_monthly": ("trade_annual", ("exports", "imports", "trade_balance")),
    "reserves_monthly": ("reserves_annual", ("reserves_usd_m", "reserves_npr_bn")),
}


def _norm(text: Any) -> str:
    return re.sub(r"[^a-z0-9%&/()*'.=-]+", "", str(text or "").lower())


@dataclass(frozen=True)
class Edition:
    fiscal_year_ad: str
    months: int
    post_url: str


def find_edition(feed_xml: str) -> Edition:
    """The newest "Tables" item in the category feed."""
    items = ET.fromstring(feed_xml).iter("item")
    for item in items:  # newest first, as WordPress feeds are ordered
        title = (item.findtext("title") or "").strip()
        m = TABLES_TITLE.search(title)
        if not m:
            continue
        word = m.group(1).lower()
        months = 12 if word == "annual" else MONTH_WORDS.get(word)
        if months is None:
            raise ValueError(f"feed item {title!r}: cannot read {word!r} as a month count")
        link = (item.findtext("link") or "").split("?")[0]
        return Edition(m.group(2), months, link)
    raise ValueError("the CMEFS feed lists no Tables item")


def _fy(cell: Any) -> tuple[int, str] | None:
    """(start year, mark) for a printed fiscal year such as '2022/23R', else None."""
    m = FISCAL_YEAR.match(str(cell or "").strip())
    if not m:
        return None
    start = int(m.group(1))
    if (start + 1) % 100 != int(m.group(2)):
        raise ValueError(f"fiscal year {cell!r} does not span consecutive years")
    return start, m.group(3)


def _ad(start: int) -> str:
    return f"{start}/{(start + 1) % 100:02d}"


def _bs(start: int) -> str:
    return f"{start + 57}/{(start + 58) % 100:02d}"


def _is_error(v: Any) -> bool:
    return isinstance(v, str) and v.strip().startswith("#")


def locate(workbook: openpyxl.Workbook, annex: Annex) -> list[tuple]:
    """The rows of the one sheet whose title, in its first three rows, is annex.title."""
    want = _norm(annex.title)
    found = []
    for name in workbook.sheetnames:
        head = list(workbook[name].iter_rows(max_row=3, values_only=True))
        if any(_norm(c) == want for row in head for c in row if c is not None):
            found.append(name)
    if len(found) != 1:
        raise ValueError(f"{len(found)} sheets are titled {annex.title!r}: {found}")
    return [tuple(r) for r in workbook[found[0]].iter_rows(values_only=True)]


def read_annex(rows: list[tuple], annex: Annex) -> tuple[list[dict[str, Any]], bool]:
    """Parse one annex into rows of {fy, mark, month, series...}.

    Also returns whether a final row of spreadsheet errors was dropped.
    """
    anchor = next(
        (
            (i, j)
            for i, r in enumerate(rows[:8])
            for j, c in enumerate(r)
            if _norm(c) == "fiscalyear"
        ),
        None,
    )
    if anchor is None:
        raise ValueError(f"{annex.title}: no 'Fiscal Year' header in the first rows")
    hr, fc = anchor
    for dr, dc, label in annex.headers:
        cell = rows[hr + dr][fc + dc] if fc + dc < len(rows[hr + dr]) else None
        if _norm(cell).rstrip("*") != _norm(label).rstrip("*"):
            raise ValueError(
                f"{annex.title}: header at +{dr},+{dc} reads {cell!r}, expected {label!r}"
            )

    parsed: list[dict[str, Any]] = []
    fy: tuple[int, str] | None = None
    dropped_errors = False
    data = rows[hr + 1 :]
    for k, r in enumerate(data):
        first = r[fc] if fc < len(r) else None
        got = _fy(first)
        if annex.monthly:
            month = str(r[fc + 1] or "").strip()
            if month not in MONTHS:
                if fy is not None and any(c is not None for c in r):
                    break  # footnotes after the table
                continue  # sub-header or blank rows
            if got:
                fy = got
            elif fy is None:
                raise ValueError(f"{annex.title}: month {month!r} before any fiscal year")
        else:
            if not got:
                if parsed and first is not None:
                    break  # footnotes
                continue
            fy = got
            bs = _fy(r[fc + 1])
            if bs is None or bs[0] != got[0] + 57:
                raise ValueError(f"{annex.title}: {first!r} printed beside B.S. {r[fc + 1]!r}")
        assert fy is not None
        if fy[0] < annex.first_fy:
            continue
        values = {s: r[fc + c] for s, c in annex.columns.items()}
        if any(_is_error(v) for v in values.values()):
            rest = data[k + 1 :]
            last = not any(_fy(x[fc]) or str(x[fc + 1] or "").strip() in MONTHS for x in rest)
            if annex.may_end_in_errors and last and all(_is_error(v) for v in values.values()):
                logger.warning(
                    "%s: dropped a final row of spreadsheet errors (%s %s)",
                    annex.title,
                    _ad(fy[0]),
                    month,
                )
                dropped_errors = True
                break
            raise ValueError(f"{annex.title}: {_ad(fy[0])} {r[fc + 1]!r} holds {values}")
        for s, v in values.items():
            if not isinstance(v, (int, float)):
                raise ValueError(f"{annex.title}: {_ad(fy[0])} {r[fc + 1]!r} {s} holds {v!r}")
        parsed.append(
            {
                "fy": fy[0],
                "mark": fy[1],
                "month": MONTHS.index(month) + 1 if annex.monthly else None,
                **{s: float(v) for s, v in values.items()},
            }
        )
    return parsed, dropped_errors


def inconsistencies(annex: Annex, parsed: list[dict[str, Any]]) -> dict[tuple[int, int], str]:
    """Rows that disagree with their neighbours: (fy, month) -> what is wrong."""
    bad: dict[tuple[int, int], str] = {}
    if not annex.monthly:
        return bad
    money = [s for s in annex.columns if not s.startswith("cpi") and s != "import_months"]
    for a, b in zip(parsed, parsed[1:], strict=False):
        for s in money:
            if b[s] == a[s] and b[s] != 0:
                bad[(b["fy"], b["month"])] = f"{s} repeats the month before exactly ({b[s]})"
    if annex.key == "reserves_monthly":
        rates = [(r, r["reserves_npr_bn"] * 1000 / r["reserves_usd_m"]) for r in parsed]
        for (_, ra), (b, rb) in zip(rates, rates[1:], strict=False):
            key = (b["fy"], b["month"])
            if not RATE_RANGE[0] <= rb <= RATE_RANGE[1]:
                bad[key] = f"implied rate Rs {rb:.1f} a dollar"
            elif abs(rb / ra - 1) > RATE_STEP:
                bad.setdefault(key, f"implied rate moves from Rs {ra:.1f} to Rs {rb:.1f} a dollar")
    return bad


def drop_known_bad(annex: Annex, parsed: list[dict[str, Any]]) -> list[dict[str, Any]]:
    bad = inconsistencies(annex, parsed)
    named = {(fy, m): why for (key, fy, m), why in KNOWN_BAD_ROWS.items() if key == annex.key}
    for row, why in named.items():
        if row not in bad:
            raise ValueError(
                f"{annex.title}: {_ad(row[0])} month {row[1]} is listed in KNOWN_BAD_ROWS "
                f"({why}) but now reads consistently; remove the entry"
            )
        logger.warning(
            "%s: dropped %s month %d, known bad: %s", annex.title, _ad(row[0]), row[1], why
        )
    kept = [r for r in parsed if (r["fy"], r["month"]) not in named]
    # Judged again without the dropped rows, so a neighbour is not blamed for
    # a figure the bad row copied from it.
    unexplained = inconsistencies(annex, kept)
    if unexplained:
        raise ValueError(f"{annex.title}: rows disagree with their neighbours: {unexplained}")
    return kept


def check_sequence(annex: Annex, parsed: list[dict[str, Any]]) -> None:
    if not parsed:
        raise ValueError(f"{annex.title}: no rows from {_ad(annex.first_fy)}")
    if parsed[0]["fy"] != annex.first_fy or (annex.monthly and parsed[0]["month"] != 1):
        raise ValueError(f"{annex.title}: starts {_ad(parsed[0]['fy'])} month {parsed[0]['month']}")
    for a, b in zip(parsed, parsed[1:], strict=False):
        if annex.monthly:
            step = (b["fy"], b["month"]) == (
                (a["fy"], a["month"] + 1) if a["month"] < 12 else (a["fy"] + 1, 1)
            )
        else:
            step = b["fy"] == a["fy"] + 1
        if not step:
            raise ValueError(
                f"{annex.title}: jumps from {_ad(a['fy'])}/{a['month']} "
                f"to {_ad(b['fy'])}/{b['month']}"
            )


def read_tables(content: bytes, edition: Edition) -> list[dict[str, Any]]:
    workbook = openpyxl.load_workbook(io.BytesIO(content), read_only=True, data_only=True)
    if edition.fiscal_year_ad < NEWEST_AT_LEAST:
        raise ValueError(
            f"newest edition is for {edition.fiscal_year_ad}, expected {NEWEST_AT_LEAST} or later"
        )
    ed_fy = int(edition.fiscal_year_ad[:4])
    tables: dict[str, list[dict[str, Any]]] = {}
    for annex in ANNEXES:
        parsed, dropped = read_annex(locate(workbook, annex), annex)
        check_sequence(annex, parsed)
        last = parsed[-1]
        if annex.monthly:
            want = (ed_fy, edition.months)
            got = (last["fy"], last["month"])
            behind_one = dropped and want == (
                (got[0], got[1] + 1) if got[1] < 12 else (got[0] + 1, 1)
            )
            if got != want and not behind_one:
                raise ValueError(
                    f"{annex.title}: newest month is {_ad(got[0])} month {got[1]}, the edition "
                    f"says {edition.months} months of {edition.fiscal_year_ad}"
                )
        else:
            want_fy = ed_fy if edition.months == 12 else ed_fy - 1
            if last["fy"] != want_fy:
                raise ValueError(
                    f"{annex.title}: newest year is {_ad(last['fy'])}, expected {_ad(want_fy)}"
                )
        tables[annex.key] = drop_known_bad(annex, parsed)

    for row in tables["trade_annual"] + tables["trade_monthly"]:
        if abs(row["exports"] - row["imports"] - row["trade_balance"]) > MILLION_TOLERANCE:
            raise ValueError(
                f"trade {_ad(row['fy'])}/{row['month']}: exports less imports != balance"
            )

    for monthly, (annual, series) in RECONCILE.items():
        by_fy = {r["fy"]: r for r in tables[annual]}
        julys = [r for r in tables[monthly] if r["month"] == 12]
        if len(julys) < 3:
            raise ValueError(f"{monthly}: only {len(julys)} complete years to reconcile")
        for r in julys:
            a = by_fy.get(r["fy"])
            if a is None:
                raise ValueError(f"{monthly}: {_ad(r['fy'])} has a July but no annual row")
            for s in series:
                if abs(r[s] - a[s]) > MILLION_TOLERANCE:
                    raise ValueError(
                        f"{monthly} {s} {_ad(r['fy'])}: July reads {r[s]}, the annual annex {a[s]}"
                    )

    prices = tables["prices"]
    index = {(r["fy"], r["month"]): r for r in prices}
    checked = 0
    for r in prices:
        prev = index.get((r["fy"] - 1, r["month"]))
        if prev is None:
            continue
        for g in ("all", "food", "nonfood"):
            computed = (r[f"cpi_index_{g}"] / prev[f"cpi_index_{g}"] - 1) * 100
            tolerance = CPI_CHAINED_TOLERANCE if (r["fy"], g) in CPI_CHAINED else CPI_TOLERANCE
            if abs(computed - r[f"cpi_yoy_{g}"]) > tolerance:
                raise ValueError(
                    f"CPI {g} {_ad(r['fy'])} month {r['month']}: printed {r[f'cpi_yoy_{g}']:.3f}, "
                    f"index moved {computed:.3f}"
                )
            checked += 1
    if checked < 36:
        raise ValueError(f"only {checked} CPI changes could be checked against the index")

    provisional = {r["fy"] for t in tables.values() for r in t if r["mark"] == "P"} | {ed_fy}
    out: list[dict[str, Any]] = []
    for key, parsed in tables.items():
        annex = next(a for a in ANNEXES if a.key == key)
        for r in parsed:
            for s in annex.columns:
                if s.startswith("cpi_index"):
                    continue
                out.append(
                    {
                        "annex": key,
                        "series": s,
                        "fiscal_year": _bs(r["fy"]),
                        "fiscal_year_ad": _ad(r["fy"]),
                        "month_number": r["month"],
                        "mid_month": MONTHS[r["month"] - 1] if r["month"] else None,
                        "value": r[s],
                        "provisional": r["fy"] in provisional,
                    }
                )
    return out


@dlt.resource(name="cmefs_values", write_disposition="replace")
def cmefs_values() -> Iterator[dict[str, Any]]:
    """One row per (annex, series, fiscal year, month): values as NRB prints them."""
    edition = find_edition(http.get(FEED, what="NRB CMEFS feed").text)
    response = http.get(edition.post_url, what="NRB CMEFS tables workbook", timeout=300)
    url = str(response.url)
    if not url.endswith(".xlsx"):
        raise ValueError(f"tables post {edition.post_url} led to {url}, not a workbook")
    records = read_tables(response.content, edition)
    logger.info(
        "NRB CMEFS (%d months of %s): %d values from %s",
        edition.months,
        edition.fiscal_year_ad,
        len(records),
        url,
    )
    label = f"{edition.months} months of {edition.fiscal_year_ad}"
    for r in records:
        yield {**r, "edition": label, "source_url": url}


@dlt.source(name="nrb_cmefs")
def nrb_cmefs_source():
    return [cmefs_values()]

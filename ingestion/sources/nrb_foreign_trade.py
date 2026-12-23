"""Nepal's merchandise trade by partner and by kind of goods, from NRB.

Nepal Rastra Bank's External Sector page publishes the Department of Customs'
trade statistics as workbooks. Three are read here:

  - Direction of Foreign Trade: exports, imports and the balance with India,
    China and all other countries;
  - Exports and Imports: the same trade by the ten sections of the Standard
    International Trade Classification (SITC), one sheet for all partners and
    one each for India, China and other countries.

Every sheet carries NRB's note "Based on customs data". Amounts are millions
of rupees at current prices, exports free on board and imports with cost,
insurance and freight, by fiscal year.

The files are hand-maintained, so everything is found by its printed label
and checked before anything loads:

  - file URLs come from the page, because NRB re-uploads under dated paths;
  - the ten goods columns must be the ten SITC sections, by name and number;
  - fiscal years must run without a gap (the one gap known is named below);
  - goods must sum to each sheet's own total;
  - India, China and other countries must sum to all partners, in total and
    for each kind of goods;
  - exports less imports must equal the printed balance;
  - each goods sheet's total must equal the direction table's figure, which
    is a separate file;
  - the newest year's trade must be of a plausible size, which a change of
    unit would miss by orders of magnitude.

Two faults in NRB's own files are named rather than tolerated in general:

  - the sheet of exports to China by goods has no row for 2018/19. China's
    total for that year is in the direction table, so only its goods are
    missing. They are left missing, not worked out by subtraction;
  - in 2019/20 the all-partners export sheet counts Rs 1,567.4 million as
    crude materials that the partner sheets count as food. Both are kept as
    printed.

Rows start in 2012/13, the first year China is separate from other countries.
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

PAGE = "https://www.nrb.org.np/database-on-nepalese-economy/external-sector/"
FILES = {
    "direction": "Direction-of-foreign-trade",
    "exports": "Exports",
    "imports": "Imports",
}

FIRST_YEAR = "2012/13"
NEWEST_AT_LEAST = "2025/26"

PARTNERS = ("all", "india", "china", "other_countries")

# Sheet names as NRB has them, compared with surrounding spaces removed.
GOODS_SHEETS = {
    "exports": {
        "all": ("Exports Major Commodities Group", "Total Exports Classified"),
        "india": ("Exports India Commod Group", "Exports to India Classified"),
        "china": ("Exports China Commod Group", "Exports to China Classified"),
        "other_countries": ("Exports Others Commod Group", "Exports to Other Countries Classified"),
    },
    "imports": {
        "all": ("Imports Major Commodities Group", "Total Imports Classified"),
        "india": ("Imports India Commod Groups", "Imports from India Classified"),
        "china": ("Imports China Commod Groups", "Imports from China Classified"),
        # "Countires" is NRB's spelling, so the title is matched up to it.
        "other_countries": ("Imports Other Commod Groups", "Imports from Other"),
    },
}

# SITC section number -> (our id, a word its printed heading must contain).
# Headings are broken over rows and hyphenated differently on every sheet, so
# they are compared with everything but letters removed.
SECTIONS = {
    0: ("food_live_animals", "foodandliveanimal"),
    1: ("beverages_tobacco", "tobaccoandbeverages"),
    2: ("crude_materials", "crudematerials"),
    3: ("mineral_fuels", "fuelsandlubricants"),
    4: ("oils_fats", "oilandfats"),
    5: ("chemicals", "chemicals"),
    6: ("manufactured_by_material", "classifiedmainlybymaterials"),
    7: ("machinery_transport", "machineryandtransport"),
    8: ("miscellaneous_manufactured", "miscellaneousmanufacturedarticles"),
    9: ("not_classified", "notclassifiedaccordingtokind"),
}

YEAR = re.compile(r"^(\d{4})/(\d{2})\s*(\**)\s*([PR]?)$")

# Rs million. The files are typed by hand and their totals are off by up to
# 0.3 in 2012/13 and 0.2 in 2023/24, on trade of more than 100,000.
TOLERANCE = 1.0

# (flow, partner, fiscal year) with no goods row in the source.
MISSING_GOODS = {("exports", "china", "2018/19")}
# (flow, fiscal year, section) -> all partners less the sum of the partners.
KNOWN_GAPS = {
    ("exports", "2019/20", "food_live_animals"): -1567.437,
    ("exports", "2019/20", "crude_materials"): 1567.437,
}

# Rs million, all partners, newest year. Wide on purpose: this is for units.
PLAUSIBLE = {"exports": (100_000, 1_500_000), "imports": (1_000_000, 8_000_000)}


def resolve_file_urls() -> dict[str, str]:
    page = http.get(PAGE, what="NRB External Sector page").text
    urls = {}
    for key, stem in FILES.items():
        pattern = (
            rf'href="(https://www\.nrb\.org\.np/contents/uploads/\d{{4}}/\d{{2}}/'
            rf'{stem}(?:-\d+)*\.xlsx)"'
        )
        found = sorted(set(re.findall(pattern, page)))
        if len(found) != 1:
            raise ValueError(
                f"External Sector page lists {len(found)} {stem} workbooks, expected 1: {found}"
            )
        urls[key] = found[0]
    return urls


def _bs(ad: str) -> str:
    start = int(ad[:4])
    if (start + 1) % 100 != int(ad[5:]):
        raise ValueError(f"fiscal year {ad!r} does not span consecutive years")
    return f"{start + 57}/{(start + 58) % 100:02d}"


def _letters(text: str) -> str:
    return re.sub(r"[^a-z]", "", text.lower())


def _number(cell: Any, where: str) -> float:
    # An empty or dashed cell is not a zero: NRB prints 0 where it means it.
    if isinstance(cell, bool) or not isinstance(cell, (int, float)):
        raise ValueError(f"{where}: expected a number, found {cell!r}")
    return float(cell)


def _year_rows(rows: list[tuple], where: str) -> dict[str, tuple[str, tuple]]:
    """Fiscal year -> (flag, row), from FIRST_YEAR on."""
    out: dict[str, tuple[str, tuple]] = {}
    for row in rows:
        m = YEAR.match(str(row[0] or "").strip())
        if not m:
            continue
        year = f"{m.group(1)}/{m.group(2)}"
        _bs(year)
        if year in out:
            raise ValueError(f"{where}: {year} appears twice")
        out[year] = (m.group(4), row)
    kept = {y: v for y, v in out.items() if y >= FIRST_YEAR}
    if not kept or min(kept) != FIRST_YEAR or max(kept) < NEWEST_AT_LEAST:
        raise ValueError(
            f"{where}: years run {min(kept, default=None)} to {max(kept, default=None)}, "
            f"expected {FIRST_YEAR} to {NEWEST_AT_LEAST} or later"
        )
    return kept


def _check_years(years: dict, where: str, missing: set[str] = frozenset()) -> None:
    first, last = int(min(years)[:4]), int(max(years)[:4])
    expected = {f"{y}/{(y + 1) % 100:02d}" for y in range(first, last + 1)} - missing
    if set(years) != expected:
        raise ValueError(f"{where}: years differ from expected by {set(years) ^ expected}")


def _close(a: float, b: float, what: str, gap: float = 0.0) -> None:
    if abs(a - b - gap) > TOLERANCE:
        raise ValueError(f"{what}: {a:,.3f} against {b:,.3f} (Rs million)")


def read_direction(content: bytes) -> dict[str, dict[str, Any]]:
    """Fiscal year -> flag, and exports, imports and balance by partner."""
    wb = openpyxl.load_workbook(io.BytesIO(content), read_only=True, data_only=True)
    sheet = "Direction of Foreign Trade"
    if sheet not in wb.sheetnames:
        raise ValueError(f"direction workbook sheets are {wb.sheetnames}, expected {sheet!r}")
    rows = [tuple(r[:13]) for r in wb[sheet].iter_rows(values_only=True)]
    text = [[str(c or "").strip() for c in r] for r in rows[:8]]
    if not any("In Million Rupees" in c for r in text for c in r):
        raise ValueError("direction table does not say 'In Million Rupees'")
    flows = next((r for r in text if "Exports, f.o.b." in r), None)
    if flows is None or (flows.index("Imports, c.i.f."), flows.index("Trade Balance")) != (5, 9):
        raise ValueError(f"direction table's three blocks read {flows}")
    # "Other Countries" is broken over two rows, not in the same place each time.
    at = next((i for i, r in enumerate(text) if r[0].startswith("Quarter")), 0)
    heads = [_letters(a + b) for a, b in zip(text[at - 1], text[at], strict=True)] if at else []
    if [h[:14] for h in heads[1:]] != ["total", "india", "china", "othercountries"] * 3:
        raise ValueError(f"direction table's columns read {heads}")

    years = _year_rows(rows, "direction")
    _check_years(years, "direction")
    out = {}
    for year, (flag, row) in years.items():
        cells = [_number(c, f"direction {year} column {i}") for i, c in enumerate(row[1:13], 1)]
        blocks = {
            flow: dict(zip(PARTNERS, cells[k : k + 4], strict=True))
            for flow, k in (("exports", 0), ("imports", 4), ("balance", 8))
        }
        for flow, b in blocks.items():
            _close(b["all"], sum(b[p] for p in PARTNERS[1:]), f"direction {year} {flow} partners")
        for p in PARTNERS:
            _close(
                blocks["exports"][p] - blocks["imports"][p],
                blocks["balance"][p],
                f"direction {year} balance with {p}",
            )
        out[year] = {"flag": flag, **blocks}
    return out


def read_goods(content: bytes, flow: str) -> dict[tuple[str, str], dict[str, Any]]:
    """(partner, fiscal year) -> flag, total and the ten SITC sections."""
    wb = openpyxl.load_workbook(io.BytesIO(content), read_only=True, data_only=True)
    names = {n.strip(): n for n in wb.sheetnames}
    out: dict[tuple[str, str], dict[str, Any]] = {}
    for partner, (sheet, title) in GOODS_SHEETS[flow].items():
        where = f"{flow} goods, {partner}"
        if sheet not in names:
            raise ValueError(f"{where}: no sheet {sheet!r} among {wb.sheetnames}")
        rows = [
            (tuple(r) + (None,) * 12)[:12] for r in wb[names[sheet]].iter_rows(values_only=True)
        ]
        if not str(rows[0][0] or "").strip().startswith(title):
            raise ValueError(f"{where}: title reads {rows[0][0]!r}, expected {title!r}")
        numbers_at = next(
            (i for i, r in enumerate(rows[:15]) if [str(c) for c in r[2:]] == list("0123456789")),
            None,
        )
        if numbers_at is None:
            raise ValueError(f"{where}: no row numbers the columns 0 to 9")
        header = rows[1:numbers_at]
        if not any("In Million Rupees" in str(c) for r in header for c in r if c):
            raise ValueError(f"{where}: does not say 'In Million Rupees'")
        for number, (_, word) in SECTIONS.items():
            printed = _letters("".join(str(r[2 + number] or "") for r in header))
            if word not in printed:
                raise ValueError(f"{where}: column {number} reads {printed!r}, expected {word!r}")

        years = _year_rows(rows, where)
        _check_years(years, where, {y for f, p, y in MISSING_GOODS if (f, p) == (flow, partner)})
        for year, (flag, row) in years.items():
            cells = [_number(c, f"{where} {year} column {i}") for i, c in enumerate(row[1:], 1)]
            goods = {
                section: v for (section, _), v in zip(SECTIONS.values(), cells[1:], strict=True)
            }
            _close(cells[0], sum(goods.values()), f"{where} {year} goods against total")
            out[(partner, year)] = {"flag": flag, "total": cells[0], "goods": goods}
    return out


def records(direction: bytes, exports: bytes, imports: bytes) -> list[dict[str, Any]]:
    """Checked rows: one per (fiscal year, flow, partner, kind of goods)."""
    totals = read_direction(direction)
    out: list[dict[str, Any]] = []

    def add(year: str, flow: str, partner: str, goods: str, value: float) -> None:
        out.append(
            {
                "fiscal_year_ad": year,
                "fiscal_year": _bs(year),
                "flow": flow,
                "trade_partner": partner,
                "goods_group": goods,
                "value_mn_npr": value,
                "flag": totals[year]["flag"],
            }
        )

    for year, t in totals.items():
        for flow in ("exports", "imports", "balance"):
            for partner in PARTNERS:
                add(year, flow, partner, "all", t[flow][partner])

    for flow, content in (("exports", exports), ("imports", imports)):
        goods = read_goods(content, flow)
        if {y for _, y in goods} != set(totals):
            raise ValueError(f"{flow} goods cover other years than the direction table")
        for (partner, year), g in goods.items():
            what = f"{flow} {year} {partner}"
            _close(g["total"], totals[year][flow][partner], f"{what}: goods sheet and direction")
            if (g["flag"] == "P") != (totals[year]["flag"] == "P"):
                raise ValueError(f"{what}: provisional in one workbook and not the other")
            for section, value in g["goods"].items():
                add(year, flow, partner, section, value)
        for year in totals:
            parts = [goods.get((p, year)) for p in PARTNERS[1:]]
            if None in parts:
                continue
            for section, whole in goods[("all", year)]["goods"].items():
                _close(
                    whole,
                    sum(p["goods"][section] for p in parts),
                    f"{flow} {year} {section}, all partners and their sum",
                    KNOWN_GAPS.get((flow, year, section), 0.0),
                )

    newest = totals[max(totals)]
    for flow, (low, high) in PLAUSIBLE.items():
        if not low <= newest[flow]["all"] <= high:
            raise ValueError(
                f"{flow} in {max(totals)} are Rs {newest[flow]['all']:,.0f} million, outside "
                f"{low:,} to {high:,} -- a change of unit or layout, look at the file"
            )
    return out


@dlt.resource(name="merchandise_trade", write_disposition="replace")
def merchandise_trade() -> Iterator[dict[str, Any]]:
    """Merchandise trade, Rs million: one row per year, flow, partner and goods."""
    urls = resolve_file_urls()
    files = {
        key: http.get(url, what=f"NRB {FILES[key]} workbook", timeout=300).content
        for key, url in urls.items()
    }
    rows = records(**files)
    logger.info("NRB foreign trade: %d rows from %s", len(rows), ", ".join(urls.values()))
    for r in rows:
        # Totals come from the direction table, goods from the flow's own file.
        key = "direction" if r["goods_group"] == "all" else r["flow"]
        yield {**r, "source_url": urls[key]}


@dlt.source(name="nrb_foreign_trade")
def nrb_foreign_trade_source():
    return [merchandise_trade()]

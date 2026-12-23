"""NRB foreign trade workbooks: what must be refused before anything loads."""

from __future__ import annotations

import io

import openpyxl
import pytest

from ingestion.sources import nrb_foreign_trade as nrb

YEARS = [f"{y}/{(y + 1) % 100:02d}" for y in range(2012, 2026)]
SHARES = {"india": 0.6, "china": 0.1, "other_countries": 0.3}
BASE = {"exports": 200_000.0, "imports": 2_000_000.0}
HEADINGS = [
    "Food and Live Animals",
    "Tobacco and Beverages",
    "Crude Materials, Inedibles Except Fuels",
    "Mineral Fuels and Lubricants",
    "Animal and Vegetable Oil and Fats",
    "Chemicals and Drugs",
    "Manufac- tured Goods Classified Mainly by Materials",
    "Machinery and Transport Equip- ment",
    "Miscellane- ous Manufact- ured Articles",
    "Transac- tions not Classified According to Kind",
]


def _bytes(wb: openpyxl.Workbook) -> bytes:
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def _label(year: str) -> str:
    return year + "P" if year == YEARS[-1] else year


def _direction(edit=None, years=YEARS) -> bytes:
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Direction of Foreign Trade"
    ws.append(["Direction of Foreign Trade*"])
    ws.append(["In Million Rupees"])
    gap = [None] * 3
    ws.append([None, "Exports, f.o.b.", *gap, "Imports, c.i.f.", *gap, "Trade Balance"])
    ws.append(["Fiscal Year", *[None, None, None, "Other"] * 3])
    ws.append(["Quarter/Month", *["Total (2+3+4)", "India", "China", "Countries"] * 3])
    for year in years:
        x, m = ([BASE[f], *(BASE[f] * s for s in SHARES.values())] for f in ("exports", "imports"))
        row = [_label(year), *x, *m, *(a - b for a, b in zip(x, m, strict=True))]
        ws.append(edit(year, row) if edit else row)
    return _bytes(wb)


def _goods(flow: str, edit=None, headings=HEADINGS) -> bytes:
    wb = openpyxl.Workbook()
    wb.remove(wb.active)
    for partner, (sheet, title) in nrb.GOODS_SHEETS[flow].items():
        # NRB's own China export sheet has a leading space in its name.
        ws = wb.create_sheet(" " + sheet if partner == "china" else sheet)
        ws.append([title + " by Major Commodity Groups*"])
        ws.append(["In Million Rupees"])
        ws.append(["Fiscal Year", "Total", *headings])
        ws.append([None, None, *range(10)])
        whole = BASE[flow] * SHARES.get(partner, 1.0)
        for year in YEARS:
            if (flow, partner, year) in nrb.MISSING_GOODS:
                continue
            cells = [whole / 10] * 10
            for i, (section, _) in nrb.SECTIONS.items():
                if partner == "all":
                    cells[i] += nrb.KNOWN_GAPS.get((flow, year, section), 0.0)
            row = [_label(year), whole, *cells]
            ws.append(edit(partner, year, row) if edit else row)
    return _bytes(wb)


def _records(**over):
    files = {"direction": _direction(), "exports": _goods("exports"), "imports": _goods("imports")}
    return nrb.records(**{**files, **over})


def test_reads_every_year_partner_and_kind_of_goods():
    rows = _records()
    # 14 years x (3 flows x 4 totals + 2 flows x 4 partners x 10 kinds), less
    # the one year NRB does not split for exports to China.
    assert len(rows) == 14 * (12 + 80) - 10
    keys = {(r["fiscal_year"], r["flow"], r["trade_partner"], r["goods_group"]) for r in rows}
    assert len(keys) == len(rows)
    assert {r["flag"] for r in rows if r["fiscal_year"] == "2082/83"} == {"P"}
    assert {r["flag"] for r in rows if r["fiscal_year"] != "2082/83"} == {""}
    gone = [r for r in rows if r["fiscal_year"] == "2075/76" and r["trade_partner"] == "china"]
    assert [r["goods_group"] for r in gone if r["flow"] == "exports"] == ["all"]


def _bump(column, by=5_000):
    def edit(*args):
        *_, year, row = args
        if year == "2021/22" and (len(args) == 2 or args[0] == "india"):
            row[column] += by
        return row

    return edit


@pytest.mark.parametrize(
    ("over", "message"),
    [
        ({"direction": _direction(_bump(2))}, "partners"),
        ({"direction": _direction(_bump(9))}, "balance"),
        ({"imports": _goods("imports", _bump(4))}, "goods against total"),
        ({"direction": _direction(years=YEARS[:-1])}, "or later"),
        ({"direction": _direction(years=[y for y in YEARS if y != "2019/20"])}, "years differ"),
        (
            {"exports": _goods("exports", headings=[HEADINGS[1], HEADINGS[0], *HEADINGS[2:]])},
            "column 0 reads",
        ),
    ],
)
def test_refuses_a_file_that_does_not_add_up(over, message):
    with pytest.raises(ValueError, match=message):
        _records(**over)


def test_refuses_goods_moved_between_kinds_in_one_partner():
    # Each sheet still adds to its own total; only the partners' sum shows it.
    def edit(partner, year, row):
        if partner == "india" and year == "2021/22":
            row[2] += 500
            row[3] -= 500
        return row

    with pytest.raises(ValueError, match="all partners and their sum"):
        _records(imports=_goods("imports", edit))


def test_refuses_an_empty_cell_rather_than_reading_zero():
    def edit(partner, year, row):
        if partner == "china" and year == "2023/24":
            row[5] = None
        return row

    with pytest.raises(ValueError, match="expected a number"):
        _records(exports=_goods("exports", edit))


def test_refuses_a_change_of_unit(monkeypatch):
    # In billions the named 2019/20 difference would be refused first.
    monkeypatch.setattr(nrb, "KNOWN_GAPS", {})

    def billions(row):
        return [row[0], *(c / 1000 for c in row[1:])]

    with pytest.raises(ValueError, match="change of unit"):
        nrb.records(
            direction=_direction(lambda year, row: billions(row)),
            exports=_goods("exports", lambda p, y, row: billions(row)),
            imports=_goods("imports", lambda p, y, row: billions(row)),
        )

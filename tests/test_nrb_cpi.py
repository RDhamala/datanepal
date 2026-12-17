"""NRB National CPI workbook parser: shape guards and the change identity."""

from __future__ import annotations

import io

import openpyxl
import pytest

from ingestion.sources import nrb_cpi

GROUPS = list(nrb_cpi.GROUPS)


def _workbook(
    *, base="2023/24", years=None, shift=None, title="National Consumer Price Index"
) -> bytes:
    years = years or [f"{y}/{(y + 1) % 100:02d}" for y in range(1972, 2026)]
    base_pos = years.index(base) if base in years else 0
    # 2% a year in every group, indexed so the base year is exactly 100.
    index = [100 * 1.02 ** (i - base_pos) for i in range(len(years))]
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = nrb_cpi.SHEET
    ws.append([title])
    ws.append([f"({base} =100)"])
    ws.append(["Fiscal Year", "Index", None, None, "% Change", None, None])
    ws.append([None, *GROUPS, *GROUPS])
    for i, year in enumerate(years):
        change = [None] * 3 if i == 0 else [round((index[i] / index[i - 1] - 1) * 100, 2)] * 3
        if shift and year == shift:
            change = [c + 1 for c in change]
        ws.append([year, index[i], index[i], index[i], *change])
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def test_reads_every_year_and_group():
    rows, base = nrb_cpi.read_table(_workbook())
    assert base == "2023/24"
    assert len(rows) == 53 * 3
    newest = [r for r in rows if r["fiscal_year_ad"] == "2025/26"]
    assert {r["cpi_group"] for r in newest} == {"all", "food_beverages", "non_food_services"}
    assert {r["fiscal_year"] for r in newest} == {"2082/83"}
    assert all(r["pct_change"] == 2.0 for r in newest)


def test_bs_conversion():
    assert nrb_cpi._bs("2018/19") == "2075/76"
    assert nrb_cpi._bs("1999/00") == "2056/57"
    with pytest.raises(ValueError):
        nrb_cpi._bs("2018/20")


def test_misread_change_fails_loudly():
    with pytest.raises(ValueError, match="printed change"):
        nrb_cpi.read_table(_workbook(shift="2020/21"))


def test_chained_era_tolerance_is_named_not_global():
    # A 1-point gap is refused even inside the chained era: its tolerance is 0.3.
    with pytest.raises(ValueError, match="printed change"):
        nrb_cpi.read_table(_workbook(shift="2010/11"))


def test_stale_workbook_is_refused():
    years = [f"{y}/{(y + 1) % 100:02d}" for y in range(1972, 2024)]
    with pytest.raises(ValueError, match="newest fiscal year"):
        nrb_cpi.read_table(_workbook(base="2010/11", years=years))


def test_gap_in_years_is_refused():
    years = [f"{y}/{(y + 1) % 100:02d}" for y in range(1972, 2026) if y != 2000]
    with pytest.raises(ValueError, match="jump"):
        nrb_cpi.read_table(_workbook(years=years))


def test_retitled_sheet_is_refused():
    with pytest.raises(ValueError, match="sheet title"):
        nrb_cpi.read_table(_workbook(title="Provincial Consumer Price Index"))

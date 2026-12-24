"""The Customs trade connector's checks, on small workbooks built here."""

from __future__ import annotations

import io

import openpyxl
import pytest

from ingestion.sources import customs_trade as ct

FY = "2083/84"
TITLES = {
    1: "Based on  First Month (Shrawan) of FY 2083/84",
    3: "Based on  First Three Month (Shrawan-Asoj) of FY 2083/84",
    5: "Based on  First Five Month (Shrawan-Mangsir) of FY 2083/84",
}


def workbook(
    month: int = 5,
    imports: float = 1_000_000_000.0,
    exports: float = 150_000_000.0,
    chapters: dict[str, tuple[float, float]] | None = None,
    partners: dict[str, tuple[float, float]] | None = None,
    title: str | None = None,
) -> bytes:
    """A workbook shaped like Customs' own, Tables 1 to 3, Rs thousand."""
    chapters = chapters or {"27": (imports * 0.6, 0.0), "15": (imports * 0.4, exports)}
    partners = partners or {
        "India": (imports * 0.7, exports * 0.9),
        "China": (imports * 0.3, exports * 0.1),
    }
    wb = openpyxl.Workbook()
    wb.remove(wb.active)
    d = wb.create_sheet(ct.DIRECTION)
    d.append(["Table 1 : Foreign Trade Direction :", title or TITLES[month]])
    d.append([])
    d.append(
        [
            "SN",
            "Trade.Indicators",
            "FY 2082/83 (First Months)",
            "FY 2083/84 (First Months)",
            "Change.(%)",
        ]
    )
    d.append([1, "Imports (Rs.in `000)", 1.0, imports, 0.0])
    d.append([2, "Exports (Rs.in `000)", 1.0, exports, 0.0])
    c = wb.create_sheet(ct.CHAPTERS)
    c.append(["Table:2", "x"])
    c.append(["(figures are in Rs. Thousands)"])
    c.append(
        [
            "Chapter",
            "Description",
            "Imports_Value",
            "Exports_Value",
            "Trade_Balance",
            "Imports_Revenue",
        ]
    )
    for code, (i, e) in chapters.items():
        c.append([code, f"Chapter {code}", i, e, e - i, 0.0])
    c.append(
        [
            "",
            "Total",
            sum(v[0] for v in chapters.values()),
            sum(v[1] for v in chapters.values()),
            0.0,
            0.0,
        ]
    )
    p = wb.create_sheet(ct.PARTNERS)
    p.append(["Table 3", "x"])
    p.append(["(figures are in Rs. Thousands)"])
    p.append(["SN", "Partner Countries", "Imports_Value", "Exports_Value", "Trade_Balance"])
    for n, (name, (i, e)) in enumerate(partners.items(), 1):
        p.append([str(n), name, i, e, e - i])
    p.append(
        [
            "",
            "Total",
            sum(v[0] for v in partners.values()),
            sum(v[1] for v in partners.values()),
            0.0,
        ]
    )
    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()


def test_reads_a_workbook():
    month, rows = ct.read_workbook(workbook(), FY)
    assert month == 5
    kinds = {(r["breakdown"], r["flow"]) for r in rows}
    assert ("partner", "imports") in kinds and ("chapter", "exports") in kinds
    india = [r for r in rows if r["code"] == "India" and r["flow"] == "imports"]
    assert india[0]["value"] == pytest.approx(700_000_000.0)


@pytest.mark.parametrize("month", [1, 3, 5])
def test_month_from_title(month):
    assert ct.months_covered(TITLES[month], FY) == month


def test_title_count_must_agree_with_month_name():
    with pytest.raises(ct.CustomsShapeError, match="title says 4 months"):
        ct.months_covered("Based on First Four Month (Shrawan-Mangsir) of FY 2083/84", FY)


def test_workbook_for_another_year_fails():
    with pytest.raises(ct.CustomsShapeError, match="FY 2082/83"):
        ct.months_covered("Based on First Five Month (Shrawan-Mangsir) of FY 2082/83", FY)


def test_a_lost_partner_fails():
    # Customs' Total row still says the whole, but one partner is missing.
    raw = workbook(partners={"India": (700_000_000.0, 135_000_000.0)})
    with pytest.raises(ct.CustomsShapeError, match="partner Total against Table 1"):
        ct.read_workbook(raw, FY)


def test_a_moved_column_names_what_is_missing():
    raw = workbook()
    wb = openpyxl.load_workbook(io.BytesIO(raw))
    wb[ct.PARTNERS].cell(row=3, column=3, value="Import Value")
    out = io.BytesIO()
    wb.save(out)
    with pytest.raises(ct.CustomsShapeError, match="Imports_Value"):
        ct.read_workbook(out.getvalue(), FY)


def test_implausible_units_fail():
    # Rupees where thousands were expected.
    with pytest.raises(ct.CustomsShapeError, match="implausible"):
        ct.read_workbook(workbook(imports=1e12, exports=1e11), FY)


def page(*names: str) -> str:
    return "".join(
        f'<a href="https://giwmscdnone.gov.np/media/files/FTS_{n}.xlsx">x</a>' for n in names
    )


def test_months_must_not_have_a_gap():
    books = {"one": workbook(1, imports=100_000_000.0), "three": workbook(3, imports=300_000_000.0)}
    with pytest.raises(ct.CustomsShapeError, match="gap"):
        ct.records({FY: page("one", "three")}, lambda url: books[url.split("FTS_")[1][:-5]])


def test_a_month_twice_fails():
    books = {"a": workbook(1, imports=100_000_000.0), "b": workbook(1, imports=100_000_000.0)}
    with pytest.raises(ct.CustomsShapeError, match="twice"):
        ct.records({FY: page("a", "b")}, lambda url: books[url.split("FTS_")[1][:-5]])


def test_an_empty_page_fails():
    with pytest.raises(ct.CustomsShapeError, match="no workbooks"):
        ct.records({FY: "<html></html>"}, lambda url: b"")


def test_newest_menu_year():
    home = (
        '<a href="/category/fts-2081-082/">x</a>'
        '<a href="/category/foreign-trade-statistics2083-084-">y</a>'
    )
    assert ct.newest_menu_year(home) == "2083/84"

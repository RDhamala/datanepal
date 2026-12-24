"""NRB Current Macroeconomic and Financial Situation tables: shape guards and identities."""

from __future__ import annotations

import io

import openpyxl
import pytest

from ingestion.sources import nrb_cmefs as nc

# The synthetic edition: two months of 2023/24. Complete years run 2016/17 to
# 2022/23, so the annual annexes end at 2022/23.
ED = nc.Edition("2023/24", 2, "https://example.invalid/tables/")
LAST_FY, LAST_MONTH = 2023, 2


@pytest.fixture(autouse=True)
def _synthetic_edition_is_new_enough(monkeypatch):
    monkeypatch.setattr(nc, "NEWEST_AT_LEAST", "2023/24")
    monkeypatch.setattr(nc, "KNOWN_BAD_ROWS", {})


def _ad(y: int) -> str:
    return f"{y}/{(y + 1) % 100:02d}"


def _months(first: int, last_month: int = LAST_MONTH):
    for fy in range(first, LAST_FY + 1):
        for m in range(1, 13):
            if fy == LAST_FY and m > last_month:
                return
            yield fy, m


def _cpi(fy: int, m: int, g: int) -> float:
    return 100 * (1.05 + 0.01 * g) ** (fy - 2019 + m / 12)


def _workbook(
    *,
    shift=0,
    trade_ref=False,
    ref_mid=False,
    remit_annual_off=0.0,
    stale=False,
    header=None,
    cpi_off=0.0,
    mark_2022=True,
    bad_reserves=None,
) -> bytes:
    wb = openpyxl.Workbook()
    wb.remove(wb.active)
    pad = [None] * shift
    last_month = LAST_MONTH - 1 if stale else LAST_MONTH

    def sheet(name, title, head, sub):
        ws = wb.create_sheet(name)
        ws.append(pad + ["Annex"])
        ws.append(pad + [title])
        ws.append(pad + head)
        ws.append(pad + sub)
        return ws

    # Annex 2: prices, from 2019/20, columns from col 0.
    ws = sheet(
        "A2",
        "Price Statistics",
        ["Fiscal Year", "Mid-Month", "CPI  (Base Year 2023/24 = 100)*"],
        [
            None,
            None,
            "Overall Index",
            "% Change",
            "Food & Beverage",
            "% Change",
            "Non-food & Services",
            "% Change",
        ],
    )
    for fy, m in _months(2019, last_month):
        row = [_ad(fy) if m == 1 else None, nc.MONTHS[m - 1]]
        for g in range(3):
            yoy = ((1.05 + 0.01 * g) - 1) * 100 + (cpi_off if (fy, m, g) == (2022, 5, 0) else 0)
            row += [_cpi(fy, m, g), yoy]
        ws.append(pad + row)

    def ytd(fy, m, base):
        return base * (fy - 2000) * m

    # Monthly BoP and reserves, from 2016/17.
    ws = sheet(
        "A7",
        "Balance of Payments Indicators*(Monthly Series)",
        [
            "Fiscal Year",
            "Mid-Month (Cumulative)",
            "Current A/C \nBalance",
            "Balance on Goods",
            "Services\nNet",
            "Workers' Remittances",
            None,
            "Net Direct Investment",
            "BOP\n(-Deficit)",
        ],
        [None, None, None, None, None, "Amount", "% Change*"],
    )
    for fy, m in _months(2016, last_month):
        mark = "P" if fy == LAST_FY else ""
        ws.append(
            pad
            + [
                _ad(fy) + mark if m == 1 else None,
                nc.MONTHS[m - 1],
                ytd(fy, m, 10),
                0,
                0,
                ytd(fy, m, 100),
                5.0,
                0,
                ytd(fy, m, 20),
            ]
        )
    ws.append(pad + ["* % Change Y on Y"])

    ws = sheet(
        "A9",
        "Direction of Foreign Trade (Monthly Series)",
        [
            "Fiscal Year",
            "Mid-Month (Cumulative)",
            "Total Exports",
            None,
            "Total Import",
            None,
            "Total Trade Balance",
        ],
        [None, None, "Amount", "% Change*", "Amount", "% Change*"],
    )
    months = list(_months(2016, last_month))
    for i, (fy, m) in enumerate(months):
        x, im = ytd(fy, m, 3), ytd(fy, m, 30)
        row = [_ad(fy) if m == 1 else None, nc.MONTHS[m - 1], x, 1.0, im, 1.0, x - im]
        if (trade_ref and i == len(months) - 1) or (ref_mid and i == 30):
            row[2:] = ["#REF!"] * 5
        ws.append(pad + row)

    ws = sheet(
        "A10",
        "Foreign Exchange Reserves (Monthly Series)",
        [
            "Fiscal Year",
            "Mid-Month",
            "Gross Foreign Exchange Reserves (Rs. In Billion)",
            "Gross Foreign Exchange Reserves (USD In Million)",
            "Import Capacity in Months",
        ],
        [None, None, None, None, "Merchandise", "Merchandise & Services"],
    )
    for fy, m in _months(2016, last_month):
        usd = 10000 + fy + m
        npr = usd * 0.13  # Rs 130 a dollar, in billions against millions
        if bad_reserves == (fy, m):
            usd *= 1.3  # another month's dollar figure
        ws.append(pad + [_ad(fy) if m == 1 else None, nc.MONTHS[m - 1], npr, usd, 12.0, 10.0])

    # Annual annexes, 2010/11 to 2022/23 (older years are skipped).
    ws = sheet(
        "A6",
        "Balance of Payments Indicators*(Annual Series)",
        ["Fiscal Year", "Nepali Year", "Rs. in million", None, None, None, "As percentage of GDP"],
        [
            None,
            None,
            "Net exports of Goods and Services",
            "Current Account ",
            "Balance of Payments*",
            "Workers' Remittances",
            "Net exports",
            "Current Account ",
            "Balance of Payments",
            "Workers' Remittances",
        ],
    )
    for fy in range(2010, LAST_FY):
        mark = "P" if fy == 2022 and mark_2022 else ""
        off = remit_annual_off if fy == 2020 else 0
        ws.append(
            pad
            + [
                _ad(fy) + mark,
                _ad(fy + 57) + mark,
                -1,
                ytd(fy, 12, 10),
                ytd(fy, 12, 20),
                ytd(fy, 12, 100) + off,
                -20,
                1.5,
                2.5,
                25.0,
            ]
        )
    ws.append(pad + ["*(-Deficits)"])

    ws = sheet(
        "A8",
        "Direction of Foreign Trade (Annual Series)",
        ["Fiscal Year", "Nepali Year", "Rs. in million"],
        [None, None, "Exports", "Imports", "Trade Balance ", "Total Trade"],
    )
    for fy in range(2010, LAST_FY):
        x, im = ytd(fy, 12, 3), ytd(fy, 12, 30)
        ws.append(pad + [_ad(fy), _ad(fy + 57), x, im, x - im, x + im])

    ws = sheet(
        "A11",
        "Foreign Exchange Reserve (Annual Series)",
        [
            "Fiscal Year",
            "Fiscal Year (B.S.)",
            "Reserve in Billions (Rs.)",
            "Reserve in Millions (USD)",
            "Import Capacity in Months",
        ],
        [None, None, None, None, "Merchandise", "Merchandise and Services"],
    )
    for fy in range(2010, LAST_FY):
        ws.append(
            pad + [_ad(fy), _ad(fy + 57), (10000 + fy + 12) * 0.13, 10000 + fy + 12, 12.0, 10.0]
        )

    if header:
        name, row, col, text = header
        wb[name].cell(row=row, column=col + shift, value=text)

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def test_reads_every_annex_and_marks_provisional_years():
    out = nc.read_tables(_workbook(), ED)
    series = {(r["annex"], r["series"]) for r in out}
    assert ("prices", "cpi_yoy_all") in series and ("prices", "cpi_index_all") not in series
    remit = [r for r in out if r["annex"] == "bop_monthly" and r["series"] == "remittances"]
    assert len(remit) == 7 * 12 + LAST_MONTH
    newest = remit[-1]
    assert (newest["fiscal_year"], newest["month_number"], newest["mid_month"]) == (
        "2080/81",
        2,
        "September",
    )
    assert newest["fiscal_year_ad"] == "2023/24"
    # P-marked anywhere, or the edition's own year, is provisional; nothing else is.
    flags = {r["fiscal_year_ad"]: r["provisional"] for r in out}
    assert flags["2023/24"] and flags["2022/23"] and not flags["2021/22"]
    assert min(r["fiscal_year_ad"] for r in out if r["annex"] == "bop_annual") == "2016/17"


def test_a_table_moved_one_column_still_reads():
    assert len(nc.read_tables(_workbook(shift=1), ED)) == len(nc.read_tables(_workbook(), ED))


def test_trailing_spreadsheet_errors_are_dropped_from_trade_only():
    out = nc.read_tables(_workbook(trade_ref=True), ED)
    trade = [r for r in out if r["annex"] == "trade_monthly" and r["series"] == "exports"]
    assert trade[-1]["month_number"] == LAST_MONTH - 1
    with pytest.raises(ValueError, match="holds"):
        nc.read_tables(_workbook(ref_mid=True), ED)


def test_monthly_total_must_reach_the_annual_figure():
    with pytest.raises(ValueError, match="remittances 2020/21: July reads"):
        nc.read_tables(_workbook(remit_annual_off=5.0), ED)


def test_a_stale_workbook_fails_against_the_edition_title():
    with pytest.raises(ValueError, match="edition says 2 months of 2023/24"):
        nc.read_tables(_workbook(stale=True), ED)


def test_an_old_edition_fails(monkeypatch):
    monkeypatch.setattr(nc, "NEWEST_AT_LEAST", "2026/27")
    with pytest.raises(ValueError, match="expected 2026/27 or later"):
        nc.read_tables(_workbook(), ED)


def test_a_renamed_header_fails():
    with pytest.raises(ValueError, match="header at"):
        nc.read_tables(_workbook(header=("A7", 3, 6, "Remittance Inflows")), ED)


def test_printed_cpi_change_must_match_the_index():
    with pytest.raises(ValueError, match="CPI all 2022/23 month 5"):
        nc.read_tables(_workbook(cpi_off=0.5), ED)


def test_a_reserves_row_with_another_months_figure_fails(monkeypatch):
    with pytest.raises(ValueError, match=r"implied rate moves"):
        nc.read_tables(_workbook(bad_reserves=(2020, 5)), ED)
    # Named with its evidence, it is dropped and nothing else is.
    monkeypatch.setattr(nc, "KNOWN_BAD_ROWS", {("reserves_monthly", 2020, 5): "test"})
    out = nc.read_tables(_workbook(bad_reserves=(2020, 5)), ED)
    months = [
        (r["fiscal_year_ad"], r["month_number"])
        for r in out
        if r["annex"] == "reserves_monthly" and r["series"] == "reserves_usd_m"
    ]
    assert ("2020/21", 5) not in months and ("2020/21", 4) in months and ("2020/21", 6) in months


def test_a_known_bad_row_that_reads_correctly_fails(monkeypatch):
    monkeypatch.setattr(nc, "KNOWN_BAD_ROWS", {("reserves_monthly", 2020, 5): "test"})
    with pytest.raises(ValueError, match="remove the entry"):
        nc.read_tables(_workbook(), ED)


def test_edition_is_the_newest_tables_item_in_the_feed():
    feed = """<rss><channel>
      <item><title>Current Macroeconomic and Financial Situation-Nepali (Based on four months data of 2083/84)</title>
        <link>https://www.nrb.org.np/red/nepali/</link></item>
      <item><title>Current Macroeconomic and Financial Situation-Tables (Based on four months Data of 2026/27)</title>
        <link>https://www.nrb.org.np/red/tables-four/?utm_source=rss</link></item>
      <item><title>Current Macroeconomic and Financial Situation-Tables (Based on three months Data of 2026/27)</title>
        <link>https://www.nrb.org.np/red/tables-three/</link></item>
    </channel></rss>"""  # noqa: E501 -- the feed's titles, verbatim
    assert nc.find_edition(feed) == nc.Edition(
        "2026/27", 4, "https://www.nrb.org.np/red/tables-four/"
    )
    with pytest.raises(ValueError, match="no Tables item"):
        nc.find_edition("<rss><channel></channel></rss>")

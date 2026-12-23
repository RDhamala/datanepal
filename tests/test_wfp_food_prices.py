"""WFP's price file parses with plausible numbers when it is wrong, so each guard
is shown a file that is wrong in one way."""

import csv
import io

import pytest

from ingestion.sources import wfp_food_prices as wfp

ROW = {
    "date": "2026-10-15", "admin1": "Province No. 3", "admin2": "KATHMANDU",
    "market": "Kathmandu", "market_id": "652", "latitude": "27.72", "longitude": "85.32",
    "category": "cereals and tubers", "commodity": "Rice (coarse)", "commodity_id": "60",
    "unit": "KG", "priceflag": "actual", "pricetype": "Retail", "currency": "NPR",
    "price": "70", "usdprice": "0.5",
}  # fmt: skip


def _file(*changes: dict, drop: str | None = None) -> bytes:
    out = io.StringIO()
    writer = csv.DictWriter(out, [c for c in ROW if c != drop], extrasaction="ignore")
    writer.writeheader()
    writer.writerows({**ROW, **c} for c in changes)
    return out.getvalue().encode()


def test_a_price_is_read_with_its_market_and_unit():
    (row,) = wfp.read_prices(_file({}))
    assert (row["market_id"], row["commodity"], row["unit"], row["price_npr"]) == (
        652, "Rice (coarse)", "KG", 70.0,
    )  # fmt: skip


@pytest.mark.parametrize(
    ("change", "message"),
    [
        ({"unit": "50 KG"}, "priced per"),
        ({"currency": "USD"}, "currency"),
        ({"pricetype": "Wholesale"}, "pricetype"),
        ({"priceflag": "forecast"}, "priceflag"),
        ({"date": "2026-10-01"}, "the 15th"),
        ({"price": "0"}, "price is"),
        ({"price": "nan"}, "price is"),
    ],
)
def test_a_changed_meaning_is_refused(change, message):
    with pytest.raises(ValueError, match=message):
        wfp.read_prices(_file(change))


def test_two_prices_for_one_market_food_and_month_are_refused():
    with pytest.raises(ValueError, match="second price"):
        wfp.read_prices(_file({}, {"price": "75"}))


def test_a_renamed_column_is_named():
    with pytest.raises(ValueError, match="market_id"):
        wfp.read_prices(_file({}, drop="market_id"))


def _survey(newest_markets=25, newest="2026-10-15"):
    months = [f"{y}-{m:02d}-15" for y in range(2019, 2027) for m in range(1, 13)]
    months = [m for m in months if wfp.SURVEY_START <= m <= newest]
    return [
        {"price_date": m, "market_id": k, "commodity": f}
        for m in months
        for k in range(newest_markets if m == newest else 25)
        for f in wfp.FOODS
    ]


def test_a_complete_survey_passes():
    wfp.check_coverage(_survey())


def test_a_month_published_in_part_is_refused():
    with pytest.raises(ValueError, match="published in part"):
        wfp.check_coverage(_survey(newest_markets=9))


def test_a_stale_file_is_refused():
    with pytest.raises(ValueError, match="newest month"):
        wfp.check_coverage(_survey(newest="2026-09-15"))


def test_a_short_file_is_refused():
    with pytest.raises(ValueError, match="expected at least"):
        wfp.check_coverage(_survey()[-600:])

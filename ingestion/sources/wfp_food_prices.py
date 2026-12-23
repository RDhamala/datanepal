"""Monthly retail food prices by market -- World Food Programme, via HDX.

Source: https://data.humdata.org/dataset/wfp-food-prices-for-nepal
Licence: CC BY-IGO
Publisher: WFP

One row per market, food and month: the retail price in rupees. The file runs
from 2001, but as two surveys in one. Until March 2019 it holds rice and wheat
flour (and briefly fuel) in a changing handful of districts. From April 2019 it
holds 21 foods in 25 named market towns, and salt, sugar and mustard leaves
from January 2026. Everything is loaded; staging keeps the second survey.

There is no national row. WFP publishes prices, not an average, so neither
does this connector.

What is asserted before anything is yielded:

- the columns, by name;
- one currency, one price type and one flag, so a wholesale or a forecast price
  cannot arrive under the same heading;
- the unit of every food in FOODS. Oil by the litre becoming oil by the kilogram
  would load cleanly and be wrong by a tenth;
- every date is the 15th, WFP's marker for "this month";
- one price per market, food and month, above zero;
- in the newest month, nearly all of the 25 markets and 24 foods. A market can
  miss a month (Manthali missed most of 2020 to 2026), so this is a floor;
- the newest month is no older than NEWEST_AT_LEAST.
"""

from __future__ import annotations

import csv
import io
import logging
from collections.abc import Iterator
from datetime import date
from typing import Any

import dlt

from ingestion import http

logger = logging.getLogger(__name__)

HDX_PACKAGE_API = (
    "https://data.humdata.org/api/3/action/package_show?id=wfp-food-prices-for-nepal"
)
FILE_NAME = "wfp_food_prices_npl.csv"

COLUMNS = (
    "date", "admin1", "admin2", "market", "market_id", "latitude", "longitude",
    "category", "commodity", "commodity_id", "unit", "priceflag", "pricetype",
    "currency", "price", "usdprice",
)  # fmt: skip

#: Each food in the survey that began in April 2019, and the unit it is priced in.
FOODS = {
    "Rice (coarse)": "KG",
    "Rice (medium grain)": "KG",
    "Wheat flour": "KG",
    "Potatoes (red)": "KG",
    "Lentils (broken)": "KG",
    "Chickpeas": "KG",
    "Beans (black)": "KG",
    "Peanut": "KG",
    "Oil (mustard)": "L",
    "Oil (soybean)": "L",
    "Milk": "L",
    "Eggs": "Unit",
    "Meat (chicken)": "KG",
    "Fish": "KG",
    "Tomatoes": "KG",
    "Cabbage": "KG",
    "Carrots": "KG",
    "Pumpkin": "KG",
    "Mustard leaves": "KG",
    "Apples": "KG",
    "Bananas": "Dozen",
    "Oranges": "KG",
    "Salt": "KG",
    "Sugar": "KG",
}

SURVEY_START = "2019-04-15"
MARKETS = 25
MIN_MARKETS_IN_NEWEST_MONTH = 20
MIN_FOODS_IN_NEWEST_MONTH = 20
#: 25 markets, 21 foods and 89 months gave 43,633 rows on 2026-12-23.
MIN_SURVEY_ROWS = 43_000
NEWEST_AT_LEAST = "2026-10-15"


def resolve_file_url() -> str:
    payload = http.get_json(HDX_PACKAGE_API, what="WFP food prices package_show", timeout=60)
    if not payload.get("success"):
        raise RuntimeError("HDX package_show returned success=false")
    urls = [
        r["url"] for r in payload["result"]["resources"] if r["url"].endswith("/" + FILE_NAME)
    ]
    if len(urls) != 1:
        raise ValueError(f"package lists {len(urls)} files named {FILE_NAME}, expected 1")
    return urls[0]


def read_prices(content: bytes) -> list[dict[str, Any]]:
    reader = csv.DictReader(io.StringIO(content.decode("utf-8-sig")))
    missing = [c for c in COLUMNS if c not in (reader.fieldnames or ())]
    if missing:
        raise ValueError(f"price file is missing columns {missing}; it has {reader.fieldnames}")

    rows: list[dict[str, Any]] = []
    seen: set[tuple[str, int, int]] = set()
    for line, r in enumerate(reader, start=2):
        where = f"line {line} ({r['date']} {r['market']} {r['commodity']})"
        for column, expected in (("currency", "NPR"), ("pricetype", "Retail"),
                                 ("priceflag", "actual")):  # fmt: skip
            if r[column] != expected:
                raise ValueError(f"{where}: {column} is {r[column]!r}, expected {expected!r}")
        if r["commodity"] in FOODS and r["unit"] != FOODS[r["commodity"]]:
            raise ValueError(
                f"{where}: priced per {r['unit']!r}, expected {FOODS[r['commodity']]!r}"
            )
        if date.fromisoformat(r["date"]).day != 15:
            raise ValueError(f"{where}: expected the 15th, WFP's marker for a month")
        price = float(r["price"])
        if not price > 0:
            raise ValueError(f"{where}: price is {r['price']!r}")
        key = (r["date"], int(r["market_id"]), int(r["commodity_id"]))
        if key in seen:
            raise ValueError(f"{where}: a second price for the same market, food and month")
        seen.add(key)
        rows.append(
            {
                "price_date": r["date"],
                "admin1": r["admin1"],
                "admin2": r["admin2"],
                "market": r["market"],
                "market_id": int(r["market_id"]),
                "latitude": float(r["latitude"]),
                "longitude": float(r["longitude"]),
                "category": r["category"],
                "commodity": r["commodity"],
                "commodity_id": int(r["commodity_id"]),
                "unit": r["unit"],
                "price_npr": price,
            }
        )
    return rows


def check_coverage(rows: list[dict[str, Any]]) -> None:
    """Refuse a file that parsed but holds less than the survey is known to."""
    survey = [r for r in rows if r["price_date"] >= SURVEY_START and r["commodity"] in FOODS]
    if len(survey) < MIN_SURVEY_ROWS:
        raise ValueError(
            f"{len(survey):,} prices since April 2019, expected at least {MIN_SURVEY_ROWS:,}"
        )
    newest = max(r["price_date"] for r in survey)
    if newest < NEWEST_AT_LEAST:
        raise ValueError(f"newest month is {newest}, expected {NEWEST_AT_LEAST} or later")
    latest = [r for r in survey if r["price_date"] == newest]
    markets = len({r["market_id"] for r in latest})
    foods = len({r["commodity"] for r in latest})
    if markets < MIN_MARKETS_IN_NEWEST_MONTH or foods < MIN_FOODS_IN_NEWEST_MONTH:
        raise ValueError(
            f"{newest} has {markets} markets and {foods} foods, expected close to "
            f"{MARKETS} and {len(FOODS)}: a month published in part"
        )


@dlt.resource(name="prices", write_disposition="replace")
def prices() -> Iterator[dict[str, Any]]:
    response = http.get(resolve_file_url(), what="WFP food prices", timeout=120)
    rows = read_prices(response.content)
    check_coverage(rows)
    logger.info("  %d prices, newest %s", len(rows), max(r["price_date"] for r in rows))
    yield from rows


@dlt.source(name="wfp_food_prices")
def wfp_food_prices_source():
    return [prices()]

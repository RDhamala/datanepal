"""Rainfall by province and district, every ten days since 1981 — WFP via HDX.

Source: https://data.humdata.org/dataset/npl-rainfall-subnational
Licence: CC BY
Publisher: WFP, from CHIRPS version 2 (Climate Hazards Center, UC Santa Barbara)

CHIRPS blends satellite images with rain gauge readings on a grid of about
5 km. WFP averages the grid cells inside each province and district and keys
the result by OCHA P-code, so it joins the spine with no crosswalk. There is
no local-government level.

Shape: one row per place per dekad. A dekad starts on the 1st, 11th or 21st
of a month, so a year is 36 of them and the last of a month runs to its end.
`rfh` is the rainfall in millimetres and `rfh_avg` the same dekad's average
over 1989-2018. `version` says how settled the figure is: a forecast is
replaced by a preliminary figure, and that by a final one the month after.
All three are loaded; staging keeps only final.

A missing dekad is the failure to fear. The year it belongs to would still
have a total, and it would read as a dry year.
"""

from __future__ import annotations

import csv
import io
import logging
import math
import re
from collections import Counter
from collections.abc import Iterator
from datetime import date
from typing import Any

import dlt

from ingestion import http

logger = logging.getLogger(__name__)

HDX_PACKAGE_API = (
    "https://data.humdata.org/api/3/action/package_show?id=npl-rainfall-subnational"
)

COLUMNS = ("date", "adm_level", "PCODE", "n_pixels", "rfh", "rfh_avg", "version")
VERSIONS = {"final", "prelim", "forecast"}
PCODE = {1: re.compile(r"NP\d{2}"), 2: re.compile(r"NP\d{4}")}
EXPECTED_PLACES = {1: 7, 2: 77}
FIRST_DEKAD = date(1981, 1, 1)


def _url() -> str:
    """The full-history CSV. The package also lists a five-year extract."""
    payload = http.get_json(HDX_PACKAGE_API, what="HDX rainfall package_show", timeout=60)
    if not payload.get("success"):
        raise RuntimeError("HDX package_show returned success=false")
    urls = [
        r["url"]
        for r in payload["result"]["resources"]
        if r.get("format") == "CSV" and (r.get("name") or "").endswith("-full.csv")
    ]
    if len(urls) != 1:
        raise RuntimeError(f"Expected one full rainfall CSV in the package, found {len(urls)}")
    return urls[0]


def _dekads(first: date, last: date) -> list[date]:
    """Every dekad start from `first` to `last`, both included."""
    return [
        d
        for year in range(first.year, last.year + 1)
        for month in range(1, 13)
        for day in (1, 11, 21)
        if first <= (d := date(year, month, day)) <= last
    ]


def _parse(text: str) -> list[dict[str, Any]]:
    """Typed rows, or an error naming what the file no longer has."""
    reader = csv.DictReader(io.StringIO(text))
    missing = [c for c in COLUMNS if c not in (reader.fieldnames or [])]
    if missing:
        raise ValueError(f"WFP rainfall file has lost columns: {', '.join(missing)}")

    rows: list[dict[str, Any]] = []
    for line in reader:
        level, pcode = int(line["adm_level"]), line["PCODE"].strip()
        if level not in PCODE or not PCODE[level].fullmatch(pcode):
            raise ValueError(f"WFP rainfall: {pcode!r} is not a level {level} P-code")
        if line["version"] not in VERSIONS:
            raise ValueError(f"WFP rainfall: unknown version {line['version']!r}")
        row = {
            "dekad_start": date.fromisoformat(line["date"]),
            "admin_level": level,
            "place_pcode": pcode,
            "n_pixels": float(line["n_pixels"]),
            "rainfall_mm": float(line["rfh"]),
            "normal_mm": float(line["rfh_avg"]),
            "version": line["version"],
        }
        for column in ("n_pixels", "rainfall_mm", "normal_mm"):
            if not math.isfinite(row[column]) or row[column] < 0:
                raise ValueError(
                    f"WFP rainfall: {column} is {row[column]} for {pcode} on {line['date']}"
                )
        rows.append(row)
    return rows


def _check(rows: list[dict[str, Any]]) -> None:
    """Every place has every dekad since January 1981, once."""
    places = {
        level: {r["place_pcode"] for r in rows if r["admin_level"] == level}
        for level in EXPECTED_PLACES
    }
    problems = [
        f"level {level}: {len(places[level])} places (expected {n})"
        for level, n in EXPECTED_PLACES.items()
        if len(places[level]) != n
    ]
    if rows:
        expected = set(_dekads(FIRST_DEKAD, max(r["dekad_start"] for r in rows)))
        seen = Counter((r["place_pcode"], r["dekad_start"]) for r in rows)
        repeated = sum(n > 1 for n in seen.values())
        if repeated:
            problems.append(f"{repeated} place-dekads appear more than once")
        if len(seen) != len(expected) * sum(EXPECTED_PLACES.values()):
            short = [p for p, n in Counter(p for p, _ in seen).items() if n != len(expected)]
            problems.append(f"not {len(expected)} dekads each: {', '.join(sorted(short)[:5])}")
        if stray := {d for _, d in seen} - expected:
            problems.append(f"dates that start no dekad: {sorted(stray)[:3]}")
    if problems:
        raise ValueError("WFP rainfall coverage unexpected: " + "; ".join(problems[:10]))


@dlt.resource(name="rainfall", write_disposition="replace")
def rainfall() -> Iterator[list[dict[str, Any]]]:
    """Yield one row per place and dekad."""
    response = http.get(_url(), what="WFP rainfall CSV", timeout=180)
    rows = _parse(response.content.decode("utf-8-sig"))
    _check(rows)
    logger.info("WFP rainfall: %d rows to %s", len(rows), max(r["dekad_start"] for r in rows))
    yield rows


@dlt.source(name="wfp_rainfall")
def wfp_rainfall_source():
    return [rainfall()]

"""Nepal's National Health Facility Registry, as counts by local government.

Source: https://nhfr.mohp.gov.np/search (Ministry of Health)
Licence: see catalog/sources/mohp-nhfr.yml.

The registry's public search page has an "Export CSV" button that needs no
account, and this reads what that button downloads: one row per facility, with
its code, name, place, authority, ownership and level. The page's own JSON is
not used, because it also carries each facility's contact person and telephone
number. Facility names stop here too. Some clinics are named after a doctor,
and the figures need only counts, so rows are counted in memory and dropped.

The registry is a live list with no dated releases. A monthly live load would
give last month's figures no source to be rebuilt from, so each reading is
recorded once, as counts, in ingestion/snapshots/nhfr/<date>.csv, and the
pipeline loads those files. To take a new reading:

    python -m ingestion.sources.mohp_facilities

Coverage is the failure to fear. The disaster portal's copy of this registry
has 8,730 facilities and none at all in 76 local governments, and nothing in
the file says so. A reading is refused unless all 753 are present, each with a
public primary care facility, and the total is one the full list could have.
"""

from __future__ import annotations

import csv
import io
import re
from collections import Counter, defaultdict
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any

import dlt

from ingestion import http

URL = (
    "https://nhfr.mohp.gov.np/api/health-registry/hf_list/download"
    "?province=&district=&palika=&authority=&type=&service=&role=0"
    "&tab=hf_services&col=service_id&isserv=0"
)
RECORDINGS = Path(__file__).resolve().parents[1] / "snapshots" / "nhfr"

HEADER = [
    "HF Code", "HF Name", "Province", "District", "Palika", "Ward",
    "Authority-Level", "Authority", "Ownership", "Facility Level",
]
COLUMNS = [
    "nhfr_code", "registry_district", "registry_name", "facility_level", "authority", "facilities",
]
AUTHORITIES = {"Government", "Non-Government"}
# The levels a local government runs its everyday care from. Every local
# government has at least one, so one without is a hole in the download.
PRIMARY = {
    "Basic Health Service Centre", "Health Post", "Community Health Unit",
    "Urban Health Center", "Primary Health Center",
}

EXPECTED_DISTRICTS = 77
EXPECTED_LOCAL_UNITS = 753
# 11,833 on 23 December 2026. The Department of Health Services counted 14,313
# in 2022/23, community units outside the registry included.
PLAUSIBLE_FACILITIES = (11_000, 20_000)


def _clean(text: str | None) -> str:
    return re.sub(r"\s+", " ", text or "").strip()


def count_facilities(text: str) -> list[dict[str, Any]]:
    """Counts by local government, level and authority. No facility survives."""
    reader = csv.DictReader(io.StringIO(text))
    if reader.fieldnames != HEADER:
        raise ValueError(f"NHFR export header changed: {reader.fieldnames}")
    counts: Counter[tuple[str, str, str]] = Counter()
    places: dict[str, tuple[str, str]] = {}
    seen: set[str] = set()
    for row in reader:
        code = _clean(row["HF Code"])
        if not re.fullmatch(r"[1-7]\d{9}", code) or code in seen:
            raise ValueError(f"NHFR: malformed or repeated facility code {code!r}")
        seen.add(code)
        authority = _clean(row["Authority"])
        if authority not in AUTHORITIES:
            raise ValueError(f"NHFR: unknown authority {authority!r}")
        # The first five digits are the registry's own local government code.
        unit = code[:5]
        name = (_clean(row["District"]), _clean(row["Palika"]))
        if places.setdefault(unit, name) != name:
            raise ValueError(f"NHFR: code {unit} is both {places[unit]} and {name}")
        counts[(unit, _clean(row["Facility Level"]), authority)] += 1
    rows = [
        {
            "nhfr_code": unit,
            "registry_district": places[unit][0],
            "registry_name": places[unit][1],
            "facility_level": level,
            "authority": authority,
            "facilities": n,
        }
        for (unit, level, authority), n in sorted(counts.items())
    ]
    check(rows)
    return rows


def check(rows: list[dict[str, Any]]) -> None:
    units: dict[str, int] = defaultdict(int)
    for r in rows:
        if r["facilities"] < 1:
            raise ValueError(f"NHFR: empty count for {r['nhfr_code']}")
        primary = r["authority"] == "Government" and r["facility_level"] in PRIMARY
        units[r["nhfr_code"]] += r["facilities"] if primary else 0
    if len(units) != EXPECTED_LOCAL_UNITS:
        raise ValueError(f"NHFR: {len(units)} local governments, expected {EXPECTED_LOCAL_UNITS}")
    districts = {r["registry_district"] for r in rows}
    if len(districts) != EXPECTED_DISTRICTS:
        raise ValueError(f"NHFR: {len(districts)} districts, expected {EXPECTED_DISTRICTS}")
    without = sorted(u for u, n in units.items() if not n)
    if without:
        raise ValueError(f"NHFR: no public primary care facility in {without}")
    total = sum(r["facilities"] for r in rows)
    low, high = PLAUSIBLE_FACILITIES
    if not low <= total <= high:
        raise ValueError(f"NHFR: {total} facilities, expected {low} to {high}")


def read_recordings(root: Path = RECORDINGS) -> list[dict[str, Any]]:
    """Every dated reading, checked again as it is read."""
    out: list[dict[str, Any]] = []
    for path in sorted(root.glob("*.csv")):
        recorded_on = date.fromisoformat(path.stem)
        with path.open(encoding="utf-8", newline="") as f:
            reader = csv.DictReader(f)
            if reader.fieldnames != COLUMNS:
                raise ValueError(f"{path.name}: unexpected columns {reader.fieldnames}")
            rows = [{**r, "facilities": int(r["facilities"])} for r in reader]
        check(rows)
        out += [
            {
                "row_id": "|".join(
                    [path.stem, r["nhfr_code"], r["facility_level"], r["authority"]]
                ),
                "recorded_on": recorded_on,
                **r,
            }
            for r in rows
        ]
    if not out:
        raise ValueError(f"No NHFR recordings in {root}")
    return out


def record(root: Path = RECORDINGS) -> Path:
    """Download the public export and keep its counts under today's date."""
    # The server builds the file on request, which takes about twenty seconds.
    response = http.get(URL, what="health facility registry export", timeout=120)
    rows = count_facilities(response.content.decode("utf-8-sig"))
    root.mkdir(parents=True, exist_ok=True)
    path = root / f"{datetime.now(UTC).date().isoformat()}.csv"
    with path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, COLUMNS, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
    return path


@dlt.resource(name="facility_counts", write_disposition="replace", primary_key="row_id")
def facility_counts():
    yield from read_recordings()


@dlt.source(name="mohp_facilities")
def mohp_facilities_source():
    return facility_counts()


if __name__ == "__main__":
    print(record())

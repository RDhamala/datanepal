"""Build the BIPAD crosswalks: the portal's own place ids -> P-codes.

BIPAD numbers its places itself and publishes no P-code. The two lists are
never compared as wholes. Within one district and one unit type both hold the
same number of units, and there:

1. `name`: the romanised names are the same, letter for letter;
2. `position`: of what is left, the two units whose centre points are nearest
   each other, taken closest first;
3. `elimination`: one unit is left on each side.

A spelling is compared for equality and nothing else. BIPAD writes Fakfokathum
as Phakphokthum, and no rule here knows that: it is found by where it is.
Names of `position` and `elimination` pairs are printed for a person to read.
Checked one by one on 23 December 2026: all 156 were one place, spelled two ways.

Run once, by hand, if BIPAD renumbers its places:

    python -m ingestion.crosswalks.bipad_places
"""

from __future__ import annotations

import csv
import math
import re
from collections import Counter, defaultdict
from pathlib import Path

import duckdb

from ingestion.sources.bipad_incidents import DISTRICTS, LOCAL_UNITS, _results

ROOT = Path(__file__).resolve().parents[2]
WAREHOUSE = ROOT / "warehouse" / "datanepal.duckdb"
SEEDS = ROOT / "transform" / "seeds"
#: The P-code's seventh character is the unit type.
TYPE_DIGIT = {
    "Metropolitan City": "1",
    "Submetropolitan City": "2",
    "Municipality": "3",
    "Rural Municipality": "4",
}
#: The one district the two lists romanise differently.
DISTRICT_SPELLING = {"chitwan": "chitawan"}


def _letters(name: str) -> str:
    return re.sub(r"[^a-z]", "", name.lower())


def _km(a: tuple[float, float], b: tuple[float, float]) -> float:
    return 111 * math.hypot(a[0] - b[0], (a[1] - b[1]) * math.cos(math.radians(a[0])))


def _spine() -> dict[str, tuple[str, tuple[float, float] | None]]:
    con = duckdb.connect(str(WAREHOUSE), read_only=True)
    try:
        rows = con.execute(
            "select u.pcode, trim(u.name_en), p.lat, p.lon from raw_hdx_admin.admin_units u "
            "left join raw_hdx_boundaries.admin_points p using (pcode) "
            "where u.admin_level in (2, 3) and u.unit_type is distinct from 'protected_area'"
        ).fetchall()
    finally:
        con.close()
    return {code: (name, (lat, lon)) for code, name, lat, lon in rows}


def match_districts(districts: list[dict], spine: dict) -> dict[int, str]:
    codes = {_letters(name): code for code, (name, _) in spine.items() if len(code) == 6}
    out = {}
    for d in districts:
        name = _letters(d["title_en"])
        out[d["id"]] = codes[DISTRICT_SPELLING.get(name, name)]
    if len(set(out.values())) != DISTRICTS:
        raise ValueError(f"{len(set(out.values()))} districts matched, expected {DISTRICTS}")
    return out


def match_units(units: list[dict], districts: dict[int, str], spine: dict) -> list[tuple]:
    theirs, ours = defaultdict(list), defaultdict(list)
    for u in units:
        if u["type"] in TYPE_DIGIT:
            theirs[districts[u["district"]] + TYPE_DIGIT[u["type"]]].append(u)
    for code in spine:
        if len(code) > 6:
            ours[code[:7]].append(code)
    if {k: len(v) for k, v in theirs.items()} != {k: len(v) for k, v in ours.items()}:
        raise ValueError("BIPAD and the spine disagree on the units of some district and type")

    rows = []
    for group, left in theirs.items():
        free = ours[group]
        for u in list(left):
            same = [c for c in free if _letters(spine[c][0]) == _letters(u["title_en"])]
            if len(same) == 1:
                rows.append((u["id"], same[0], "name"))
                free.remove(same[0])
                left.remove(u)
        method = "elimination" if len(left) == 1 else "position"
        while left:
            u, code = min(
                ((u, c) for u in left for c in free),
                key=lambda pair: (
                    _km(tuple(reversed(pair[0]["centroid"]["coordinates"])), spine[pair[1]][1]),
                    pair[0]["id"],
                ),
            )
            print(f"{method:<12} {code}  {u['title_en']} = {spine[code][0]}")
            rows.append((u["id"], code, method))
            left.remove(u)
            free.remove(code)
    if len({r[0] for r in rows}) != LOCAL_UNITS or len({r[1] for r in rows}) != LOCAL_UNITS:
        raise ValueError(f"{len(rows)} local units matched, expected {LOCAL_UNITS} one to one")
    return sorted(rows)


def main() -> None:
    spine = _spine()
    districts = match_districts(_results("district/?limit=1000", "BIPAD districts"), spine)
    units = match_units(
        _results("municipality/?limit=10000", "BIPAD local units"), districts, spine
    )
    for name, header, rows in (
        ("bipad_district_crosswalk", ("district_id", "ocha_pcode"), sorted(districts.items())),
        ("bipad_municipality_crosswalk", ("municipality_id", "ocha_pcode", "method"), units),
    ):
        with (SEEDS / f"{name}.csv").open("w", newline="", encoding="utf-8") as f:
            writer = csv.writer(f, lineterminator="\n")
            writer.writerow(header)
            writer.writerows(rows)
    print(Counter(method for *_, method in units))


if __name__ == "__main__":
    main()

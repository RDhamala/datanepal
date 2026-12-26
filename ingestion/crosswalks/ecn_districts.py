"""Build transform/seeds/ecn_district_crosswalk.csv: ECN district id -> P-code.

ECN numbers districts in its own order, so the mapping has to be built rather
than read off. It is built from geometry, not names:

1. ECN's own district polygons (seven files, one per province) give each ECN
   district id a shape. Each feature carries DCODE, the id ECN's result files
   use, and STATE_C, its province.
2. A regular grid of points is laid over each ECN polygon and the points that
   fall inside it are kept -- so a concave district is sampled where it
   actually is, which a single centroid does not guarantee.
3. Every kept point is located in the COD-AB district polygons already in the
   warehouse. The district holding the most points wins, and must hold at
   least MIN_SHARE of the points that land in any district: two
   independently digitised boundary sets disagree at the edges, never by a
   whole district. Points landing in no COD district are counted and
   reported, not voted: ECN draws Nepal's 2020 official map, which includes
   Kalapani-Lipulekh-Limpiyadhura in Darchula, and COD-AB does not, so a
   sixth of ECN's Darchula lies outside every COD polygon. That is a
   boundary disagreement, not an identity one, and it is printed so it stays
   visible.
4. The winner's province digits must equal STATE_C, and the result must be
   1:1 and total at 77. Anything else raises; nothing is written.

Names are never compared. ECN's Nepali spellings are printed beside each match
for a human to read, nothing more.

Run once, by hand, when ECN changes its numbering:

    python -m ingestion.crosswalks.ecn_districts

It reads the warehouse read-only and makes eight requests to ECN, paced.
ECN's polygons are not stored: they carry no licence statement, and only the
id-to-P-code pairs they yield are kept.
"""

from __future__ import annotations

import csv
import json
import sys
import time
from collections import Counter
from pathlib import Path

import duckdb
import httpx

from ingestion import http
from ingestion.sources.ecn_hor import (
    BASE,
    DISTRICT_LOOKUP,
    EXPECTED_DISTRICTS,
    HANDLER,
    REQUEST_PAUSE_SECONDS,
    _fetch_json,
    _session,
)

ROOT = Path(__file__).resolve().parents[2]
WAREHOUSE = ROOT / "warehouse" / "datanepal.duckdb"
OUT = ROOT / "transform" / "seeds" / "ecn_district_crosswalk.csv"
PROVINCE_FILE = "JSONFiles/JSONMap/geojson/District/STATE_C_{n}.json"
GRID = 40  # points per side of each district's bounding box
MIN_SHARE = 0.9

Ring = list[tuple[float, float]]
Shape = list[list[Ring]]  # polygons -> rings (first is the shell, rest holes)


def _shape(geometry: dict) -> Shape:
    coords = geometry["coordinates"]
    polys = [coords] if geometry["type"] == "Polygon" else coords
    return [[[(float(x), float(y)) for x, y, *_ in ring] for ring in poly] for poly in polys]


def _in_ring(x: float, y: float, ring: Ring) -> bool:
    inside = False
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i]
        xj, yj = ring[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside


def _contains(shape: Shape, x: float, y: float) -> bool:
    return any(
        _in_ring(x, y, poly[0]) and not any(_in_ring(x, y, hole) for hole in poly[1:])
        for poly in shape
    )


def _bbox(shape: Shape) -> tuple[float, float, float, float]:
    xs = [x for poly in shape for x, _ in poly[0]]
    ys = [y for poly in shape for _, y in poly[0]]
    return min(xs), min(ys), max(xs), max(ys)


def _interior_points(shape: Shape) -> list[tuple[float, float]]:
    x0, y0, x1, y1 = _bbox(shape)
    points = []
    for i in range(GRID):
        for j in range(GRID):
            x = x0 + (i + 0.5) * (x1 - x0) / GRID
            y = y0 + (j + 0.5) * (y1 - y0) / GRID
            if _contains(shape, x, y):
                points.append((x, y))
    return points


def _cod_districts() -> dict[str, tuple[Shape, tuple[float, float, float, float]]]:
    con = duckdb.connect(str(WAREHOUSE), read_only=True)
    try:
        rows = con.sql(
            "select pcode, geometry from raw_hdx_boundaries.boundaries where admin_level = 2"
        ).fetchall()
    finally:
        con.close()
    if len(rows) != EXPECTED_DISTRICTS:
        raise ValueError(f"COD-AB has {len(rows)} districts in the warehouse, expected 77.")
    out = {}
    for pcode, geometry in rows:
        shape = _shape(json.loads(geometry))
        out[pcode] = (shape, _bbox(shape))
    return out


def _fetch_ecn() -> tuple[list[dict], dict[int, str]]:
    features: list[dict] = []
    with httpx.Client(timeout=60, follow_redirects=True, verify=http.verify()) as client:
        token = _session(client)
        names = {int(d["id"]): d["name"] for d in _fetch_json(client, token, DISTRICT_LOOKUP)}
        for n in range(1, 8):
            time.sleep(REQUEST_PAUSE_SECONDS)
            file = PROVINCE_FILE.format(n=n)
            payload = http.client_get_json(
                client,
                HANDLER,
                what=f"ECN {file}",
                params={"file": file},
                headers={
                    "x-csrf-token": token,
                    "x-requested-with": "XMLHttpRequest",
                    "referer": BASE + "/",
                },
            )
            features.extend(payload["features"])
    return features, names


def build() -> list[dict]:
    cod = _cod_districts()
    features, names = _fetch_ecn()

    rows = []
    for f in features:
        props = f["properties"]
        ecn_id = int(props["DCODE"])
        province = int(props["STATE_C"])
        points = _interior_points(_shape(f["geometry"]))
        if len(points) < 50:
            raise ValueError(f"ECN district {ecn_id}: only {len(points)} interior points.")
        votes: Counter[str] = Counter()
        for x, y in points:
            for pcode, (shape, (bx0, by0, bx1, by1)) in cod.items():
                if bx0 <= x <= bx1 and by0 <= y <= by1 and _contains(shape, x, y):
                    votes[pcode] += 1
                    break
        located = sum(votes.values())
        if not located:
            raise ValueError(f"ECN district {ecn_id}: no point falls in any COD district.")
        pcode, hits = votes.most_common(1)[0]
        share = hits / located
        outside = 1 - located / len(points)
        print(
            f"{ecn_id:>3}  {pcode}  {share:6.1%} of located  "
            f"{outside:5.1%} outside COD  {names.get(ecn_id, '?')}"
        )
        if share < MIN_SHARE:
            raise ValueError(f"ECN district {ecn_id}: best match {pcode} holds only {share:.1%}.")
        if int(pcode[2:4]) != province:
            raise ValueError(f"ECN district {ecn_id}: {pcode} is not in province {province}.")
        rows.append({"ecn_district_id": ecn_id, "ocha_pcode": pcode, "ecn_dcode": props["DCODE"]})

    ids = Counter(r["ecn_district_id"] for r in rows)
    pcodes = Counter(r["ocha_pcode"] for r in rows)
    if len(rows) != EXPECTED_DISTRICTS or max(ids.values()) > 1 or max(pcodes.values()) > 1:
        raise ValueError(
            f"Not 1:1 and total: {len(rows)} rows, {len(ids)} ids, {len(pcodes)} P-codes."
        )
    return sorted(rows, key=lambda r: r["ecn_district_id"])


def main() -> int:
    rows = build()
    with OUT.open("w", newline="") as fh:
        writer = csv.DictWriter(fh, fieldnames=["ecn_district_id", "ocha_pcode", "ecn_dcode"])
        writer.writeheader()
        writer.writerows(rows)
    print(f"wrote {len(rows)} rows to {OUT.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

"""Offline audit of SAGE lower-house seats against the published DataNepal spine."""

import csv
import hashlib
import io
import json
import sqlite3
import sys
from collections import defaultdict
from contextlib import closing
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "publish" / "dist"
DIGESTS = {
    "csv": "a6227cd3878c8d3bb71d2bc9fc2aa3ca6f752627ee05389df9cf3b78abdabbf3",
    "gpkg": "f523bb4d7a1ce594993732e50cfe3272782980709154b98b93e4400c30887a75",
}
ALIASES = {
    "Tehrathum": "Terhathum",
    "Dhanusha": "Dhanusa",
    "Chitwan": "Chitawan",
    "Tanahun": "Tanahu",
    "Nawalparasi (Bardaghat Susta East)": "Nawalparasi East",
    "Nawalparasi (Bardaghat Susta West)": "Nawalparasi West",
    "Kapilvastu": "Kapilbastu",
    "Eastern Rukum": "Rukum East",
    "Western Rukum": "Rukum West",
}
WINNERS = {
    "party_2598": "Communist Party of Nepal (Unified Marxist–Leninist)",
    "party_2583": "Nepali Congress",
    "party_2528": "Rastriya Swatantra Party",
    "party_2501": "Shram Sanskriti Party",
    "party_2557": "Nepali Communist Party",
    "party_2604": "Rastriya Prajatantra Party",
    "independent": "Independent",
}


def archive(path, kind):
    data = Path(path).read_bytes()
    if hashlib.sha256(data).hexdigest() != DIGESTS[kind]:
        raise ValueError(f"Unreviewed SAGE {kind} release")
    return ZipFile(io.BytesIO(data))


def spine():
    keys = {
        p["place_id"]: p["id_value"]
        for p in json.loads((DIST / "place_identifiers.json").read_text())
        if p["id_system"] == "ecn_constituency"
    }
    places = {
        p["name_en"]: (p["place_id"], keys[p["place_id"]])
        for p in json.loads((DIST / "places.json").read_text())
        if p["place_id"] in keys and p["is_current"]
    }
    if len(places) != 165 or len({key for _, key in places.values()}) != 165:
        raise ValueError("Incomplete ECN keys")
    return places


def official():
    contests = defaultdict(list)
    path = ROOT / "ingestion/snapshots/ecn_hor_2026_constituencies.csv"
    with path.open(encoding="utf-8", newline="") as stream:
        for row in csv.DictReader(stream):
            key = row["ecn_district_id"] + "-" + row["constituency_no"]
            contests[key].append(row)
    return contests


def reconcile(key, ranked, certified):
    """Keep the certified result, even where sorting raw ballots would change it."""
    if key == "20-1":
        if ranked[0][:2] != (29863, "Rastriya Swatantra Party"):
            raise ValueError("Review Dhanusa 1 against the new release")
        ranked = ranked[1:]
    winner, = [r for r in certified if r["elected"] == "true"]
    expected = (int(winner["votes"]), WINNERS[winner["party_id"]])
    if ranked[0][:2] != expected or sum(r[0] for r in ranked) != sum(
        int(r["votes"]) for r in certified
    ):
        raise ValueError(f"ECN mismatch at {key}")
    return ranked


def read_ballots(source, year):
    groups = defaultdict(list)
    method = "" if year == 2017 else "First-past-the-post"
    with source.open(f"SAGE_Nepal_{year}.csv") as stream:
        for r in csv.DictReader(io.TextIOWrapper(stream, encoding="utf-8-sig")):
            if r["election_type"] != "Legislative (lower house)" or r["special_type"] != method:
                continue
            groups[int(r["polygon_id"]), r["NAME2"]].append(
                (int(r["votes"]), r["party"], r["candidate"], int(r["total_votes"]))
            )
    return groups


def history(source, shapes):
    places, certified = spine(), official()
    previous = {}
    for year in (2017, 2022, 2026):
        seen = set()
        for (polygon, label), rows in read_ballots(source, year).items():
            district, number = label.rsplit(" ", 1)
            name = ALIASES.get(district, district) + " " + number
            pid, key = places[name]
            if pid in seen or shapes.get((year, polygon)) != label:
                raise ValueError(f"Invalid geography for {year} {name}")
            seen.add(pid)
            total = sum(r[0] for r in rows)
            if total <= 0 or any(r[0] < 0 or r[3] != total for r in rows):
                raise ValueError(f"Inconsistent vote totals for {year} {name}")
            ranked = sorted(rows, key=lambda r: -r[0])
            if year == 2026:
                ranked = reconcile(key, ranked, certified[key])
            if len(ranked) < 2 or ranked[0][0] == ranked[1][0]:
                raise ValueError(f"Ambiguous winner for {year} {name}")
            votes = sum(r[0] for r in ranked)
            gap = ranked[0][0] - ranked[1][0]
            yield {
                "year": year, "place_id": pid, "polygon_id": polygon, "contest": key,
                "votes": votes, "margin": gap, "margin_pp": 100 * gap / votes,
                "previous_party_label": previous.get(pid),
                "source": "SAGE + ECN" if year == 2026 else "SAGE",
                "excluded_votes": total - votes,
                "leaders": [
                    {"candidate": candidate, "party": party, "votes": count,
                     "share_pct": 100 * count / votes, "winner": i == 0}
                    for i, (count, party, candidate, _) in enumerate(ranked[:3])
                ],
            }
            previous[pid] = ranked[0][1]
        if len(seen) != 165:
            raise ValueError(f"Missing seats in {year}")


def main(csv_zip, gpkg_zip):
    with archive(gpkg_zip, "gpkg") as geo, closing(sqlite3.connect(":memory:")) as db:
        db.deserialize(geo.read("SAGE_Nepal_polygons.gpkg"))
        shapes = {
            (year, polygon): name
            for year, polygon, name in db.execute(
                "SELECT year, polygon_id, NAME2 FROM polygons "
                "WHERE geometry_type = 'Actual' AND length(geom) > 8"
            )
        }
    with archive(csv_zip, "csv") as source:
        records = list(history(source, shapes))
    target = ROOT / "warehouse" / "seat-history.json"
    target.parent.mkdir(exist_ok=True)
    target.write_text(json.dumps(records, ensure_ascii=False, allow_nan=False), encoding="utf-8")
    print(f"Verified {len(records)} constituency results")


if __name__ == "__main__":
    main(*sys.argv[1:])

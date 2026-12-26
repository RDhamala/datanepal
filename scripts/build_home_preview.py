"""Build a standalone preview from the verified local index, outside web/out."""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "publish" / "dist"
METRICS = ["literacy_rate", "households", "absent_population_abroad",
           "population_5plus", "literate_population"]


def render(dist, values, template):
    places = {
        p["place_id"]: p for p in json.loads((dist / "places.json").read_text())
        if p["is_current"] and p["admin_level"] in (0, 1, 2, 3)
    }
    data = {}
    for p in places.values():
        code = p["ocha_pcode"]
        group = places.get(p["parent_place_id"])
        data[code] = [
            p["name_en"], group["ocha_pcode"] if group else None,
            [values[code, key, year] for key in METRICS for year in (2011, 2021)],
        ]
    if len(data) != 838:
        raise ValueError("Incomplete place coverage")
    shapes = {}
    for p in json.loads((dist / "place_boundaries.json").read_text()):
        if p["place_id"] not in places or p["admin_level"] != 2:
            continue
        rings = json.loads(p["geometry_geojson"])["coordinates"]
        paths = []
        for polygon in rings:
            for ring in polygon:
                paths.append("M" + " ".join(
                    f"{round((x-79.9)*1000)},{round((30.55-y)*1140)}" for x, y in ring
                ) + "Z")
        shapes[p["ocha_pcode"]] = "".join(paths)
    if len(shapes) != 77:
        raise ValueError("Expected all 77 districts")
    payload = json.dumps([data, shapes], ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    return template.replace("DATA_GOES_HERE", payload.replace("<", "\\u003c"))


if __name__ == "__main__":
    import duckdb

    with duckdb.connect(str(ROOT / "warehouse" / "release.duckdb"), read_only=True) as db:
        results = db.execute("""
            select pcode, indicator_id, census_year, amount from census_social_history
        """).fetchall()
    facts = {(c, k, y): v for c, k, y, v in results}
    html = render(DIST, facts, Path(__file__).with_name("home-preview.html").read_text())
    (ROOT / "warehouse" / "home-preview.html").write_text(html, encoding="utf-8")

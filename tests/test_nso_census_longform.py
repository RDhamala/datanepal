"""Offline tests for the NSO longform census readers.

The connector's value is in what it refuses to load: a header that changed, a
partition whose categories no longer sum to its total, a level that is short.
Each of those would otherwise publish quietly wrong shares. These feed it small
synthetic files rather than hitting NSO.
"""

from __future__ import annotations

import pytest

from ingestion.sources import nso_census as n

WATER = "Hhld06_SourceOfDrinkingWater"
WATER_COLS = list(n.HOUSEHOLD_TABLES[WATER][1])


def _area_rows(locals_per_district: int = 1) -> list[dict[str, str]]:
    """A country, 7 provinces, 77 districts and 753 local units of codes."""
    rows = [dict(prov="0", dist="0", gapa="0", provname="NEPAL", dname="NEPAL", gapaname="NEPAL")]
    gapa_total = 0
    for prov in range(1, 8):
        rows.append(dict(prov=str(prov), dist="0", gapa="0", provname="P", dname="P", gapaname="P"))
    dist_no = 0
    for d in range(77):
        dist_no += 1
        prov = str(d % 7 + 1)
        rows.append(
            dict(
                prov=prov,
                dist=str(dist_no),
                gapa="0",
                provname="P",
                dname=f"DISTRICT{dist_no}",
                gapaname=f"District{dist_no} (TOTAL)",
            )
        )
        # 61 x 10 + 16 x 9 = 754, cut at 753 so every district keeps a unit.
        units = 10 if d < 61 else 9
        for g in range(1, units + 1):
            if gapa_total == n.EXPECTED_LOCAL_UNITS:
                break
            gapa_total += 1
            rows.append(
                dict(
                    prov=prov,
                    dist=str(dist_no),
                    gapa=str(g),
                    provname="P",
                    dname=f"District{dist_no}",
                    gapaname=f"Unit{g} Gaunpalika",
                )
            )
    return rows


def _water_file(mutate=None):
    rows = []
    for r in _area_rows():
        values = {c: "1" for c in WATER_COLS}
        rows.append({**r, "rowtotal": str(len(WATER_COLS)), **values})
    if mutate:
        mutate(rows)
    header = n.AREA_COLUMNS + ["rowtotal", *WATER_COLS]
    return rows, header


# dlt wraps an exception raised inside a resource in its own extraction error,
# whose message carries the original -- so these match on the message.
def _run(monkeypatch, files):
    monkeypatch.setattr(n, "CRAWL_DELAY_SECONDS", 0)
    monkeypatch.setattr(n, "HOUSEHOLD_TABLES", {WATER: n.HOUSEHOLD_TABLES[WATER]})
    monkeypatch.setattr(n, "_fetch_longform", lambda table, session: files[table])
    return list(n.census_household_amenities())


def test_a_complete_file_loads_with_the_total_as_member_all(monkeypatch):
    rows = _run(monkeypatch, {WATER: _water_file()})
    local = [r for r in rows if r["level"] == "local"]
    assert len(local) == n.EXPECTED_LOCAL_UNITS * (len(WATER_COLS) + 1)
    first = [r for r in local if r["base_name"] == "Unit1" and r["district_name"] == "District1"]
    assert {r["member_id"] for r in first} >= {"all", "tap_piped_in_premises", "other"}
    assert first[0]["unit_type"] == "rural_municipality"


def test_a_changed_header_fails(monkeypatch):
    rows, header = _water_file()
    with pytest.raises(Exception, match="header changed"):
        _run(monkeypatch, {WATER: (rows, header[:-1] + ["i_Other"])})


def test_categories_that_do_not_sum_to_the_total_fail(monkeypatch):
    def break_one(rows):
        rows[-1]["a_TapPiped1"] = "5"

    with pytest.raises(Exception, match="categories sum to"):
        _run(monkeypatch, {WATER: _water_file(break_one)})


def test_a_missing_local_unit_fails(monkeypatch):
    def drop_one(rows):
        rows.pop()

    with pytest.raises(Exception, match="local rows"):
        _run(monkeypatch, {WATER: _water_file(drop_one)})


def test_a_name_without_a_unit_type_fails(monkeypatch):
    def untype(rows):
        rows[-1]["gapaname"] = "Somewhere"

    with pytest.raises(Exception, match="no unit type"):
        _run(monkeypatch, {WATER: _water_file(untype)})

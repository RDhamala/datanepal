"""Offline tests for the disaster register reader.

Each test breaks one thing BIPAD could change without an error of its own.
"""

from __future__ import annotations

import pytest

from ingestion.sources import bipad_incidents as b

UNIT_OF_WARD = {1: 10, 2: 10, 3: 20}
HAZARDS = {8, 10}


def _incident(id=1, wards=(1,), when="2024-12-31T23:30:00+05:45", hazard=10, **losses):
    counts = {b._camel(name): 0 for name in b.LOSSES} | losses
    return {"id": id, "wards": list(wards), "incidentOn": when, "hazard": hazard, "loss": counts}


def _total(*incidents):
    return b.total(incidents, UNIT_OF_WARD, HAZARDS)


def test_only_counts_are_ever_asked_for():
    asked = set(b.FIELDS.split(","))
    assert asked == {"id", "wards", "incident_on", "hazard"} | {f"loss.{n}" for n in b.LOSSES}
    assert not asked & {"title", "title_ne", "description", "detail", "street_address"}


def test_incidents_add_up_and_the_year_is_nepals():
    (row,) = _total(
        _incident(peopleDeathCount=2, infrastructureDestroyedHouseCount=1),
        _incident(id=2, peopleDeathCount=1),
    )
    assert (row["incidents"], row["deaths"], row["houses_destroyed"]) == (2, 3, 1)
    assert (row["year"], row["municipality_id"], row["ward_id"]) == (2024, 10, 1)
    assert "id" not in row


def test_an_incident_across_wards_belongs_to_none_of_them():
    (row,) = _total(_incident(wards=(1, 2)))
    assert (row["municipality_id"], row["ward_id"]) == (10, None)


@pytest.mark.parametrize("wards", [(), (99,), (1, 3)])
def test_a_place_that_cannot_be_settled_fails(wards):
    with pytest.raises(ValueError, match="local units or an unknown ward"):
        _total(_incident(wards=wards))


def test_a_missing_count_is_not_read_as_zero():
    with pytest.raises(ValueError, match="people_death_count is None"):
        _total(_incident(peopleDeathCount=None))


def test_an_unknown_hazard_and_a_renamed_field_fail():
    with pytest.raises(ValueError, match="unknown hazard"):
        _total(_incident(hazard=99))
    row = _incident()
    row["incident_on"] = row.pop("incidentOn")
    with pytest.raises(ValueError, match="incidentOn"):
        _total(row)


def _years(**changes):
    counts = b.INCIDENTS_2026_12_23 | {int(k[1:]): v for k, v in changes.items()}
    rows = [
        {"year": y, "hazard_id": 10, "incidents": n, "deaths": 0} for y, n in counts.items()
    ]
    return rows + [
        {"year": 2015, "hazard_id": 8, "incidents": 1, "deaths": 8962},
        {"year": 2023, "hazard_id": 8, "incidents": 1, "deaths": 156},
    ]


def test_a_short_year_or_a_lost_earthquake_fails():
    b.check_totals(_years(), 8)
    with pytest.raises(ValueError, match="incidents for 2022"):
        b.check_totals(_years(y2022=3000), 8)
    with pytest.raises(ValueError, match="earthquake deaths in 2015"):
        b.check_totals([r for r in _years() if r["year"] != 2015], 8)


def test_a_missing_local_unit_fails():
    units = [{"type": "Municipality"}] * 752 + [{"type": "National Park"}]
    with pytest.raises(ValueError, match="752"):
        b.check_places([{}] * 7, [{}] * 77, units)


def test_a_short_read_fails(monkeypatch):
    monkeypatch.setattr(b.http, "get_json", lambda *a, **k: {"count": 9000})
    monkeypatch.setattr(b, "_results", lambda *a: [{"id": 1}])
    with pytest.raises(ValueError, match="only 1 arrived"):
        list(b.fetch_incidents())

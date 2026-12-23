"""Offline tests for the local population projections reader."""

from __future__ import annotations

import copy

import pytest

from ingestion.sources import nso_local_projections as n

AREA = (1, 5, 3)
BODY = {"data": [{"year": y, "total": 300, "male": 140, "female": 160} for y in n.YEARS]}


def test_the_codes_cover_every_local_government():
    codes = n.areas()
    assert len(codes) == len(set(codes)) == 753
    assert {p for p, _, _ in codes} == set(range(1, 8))
    assert {d for _, d, _ in codes} == set(range(1, 78))


def test_a_response_becomes_a_row_a_year():
    rows = n.read_area(AREA, BODY)
    assert len(rows) == 31
    assert rows[0] == {
        "province_code": 1, "district_code": 5, "local_code": 3, "year": 2021,
        "population_total": 300, "population_male": 140, "population_female": 160,
    }


@pytest.mark.parametrize(
    ("change", "message"),
    [
        (lambda d: d.pop(), "expected 2021 to 2051"),
        (lambda d: d[4].update(male=100), "male"),
        (lambda d: d[4].update(male=0, total=160), "male"),
    ],
)
def test_a_damaged_response_is_refused(change, message):
    body = copy.deepcopy(BODY)
    change(body["data"])
    with pytest.raises(ValueError, match=message):
        n.read_area(AREA, body)


def test_an_empty_answer_is_refused():
    with pytest.raises(ValueError, match="no data list"):
        n.read_area(AREA, {"success": False})


def test_a_missing_place_is_refused():
    with pytest.raises(ValueError, match="sum to"):
        n.check_totals(n.read_area(AREA, BODY))

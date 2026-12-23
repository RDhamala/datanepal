"""Offline tests for the NSO religion workbook reader.

The reader combines groups of under ten people before anything is stored, so
its checks on NSO's own figures are the last time the full table is seen. These
feed it a small synthetic workbook of the real layout.
"""

from __future__ import annotations

import io
from types import SimpleNamespace

import openpyxl
import pytest

from ingestion.sources import nso_census as n

GROUPS = list(n.RELIGIONS)


@pytest.mark.parametrize(
    ("counts", "combined"),
    [
        # Nobody to single out: zeros are published as zeros.
        ([500, 40, 0, 0], set()),
        # One small group takes every group under ten with it, zeros included.
        ([500, 40, 3, 0], {"c", "d"}),
        # Alone, it would be the total minus the rest, so the next one joins it.
        ([500, 40, 30, 3], {"c", "d"}),
        ([500, 10, 10, 10], set()),
    ],
)
def test_small_groups_are_combined(counts, combined):
    assert n._combine_small_groups(dict(zip("abcd", counts, strict=True))) == combined


def _workbook(mutate=None) -> bytes:
    """Nepal, 7 provinces, 77 districts and 753 local units, all reconciling.

    One local unit takes up whatever the others leave of NSO's national
    figures; every other place holds 20 Hindu, 3 Kirat and nobody else.
    """
    national = [count for _, count in n.RELIGIONS.values()]
    small = [20, 0, 0, 3, *[0] * (len(GROUPS) - 4)]
    districts: list[tuple[int, str, list[tuple[str, list[int]]]]] = []
    made = 0
    for d in range(77):
        units = []
        for u in range(10 if d < 61 else 9):
            if made == n.EXPECTED_LOCAL_UNITS:
                break
            made += 1
            units.append((f"Unit{u} Gaunpalika", list(small)))
        units.append(("INSTITUTIONAL", list(small)))
        districts.append((d % 7, f"District{d}", units))
    rest = made + len(districts) - 1
    districts[0][2][0] = (
        "Unit0 Gaunpalika",
        [total - rest * each for total, each in zip(national, small, strict=True)],
    )

    def add(rows):
        return [sum(column) for column in zip(*rows, strict=True)]

    areas: list[list] = [[0, "NEPAL", national]]
    for p, province in enumerate(n.PROVINCES.values()):
        own = [d for d in districts if d[0] == p]
        # The real sheet runs the last province's two words together.
        heading = province.upper().replace(" ", "")
        areas.append([1, heading, add([v for d in own for _, v in d[2]])])
        for _, name, units in own:
            areas.append([2, name, add([v for _, v in units])])
            areas.extend([3, unit, values] for unit, values in units)
    if mutate:
        mutate(areas)

    book = openpyxl.Workbook()
    sheet = book.active
    sheet.title = n.RELIGION_SHEET
    sheet.append(["Table -1"])
    sheet.append([])
    sheet.append(["Area and sex", *[None] * 5, "Total Population", "Religion"])
    sheet.append([*[None] * 7, *GROUPS])
    sheet.append([])
    for column, name, values in areas:
        sheet.append([*[None] * column, name])
        male = [v // 2 for v in values]
        female = [v - m for v, m in zip(values, male, strict=True)]
        for sex, counts in (("Total", values), ("Male", male), ("Female", female)):
            sheet.append([*[None] * 4, sex, None, sum(counts), *counts])
        sheet.append([])
    out = io.BytesIO()
    book.save(out)
    return out.getvalue()


def _run(monkeypatch, content: bytes):
    monkeypatch.setattr(n, "CRAWL_DELAY_SECONDS", 0)
    monkeypatch.setattr(n.http, "client_get", lambda *a, **k: SimpleNamespace(content=content))
    return list(n.census_religion())


def test_a_complete_workbook_loads_with_small_groups_combined(monkeypatch):
    rows = _run(monkeypatch, _workbook())
    unit = {
        r["member_id"]: r["persons"]
        for r in rows
        if r["district_name"] == "District1" and r["base_name"] == "Unit1"
    }
    assert unit["all"] == 23
    assert unit["hindu"] == 20
    assert unit["kirat"] is None and unit["islam"] is None
    assert unit["small_groups"] == 3
    assert not [r for r in rows if r["persons"] == 3 and r["member_id"] != "small_groups"]
    # Institutions leave only their total behind.
    assert {r["member_id"] for r in rows if r["level"] == "institutional"} == {"all"}
    assert "Sudur Paschim" in {r["province_name"] for r in rows}


def test_a_level_that_does_not_sum_fails(monkeypatch):
    def move_people(areas):
        areas[-1][2][0] += 5

    with pytest.raises(Exception, match="not the sum of its parts"):
        _run(monkeypatch, _workbook(move_people))


def test_swapped_national_categories_fail(monkeypatch):
    def swap(areas):
        for area in areas:
            area[2][0], area[2][1] = area[2][1], area[2][0]

    with pytest.raises(Exception, match="national row"):
        _run(monkeypatch, _workbook(swap))


def test_a_missing_local_unit_fails(monkeypatch):
    def drop(areas):
        del areas[-2]

    with pytest.raises(Exception, match="752 local rows"):
        _run(monkeypatch, _workbook(drop))

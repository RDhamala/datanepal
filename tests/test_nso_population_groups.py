"""Offline tests for the mother tongue and caste/ethnicity readers.

What matters is what they refuse: a total that no longer adds up, a district
that went missing, a gap between levels that NSO's under-ten rule cannot
explain. Each would otherwise publish plausible, wrong shares.
"""

from __future__ import annotations

import pytest

from ingestion.sources import nso_population_groups as g

TOPIC = "caste_ethnicity"
UNITS = [10 if d < 61 else 9 for d in range(77)]  # 754, one dropped below
PER_UNIT = 100


def _block(cells: list, groups: dict[str, int]) -> list[tuple]:
    rows = [(*cells, None, None, None, None)]
    for name, n in {"All Caste": sum(groups.values()), **groups}.items():
        rows.append(("", None, None, "", name, n, n, 0))
    return rows


def _sheet() -> list[tuple]:
    """A whole country. "Raute" has 12 people in the first local unit, and 5
    in the second, where NSO counts them in Others."""
    body: list[tuple] = []
    units_left = g.EXPECTED_LOCAL_UNITS
    national = 0
    for p, province in enumerate(g.PROVINCES.values()):
        inner: list[tuple] = []
        province_total = 0
        for d in (d for d in range(77) if d % 7 == p):
            n = min(UNITS[d], units_left)
            units_left -= n
            total = (n + 1) * PER_UNIT
            province_total += total
            raute = 17 if d == 0 else 0
            split = {"Kshetri": total - raute - (n + 1), "Others": n + 1}
            if raute:
                split["Raute"] = raute
            inner += _block(["", None, f"D{d}", ""], split)
            for u in range(n):
                groups = {"Kshetri": 99, "Others": 1}
                if d == 0 and u == 0:
                    groups = {"Kshetri": 87, "Others": 1, "Raute": 12}
                if d == 0 and u == 1:
                    groups = {"Kshetri": 94, "Others": 6}
                inner += _block(["", None, None, f"U{u} Gaunpalika"], groups)
            inner += _block(["", None, None, "INSTITUTIONAL"], {"Kshetri": 99, "Others": 1})
        national += province_total
        raute = 17 if p == 0 else 0
        groups = {"Kshetri": province_total - raute - province_total // 100,
                  "Others": province_total // 100}
        body += _block([f"{province} Province", None, None, ""],
                       {**groups, **({"Raute": raute} if raute else {})})
        body += inner
    top = _block(
        ["NEPAL", None, None, None],
        {"Kshetri": national - 17 - national // 100, "Others": national // 100, "Raute": 17},
    )
    head = [
        ("Table 1",),
        (None,),
        ("Area", None, None, None, "Caste/ethinicity", "Population", None, None),
        (None, None, None, None, None, "Total", "Male", "Female"),
        (None,),
    ]
    return head + top + body + [(None, None, None, None, "* Note: reviewed by experts.")]


@pytest.fixture
def sheet(monkeypatch):
    monkeypatch.setattr(g, "NATIONAL_POPULATION_2021", (g.EXPECTED_LOCAL_UNITS + 77) * PER_UNIT)
    monkeypatch.setitem(g.TOPICS, TOPIC, g.TOPICS[TOPIC]._replace(groups=3))
    return _sheet()


def _find(sheet, area_cell: str, group: str) -> int:
    start = next(i for i, r in enumerate(sheet) if area_cell in r[:4])
    return next(i for i in range(start, len(sheet)) if len(sheet[i]) > 4 and sheet[i][4] == group)


def _set(sheet, i: int, persons) -> None:
    sheet[i] = (*sheet[i][:5], persons, persons, 0)


def test_reads_every_level(sheet):
    rows = g.parse(TOPIC, sheet)
    totals = [r for r in rows if r["group_name"] == "all" and r["sex"] == "all"]
    assert len(totals) == 1 + 7 + 77 + 753 + 77
    unit = next(r for r in rows if r["level"] == "local" and r["group_name"] == "Raute")
    assert (unit["district_name"], unit["base_name"]) == ("D0", "U0")
    assert (unit["unit_type"], unit["persons"]) == ("rural_municipality", 12)
    assert len({r["row_id"] for r in rows}) == len(rows)
    assert {r["sex"] for r in rows} == {"all", "male", "female"}


def test_rejects_a_total_that_does_not_add_up(sheet):
    _set(sheet, _find(sheet, "U0 Gaunpalika", "Kshetri"), 88)
    with pytest.raises(ValueError, match="sum to"):
        g.parse(TOPIC, sheet)


def test_rejects_women_and_men_that_do_not_make_the_total(sheet):
    i = _find(sheet, "U0 Gaunpalika", "Kshetri")
    sheet[i] = (*sheet[i][:6], 80, 5)
    with pytest.raises(ValueError, match="male and"):
        g.parse(TOPIC, sheet)


def test_rejects_a_missing_local_unit(sheet):
    start = next(i for i, r in enumerate(sheet) if "U3 Gaunpalika" in r[:4])
    del sheet[start : start + 4]
    with pytest.raises(ValueError, match="areas"):
        g.parse(TOPIC, sheet)


def test_rejects_a_gap_the_small_group_rule_cannot_explain(sheet):
    # Move 20 people between groups in one unit: its total still adds up.
    _set(sheet, _find(sheet, "U4 Gaunpalika", "Kshetri"), 79)
    _set(sheet, _find(sheet, "U4 Gaunpalika", "Others"), 21)
    with pytest.raises(ValueError, match="more than its parts"):
        g.parse(TOPIC, sheet)


def test_rejects_a_named_group_under_ten(sheet):
    _set(sheet, _find(sheet, "U0 Gaunpalika", "Raute"), 9)
    _set(sheet, _find(sheet, "U0 Gaunpalika", "Kshetri"), 90)
    with pytest.raises(ValueError, match="below 10"):
        g.parse(TOPIC, sheet)


@pytest.mark.parametrize("value", ["12", None, 12.5, -1, True])
def test_rejects_a_cell_that_is_not_a_count(sheet, value):
    _set(sheet, _find(sheet, "U0 Gaunpalika", "Raute"), value)
    with pytest.raises(ValueError):
        g.parse(TOPIC, sheet)


def test_rejects_a_changed_header(sheet):
    sheet[2] = ("Area", None, None, None, "Religion", "Population", None, None)
    with pytest.raises(ValueError, match="header"):
        g.parse(TOPIC, sheet)


def test_rejects_provinces_out_of_order(sheet):
    i = next(i for i, r in enumerate(sheet) if r[0] == "Koshi Province")
    sheet[i] = ("Karnali Province", *sheet[i][1:])
    with pytest.raises(ValueError, match="was expected"):
        g.parse(TOPIC, sheet)

"""Offline tests for the ward workbook reader: what it accepts, and the ways a
short or shifted sheet must stop the load rather than publish."""

from __future__ import annotations

import pytest

from ingestion.sources import nso_wards as w

HEADER = [
    ("Table 01",),
    (None,),
    ("Area", None, None, "Ward", "Number of households", "Population", None, None),
    (None, None, None, None, None, "Total", "Male", "Female"),
    (None,) * 8,
]


def _sheet(*body: tuple) -> list[tuple]:
    return [*HEADER, ("Sudurpaschim",) + (None,) * 7, *body, (0,) + (None,) * 7]


def _unit(name: str, *wards: tuple[int, int, int]) -> list[tuple]:
    total = tuple(map(sum, zip(*wards, strict=True)))
    lines = [(None, None, None, "All Wards", total[0], total[1] + total[2], *total[1:])]
    lines += [(None, None, None, n, h, m + f, m, f) for n, (h, m, f) in enumerate(wards, 1)]
    return [(None, None, name) + (None,) * 5, *lines]


def _read(monkeypatch, rows, wards, units=1):
    monkeypatch.setattr(w, "PROVINCES", {7: "Sudur Paschim"})
    monkeypatch.setattr(w, "CRAWL_DELAY_SECONDS", 0)
    monkeypatch.setattr(w, "EXPECTED_WARDS", wards)
    monkeypatch.setattr(w, "EXPECTED_LOCAL_UNITS", units)
    monkeypatch.setattr(w, "EXPECTED_DISTRICTS", 1)
    monkeypatch.setattr(w, "_fetch", lambda *a: rows)
    return list(w._read_table(w.POPULATION_TABLE, w.POPULATION_HEADER, w.parse_population, None))


DISTRICT = (None, "Kanchanpur") + (None,) * 6


def test_reads_wards_and_types_the_unit(monkeypatch):
    unit = _unit("Beldandi Gaunpalika", (10, 20, 25), (5, 9, 8))
    (first, counts), _ = _read(monkeypatch, _sheet(DISTRICT, *unit), 2)
    assert (first["base_name"], first["unit_type"], first["ward_no"]) == (
        "Beldandi", "rural_municipality", 1)
    assert counts == {"all": (10, 45, 20, 25)}


def test_total_and_wards_under_two_headings_are_one_unit(monkeypatch):
    # Kanchanpur: the total under the current name, the wards under the old one.
    head, total, *wards = _unit("Dodhara Chandani Municipality", (10, 20, 25), (5, 9, 8))
    old = (None, None, "Mahakali Municipality") + (None,) * 5
    rows = _read(monkeypatch, _sheet(DISTRICT, head, total, old, *wards), 2)
    assert {a["base_name"] for a, _ in rows} == {"Mahakali"}


@pytest.mark.parametrize(
    ("change", "message"),
    [
        (lambda u: u[:-1], "wards sum to"),
        (lambda u: [*u[:2], u[3]], "numbered"),
        (lambda u: [*u[:-1], (*u[-1][:4], "n/a", *u[-1][5:])], "not a count"),
    ],
)
def test_a_damaged_unit_stops_the_load(monkeypatch, change, message):
    unit = change(_unit("Beldandi Gaunpalika", (10, 20, 25), (5, 9, 8)))
    with pytest.raises(ValueError, match=message):
        _read(monkeypatch, _sheet(DISTRICT, *unit), 2)


def test_a_missing_unit_stops_the_load(monkeypatch):
    unit = _unit("Beldandi Gaunpalika", (10, 20, 25))
    with pytest.raises(ValueError, match=r"1 local units \(expected 2\)"):
        _read(monkeypatch, _sheet(DISTRICT, *unit), 1, units=2)


def test_a_renamed_column_stops_the_load(monkeypatch):
    rows = _sheet(DISTRICT, *_unit("Beldandi Gaunpalika", (10, 20, 25)))
    rows[3] = (None, None, None, None, None, "Total", "Female", "Male")
    with pytest.raises(ValueError, match="columns are"):
        _read(monkeypatch, rows, 1)


def test_oldest_age_groups_fold_into_80_plus():
    labels = list(w.AGE_BANDS)
    lines = [("All Ages", 20, 20, 0)] + [(label, 1, 1, 0) for label in labels[1:]]
    out = w.parse_ages(lines, "x")
    assert len(out) == 18 and out["80+"] == (4, 4, 0)

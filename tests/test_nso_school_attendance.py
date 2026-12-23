"""Offline tests for the census school attendance reader.

Each test breaks one thing NSO could change without an error of its own.
"""

from __future__ import annotations

import pytest

from ingestion.sources import nso_school_attendance as s


def _areas() -> list[dict[str, str]]:
    def area(prov, dist, gapa, dname, name):
        return dict(prov=str(prov), dist=str(dist), gapa=str(gapa),
                    provname="P", dname=dname, gapaname=name)

    out = [area(0, 0, 0, "NEPAL", "NEPAL")]
    out += [area(p, 0, 0, "P", "P") for p in range(1, 8)]
    for d in range(1, 78):
        prov, name = d % 7 + 1, f"District{d}"
        out.append(area(prov, d, 0, name.upper(), name))
        # 60 districts of ten local units and 17 of nine: 753.
        out += [
            area(prov, d, g, name, f"Unit{g} Gaunpalika")
            for g in range(1, 11 if d <= 60 else 10)
        ]
        out.append(area(prov, d, 99, name, "INSTITUTIONAL"))
    return out


def _row(area: dict[str, str], age: int, each: int) -> dict[str, str]:
    """`each` people of both sexes in every status."""
    return {
        **area,
        "agegrp": str(age),
        "agegrpname": f"{age} Year" if age else "All Ages",
        "male": str(4 * each),
        "female": str(4 * each),
        **{c: str(each) for c in s.HEADER[10:]},
    }


# 753 local units and 77 institutional rows, one person in each status.
LEAVES = 830
COHORT = LEAVES * 4 * len(s.WHOLE_COHORT_AGES)


def _file() -> list[dict[str, str]]:
    return [
        _row(area, age, (LEAVES if area["prov"] == "0" else 1) * (1 if age else len(s.AGES)))
        for area in _areas()
        for age in (0, *s.AGES)
    ]


@pytest.fixture(autouse=True)
def _small_population(monkeypatch):
    monkeypatch.setattr(s, "WHOLE_COHORT_2021", {"male": COHORT, "female": COHORT})


def _load(rows, header=s.HEADER):
    return list(s.attendance_rows(rows, header))


def test_a_complete_file_loads_every_area_sex_and_age():
    rows = _load(_file())
    assert len(rows) == (1 + 7 + 77 + 753 + 77) * 2 * 21
    assert len({r["row_id"] for r in rows}) == len(rows)
    first = rows[0]
    assert first["persons"] == sum(first[c] for c in s.STATUS_COLUMNS)


def test_only_ages_five_to_fourteen_are_marked_as_whole():
    """From 15 the table drops everyone who passed the SLC/SEE."""
    whole = {r["age"] for r in _load(_file()) if r["whole_cohort"]}
    assert whole == set(range(5, 15))


def test_a_cohort_smaller_than_the_population_fails(monkeypatch):
    monkeypatch.setattr(s, "WHOLE_COHORT_2021", {"male": COHORT, "female": COHORT + 1})
    with pytest.raises(ValueError, match="whole population of that age"):
        _load(_file())


def test_a_changed_header_fails():
    with pytest.raises(ValueError, match="header changed"):
        _load(_file(), s.HEADER[:-1])


@pytest.mark.parametrize("change", [{"agegrpname": "6 Year"}, {"agegrp": "26"}])
def test_a_relabelled_age_fails(change):
    rows = _file()
    rows[1].update(change)
    with pytest.raises(ValueError, match="age group"):
        _load(rows)


def test_statuses_that_do_not_sum_fail():
    rows = _file()
    rows[-1]["attnding_f"] = "2"
    with pytest.raises(ValueError, match="statuses sum to"):
        _load(rows)


def test_a_missing_age_fails():
    rows = _file()
    rows.pop()
    with pytest.raises(ValueError, match="lacks ages"):
        _load(rows)


def test_ages_that_do_not_sum_fail():
    rows = _file()
    rows[-1].update(attnding_f="2", female="5")
    with pytest.raises(ValueError, match="ages do not sum"):
        _load(rows)


def test_a_missing_local_unit_fails():
    rows = [r for r in _file() if (r["dist"], r["gapa"]) != ("5", "5")]
    with pytest.raises(ValueError, match="752 local rows"):
        _load(rows)


def test_a_local_figure_moved_between_statuses_fails():
    """Every row and age total still sums, so only Nepal's own row catches it."""
    rows = _file()
    for row in rows[-22:]:
        if row["agegrp"] in ("0", "5"):
            row["attnding_f"] = str(int(row["attnding_f"]) + 1)
            row["nvrattnding_f"] = str(int(row["nvrattnding_f"]) - 1)
    with pytest.raises(ValueError, match="do not sum to Nepal"):
        _load(rows)

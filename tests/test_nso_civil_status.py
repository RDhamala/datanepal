"""Offline tests for the census marital status, birth registration and
occupation readers.

Each test breaks one thing NSO could change without an error of its own.
"""

from __future__ import annotations

import pytest

from ingestion.sources import nso_civil_status as c
from ingestion.sources import nso_occupation as o
from ingestion.sources import nso_work as w

SEXES = (("0", "Total", "all"), ("1", "Male", "male"), ("2", "Female", "female"))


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


def _totals(area: dict[str, str], national: dict[str, int], each: int) -> dict[str, int]:
    """Per sex, the area's total: `each` per sex, or the known national figure."""
    if area["prov"] == "0":
        return national
    return {"male": each, "female": each, "all": 2 * each}


# ------------------------------------------------------------ marital status

MARITAL_HEADER = [
    "prov", "dist", "gapa", "sex", "agegrp", "provname", "dname", "gapaname", "sexname",
    "agegrpname", "rowtotal", *c.MARITAL_COLUMNS.values(),
]


def _marital_file() -> list[dict[str, str]]:
    rows = []
    bands = [k for k in c.MARITAL_AGES if k != "0"]
    for area in _areas():
        totals = _totals(area, c.AGED_10_PLUS_2021, 14)
        for sex, sexname, member in SEXES:
            total = totals[member]
            per_band = [total - (len(bands) - 1), *([1] * (len(bands) - 1))]
            if member == "all":
                per_band = [
                    a + b for a, b in zip(
                        [totals["male"] - 13, *([1] * 13)],
                        [totals["female"] - 13, *([1] * 13)],
                        strict=True,
                    )
                ]
            for code, value in [("0", total), *zip(bands, per_band, strict=True)]:
                label = c.MARITAL_AGES[code][0]
                statuses = dict.fromkeys(c.MARITAL_COLUMNS.values(), "0")
                statuses["a_nevrmarried"] = str(value)
                rows.append({**area, "sex": sex, "sexname": sexname, "agegrp": code,
                             "agegrpname": label, "rowtotal": str(value), **statuses})
    return rows


def test_marital_status_loads_every_area_sex_and_age_group():
    rows = list(c.marital_rows(_marital_file(), MARITAL_HEADER))
    assert len(rows) == (1 + 7 + 77 + 753 + 77) * 3 * len(c.MARITAL_AGES)
    assert len({r["row_id"] for r in rows}) == len(rows)


def test_marital_status_rejects_a_renamed_age_group():
    rows = _marital_file()
    rows[1]["agegrpname"] = "10-14 Years"
    with pytest.raises(ValueError, match="age group"):
        list(c.marital_rows(rows, MARITAL_HEADER))


def test_marital_status_rejects_a_missing_local_unit():
    rows = [r for r in _marital_file() if r["gapaname"] != "Unit3 Gaunpalika" or r["dist"] != "5"]
    with pytest.raises(ValueError, match="local rows"):
        list(c.marital_rows(rows, MARITAL_HEADER))


def test_marital_status_rejects_statuses_that_do_not_sum():
    rows = _marital_file()
    rows[20]["b_married"] = "1"
    with pytest.raises(ValueError, match="statuses sum"):
        list(c.marital_rows(rows, MARITAL_HEADER))


def test_marital_status_rejects_a_short_national_total():
    rows = _marital_file()
    for r in rows:
        if r["prov"] == "0" and r["sex"] == "1" and r["agegrp"] in ("0", "1"):
            r["rowtotal"] = r["a_nevrmarried"] = str(int(r["rowtotal"]) - 5)
    for r in rows:
        if r["prov"] == "0" and r["sex"] == "0" and r["agegrp"] in ("0", "1"):
            r["rowtotal"] = r["a_nevrmarried"] = str(int(r["rowtotal"]) - 5)
    with pytest.raises(ValueError, match="national"):
        list(c.marital_rows(rows, MARITAL_HEADER))


def test_marital_status_rejects_a_changed_header():
    with pytest.raises(ValueError, match="header changed"):
        list(c.marital_rows(_marital_file(), MARITAL_HEADER[:-1]))


# ------------------------------------------------------- birth registration

BIRTH_HEADER = [
    "prov", "dist", "gapa", "sex", "brthreg", "provname", "dname", "gapaname", "sexname",
    "brthregname", "rowtotal", *c.BIRTH_AGE_COLUMNS,
]


def _birth_file() -> list[dict[str, str]]:
    rows = []
    for area in _areas():
        totals = _totals(area, c.AGED_0_TO_5_2021, 2)
        for sex, sexname, member in SEXES:
            total = totals[member]
            unregistered = 2 if member == "all" else 1
            for code, (label, status) in c.BIRTH_MEMBERS.items():
                value = {"all": total, "registered": total - unregistered,
                         "not_registered": unregistered}[status]
                ages = dict.fromkeys(c.BIRTH_AGE_COLUMNS, "0") | {"age0yr": str(value)}
                rows.append({**area, "sex": sex, "sexname": sexname, "brthreg": code,
                             "brthregname": label, "rowtotal": str(value), **ages})
    return rows


def test_birth_registration_loads_and_keeps_the_age_split():
    rows = list(c.birth_rows(_birth_file(), BIRTH_HEADER))
    assert len(rows) == (1 + 7 + 77 + 753 + 77) * 3 * 3
    assert all(r["aged_0_to_4"] + r["aged_5"] == r["persons"] for r in rows)


def test_birth_registration_rejects_a_relabelled_status():
    rows = _birth_file()
    rows[1]["brthregname"] = "Registered"
    with pytest.raises(ValueError, match="expected 'Yes'"):
        list(c.birth_rows(rows, BIRTH_HEADER))


def test_birth_registration_rejects_sexes_that_do_not_sum():
    rows = _birth_file()
    victim = next(r for r in rows if r["prov"] == "3" and r["sex"] == "1" and r["brthreg"] == "2")
    victim["rowtotal"] = victim["age0yr"] = "2"
    registered = next(r for r in rows if r is not victim and r["prov"] == "3"
                      and r["gapa"] == victim["gapa"] and r["dist"] == victim["dist"]
                      and r["sex"] == "1" and r["brthreg"] == "0")
    registered["rowtotal"] = registered["age0yr"] = "3"
    with pytest.raises(ValueError, match="male and female"):
        list(c.birth_rows(rows, BIRTH_HEADER))


def test_birth_registration_rejects_ages_that_do_not_sum():
    rows = _birth_file()
    rows[40]["age5yr"] = "1"
    with pytest.raises(ValueError, match="ages sum"):
        list(c.birth_rows(rows, BIRTH_HEADER))


# --------------------------------------------------------------- ward table

def _ward(total, registered, unregistered):
    return [("Total", *total), ("Registered ", *registered), ("Not Registered ", *unregistered)]


def test_a_ward_reads_its_three_lines_by_sex():
    counts = c.parse_ward_birth(_ward((10, 4, 6), (7, 3, 4), (3, 1, 2)), "x ward 1")
    assert counts == {"all": (10, 4, 6), "registered": (7, 3, 4), "not_registered": (3, 1, 2)}


def test_a_ward_whose_statuses_do_not_sum_fails():
    with pytest.raises(ValueError, match="do not sum to the total"):
        c.parse_ward_birth(_ward((10, 4, 6), (7, 3, 4), (4, 2, 2)), "x ward 1")


def test_the_dolpo_buddha_erratum_corrects_only_the_printed_cell():
    (where, _), (printed, corrected) = next(iter(c.WARD_BIRTH_ERRATA.items()))
    lines = _ward((10, 2, 8), (5, 0, 5), printed)
    assert c.parse_ward_birth(lines, where)["not_registered"] == corrected


def test_the_erratum_fails_once_nso_changes_the_cell():
    (where, _), _ = next(iter(c.WARD_BIRTH_ERRATA.items()))
    with pytest.raises(ValueError, match="remove the entry"):
        c.parse_ward_birth(_ward((10, 2, 8), (5, 0, 5), (5, 2, 3)), where)


def test_the_erratum_touches_no_other_ward():
    with pytest.raises(ValueError, match="male and female"):
        c.parse_ward_birth(_ward((10, 2, 8), (5, 0, 5), (5, 2, 6)), "elsewhere ward 1")


# --------------------------------------------------------------- occupation


def _occupation_file() -> list[dict[str, str]]:
    half = w.WORKERS_2021 // 2
    national = {"male": half, "female": w.WORKERS_2021 - half, "all": w.WORKERS_2021}
    named = [code for code, (_, m) in o.OCCUPATIONS.items() if m != "all"]
    rows = []
    for area in _areas():
        totals = _totals(area, national, len(named))
        for sex, sexname, member in SEXES:
            total = totals[member]
            each = 2 if member == "all" else 1
            for code, (label, occ) in o.OCCUPATIONS.items():
                value = total if occ == "all" else each
                if code == named[0]:
                    value = total - each * (len(named) - 1)
                ages = dict.fromkeys(w.AGE_COLUMNS, "0") | {"a_10to14": str(value)}
                rows.append({**area, "sex": sex, "sexname": sexname, "occ1": code,
                             "occname": label, "rowtotal": str(value), **ages})
    return rows


def test_occupation_loads_every_area_sex_and_group():
    rows = list(o.occupation_rows(_occupation_file(), o.HEADER))
    assert len(rows) == (1 + 7 + 77 + 753 + 77) * 3 * len(o.OCCUPATIONS)


def test_occupation_rejects_a_renumbered_group():
    rows = _occupation_file()
    rows[2]["occ1"] = "2"
    with pytest.raises(ValueError, match="expected 'Professionals'"):
        list(o.occupation_rows(rows, o.HEADER))


def test_occupation_rejects_a_dropped_group():
    rows = [r for r in _occupation_file() if r["occ1"] != "99"]
    with pytest.raises(ValueError, match="lacks"):
        list(o.occupation_rows(rows, o.HEADER))

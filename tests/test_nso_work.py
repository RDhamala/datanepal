"""Offline tests for the census work and women's property reader.

Each test breaks one thing NSO could change without an error of its own.
"""

from __future__ import annotations

import pytest

from ingestion.sources import nso_census as n
from ingestion.sources import nso_work as w

STATUS = "Indv60_PopulationByEmploymentStatus"
SPEC = w.WORK_TABLES[STATUS]
SEXES = (("0", "Total"), ("1", "Male"), ("2", "Female"))
HEADER = [
    "prov", "dist", "gapa", "sex", "empsts", "provname", "dname", "gapaname",
    "sexname", "empstatus", "rowtotal", *w.AGE_COLUMNS,
]


def _areas(institutional: bool) -> list[dict[str, str]]:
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
        if institutional:
            out.append(area(prov, d, 99, name, "INSTITUTIONAL"))
    return out


def _status_file() -> list[dict[str, str]]:
    rows = []
    for area in _areas(institutional=True):
        for sex, sexname in SEXES:
            each = 2 if sex == "0" else 1
            for code, (label, member) in SPEC.members.items():
                count = each * 5 if member == "all" else each
                if area["prov"] == "0" and member in ("all", "employee"):
                    # The national row must carry the externally known total.
                    whole = w.WORKERS_2021 if sex == "0" else w.WORKERS_2021 // 2
                    count = whole if member == "all" else whole - 4 * each
                ages = dict.fromkeys(w.AGE_COLUMNS, "0") | {"a_10to14": str(count)}
                rows.append({**area, "sex": sex, "sexname": sexname, "empsts": code,
                             "empstatus": label, "rowtotal": str(count), **ages})
    return rows


def _property_file() -> list[dict[str, str]]:
    rows = []
    for area in _areas(institutional=False):
        values = dict.fromkeys(w.PROPERTY_COLUMNS, 1)
        if area["prov"] == "0":
            values["d_NoOwnership"] = n.PRIVATE_HOUSEHOLDS_2021 - 4
        rows.append({**area, "rowtotal": str(sum(values.values())),
                     **{c: str(v) for c, v in values.items()}})
    return rows


PROPERTY_HEADER = n.AREA_COLUMNS + ["rowtotal", *w.PROPERTY_COLUMNS]


def _load(rows, header=HEADER):
    return list(w.work_rows(STATUS, rows, header))


def test_a_complete_file_loads_every_area_sex_and_member():
    rows = _load(_status_file())
    assert len(rows) == (1 + 7 + 77 + 753 + 77) * 3 * len(SPEC.members)
    assert len({r["row_id"] for r in rows}) == len(rows)
    assert {r["dimension_id"] for r in rows} == {"employment_status"}


def test_a_renumbered_category_fails():
    rows = _status_file()
    rows[1]["empstatus"], rows[2]["empstatus"] = rows[2]["empstatus"], rows[1]["empstatus"]
    with pytest.raises(ValueError, match="code '1' is 'Emplyer'"):
        _load(rows)


def test_a_missing_category_fails():
    rows = _status_file()
    rows.pop()
    with pytest.raises(ValueError, match="lacks"):
        _load(rows)


def test_ages_that_do_not_sum_fail():
    rows = _status_file()
    rows[-1]["b_15to19"] = "3"
    with pytest.raises(ValueError, match="ages sum to"):
        _load(rows)


def test_categories_that_do_not_sum_fail():
    rows = _status_file()
    rows[-1]["rowtotal"] = rows[-1]["a_10to14"] = "9"
    with pytest.raises(ValueError, match="categories sum to"):
        _load(rows)


def test_sexes_that_do_not_sum_fail():
    rows = _status_file()
    # The last area's women: one more in a category and in the total.
    for row in rows[-6:]:
        if row["empsts"] in ("0", "9"):
            row["rowtotal"] = row["a_10to14"] = str(int(row["rowtotal"]) + 1)
    with pytest.raises(ValueError, match="male and female"):
        _load(rows)


def test_a_missing_local_unit_fails():
    rows = [r for r in _status_file() if (r["dist"], r["gapa"]) != ("5", "5")]
    with pytest.raises(ValueError, match="2256 local rows"):
        _load(rows)


def test_a_different_national_total_fails(monkeypatch):
    rows = _status_file()
    monkeypatch.setattr(w, "WORKERS_2021", 10_270_447)
    with pytest.raises(ValueError, match="national total 14983310"):
        _load(rows)


def test_a_changed_header_fails():
    with pytest.raises(ValueError, match="header changed"):
        _load(_status_file(), HEADER[:-1])
    with pytest.raises(ValueError, match="header changed"):
        list(w.property_rows(_property_file(), PROPERTY_HEADER[:-1]))


def test_property_loads_and_must_sum_to_its_total():
    rows = _property_file()
    assert len(list(w.property_rows(rows, PROPERTY_HEADER))) == 838 * 6
    rows[-1]["b_LandOnly"] = "2"
    with pytest.raises(ValueError, match="categories sum to"):
        list(w.property_rows(rows, PROPERTY_HEADER))


def test_months_worked_explain_the_total():
    """The three groups in Indv49 that did any work, which define who is counted."""
    assert 9_820_732 + 2_732_151 + 2_430_427 == w.WORKERS_2021

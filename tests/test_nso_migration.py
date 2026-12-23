"""Offline tests for the census migration reader.

Each test breaks one thing NSO could change without an error of its own.
"""

from __future__ import annotations

import pytest

from ingestion.sources import nso_migration as m

REASON = "Indv29_MigratedPopulationByReasonOfStay"
AGES = len(m.AGE_LABELS) - 1
# 753 local units and 77 institutional rows.
LEAVES = 830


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


def _file(table: str) -> list[dict[str, str]]:
    """One person of each sex and age in every column of every leaf area."""
    columns = m.MIGRATION_TABLES[table].columns
    rows = []
    for area in _areas():
        for sex, name in enumerate(("Total", "Male", "Female")):
            for age, label in enumerate(m.AGE_LABELS):
                n = (LEAVES if area["prov"] == "0" else 1) * (1 if sex else 2)
                n *= 1 if age else AGES
                row = {**area, "sex": str(sex), "agegrp": str(age), "sexname": name,
                       "agegrpname": label, "rowtotal": str(n * len(columns)),
                       **dict.fromkeys(columns, str(n))}
                if table == m.BIRTH_TABLE:
                    row["allNativeBorn"] = str(6 * n)
                rows.append(row)
    return rows


def _header(table: str) -> list[str]:
    subtotal = ["allNativeBorn"] if table == m.BIRTH_TABLE else []
    return [*m.ID_COLUMNS, *subtotal, *m.MIGRATION_TABLES[table].columns]


@pytest.fixture(autouse=True)
def _small_population(monkeypatch):
    each = LEAVES * 2 * AGES
    monkeypatch.setattr(m, "MIGRATION_TABLES", {
        t: spec._replace(national=each * len(spec.columns))
        for t, spec in m.MIGRATION_TABLES.items()
    })
    monkeypatch.setattr(m, "NATIVE_BORN_2021", 6 * each)
    monkeypatch.setattr(m, "BORN_ELSEWHERE_IN_NEPAL_2021", 5 * each)
    monkeypatch.setattr(m, "MOVED_WITHIN_NEPAL_2021", 6 * each)


def _load(rows, table=REASON, header=None):
    return list(m.migration_rows(table, rows, header or _header(table)))


@pytest.mark.parametrize("table", list(m.MIGRATION_TABLES))
def test_a_complete_file_loads_every_area_sex_and_member(table):
    rows = _load(_file(table), table)
    assert len(rows) == 915 * 3 * (len(m.MIGRATION_TABLES[table].columns) + 1)
    assert len({r["row_id"] for r in rows}) == len(rows)


def test_the_two_measures_of_moving_are_pinned_apart(monkeypatch):
    """Born elsewhere and last lived elsewhere are different people."""
    monkeypatch.setattr(m, "BORN_ELSEWHERE_IN_NEPAL_2021", m.MOVED_WITHIN_NEPAL_2021)
    with pytest.raises(ValueError, match="moved within Nepal"):
        _load(_file(m.BIRTH_TABLE), m.BIRTH_TABLE)


def test_a_changed_national_total_fails(monkeypatch):
    spec = m.MIGRATION_TABLES[REASON]
    monkeypatch.setitem(m.MIGRATION_TABLES, REASON, spec._replace(national=1))
    with pytest.raises(ValueError, match="national total"):
        _load(_file(REASON))


def test_a_changed_header_fails():
    with pytest.raises(ValueError, match="header changed"):
        _load(_file(REASON), header=_header(REASON)[:-1])


def test_a_relabelled_age_fails():
    rows = _file(REASON)
    rows[1]["agegrpname"] = "05 - 09 Years"
    with pytest.raises(ValueError, match="age group"):
        _load(rows)


def test_columns_that_do_not_sum_fail():
    rows = _file(REASON)
    rows[-1]["a_work"] = "2"
    with pytest.raises(ValueError, match="columns sum to"):
        _load(rows)


def test_a_native_born_subtotal_that_disagrees_fails():
    rows = _file(m.BIRTH_TABLE)
    rows[-1]["allNativeBorn"] = "1"
    with pytest.raises(ValueError, match="native born"):
        _load(rows, m.BIRTH_TABLE)


def test_a_missing_age_fails():
    with pytest.raises(ValueError, match="age groups"):
        _load(_file(REASON)[:-1])


def test_a_missing_local_unit_fails():
    rows = [r for r in _file(REASON) if (r["dist"], r["gapa"]) != ("5", "5")]
    with pytest.raises(ValueError, match="752 local rows"):
        _load(rows)


def _move(rows, picked):
    for row in rows:
        if picked(row):
            row["a_work"] = str(int(row["a_work"]) + 1)
            row["b_trade"] = str(int(row["b_trade"]) - 1)


def test_people_moved_between_reasons_for_one_age_fail():
    rows = _file(REASON)
    _move(rows[-1:], lambda r: True)
    with pytest.raises(ValueError, match="ages do not sum"):
        _load(rows)


def test_people_moved_between_reasons_for_one_sex_fail():
    rows = _file(REASON)
    _move(rows[-17:], lambda r: r["agegrp"] in ("0", "1"))
    with pytest.raises(ValueError, match="male and female"):
        _load(rows)


def test_a_local_figure_moved_between_reasons_fails():
    """Every row, age and sex still sums, so only Nepal's own row catches it."""
    rows = _file(REASON)
    _move(rows[-51:], lambda r: r["agegrp"] in ("0", "1") and r["sex"] in ("0", "2"))
    with pytest.raises(ValueError, match="do not sum to Nepal"):
        _load(rows)


# -------------------------------------------------------------------- wards

UNIT = {
    "area": {"level": "local", "province_name": "Koshi", "district_name": "Taplejung",
             "base_name": "Unit", "unit_type": "rural_municipality",
             "raw_name": "Unit Gaunpalika"},
    "sexes": {"all": 30, "male": 14, "female": 16},
    "counts": [20, 8, 1],
}
UNITS = {(1, 1, 1): UNIT, (2, 15, 1): UNIT}


def _sheet() -> list[tuple]:
    blank = [None] * 14
    upper = ["Code", None, None, "Area", "Ward ", "Population", None, None,
             "Migrants ", None, None, "% of Migrants", None, None]
    lower = ["Prov", "Dist", "Gapa", None, None, "Total ", "Male", "Female ",
             *["Non-migrant", "Internal migrant", "Foreign Born"] * 2]
    return [
        tuple(blank), tuple(upper), tuple(lower),
        (0, 0, 0, "NEPAL", "Total", *[99] * 9),
        (1, 1, 1, "Unit Gaunpalika", "Total", 30, 14, 16, 20, 8, 1, 0, 0, 0),
        (1, 1, 1, None, 1, 10, 4, 6, 7, 3, 0, 0, 0, 0),
        (1, 1, 1, None, 2, 20, 10, 10, 13, 5, 1, 0, 0, 0),
    ]


def _change(row: int, column: int, value) -> list[tuple]:
    sheet = _sheet()
    sheet[row] = (*sheet[row][:column], value, *sheet[row][column + 1:])
    return sheet


def test_wards_load_and_keep_unknown_birthplaces_visible():
    rows = list(m.ward_rows(1, _sheet(), UNITS))
    assert [(r["ward_no"], r["population_total"]) for r in rows] == [(1, 10), (2, 20)]
    assert [r["birthplace_not_stated"] for r in rows] == [0, 1]


def test_the_birth_table_folds_to_the_ward_columns():
    units = m.birthplace_by_unit(_file(m.BIRTH_TABLE))
    assert len(units) == 753
    each = 2 * AGES
    unit = units[(6, 5, 1)]
    assert unit["counts"] == [each, 5 * each, each]
    assert unit["sexes"] == {"all": 8 * each, "male": 4 * each, "female": 4 * each}


@pytest.mark.parametrize(
    ("sheet", "message"),
    [
        (_change(2, 8, "Migrant"), "columns are"),
        (_change(6, 4, 3), "out of order"),
        (_change(6, 2, 7), "unknown local unit"),
        (_change(6, 5, 21), "does not add up"),
        (_change(6, 9, None), "non-numeric"),
        (_change(6, 9, 4), "wards of Unit Gaunpalika sum to"),
        (_sheet()[:-1], "wards of Unit Gaunpalika sum to"),
        (_sheet()[:4], "local units differ"),
    ],
)
def test_a_changed_ward_sheet_fails(sheet, message):
    with pytest.raises(ValueError, match=message):
        list(m.ward_rows(1, sheet, UNITS))

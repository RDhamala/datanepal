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
        total = len(WATER_COLS)
        if r["prov"] == "0":
            # The national row must carry the externally known total, which the
            # connector asserts; the categories must still sum to it.
            values[WATER_COLS[0]] = str(n.PRIVATE_HOUSEHOLDS_2021 - (total - 1))
            total = n.PRIVATE_HOUSEHOLDS_2021
        rows.append({**r, "rowtotal": str(total), **values})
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


def test_a_wrong_national_total_fails(monkeypatch):
    def shrink_nepal(rows):
        # Still internally consistent -- categories sum to the row total --
        # just nationally short, the shape of a partial load.
        rows[0][WATER_COLS[0]] = str(int(rows[0][WATER_COLS[0]]) - 1)
        rows[0]["rowtotal"] = str(int(rows[0]["rowtotal"]) - 1)

    with pytest.raises(Exception, match="national total"):
        _run(monkeypatch, {WATER: _water_file(shrink_nepal)})


# ------------------------------------------------- longform CSV parsing


def test_parse_skips_a_title_block_above_the_header():
    text = (
        ',,,"Table 01: Number of households, NPHC 2021",,\n'
        ",,,,,\n"
        "prov,dist,gapa,provname,dname,gapaname\n"
        '0,0,0,"NEPAL","NEPAL","NEPAL"\n'
    )
    rows, header = n._parse_longform("Hhld01", text)
    assert header == n.AREA_COLUMNS
    assert rows[0]["provname"] == "NEPAL"


def test_parse_drops_an_empty_trailing_column():
    text = "prov,dist,gapa,provname,dname,gapaname,rowtotal,\n0,0,0,N,N,N,5,\n"
    rows, header = n._parse_longform("Hhld03", text)
    assert header == n.AREA_COLUMNS + ["rowtotal"]
    assert "" not in rows[0]


def test_parse_refuses_a_trailing_column_that_carries_data():
    text = "prov,dist,gapa,provname,dname,gapaname,rowtotal,\n0,0,0,N,N,N,5,oops\n"
    with pytest.raises(ValueError, match="unnamed trailing column"):
        n._parse_longform("Hhld03", text)


def test_parse_refuses_a_file_with_no_header():
    with pytest.raises(ValueError, match="no 'prov,...' header"):
        n._parse_longform("Hhld01", "just,some,text\n1,2,3\n")


# ------------------------------------------------- household facilities

FAC_COLS = list(n.FACILITY_COLUMNS)


def _facility_file(mutate=None):
    rows = []
    for r in _area_rows():
        # Two households: one owns every facility, one owns none.
        values = {c: "1" for c in FAC_COLS}
        row = {**r, "rowtotal": "2", "x_NoFacility": "1", "atleastOne": "1", **values}
        if r["prov"] == "0":
            row["rowtotal"] = str(n.PRIVATE_HOUSEHOLDS_2021)
            row["x_NoFacility"] = "1"
            row["atleastOne"] = str(n.PRIVATE_HOUSEHOLDS_2021 - 1)
        rows.append(row)
    if mutate:
        mutate(rows)
    header = n.AREA_COLUMNS + ["rowtotal", "x_NoFacility", "atleastOne", *FAC_COLS]
    return rows, header


def _run_facilities(monkeypatch, file):
    monkeypatch.setattr(n, "CRAWL_DELAY_SECONDS", 0)
    monkeypatch.setattr(n, "_fetch_longform", lambda table, session: file)
    return list(n.census_household_facilities())


def test_facilities_load_without_a_sum_to_total_check(monkeypatch):
    rows = _run_facilities(monkeypatch, _facility_file())
    # The columns deliberately do not sum to the total; what loads is one row
    # per member including the none/at-least-one split and 'all'.
    local = [r for r in rows if r["level"] == "local"]
    assert len(local) == n.EXPECTED_LOCAL_UNITS * (len(FAC_COLS) + 3)
    members = {r["member_id"] for r in local}
    assert {"all", "none", "at_least_one", "radio", "air_conditioner"} <= members


def test_facilities_split_must_partition_the_total(monkeypatch):
    def break_split(rows):
        rows[-1]["x_NoFacility"] = "2"

    with pytest.raises(Exception, match="none .* at least one"):
        _run_facilities(monkeypatch, _facility_file(break_split))


def test_a_facility_cannot_exceed_the_at_least_one_count(monkeypatch):
    def inflate(rows):
        rows[-1]["b_TV"] = "7"

    with pytest.raises(Exception, match="exceed the at-least-one"):
        _run_facilities(monkeypatch, _facility_file(inflate))


# ------------------------------------------------------- person tables

DISABILITY = "Indv16_PopulationByDisability"
DIS_COLS = list(n.PERSON_TABLES[DISABILITY][1])


def _with_institutions(rows: list[dict[str, str]]) -> list[dict[str, str]]:
    """Add one INSTITUTIONAL row (code 99) after each district's units."""
    out = []
    for r in rows:
        out.append(r)
    for r in [r for r in rows if r["gapa"] == "0" and r["dist"] != "0"]:
        out.append({**r, "gapa": n.INSTITUTIONAL_CODE, "gapaname": "INSTITUTIONAL",
                    "dname": r["dname"].title()})
    return out


def _disability_file(mutate=None, institutions=True):
    areas = _area_rows()
    if institutions:
        areas = _with_institutions(areas)
    rows = []
    for r in areas:
        for sex, sexname, count in [("0", "Total", "2"), ("1", "Male", "1"), ("2", "Female", "1")]:
            for agegrp, agename in [("0", "Total"), ("1", "00 - 04 Years")]:
                values = {c: "0" for c in DIS_COLS}
                values["m_nodisabl"] = count
                rows.append({**r, "sex": sex, "agegrp": agegrp, "sexname": sexname,
                             "agegrpname": agename, "rowtotal": count, **values})
    if mutate:
        mutate(rows)
    return rows, n.PERSON_COLUMNS + DIS_COLS


def _economic_file(mutate=None):
    rows = []
    for r in _with_institutions(_area_rows()):
        row = {**r, "agegrp": "0", "agegrpname": "Total"}
        for col in n.ECONOMIC_HEADER[8:]:
            row[col] = "0"
        row.update(tot_male="3", emp_male="2", unemp_male="1", tot_feml="2", emp_feml="2")
        rows.append(row)
    if mutate:
        mutate(rows)
    return rows, list(n.ECONOMIC_HEADER)


def _run_people(monkeypatch, files):
    monkeypatch.setattr(n, "CRAWL_DELAY_SECONDS", 0)
    monkeypatch.setattr(n, "PERSON_TABLES", {DISABILITY: n.PERSON_TABLES[DISABILITY]})
    monkeypatch.setattr(n, "_fetch_longform", lambda table, session: files[table])
    return list(n.census_person_characteristics())


def _people_files(dis=None, eco=None):
    return {DISABILITY: dis or _disability_file(), n.ECONOMIC_TABLE: eco or _economic_file()}


def test_person_tables_keep_all_ages_and_carry_institutions_apart(monkeypatch):
    rows = _run_people(monkeypatch, _people_files())
    dis = [r for r in rows if r["table_id"] == DISABILITY]
    # Age bands are dropped: one row per area, sex and member, no more.
    areas = 1 + 7 + 77 + n.EXPECTED_LOCAL_UNITS + 77
    assert len(dis) == areas * 3 * (len(DIS_COLS) + 1)
    inst = {r["district_name"] for r in dis if r["level"] == "institutional"}
    assert len(inst) == 77
    assert all(r["base_name"] is None for r in dis if r["level"] == "institutional")


def test_economic_activity_derives_all_as_male_plus_female(monkeypatch):
    rows = _run_people(monkeypatch, _people_files())
    nat = {(r["sex"], r["member_id"]): r["persons"]
           for r in rows if r["table_id"] == n.ECONOMIC_TABLE and r["level"] == "country"}
    assert nat[("all", "all")] == 5
    assert nat[("all", "employed")] == 4
    assert nat[("all", "unemployed")] == 1


def test_a_person_table_without_its_institutions_fails(monkeypatch):
    files = _people_files(dis=_disability_file(institutions=False))
    with pytest.raises(Exception, match="institutional rows"):
        _run_people(monkeypatch, files)


def test_institutional_code_and_name_must_agree(monkeypatch):
    def rename(rows):
        for r in rows:
            if r["gapa"] == n.INSTITUTIONAL_CODE:
                r["gapaname"] = "Unit99 Gaunpalika"
                break

    with pytest.raises(Exception, match="institutional code and name disagree"):
        _run_people(monkeypatch, _people_files(dis=_disability_file(rename)))


def test_economic_activities_that_do_not_sum_fail(monkeypatch):
    def break_one(rows):
        rows[-1]["emp_feml"] = "9"

    with pytest.raises(Exception, match="activities sum to"):
        _run_people(monkeypatch, _people_files(eco=_economic_file(break_one)))


def test_age_group_zero_must_be_the_total(monkeypatch):
    def relabel(rows):
        for r in rows:
            if r["agegrp"] == "0":
                r["agegrpname"] = "00 - 04 Years"
                break

    with pytest.raises(Exception, match="not a total"):
        _run_people(monkeypatch, _people_files(dis=_disability_file(relabel)))


def test_household_tables_still_refuse_institutional_rows(monkeypatch):
    rows, header = _water_file()
    district = next(r for r in rows if r["dist"] != "0" and r["gapa"] == "0")
    rows.append({**district, "gapa": n.INSTITUTIONAL_CODE, "gapaname": "INSTITUTIONAL"})
    with pytest.raises(Exception, match="institutional rows"):
        _run(monkeypatch, {WATER: (rows, header)})

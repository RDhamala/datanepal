"""Series contracts on the committed data and a small historical fixture."""

import json

import duckdb
import pytest

from release_index import DIST, ROOT, SQL, build, load_rules


@pytest.fixture(scope="module")
def index(tmp_path_factory):
    if not (DIST / "manifest.json").exists():
        pytest.skip("no committed export")
    path = tmp_path_factory.mktemp("series") / "index.duckdb"
    build(DIST, path)
    with duckdb.connect(str(path), read_only=True) as db:
        yield db


def test_census_comparison_and_source(index):
    rows = index.execute("""
        select admin_level, round(amount, 1), dataset_id, change_unit
        from indicator_headline
        where indicator_id = 'literacy_rate'
          and place_id in ('pl_949b391a2b1c','pl_32cf156da8da')
        order by admin_level
    """).fetchall()
    assert rows == [
        (2, 89.2, "nso-nphc-2021", "percentage_points"),
        (3, 90.5, "nso-nphc-2021", "percentage_points"),
    ]
    assert index.execute("""
        select count(*) from indicator_headline
        where indicator_id = 'literacy_rate' and amount is not null
    """).fetchone() == (838,)
    assert index.execute("""
        select amount, dataset_id from indicator_headline
        where indicator_id = 'population' and admin_level = 0
    """).fetchall() == [(29164578, "nso-nphc-2021")]
    assert index.execute("""
        select amount, universe from indicator_headline
        where indicator_id = 'population' and place_id = 'pl_32cf156da8da'
    """).fetchall() == [(862400, "household_only")]


def test_fiscal_history_and_coverage(index):
    assert index.execute("""
        select period_label, round(amount, 2), round(previous_amount, 2)
        from series_history where series_id = 'inflation_fy'
        order by period_end desc limit 1
    """).fetchone() == ("FY 2082/83 (2025/26)", 3.08, 4.06)
    assert index.execute("""
        select count(*) from indicator_coverage where admin_level = 3
        and series_id in ('inflation_fy', 'life_expectancy_at_birth')
    """).fetchone() == (0,)
    assert index.execute("""
        select count(distinct period_start) from series_history
        where series_id = 'local_expenditure' and admin_level = 3
    """).fetchone()[0] >= 2


def test_differences_are_scoped_to_period_and_status():
    with duckdb.connect() as db:
        db.execute((SQL / "release.sql").read_text())
        db.execute("""
            insert into data_release values ('r','fixture','fixture');
            insert into dataset_edition values
                ('worldbank-npl','r','wb','https://example.org','fixture',null,null);
            create table places as select 'a' place_id, 0 admin_level, 'country' place_type
                union all select 'b', 0, 'country';
            create table observations as
                select *, null::varchar value_text from (values
                  ('a0','a',2018,0,'actual'), ('a1','a',2019,10,'actual'),
                  ('a2','a',2020,15,'actual'), ('a3','a',2022,18,'actual'),
                  ('a4','a',2023,20,'estimate'), ('a5','a',2024,24,'suppressed'),
                  ('b2','b',2020,12,'actual'), ('b3','b',2022,17,'estimate')
                ) t(observation_id,place_id,yr,value_numeric,status);
            insert into point_lineage
                select observation_id, 2, 'worldbank-npl', 'cpi_inflation_annual',
                    place_id, make_date(yr,1,1), make_date(yr,12,31),
                    'year', 'none', 'percent', status from observations;
        """)
        load_rules(db)
        fiscal = ROOT / "transform" / "seeds" / "np_fiscal_years.csv"
        db.read_csv(str(fiscal), header=True).create_view("fiscal_file")
        months = ROOT / "transform" / "seeds" / "np_fiscal_months.csv"
        db.read_csv(str(months), header=True).create_view("fiscal_month_file")
        db.execute((SQL / "series.sql").read_text())
        assert db.execute("""
            select absolute_change, relative_change_pct
            from series_history where place_id = 'a' order by period_start
        """).fetchall() == [
            (None, None), (10, None), (5, 50), (None, None), (None, None), (None, None)
        ]
        assert db.execute("""
            select amount from indicator_headline where place_id = 'a'
        """).fetchone() == (None,)
        assert db.execute("""
            select place_id, period_label, difference, difference_pct
            from compare_latest('cpi_inflation_annual', ['b','a'])
        """).fetchall() == [("b", "2020", 0, 0), ("a", "2020", 3, 25)]
        for places in (["a"], ["a", "a"], ["a", "missing"]):
            assert not db.execute(
                "select * from compare_latest('cpi_inflation_annual', ?)", [places]
            ).fetchall()


def test_each_reviewed_slice_resolves_to_published_values(index):
    missing = index.execute("""
        select series_id from series_rule
        except select series_id from indicator_coverage
    """).fetchall()
    assert not missing, f"Review lost coverage or a changed slice: {missing}"


def test_four_local_histories_share_a_period_and_retain_order(index):
    places = [row[0] for row in index.execute("""
        select place_id from series_point
        where series_id = 'local_expenditure' and admin_level = 3
        group by place_id having count(*) >= 2
        order by place_id desc limit 4
    """).fetchall()]
    assert len(places) == 4
    for size in (2, 3, 4):
        rows = index.execute("""
            select place_id, period_start, difference, amount
            from compare_latest('local_expenditure', ?)
            order by position_in_request
        """, [places[:size]]).fetchall()
        assert [row[0] for row in rows] == places[:size]
        assert len({row[1] for row in rows}) == 1
        assert all(row[2] == row[3] - rows[0][3] for row in rows)


def test_all_catalog_indicators_have_real_coverage(index):
    catalog = json.loads((DIST / "indicators.json").read_text())
    actual = index.execute("select distinct indicator_id from indicator_coverage").fetchall()
    assert {row[0] for row in actual} == {i["indicator_id"] for i in catalog}


def test_only_source_table_totals_are_denominators(index):
    rows = index.execute("""
        select indicator_id, member_role, min(table_total), max(table_total)
        from indicator_breakdown where admin_level = 0 and indicator_id in
            ('households_by_facility','households_by_size','population_by_education_level')
        group by indicator_id, member_role order by indicator_id
    """).fetchall()
    assert rows == [
        ("households_by_facility", "overlapping", 6660841, 6660841),
        ("households_by_size", "category", 6666937, 6666937),
        ("population_by_education_level", "category", 20408124, 20408124),
    ]
    assert index.execute("""
        select count(*) from indicator_breakdown
        where member_role in ('category','overlapping')
          and (denominator_id is null or amount > table_total or share_of_total_pct > 100)
    """).fetchone() == (0,)


def test_election_grains_and_winner_text(index):
    assert index.execute("""
        select count(*), count(distinct place_id), count(value_text), count(amount)
        from indicator_breakdown where member_role = 'winner'
          and place_type = 'electoral_constituency' and admin_level is null
    """).fetchone() == (165, 165, 165, 0)
    assert index.execute("""
        select sum(amount) from indicator_breakdown
        where indicator_id = 'hor_fptp_seats_won' and admin_level = 0
    """).fetchone() == (165,)
    assert index.execute("""
        select count(*) from indicator_headline where member_role = 'party'
    """).fetchone() == (0,)


def test_transfer_stages_never_merge(index):
    assert index.execute("""
        select distinct series_id, status, dataset_id from series_history
        where indicator_id = 'federal_transfers_to_local_governments' and amount is not null
        order by series_id
    """).fetchall() == [
        ("transfer_allocation", "allocation", "mof-intergovernmental-transfers"),
        ("transfer_release", "actual", "fcgo-consolidated-financial-statements"),
    ]
    assert index.execute("""
        select count(distinct place_id) from indicator_headline
        where series_id = 'transfer_release' and admin_level = 3
    """).fetchone() == (753,)


def test_population_history_uses_report_geography(index):
    assert index.execute("""
        select census_year, count(*), count(observation_id), count(change_pct)
        from census_population_history group by census_year order by census_year
    """).fetchall() == [(2011, 85, 0, 0), (2021, 85, 85, 85)]
    assert index.execute("""
        select census_year, amount, change_count, source_table
        from census_population_history where ocha_pcode = 'NP0327' order by census_year
    """).fetchall() == [
        (2011, 1744240, None, "Annex 2"), (2021, 2041587, 297347, "Annex 2")
    ]
    assert index.execute("""
        select display_name, amount from census_population_history
        where census_year = 2011 and display_name in
            ('Rukum East','Rukum West','Nawalparasi East','Nawalparasi West')
        order by display_name
    """).fetchall() == [
        ("Nawalparasi East", 311604), ("Nawalparasi West", 331904),
        ("Rukum East", 53184), ("Rukum West", 155383),
    ]
    assert not index.execute("""
        select * from census_population_history where admin_level = 3 or change_pct is null
            and census_year = 2021
    """).fetchall()


@pytest.mark.parametrize("old,new,reason", [
    ("NP0327", "NP9999", "crosswalk"),
    ("1744240", "1744241", "mismatch"),
    ("2041587", "2041588", "mismatch"),
])
def test_bad_retrospective_table_stops_the_build(index, tmp_path, old, new, reason):
    from census_history import COUNTS, add_history

    path = tmp_path / "broken.csv"
    path.write_text(COUNTS.read_text().replace(old, new))
    with duckdb.connect() as db:
        db.register("places", index.execute("""
            select place_id, parent_place_id, admin_level, ocha_pcode,
                   display_name as name_en, true as is_current from census_places
        """).to_arrow_table())
        db.register("series_history", index.execute("""
            select place_id, observation_id, revision, amount, series_id, period_start, status
            from series_history where series_id = 'population'
        """).to_arrow_table())
        with pytest.raises(ValueError, match=reason):
            add_history(db, path)


def test_all_places_have_two_census_dates(index):
    counts = index.execute("""
        select census_year, admin_level, count(distinct place_id), count(*),
               count(distinct indicator_id), count(source_url), count(observation_id)
        from census_social_history group by 1, 2 order by 1, 2
    """).fetchall()
    assert counts == [
        (year, level, n, 5*n, 5, 5*n, 5*n if year == 2021 else 0)
        for year in (2011, 2021) for level, n in enumerate((1, 7, 77, 753))
    ]


def test_census_rates_and_migration_use_people(index):
    assert index.execute("""
        select census_year, round(amount, 1), change_unit
        from census_social_history where pcode = 'NP' and indicator_id = 'literacy_rate'
        order by 1
    """).fetchall() == [(2011, 65.9, "percentage_points"), (2021, 76.2, "percentage_points")]
    assert index.execute("""
        select amount, absolute_change from census_social_history
        where pcode = 'NP' and indicator_id = 'absent_population_abroad' order by census_year
    """).fetchall() == [(1921494, None), (2190592, 269098)]
    assert index.execute("""
        select display_name, round(amount, 2), source_sheet, source_row
        from census_social_history where pcode = 'NP0666402'
          and indicator_id = 'literacy_rate' and census_year = 2011
    """).fetchone() == ("Simkot", round(100 * 5419 / 10147, 2), "GP_Indv_Table06", 3295)


def test_household_scope_and_place_identity(index):
    assert index.execute("""
        select pcode, amount from census_social_history
        where pcode in ('NP', 'NP0327', 'NP0327101')
          and indicator_id = 'households' and census_year = 2011 order by pcode
    """).fetchall() == [("NP", 5427302), ("NP0327", 436344), ("NP0327101", 254292)]
    assert index.execute("""
        select sum(households) from social_counts where admin_level = 3
    """).fetchone() == (5423297,)
    assert index.execute("""
        select sum(institution_households) from social_counts where admin_level = 2
    """).fetchone() == (4005,)


def test_historical_errors_block_a_release(index):
    with duckdb.connect() as db:
        for name in ("social_counts", "social_anchors", "census_places"):
            db.register("original", index.execute(f"select * from {name}").to_arrow_table())
            db.execute(f"create table {name} as select * from original")
            db.unregister("original")
        db.execute((SQL / "census_social_checks.sql").read_text())
        assert not db.execute("select * from social_errors").fetchall()
        db.execute("update social_counts set abroad = abroad + 1 where pcode = 'NP0666402'")
        assert ("child totals", "NP0666") in db.execute("select * from social_errors").fetchall()
        db.execute("delete from social_anchors where indicator_id = 'literacy_rate'")
        assert db.execute("""
            select count(*) from social_errors where problem = '2021 anchor'
        """).fetchone() == (838,)

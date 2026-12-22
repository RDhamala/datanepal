"""Series contracts on the committed data and a small historical fixture."""

import duckdb
import pytest

from release_index import DIST, ROOT, SQL, build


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
            create table places as select 'a' place_id, 0 admin_level
                union all select 'b', 0;
            create table observations as
                select * from (values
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
        db.read_csv(str(SQL / "series.csv"), header=True).create_view("rule_file")
        fiscal = ROOT / "transform" / "seeds" / "np_fiscal_years.csv"
        db.read_csv(str(fiscal), header=True).create_view("fiscal_file")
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

"""Small Parquet fixtures exercise the publication gate without ingestion."""

import json

import duckdb
import pytest

from release_index import DIST, build


def export(root, mutation=""):
    seed = root / "registry" / "census" / "expected_withdrawals.csv"
    seed.parent.mkdir(parents=True, exist_ok=True)
    seed.write_text("dataset_id,indicator_id,period_start,reason\n")
    manifest = {"generated_at": "2026-01-01", "code_fingerprint": "fixture", "tables": []}
    with duckdb.connect() as db:
        db.execute("""
            create table datasets as select 'census' dataset_id, 'office' publisher_org_id,
                'https://example.org' as url, 'open' licence_id, date '2022-01-01' retrieved,
                '2021' vintage;
            create table places as select 'p' place_id, 'district' place_type, 2 admin_level;
            create table observations as select 'a' observation_id, 'census' dataset_id,
                'people' indicator_id, 'p' place_id, date '2021-01-01' period_start,
                date '2021-01-01' period_end, 'instant' period_type, 'none' dimension_key,
                'persons' unit_id, 'actual' status, 10.0::double value_numeric,
                null::varchar value_text;
            create table observation_history as
                select *, 1 as revision, true as is_current from observations;
        """)
        if mutation:
            db.execute(mutation)
        for name in ("datasets", "places", "observations", "observation_history"):
            path = root / f"{name}.parquet"
            db.table(name).write_parquet(str(path))
            entry = {
                "table": name,
                "parquet": path.name,
                "bytes": path.stat().st_size,
                "row_count": db.execute(f"select count(*) from {name}").fetchone()[0],
            }
            if name == "observation_history":
                manifest["history"] = entry
            else:
                manifest["tables"].append(entry)
    (root / "manifest.json").write_text(json.dumps(manifest))
    return seed


def test_repeatable_index(tmp_path):
    seed = export(tmp_path)
    target = tmp_path / "index.duckdb"
    release = build(tmp_path, target, seed.parent.parent)
    assert build(tmp_path, target, seed.parent.parent) == release
    with duckdb.connect(str(target), read_only=True) as db:
        assert db.execute("""
            select publisher_org_id, revision from point_lineage
            join dataset_edition using (dataset_id)
        """).fetchall() == [("office", 1)]
        assert db.execute("select places_covered from series_coverage").fetchall() == [(1,)]


@pytest.mark.parametrize("mutation", [
    "update observations set unit_id = 'thousands'",
    "update observations set period_type = 'year'",
    "update observations set value_numeric = null",
    "update observations set status = 'projection'",
    "update observation_history set is_current = false",
    "update observation_history set revision = 2",
    "insert into observation_history select * from observation_history",
    "update places set place_id = 'q'",
    "update observations set observation_id = 'b'",
])
def test_invalid_release_keeps_previous_index(tmp_path, mutation):
    target = tmp_path / "index.duckdb"
    target.write_bytes(b"previous")
    seed = export(tmp_path, mutation)
    with pytest.raises(ValueError, match="Release rejected"):
        build(tmp_path, target, seed.parent.parent)
    assert target.read_bytes() == b"previous"


def test_withdrawal_is_scoped_to_period(tmp_path):
    seed = export(tmp_path, """
        insert into observation_history
        select * replace ('gone' as observation_id) from observation_history
    """)
    target = tmp_path / "index.duckdb"
    header = seed.read_text()
    seed.write_text(header + "census,people,2020-01-01,fixture\n")
    with pytest.raises(ValueError, match="missing from export"):
        build(tmp_path, target, seed.parent.parent)
    seed.write_text(header + "census,people,2021-01-01,fixture\n")
    build(tmp_path, target, seed.parent.parent)


@pytest.mark.skipif(not (DIST / "manifest.json").exists(), reason="no committed export")
def test_committed_release(tmp_path):
    build(DIST, tmp_path / "release.duckdb")


@pytest.mark.skipif(not (DIST / "manifest.json").exists(), reason="no committed export")
@pytest.mark.parametrize("test", ["revision_contract", "dimension_key_matches_members"])
def test_dbt_contract_on_committed_tables(test, monkeypatch):
    """Exercise the two singular SQL tests on the exact tables the site consumes."""
    transform = DIST.parent.parent / "transform"
    monkeypatch.chdir(transform)
    query = (transform / "tests" / f"assert_{test}.sql").read_text()
    with duckdb.connect() as db:
        for name in ("observations", "observation_dimensions", "dimension_members"):
            db.read_parquet(str(DIST / f"{name}.parquet")).create_view(name)
            query = query.replace("{{ ref('" + name + "') }}", name)
        assert db.execute(query).fetchmany(5) == []

"""The CI snapshot must load exactly what the live run loaded, and must stop
being used the moment the connector that produced it changes."""

from __future__ import annotations

import json
from pathlib import Path

import dlt
import duckdb
import pytest

from ingestion import snapshot

ROWS = [
    {"row_id": "b", "level": "district", "persons": 7, "share": 0.25, "note": None},
    {"row_id": "a", "level": "province", "persons": 1_234_567_890_123, "share": 1.5, "note": "x"},
]


def _load(warehouse: Path, name: str, source) -> list[str]:
    pipeline = dlt.pipeline(
        pipeline_name=f"test_snapshot_{name}_{warehouse.stem}",
        destination=dlt.destinations.duckdb(str(warehouse)),
        dataset_name=f"raw_{name}",
        pipelines_dir=str(warehouse.parent / "pipelines"),
    )
    return list(pipeline.run(source).loads_ids)


def _table(warehouse: Path, name: str) -> tuple[list[tuple], list[tuple]]:
    con = duckdb.connect(str(warehouse), read_only=True)
    try:
        types = con.execute(
            "select column_name, data_type from information_schema.columns "
            "where table_schema = ? and table_name = 'facts' order by column_name",
            [f"raw_{name}"],
        ).fetchall()
        rows = con.execute(
            f"select * exclude (_dlt_id, _dlt_load_id) from raw_{name}.facts order by all"
        ).fetchall()
    finally:
        con.close()
    return types, rows


def test_replay_reproduces_the_live_load_and_its_retrieval_date(tmp_path, monkeypatch):
    monkeypatch.setattr(snapshot, "ROOT", tmp_path / "snapshots")
    monkeypatch.setattr(snapshot, "fingerprint", lambda name: "code-v1")

    @dlt.source(name="fake")
    def live():
        yield dlt.resource(ROWS, name="facts", write_disposition="replace")

    live_wh = tmp_path / "live.duckdb"
    _load(live_wh, "fake", live())
    snapshot.record("fake", live_wh)

    # Byte-stable: recording an unchanged source again changes no file.
    before = {p.name: p.read_bytes() for p in (tmp_path / "snapshots/fake").glob("*.parquet")}
    snapshot.record("fake", live_wh)
    after = {p.name: p.read_bytes() for p in (tmp_path / "snapshots/fake").glob("*.parquet")}
    assert before == after

    replay_wh = tmp_path / "replay.duckdb"
    ids = _load(replay_wh, "fake", snapshot.replay_source("fake"))
    snapshot.stamp_retrieved("fake", replay_wh, ids)

    assert _table(replay_wh, "fake") == _table(live_wh, "fake")

    con = duckdb.connect(str(replay_wh), read_only=True)
    (stamped,) = con.execute(
        "select max(inserted_at) from raw_fake._dlt_loads where status = 0"
    ).fetchone()
    con.close()
    meta = json.loads((tmp_path / "snapshots/fake/_meta.json").read_text())
    assert stamped.isoformat() == meta["retrieved_at"]

    # A live load over a replayed table still works: the columns agree.
    _load(replay_wh, "fake", live())
    assert _table(replay_wh, "fake") == _table(live_wh, "fake")


def test_a_changed_connector_is_ingested_live(tmp_path, monkeypatch):
    monkeypatch.setattr(snapshot, "ROOT", tmp_path)
    (tmp_path / "fake").mkdir()
    (tmp_path / "fake/_meta.json").write_text(
        json.dumps({"fingerprint": "old", "retrieved_at": "2026-12-01T00:00Z", "tables": {}})
    )
    monkeypatch.setattr(snapshot, "fingerprint", lambda name: "new")
    assert snapshot.replay_source("fake") is None


def test_missing_snapshot_is_ingested_live(tmp_path, monkeypatch):
    monkeypatch.setattr(snapshot, "ROOT", tmp_path)
    assert snapshot.replay_source("fake") is None


@pytest.mark.parametrize("name", snapshot.SNAPSHOT_SOURCES)
def test_fingerprint_covers_the_shared_http_client(name):
    reached = snapshot._ingestion_imports(snapshot.PACKAGE / "sources" / f"{name}.py")
    assert snapshot.PACKAGE / "http.py" in reached


@pytest.mark.parametrize("name", snapshot.SNAPSHOT_SOURCES)
def test_committed_snapshot_matches_its_connector(name):
    """A connector edit merged without `make snapshots` sends every later CI
    run to the government's servers until the monthly refresh re-records it.
    On 2026-12-21 that was every pull request: two FCGO/MoF validation commits
    had outdated both snapshots the night before, and when giwmscdnone.gov.np
    stopped answering GitHub's runners, CI failed for changes that touched no
    Python at all. The pull request that edits a connector still ingests it
    live, which is what tests the edit; this makes it re-record before merge."""
    meta = json.loads((snapshot.ROOT / name / "_meta.json").read_text(encoding="utf-8"))
    assert meta["fingerprint"] == snapshot.fingerprint(name), (
        f"ingestion/snapshots/raw/{name} was recorded by different connector code. "
        f"Run `make snapshots` (or `python -m ingestion.run --source {name} "
        f"--write-snapshots`) and commit the result."
    )

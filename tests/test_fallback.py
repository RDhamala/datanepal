"""A source that is down costs only itself; a source that is wrong stops the run."""

from __future__ import annotations

import json
import time
import zipfile

import dlt
import duckdb
import httpx
import pytest

from ingestion import fallback, run, snapshot
from publish import retrieval

GOOD = [{"code": "a", "value": 1}, {"code": "b", "value": 2}]


def _source(rows=GOOD, fail=None):
    """Two tables, the second failing after the first has extracted."""

    @dlt.source(name="fake")
    def fake():
        @dlt.resource(name="first", write_disposition="replace")
        def first():
            yield from rows

        @dlt.resource(name="second", write_disposition="replace")
        def second():
            yield from rows
            if fail:
                fail()

        return [first(), second()]

    return fake


def _raise(exc):
    def fail():
        raise exc

    return fail


@pytest.fixture
def refresh(tmp_path, monkeypatch):
    """Run `fake` as the refresh does; returns (exit code, rows by table)."""
    monkeypatch.setattr(run, "WAREHOUSE", tmp_path / "live.duckdb")
    monkeypatch.setattr(snapshot, "ROOT", tmp_path / "snapshots")
    monkeypatch.setattr(snapshot, "fingerprint", lambda name: "v1")
    monkeypatch.setenv("DLT_DATA_DIR", str(tmp_path / "dlt"))
    monkeypatch.setenv("GITHUB_ACTIONS", "true")
    monkeypatch.setenv("GITHUB_OUTPUT", str(tmp_path / "output"))
    monkeypatch.setenv("GITHUB_STEP_SUMMARY", str(tmp_path / "summary"))

    def go(source, allow_fallback=True):
        monkeypatch.setitem(run.SOURCES, "fake", source)
        code = run.run_sources(["fake"], write_snapshot=True, allow_fallback=allow_fallback)
        con = duckdb.connect(str(run.WAREHOUSE), read_only=True)
        rows = {
            t: con.execute(f"select code, value from raw_fake.{t} order by 1").fetchall()
            for t in ("first", "second")
        }
        con.close()
        return code, rows

    return go


LOADED = [("a", 1), ("b", 2)]


@pytest.mark.parametrize(
    "exc",
    [
        httpx.ConnectTimeout("[Errno 110] Connection timed out"),  # 2026-12-21
        zipfile.BadZipFile("File is not a zip file"),  # 2026-11-03
    ],
)
def test_a_source_that_is_down_keeps_its_last_good_copy(refresh, tmp_path, exc):
    assert refresh(_source())[0] == 0
    before = {p.name: p.read_bytes() for p in (tmp_path / "snapshots/fake").iterdir()}

    code, rows = refresh(_source([{"code": "partial", "value": 9}], _raise(exc)))

    assert code == 0
    # Both tables: `first` had already extracted new rows when `second` failed.
    assert rows == {"first": LOADED, "second": LOADED}
    # The copy is not re-recorded as if it had been fetched today.
    assert before == {p.name: p.read_bytes() for p in (tmp_path / "snapshots/fake").iterdir()}
    retrieved = json.loads(before["_meta.json"])["retrieved_at"]
    con = duckdb.connect(str(run.WAREHOUSE), read_only=True)
    (stamped,) = con.execute(
        "select inserted_at from raw_fake._dlt_loads order by load_id desc limit 1"
    ).fetchone()
    con.close()
    assert stamped.isoformat() == retrieved
    # And it is said where the workflow reads it, on one line.
    last = (tmp_path / "output").read_text().splitlines()[-1]
    assert last.startswith(f"kept=fake, last retrieved {retrieved[:10]}")
    assert type(exc).__name__ in last
    assert "last good copy used" in (tmp_path / "summary").read_text()


def test_a_source_that_never_finishes_is_cut_off(refresh, monkeypatch):
    refresh(_source())
    monkeypatch.setattr(fallback, "DEADLINE_SECONDS", 0.5)
    started = time.monotonic()
    code, rows = refresh(_source(fail=lambda: time.sleep(60)))
    assert time.monotonic() - started < 20
    assert (code, rows["second"]) == (0, LOADED)


@pytest.mark.parametrize(
    "exc",
    [
        ValueError("only 752 local units, expected 753"),
        httpx.HTTPStatusError(
            "404", request=httpx.Request("GET", "https://x"), response=httpx.Response(404)
        ),
    ],
)
def test_a_source_that_changed_stops_the_run(refresh, tmp_path, exc):
    refresh(_source())
    assert refresh(_source(fail=_raise(exc)))[0] == 1
    assert "nothing is published" in (tmp_path / "summary").read_text()
    assert (tmp_path / "output").read_text().splitlines()[-1] == "kept="


def test_a_copy_from_other_connector_code_is_not_used(refresh, monkeypatch):
    refresh(_source())
    monkeypatch.setattr(snapshot, "fingerprint", lambda name: "v2")
    assert refresh(_source(fail=_raise(httpx.ReadTimeout("slow"))))[0] == 1


def test_without_the_flag_an_outage_still_fails(refresh):
    """`make snapshots` must not report success for a source it did not fetch."""
    refresh(_source())
    code, _ = refresh(_source(fail=_raise(httpx.ReadTimeout("slow"))), allow_fallback=False)
    assert code == 1


def test_a_fault_the_connector_recovered_from_is_not_an_outage():
    try:
        try:
            raise httpx.ReadTimeout("slow")
        except httpx.ReadTimeout:
            raise ValueError("wrong shape")  # noqa: B904 - an implicit context is the point
    except ValueError as exc:
        assert fallback.outage(exc) is None


def test_every_source_is_attempted_when_one_fails(monkeypatch):
    seen = []

    def one(name, **_):
        seen.append(name)
        if name == "a":
            raise ValueError("bad")

    monkeypatch.setattr(run, "run_source", one)
    assert run.run_sources(["a", "b"]) == 1
    assert seen == ["a", "b"]


def test_an_export_older_than_the_published_one_is_refused():
    def manifest(**dates):
        return {"sources": [{"dataset_id": k, "retrieved": v} for k, v in dates.items()]}

    published = manifest(wb="2026-12-25", nso="2026-12-20", internal=None)
    assert retrieval.gone_backwards(published, published) == []
    newer = manifest(wb="2027-01-03", nso="2026-12-20", internal=None)
    assert retrieval.gone_backwards(published, newer) == []
    older = manifest(wb="2026-12-20", nso="2027-01-03", internal=None)
    assert ["wb" in p for p in retrieval.gone_backwards(published, older)] == [True]

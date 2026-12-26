"""Tests for the revision-history fold.

These operate on a *copy* of the warehouse so a value can be mutated to
simulate a publisher restating a figure. Testing this any other way would mean
waiting for the World Bank to revise something.

The properties that matter:

  idempotence   re-running an unchanged build must not create revisions, or
                history fills with noise and stops being readable
  detection     a changed value must create revision 2 and retire revision 1
  preservation  the superseded value must remain readable afterwards
  single truth  exactly one current revision per observation, always
"""

from __future__ import annotations

import shutil
from datetime import date
from pathlib import Path

import duckdb
import pytest

from publish import revisions

ROOT = Path(__file__).resolve().parent.parent
WAREHOUSE = ROOT / "warehouse" / "datanepal.duckdb"

pytestmark = pytest.mark.skipif(
    not WAREHOUSE.exists(),
    reason="No warehouse; run ingestion and `dbt build` first.",
)


@pytest.fixture
def sandbox(tmp_path: Path) -> tuple[Path, Path]:
    """A private copy of the warehouse plus a fresh history path."""
    wh = tmp_path / "datanepal.duckdb"
    shutil.copy(WAREHOUSE, wh)
    return wh, tmp_path / "history"


def read_history(path: Path) -> list[dict]:
    con = duckdb.connect()
    rows = con.execute(f"select * from '{path / revisions.HISTORY_GLOB}'").fetchall()
    cols = [d[0] for d in con.description]
    con.close()
    return [dict(zip(cols, r, strict=True)) for r in rows]


def test_first_load_creates_revision_one(sandbox):
    wh, hist = sandbox
    summary = revisions.update(date(2026, 8, 23), warehouse=wh, history=hist)

    assert summary["new_observations"] > 4000
    assert summary["revised_observations"] == 0
    assert summary["rows_beyond_first_revision"] == 0

    rows = read_history(hist)
    assert all(r["revision"] == 1 for r in rows)
    assert all(r["is_current"] for r in rows)
    assert all(r["superseded_at"] is None for r in rows)


def test_rerunning_unchanged_is_idempotent(sandbox):
    wh, hist = sandbox
    revisions.update(date(2026, 8, 23), warehouse=wh, history=hist)
    before = read_history(hist)

    # Same build, later date. Nothing changed upstream, so nothing should move.
    summary = revisions.update(date(2026, 9, 1), warehouse=wh, history=hist)
    after = read_history(hist)

    assert summary["new_observations"] == 0
    assert summary["revised_observations"] == 0
    assert len(after) == len(before)
    # Unwritten, not merely equal: a rewritten file is one two branches clash on.
    assert summary["files_written"] == 0


def test_a_revision_writes_only_its_own_file(sandbox):
    wh, hist = sandbox
    revisions.update(date(2026, 8, 23), warehouse=wh, history=hist)
    before = {p: p.read_bytes() for p in hist.glob(revisions.HISTORY_GLOB)}
    _nudge(wh, "gdp_per_capita_usd", lambda v: v + 1)

    revisions.update(date(2026, 9, 1), warehouse=wh, history=hist)
    after = {p: p.read_bytes() for p in hist.glob(revisions.HISTORY_GLOB)}
    assert before.keys() == after.keys()
    assert [p.stem for p in after if after[p] != before[p]] == ["gdp_per_capita_usd"]


def test_history_rebuilt_from_scratch_is_the_same_bytes(sandbox, tmp_path):
    wh, hist = sandbox
    again = tmp_path / "again"
    revisions.update(date(2026, 8, 23), warehouse=wh, history=hist)
    revisions.update(date(2026, 8, 23), warehouse=wh, history=again)
    a = {p.relative_to(hist): p.read_bytes() for p in hist.glob(revisions.HISTORY_GLOB)}
    b = {p.relative_to(again): p.read_bytes() for p in again.glob(revisions.HISTORY_GLOB)}
    assert a == b


def test_changed_value_creates_a_revision_and_keeps_the_old_one(sandbox):
    wh, hist = sandbox
    revisions.update(date(2026, 8, 23), warehouse=wh, history=hist)

    # Simulate the publisher restating one figure.
    con = duckdb.connect(str(wh))
    target = con.execute(
        """
        select observation_id, value_numeric
        from main_marts.observations
        where indicator_id = 'cpi_inflation_annual'
        order by period_start desc limit 1
        """
    ).fetchone()
    observation_id, original = target
    revised_value = original + 0.5
    con.execute(
        "update main_marts.observations set value_numeric = ? where observation_id = ?",
        [revised_value, observation_id],
    )
    con.close()

    summary = revisions.update(date(2026, 9, 1), warehouse=wh, history=hist)
    assert summary["revised_observations"] == 1
    assert summary["new_observations"] == 0

    rows = [r for r in read_history(hist) if r["observation_id"] == observation_id]
    assert len(rows) == 2, "expected the old revision to be kept alongside the new"

    old = next(r for r in rows if r["revision"] == 1)
    new = next(r for r in rows if r["revision"] == 2)

    # The prior value survives -- that is the entire point.
    assert old["value_numeric"] == pytest.approx(original)
    assert old["is_current"] is False
    assert old["superseded_at"] == date(2026, 9, 1)

    assert new["value_numeric"] == pytest.approx(revised_value)
    assert new["is_current"] is True
    assert new["superseded_at"] is None
    assert new["first_seen_at"] == date(2026, 9, 1)


def test_exactly_one_current_revision_per_observation(sandbox):
    wh, hist = sandbox
    revisions.update(date(2026, 8, 23), warehouse=wh, history=hist)

    con = duckdb.connect(str(wh))
    con.execute(
        """
        update main_marts.observations
        set value_numeric = value_numeric * 1.01
        where indicator_id = 'gdp_per_capita_usd'
        """
    )
    con.close()

    revisions.update(date(2026, 9, 1), warehouse=wh, history=hist)

    con = duckdb.connect()
    offenders = con.execute(
        f"""
        select observation_id, count(*) n
        from '{hist / revisions.HISTORY_GLOB}' where is_current
        group by 1 having count(*) <> 1
        """
    ).fetchall()
    con.close()
    assert offenders == []


def test_status_change_alone_counts_as_a_revision(sandbox):
    """A projection becoming an actual is a revision even at the same value."""
    wh, hist = sandbox
    revisions.update(date(2026, 8, 23), warehouse=wh, history=hist)

    con = duckdb.connect(str(wh))
    observation_id = con.execute(
        """
        select observation_id from main_marts.observations
        where status = 'projection' limit 1
        """
    ).fetchone()[0]
    con.execute(
        "update main_marts.observations set status = 'actual' where observation_id = ?",
        [observation_id],
    )
    con.close()

    summary = revisions.update(date(2026, 9, 1), warehouse=wh, history=hist)
    assert summary["revised_observations"] == 1

    rows = [r for r in read_history(hist) if r["observation_id"] == observation_id]
    assert {r["revision"] for r in rows} == {1, 2}
    assert next(r for r in rows if r["revision"] == 2)["status"] == "actual"


def _nudge(wh: Path, indicator_id: str, change) -> str:
    """Rewrite one observation's value in the warehouse copy; return its id."""
    con = duckdb.connect(str(wh))
    observation_id, value = con.execute(
        """
        select observation_id, value_numeric from main_marts.observations
        where indicator_id = ? order by value_numeric desc limit 1
        """,
        [indicator_id],
    ).fetchone()
    con.execute(
        "update main_marts.observations set value_numeric = ? where observation_id = ?",
        [change(value), observation_id],
    )
    con.close()
    return observation_id


def test_float_noise_is_not_a_revision(sandbox):
    """The audit's case: the same rupees summed in another order."""
    wh, hist = sandbox
    revisions.update(date(2026, 8, 23), warehouse=wh, history=hist)
    # The largest spending total, moved by the last bits of a double.
    _nudge(wh, "local_government_expenditure", lambda v: v * (1 + 4e-16))

    summary = revisions.update(date(2026, 9, 1), warehouse=wh, history=hist)
    assert summary["revised_observations"] == 0


def test_one_rupee_on_the_national_total_is_still_a_revision(sandbox):
    """The tolerance must sit far below any change a publisher could make."""
    wh, hist = sandbox
    revisions.update(date(2026, 8, 23), warehouse=wh, history=hist)
    _nudge(wh, "local_government_expenditure", lambda v: v + 1)

    summary = revisions.update(date(2026, 9, 1), warehouse=wh, history=hist)
    assert summary["revised_observations"] == 1

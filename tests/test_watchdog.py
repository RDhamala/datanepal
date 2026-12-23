"""The watchdog's verdicts, on fixed inputs: no network."""

from __future__ import annotations

import re
from datetime import UTC, date, datetime
from pathlib import Path

from scripts import watchdog as w

TODAY = date(2026, 12, 21)


def _steps(failed_at: str | None) -> list[dict]:
    names = ["Ingest sources", "Build and test warehouse", w.REFRESH_GATE_STEP,
             "Open a pull request if the data changed"]
    out, failing = [], False
    for n in names:
        failing = failing or n == failed_at
        out.append({"name": n, "conclusion": "failure" if n == failed_at else
                    ("skipped" if failing else "success")})
    return out


RUN = {"created_at": "2026-12-15T23:06:17Z", "status": "completed", "html_url": "u"}


def test_a_refresh_blocked_only_at_the_pull_request_is_healthy() -> None:
    steps = _steps("Open a pull request if the data changed")
    assert w.refresh_problems({"state": "active"}, [RUN], steps, TODAY) == []


def test_a_refresh_that_failed_before_the_export_is_reported() -> None:
    [problem] = w.refresh_problems({"state": "active"}, [RUN], _steps("Ingest sources"), TODAY)
    assert "'Ingest sources'" in problem


def test_a_missing_or_disabled_refresh_is_reported() -> None:
    old = {**RUN, "created_at": "2026-11-03T10:48:13Z"}
    assert "since 2026-11-03" in w.refresh_problems(
        {"state": "active"}, [old], _steps(None), TODAY
    )[0]
    assert "disabled_inactivity" in w.refresh_problems(
        {"state": "disabled_inactivity"}, [RUN], [], TODAY
    )[0]


def test_stale_retrievals_are_named_and_internal_data_ignored() -> None:
    manifest = {"sources": [
        {"dataset_id": "fresh", "retrieved": "2026-12-20"},
        {"dataset_id": "old", "retrieved": "2026-10-01"},
        {"dataset_id": "datanepal-internal", "retrieved": None},
    ]}
    assert [s.split()[0] for s in w.stale_sources(manifest, TODAY)] == ["old"]


def test_the_deployed_sitemap_must_list_every_local_government() -> None:
    page = "<loc>https://datanepal.org/np/p/d/l{}/</loc>"
    full = "".join(page.format(i) for i in range(753)) + "<loc>https://datanepal.org/np/p/</loc>"
    problems, deep = w.sitemap_problems(full)
    assert problems == [] and deep and deep.startswith("https://datanepal.org/np/p/d/l")
    problems, _ = w.sitemap_problems("".join(page.format(i) for i in range(752)))
    assert "752 local-government pages" in problems[0]


def test_a_change_the_live_branch_never_got_is_reported_after_a_day() -> None:
    def compared(day: int, name: str) -> dict:
        when = {"commit": {"committer": {"date": f"2026-12-{day}T09:00:00Z"}}}
        return {"files": [{"filename": name}], "commits": [when]}

    now = datetime(2026, 12, 21, 12, tzinfo=UTC)
    [problem] = w.live_problems("abcdef1234", compared(19, "history/a/b.parquet"), now)
    assert "abcdef1" in problem and "history/a/b.parquet" in problem
    assert w.live_problems("abcdef1234", compared(21, "web/a.tsx"), now) == []
    assert w.live_problems("abcdef1234", compared(19, "docs/a.md"), now) == []
    assert w.live_problems("abcdef1234", {"files": [], "commits": []}, now) == []


def test_the_live_check_watches_what_the_publisher_publishes() -> None:
    script = (Path(__file__).resolve().parent.parent / "scripts/publish_live.sh").read_text()
    inputs = re.search(r"INPUTS=\((.*)\)", script)[1].split()
    assert sorted(w.SITE_INPUTS) == sorted(f"{i}/" for i in inputs)

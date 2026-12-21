"""Daily checks for the failures nothing else reports.

DataNepal has no server to page anyone. Before this, four failures went
unnoticed until someone happened to look:

- the monthly refresh failing, or not running at all -- GitHub disables a
  scheduled workflow after 60 days without repository activity, silently,
  and November 2026's refresh failed with nobody hearing of it for a month;
- the site being down, or deployed from a partial export;
- the published data going stale, because refreshes are run by hand and a
  month can pass without one;
- the pilot endpoint answering 503, which readers see only as a footer
  button that does nothing.

Each check is independent and reports everything it finds, so one failure
cannot hide another. The workflow (.github/workflows/watchdog.yml) fails
when any check fails, and GitHub emails the failure of a scheduled run to
whoever last edited its cron line.

What this cannot catch: its own schedule being disabled by the same 60-day
rule. Only something outside GitHub survives that; see the runbook.

Standard library only, so the workflow needs no install step.

    python3 scripts/watchdog.py
"""

from __future__ import annotations

import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from collections.abc import Callable
from datetime import UTC, date, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = ROOT / "publish" / "dist" / "manifest.json"

SITE = "https://datanepal.org"
USER_AGENT = "datanepal-watchdog/0.1 (+https://github.com/RDhamala/datanepal)"

#: Externally known: every local government has a page. Checked exactly on
#: the deployed sitemap, as CI checks it on the build.
LOCAL_UNITS = 753

#: The refresh is scheduled for the 3rd of each month; a few days' slack
#: for GitHub's own scheduling delays, which have run to a day.
REFRESH_MAX_AGE_DAYS = 35

#: Monthly refreshes, run by hand: six weeks without a new retrieval means
#: one was missed, not that it is late.
RETRIEVAL_MAX_AGE_DAYS = 45

#: The step whose success means every source ingested, dbt's tests passed,
#: and the export was written. The pull-request step after it is blocked by
#: choice (refreshes are committed by hand), so it is not part of the verdict.
REFRESH_GATE_STEP = "Export published tables"


# ------------------------------------------------------------------ verdicts
# Pure functions over fetched data, so tests need no network.


def stale_sources(manifest: dict, today: date) -> list[str]:
    """Sources whose newest retrieval is older than RETRIEVAL_MAX_AGE_DAYS."""
    stale = []
    for s in manifest.get("sources", []):
        if not s.get("retrieved"):
            continue  # internal reference data is never retrieved
        age = (today - date.fromisoformat(s["retrieved"][:10])).days
        if age > RETRIEVAL_MAX_AGE_DAYS:
            stale.append(f"{s['dataset_id']} retrieved {s['retrieved'][:10]} ({age} days ago)")
    return stale


def refresh_problems(workflow: dict, runs: list[dict], steps: list[dict], today: date) -> list[str]:
    """What is wrong with the latest refresh, given its workflow, runs and steps."""
    if workflow.get("state") != "active":
        return [
            f"the Refresh data workflow is {workflow.get('state')!r}; "
            're-enable it with `gh workflow enable "Refresh data"`'
        ]
    if not runs:
        return ["the Refresh data workflow has never run"]
    latest = runs[0]
    started = datetime.fromisoformat(latest["created_at"].replace("Z", "+00:00")).date()
    problems = []
    if (today - started).days > REFRESH_MAX_AGE_DAYS:
        problems.append(f"no refresh has run since {started} ({(today - started).days} days)")
    if latest.get("status") != "completed":
        return problems  # still running; judge it tomorrow
    gate = next((s for s in steps if s.get("name") == REFRESH_GATE_STEP), None)
    if gate is None or gate.get("conclusion") != "success":
        failed = next((s["name"] for s in steps if s.get("conclusion") == "failure"), "unknown")
        problems.append(
            f"the refresh of {started} failed at {failed!r}, before the export: "
            f"{latest.get('html_url', '')}"
        )
    return problems


def sitemap_problems(xml: str) -> tuple[list[str], str | None]:
    """Check the deployed sitemap; return problems and one local-unit URL."""
    urls = re.findall(r"<loc>([^<]+)</loc>", xml)
    local = [u for u in urls if re.fullmatch(rf"{re.escape(SITE)}/np/[^/]+/[^/]+/[^/]+/", u)]
    problems = []
    if len(local) != LOCAL_UNITS:
        problems.append(
            f"the deployed sitemap lists {len(local)} local-government pages, "
            f"expected exactly {LOCAL_UNITS}"
        )
    return problems, (local[len(local) // 2] if local else None)


# ------------------------------------------------------------------- network


def _request(url: str, *, method: str = "GET", headers: dict | None = None):
    req = urllib.request.Request(
        url, method=method, headers={"User-Agent": USER_AGENT, **(headers or {})}
    )
    # Three attempts: one dropped connection from a runner is not an outage,
    # and a watchdog that cries wolf gets muted.
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=30) as response:
                return response.status, response.read().decode("utf-8", "replace")
        except urllib.error.HTTPError as exc:
            if exc.code < 500 or attempt == 2:
                return exc.code, ""
        except (urllib.error.URLError, TimeoutError):
            if attempt == 2:
                raise
        time.sleep(5 * (attempt + 1))
    raise AssertionError("unreachable")


def _github(path: str) -> dict:
    repo = os.environ.get("GITHUB_REPOSITORY", "RDhamala/datanepal")
    headers = {"Accept": "application/vnd.github+json"}
    token = os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN")
    if token:
        headers["Authorization"] = f"Bearer {token}"
    status, body = _request(f"https://api.github.com/repos/{repo}/{path}", headers=headers)
    if status != 200:
        raise RuntimeError(f"GitHub API {path}: HTTP {status}")
    return json.loads(body)


# -------------------------------------------------------------------- checks


def check_site() -> list[str]:
    problems = []
    status, body = _request(SITE + "/")
    if status != 200:
        problems.append(f"{SITE}/ answered HTTP {status}")
    elif "DataNepal" not in body:
        problems.append(f"{SITE}/ answered without the site name")
    status, xml = _request(SITE + "/sitemap.xml")
    if status != 200:
        return problems + [f"{SITE}/sitemap.xml answered HTTP {status}"]
    found, deep = sitemap_problems(xml)
    problems += found
    if deep:
        status, _ = _request(deep)
        if status != 200:
            problems.append(f"{deep} answered HTTP {status}")
    return problems


def check_freshness() -> list[str]:
    manifest = json.loads(MANIFEST.read_text())
    return [f"stale: {s}" for s in stale_sources(manifest, datetime.now(UTC).date())]


def check_refresh() -> list[str]:
    workflow = _github("actions/workflows/refresh-data.yml")
    runs = _github("actions/workflows/refresh-data.yml/runs?per_page=1")["workflow_runs"]
    steps = []
    if runs:
        jobs = _github(f"actions/runs/{runs[0]['id']}/jobs")["jobs"]
        steps = [s for j in jobs for s in j.get("steps", [])]
    return refresh_problems(workflow, runs, steps, datetime.now(UTC).date())


def check_pilot() -> list[str]:
    status, _ = _request(SITE + "/api/pilot")
    if status == 204:
        return []
    # The binding is meant to be absent before and after the pilot (PILOT.md),
    # so a 503 is only a fault while the repository says it should be live.
    message = f"{SITE}/api/pilot health probe answered HTTP {status}"
    if os.environ.get("PILOT_EXPECTED", "").lower() == "true":
        return [message]
    print(f"  note: {message}; not an error while PILOT_EXPECTED is unset")
    return []


CHECKS: dict[str, Callable[[], list[str]]] = {
    "site": check_site,
    "freshness": check_freshness,
    "refresh": check_refresh,
    "pilot": check_pilot,
}


def main() -> int:
    failures: list[str] = []
    for name, check in CHECKS.items():
        try:
            problems = check()
        except Exception as exc:  # noqa: BLE001 - a check that cannot run is a finding
            problems = [f"could not run: {type(exc).__name__}: {exc}"]
        print(f"{name}: {'ok' if not problems else 'FAILED'}")
        for p in problems:
            print(f"  {p}")
            failures.append(f"{name}: {p}")
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a") as f:
            f.write("## Watchdog\n\n")
            f.write("\n".join(f"- {x}" for x in failures) if failures else "All checks passed.")
            f.write("\n")
    for x in failures:
        print(f"::error::{x}")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())

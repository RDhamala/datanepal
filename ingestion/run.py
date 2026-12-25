"""Pipeline entrypoint. Run one source, or all of them.

    python -m ingestion.run --source election_commission
    python -m ingestion.run --all
    python -m ingestion.run --all --from-snapshots    # CI: no slow crawls
    python -m ingestion.run --all --write-snapshots   # live, then copy

`--fallback`, which CI and the refresh add, loads a source's committed copy
when the source is down. See ingestion/fallback.py.

Each source loads into its own `raw_<name>` schema in the DuckDB warehouse.
dbt reads those as sources; nothing downstream touches the loaders directly.
"""

from __future__ import annotations

import argparse
import importlib
import logging
import os
import pkgutil
import sys
from collections.abc import Callable
from pathlib import Path
from typing import Any

import dlt

from ingestion import fallback, http, snapshot
from ingestion import sources as connectors

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
logger = logging.getLogger(__name__)

WAREHOUSE = Path(__file__).resolve().parent.parent / "warehouse" / "datanepal.duckdb"

# Who a source sees asking, and where it can reach us: the site, which carries
# the contact address. Set here because every snapshot's fingerprint covers
# http.py, so changing the default there means downloading every source again.
# Move it there the next time that file changes anyway.
http.USER_AGENT = "datanepal-bot/0.1 (+https://datanepal.org)"


def discover() -> dict[str, Callable[..., Any]]:
    """Every connector: sources/<name>.py, which defines <name>_source.

    Adding a source means adding a module there and editing nothing here. A
    module without its function is an error, so one cannot be left out quietly.
    """
    found = {}
    for module in pkgutil.iter_modules(connectors.__path__):
        loaded = importlib.import_module(f"{connectors.__name__}.{module.name}")
        source = getattr(loaded, f"{module.name}_source", None)
        if source is None:
            raise RuntimeError(f"sources/{module.name}.py defines no {module.name}_source")
        found[module.name] = source
    return found


SOURCES = discover()

# The sources CI replays rather than fetches. Every source is snapshotted, as
# the copy to fall back to; only these are read from it when nothing is wrong.
# Keep source selection here so the existing snapshot fingerprints (which
# include the replay implementation) stay valid.
REPLAY_SOURCES = (
    *snapshot.SNAPSHOT_SOURCES,
    "wikidata_names",
    "nso_wards",
    "bipad_incidents",
    "nso_local_projections",
)

# A source that needs longer than fallback.DEADLINE_SECONDS on a good day. The
# 70 ward workbooks, ten seconds apart as NSO's site asks, take 13 to 14
# minutes; at the usual 15 a slightly slow server would read as a dead one.
DEADLINES = {"nso_wards": 40 * 60}

# Sources whose files cannot be fetched by a machine: the land-cover rasters
# need an ICIMOD sign-in (ADR-0024). They are read from a local folder, named
# by the variable here, only when a person sets it to record a new copy;
# every other run, the refresh's included, replays the committed one.
MANUAL_SOURCES = {"frtc_landcover": "DATANEPAL_LANDCOVER_DIR"}


def run_source(
    name: str,
    *,
    from_snapshot: bool = False,
    write_snapshot: bool = False,
    allow_fallback: bool = False,
    replay_only: bool = False,
) -> str | None:
    """Load one source. Returns a line about it if its copy stood in for it."""
    if name not in SOURCES:
        raise SystemExit(f"Unknown source '{name}'. Available: {', '.join(sorted(SOURCES))}")

    WAREHOUSE.parent.mkdir(parents=True, exist_ok=True)

    pipeline = dlt.pipeline(
        pipeline_name=f"datanepal_{name}",
        destination=dlt.destinations.duckdb(str(WAREHOUSE)),
        dataset_name=f"raw_{name}",
        progress="log",
    )

    # See ingestion/snapshot.py: the slow sources replay a committed copy in
    # CI, unless the connector has changed since it was recorded.
    manual = name in MANUAL_SOURCES and not os.environ.get(MANUAL_SOURCES[name])
    replay = (
        snapshot.replay_source(name)
        if replay_only or manual or (from_snapshot and name in REPLAY_SOURCES)
        else None
    )
    if (replay_only or manual) and replay is None:
        raise RuntimeError(
            f"{name} has no copy made by its present code. Run "
            f"`python -m ingestion.run --source {name} --write-snapshots` and commit it."
        )
    logger.info(
        "Loading source '%s' into %s%s", name, WAREHOUSE, " from its snapshot" if replay else ""
    )
    if replay is not None:
        info = pipeline.run(replay)
        logger.info("%s", info)
        snapshot.stamp_retrieved(name, WAREHOUSE, list(info.loads_ids))
        return None

    if allow_fallback:
        kept = fallback.load(
            name,
            SOURCES[name],
            pipeline,
            WAREHOUSE,
            DEADLINES.get(name, fallback.DEADLINE_SECONDS),
        )
        if kept:
            # Not re-recorded: the copy on disk is already what was loaded.
            return kept
    else:
        logger.info("%s", pipeline.run(SOURCES[name]()))
    if write_snapshot:
        snapshot.record(name, WAREHOUSE)
    return None


def run_sources(targets: list[str], **options: bool) -> int:
    """Load every target, then report. One broken source does not hide another."""
    kept: list[str] = []
    failed: list[str] = []
    for name in targets:
        try:
            line = run_source(name, **options)
        except Exception as exc:  # noqa: BLE001 - reported below, and the run fails
            logger.exception("Source '%s' failed", name)
            failed.append(f"{name}: {' '.join(str(exc).split())[:300]}")
        else:
            if line:
                kept.append(line)
    report(kept, failed)
    return 1 if failed else 0


def report(kept: list[str], failed: list[str]) -> None:
    """Say what went wrong where a person will meet it, not only in the log."""
    for line in kept:
        logger.warning("Last good copy used: %s", line)
    for line in failed:
        logger.error("%s", line)
    if os.environ.get("GITHUB_ACTIONS") != "true":
        return
    for line in kept:
        print(f"::warning title=Source unavailable, last good copy used::{line}")
    for line in failed:
        print(f"::error title=Source failed::{line}")
    if path := os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(path, "a", encoding="utf-8") as f:
            for heading, lines in (
                ("Failed, so nothing is published", failed),
                ("Unavailable, last good copy used", kept),
            ):
                if lines:
                    f.write(f"## {heading}\n\n" + "".join(f"- {x}\n" for x in lines) + "\n")
    # Read by the refresh's pull request and its last job. One line, because
    # an output is one line; every entry already is.
    if path := os.environ.get("GITHUB_OUTPUT"):
        with open(path, "a", encoding="utf-8") as f:
            f.write(f"kept={'; '.join(kept)}\n")


def main() -> int:
    parser = argparse.ArgumentParser(description="Run datanepal ingestion")
    # Not `required=True`: --list is a valid invocation on its own, and gating it
    # behind a required group makes `--list` fail with a confusing error.
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--source", help="Name of a single source to run")
    group.add_argument("--all", action="store_true", help="Run every registered source")
    parser.add_argument(
        "--list", action="store_true", help="List registered sources and exit"
    )
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument(
        "--from-snapshots",
        action="store_true",
        help="load the slow sources from ingestion/snapshots/raw instead of the network",
    )
    mode.add_argument(
        "--replay",
        action="store_true",
        help="load every source from ingestion/snapshots/raw, never the network",
    )
    mode.add_argument(
        "--write-snapshots",
        action="store_true",
        help="after a live load, rewrite the source's snapshot",
    )
    parser.add_argument(
        "--fallback",
        action="store_true",
        help="load a source's snapshot if it is down or too slow, and say so",
    )
    args = parser.parse_args()

    if args.list:
        for name in sorted(SOURCES):
            print(name)
        return 0

    if not args.all and not args.source:
        parser.error("one of --source, --all, or --list is required")

    targets = sorted(SOURCES) if args.all else [args.source]
    return run_sources(
        targets,
        from_snapshot=args.from_snapshots,
        write_snapshot=args.write_snapshots,
        allow_fallback=args.fallback,
        replay_only=args.replay,
    )


if __name__ == "__main__":
    sys.exit(main())

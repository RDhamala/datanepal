"""Pipeline entrypoint. Run one source, or all of them.

    python -m ingestion.run --source election_commission
    python -m ingestion.run --all
    python -m ingestion.run --all --from-snapshots    # CI: no slow crawls
    python -m ingestion.run --all --write-snapshots   # refresh: live, then copy

Each source loads into its own `raw_<name>` schema in the DuckDB warehouse.
dbt reads those as sources; nothing downstream touches the loaders directly.
"""

from __future__ import annotations

import argparse
import logging
import sys
from pathlib import Path

import dlt

from ingestion import snapshot
from ingestion.sources.adb_kidb import adb_kidb_source
from ingestion.sources.ecn_hor import ecn_hor_source
from ingestion.sources.fcgo_statements import fcgo_statements_source
from ingestion.sources.hdx_admin import hdx_admin_source
from ingestion.sources.hdx_boundaries import hdx_boundaries_source
from ingestion.sources.hdx_population import hdx_population_source
from ingestion.sources.mof_transfers import mof_transfers_source
from ingestion.sources.nrb_cpi import nrb_cpi_source
from ingestion.sources.nrb_provincial_gdp import nrb_provincial_gdp_source
from ingestion.sources.nso_census import nso_census_source
from ingestion.sources.nso_estimates import nso_estimates_source
from ingestion.sources.nso_population_groups import nso_population_groups_source
from ingestion.sources.wikidata_names import wikidata_names_source
from ingestion.sources.worldbank import worldbank_source

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
logger = logging.getLogger(__name__)

WAREHOUSE = Path(__file__).resolve().parent.parent / "warehouse" / "datanepal.duckdb"

# Adding a source means adding one entry here and one module in sources/.
SOURCES = {
    "adb_kidb": adb_kidb_source,
    "ecn_hor": ecn_hor_source,
    "hdx_admin": hdx_admin_source,
    "hdx_boundaries": hdx_boundaries_source,
    "hdx_population": hdx_population_source,
    "mof_transfers": mof_transfers_source,
    "fcgo_statements": fcgo_statements_source,
    "nrb_cpi": nrb_cpi_source,
    "nrb_provincial_gdp": nrb_provincial_gdp_source,
    "nso_census": nso_census_source,
    "nso_estimates": nso_estimates_source,
    "nso_population_groups": nso_population_groups_source,
    "wikidata_names": wikidata_names_source,
    "worldbank": worldbank_source,
}


# Also snapshot the two Wikidata name tables on the monthly live refresh.
# Keep source selection here so the three existing snapshot fingerprints
# (which include the replay implementation) stay valid.
REPLAY_SOURCES = (*snapshot.SNAPSHOT_SOURCES, "wikidata_names")


def run_source(name: str, *, from_snapshot: bool = False, write_snapshot: bool = False) -> None:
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
    replay = (
        snapshot.replay_source(name)
        if from_snapshot and name in REPLAY_SOURCES
        else None
    )
    logger.info(
        "Loading source '%s' into %s%s", name, WAREHOUSE, " from its snapshot" if replay else ""
    )
    info = pipeline.run(replay if replay is not None else SOURCES[name]())
    logger.info("%s", info)
    if replay is not None:
        snapshot.stamp_retrieved(name, WAREHOUSE, list(info.loads_ids))
    elif write_snapshot and name in REPLAY_SOURCES:
        snapshot.record(name, WAREHOUSE)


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
        "--write-snapshots",
        action="store_true",
        help="after a live load, rewrite the slow sources' snapshots",
    )
    args = parser.parse_args()

    if args.list:
        for name in sorted(SOURCES):
            print(name)
        return 0

    if not args.all and not args.source:
        parser.error("one of --source, --all, or --list is required")

    targets = sorted(SOURCES) if args.all else [args.source]
    for name in targets:
        run_source(
            name, from_snapshot=args.from_snapshots, write_snapshot=args.write_snapshots
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())

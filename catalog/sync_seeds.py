"""Generate the shared dbt files from the catalog's per-dataset ones.

The catalog is the human-authored source of truth: provenance in YAML, and
each dataset's indicators, dimensions and units in CSV files of its own
(catalog/load.py describes the layout). dbt reads neither, so this writes:

    transform/seeds/seed_*.csv, expected_withdrawals.csv
        one table per kind, gathered from every dataset
    transform/models/generated/gen_observation_parts.sql
        the union of every models/intermediate/observations/obs_*.sql
    transform/models/generated/gen_dataset_loads.sql
        when each dataset's raw schemas were last loaded

None of these are committed. While they were, every dataset branch edited the
same lines at the end of the same files and conflicted with every other one.
Running this is part of the build, not something to remember.

    python -m catalog.sync_seeds
"""

from __future__ import annotations

import csv
import sys
from pathlib import Path

from catalog.load import (
    ROOT,
    CatalogError,
    load_sources,
    load_tables,
    registry,
    unknown_registry_files,
)

SEEDS_DIR = ROOT / "transform" / "seeds"
MODELS_DIR = ROOT / "transform" / "models"
PARTS_DIR = MODELS_DIR / "intermediate" / "observations"
GENERATED_DIR = MODELS_DIR / "generated"

# Registry file -> the seed dbt reads it as.
REGISTRY_SEEDS = {
    "dimension_members": "seed_dimension_members",
    "dimensions": "seed_dimensions",
    "expected_withdrawals": "expected_withdrawals",
    "indicators": "seed_indicators",
    "organisations": "seed_organisations",
    "units": "seed_units",
}

DATASET_COLUMNS = [
    "dataset_id",
    "title",
    # Publisher and acquisition source are separate questions: who produced the
    # data, and where this copy came from. A single "source" field cannot answer
    # either properly -- attribution belongs to the publisher, while ingestion
    # fragility and freshness belong to the acquisition path.
    "publisher_org_id",
    "acquired_from_org_id",
    "acquisition_method",
    "source_tier",
    "url",
    "acquisition_url",
    "licence_id",
    "licence_statement_url",
    "commercial_reuse",
    "rights_review_status",
    # `retrieved` and `time_coverage` are not here: both are read from the
    # warehouse at build time (int_dataset_provenance), because a hand-typed
    # date is never updated. They had drifted four months by 2026-12-15.
    "vintage",
    "geographic_granularity",
    "methodology_url",
    "update_frequency",
    "revises_published_values",
    "ingestion_difficulty",
]

TABLE_SOURCE_COLUMNS = ["table_name", "dataset_id"]

# Reference tables carry no upstream data. They still need a dataset row so
# every observation and place can point at one, and so licence computation has
# something to resolve.
INTERNAL_DATASET = {
    "dataset_id": "datanepal-internal",
    "title": "DataNepal internal reference data",
    "publisher_org_id": "datanepal",
    "acquired_from_org_id": "datanepal",
    "acquisition_method": "manual_entry",
    "source_tier": "A",
    "url": "https://github.com/RDhamala/datanepal",
    "acquisition_url": "",
    "licence_id": "cc0-1.0",
    "licence_statement_url": "",
    "commercial_reuse": "permitted",
    "rights_review_status": "reviewed_ok",
    "vintage": "",
    "geographic_granularity": "none",
    "methodology_url": "",
    "update_frequency": "irregular",
    "revises_published_values": "false",
    "ingestion_difficulty": "trivial",
}


def write_csv(path: Path, columns: list[str], rows: list[dict]) -> None:
    with path.open("w", newline="") as handle:
        writer = csv.DictWriter(
            handle, fieldnames=columns, extrasaction="ignore", lineterminator="\n"
        )
        writer.writeheader()
        for row in rows:
            writer.writerow({c: row.get(c, "") for c in columns})


def observation_parts(parts_dir: Path = PARTS_DIR) -> str:
    """The union of every dataset's observations, one model file each."""
    parts = sorted(path.stem for path in parts_dir.glob("*.sql"))
    if not parts:
        raise CatalogError(f"no models in {parts_dir}")
    if odd := [p for p in parts if not p.startswith("obs_")]:
        raise CatalogError(f"{', '.join(odd)}: a model in observations/ is named obs_<dataset>")
    return (
        "-- Written by catalog/sync_seeds.py from models/intermediate/observations/.\n\n"
        + "\nunion all by name\n".join(f"select * from {{{{ ref('{p}') }}}}" for p in parts)
        + "\n"
    )


def dataset_loads(sources: dict[str, dict]) -> str:
    """The last successful load of each raw schema a dataset comes from."""
    selects = [
        f"select '{dataset_id}' as dataset_id, max(inserted_at) as last_load\n"
        f"from {{{{ source('{schema}', '_dlt_loads') }}}} where status = 0"
        for dataset_id, source in sorted(sources.items())
        for schema in source["raw_schemas"]
    ]
    return (
        "-- Written by catalog/sync_seeds.py from each source's raw_schemas.\n\n"
        + "\nunion all\n".join(selects)
        + "\n"
    )


def sync() -> str:
    if strays := unknown_registry_files():
        raise CatalogError(f"catalog/registry/: nothing reads {', '.join(strays)}")
    sources = load_sources()
    tables = load_tables(sources)
    seeds = {name: registry(name) for name in REGISTRY_SEEDS}

    dataset_rows = [INTERNAL_DATASET]
    for s in sources.values():
        row = {c: s.get(c, "") for c in DATASET_COLUMNS}
        # CSV has no booleans; normalise so DuckDB reads them consistently.
        row["revises_published_values"] = str(
            bool(s.get("revises_published_values", False))
        ).lower()
        dataset_rows.append(row)

    # Organisations referenced by datasets must exist in the registry, or
    # provenance points at nothing.
    orgs = {row["org_id"] for row in seeds["organisations"][1]}
    known = {row["dataset_id"] for row in dataset_rows}
    problems = [
        f"{row['dataset_id']}: {field} '{row[field]}' is not in any registry organisations.csv"
        for row in dataset_rows
        for field in ("publisher_org_id", "acquired_from_org_id")
        if row.get(field) and row[field] not in orgs
    ]
    link_rows = []
    for name, table in sorted(tables.items()):
        for dataset_id in table["sources"]:
            if dataset_id not in known:
                problems.append(
                    f"{table['_file']}: source '{dataset_id}' has no entry in catalog/sources/"
                )
            link_rows.append({"table_name": name, "dataset_id": dataset_id})
    if problems:
        raise CatalogError("\n  ".join(["the catalog names things it does not define:", *problems]))

    models = {
        "gen_observation_parts": observation_parts(),
        "gen_dataset_loads": dataset_loads(sources),
    }

    # Nothing is written until everything has been checked.
    write_csv(SEEDS_DIR / "seed_datasets.csv", DATASET_COLUMNS, dataset_rows)
    write_csv(SEEDS_DIR / "seed_table_sources.csv", TABLE_SOURCE_COLUMNS, link_rows)
    for name, (columns, rows) in seeds.items():
        write_csv(SEEDS_DIR / f"{REGISTRY_SEEDS[name]}.csv", columns, rows)
    GENERATED_DIR.mkdir(exist_ok=True)
    for name, sql in models.items():
        (GENERATED_DIR / f"{name}.sql").write_text(sql)

    return (
        f"Wrote {len(dataset_rows)} datasets, {len(link_rows)} table-source links "
        f"and {len(seeds['indicators'][1])} indicators."
    )


def main() -> int:
    try:
        print(sync())
    except CatalogError as error:
        print(f"Catalog refused: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())

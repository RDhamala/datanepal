"""Generate dbt seeds from the catalog.

The catalog YAML is the human-authored source of truth for provenance. dbt
cannot read YAML at run time, so this projects it into CSV seeds that models
can join against. Running it is part of the build, not something to remember.

Keeping one source of truth matters here: a `datasets` seed maintained by hand
alongside catalog YAML would drift, and provenance that drifts is worse than
provenance that is absent, because it looks authoritative.

    python -m catalog.sync_seeds
"""

from __future__ import annotations

import csv
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
SOURCES_DIR = ROOT / "catalog" / "sources"
TABLES_DIR = ROOT / "catalog" / "tables"
SEEDS_DIR = ROOT / "transform" / "seeds"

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


def load_yaml_dir(directory: Path) -> list[dict]:
    out = []
    for path in sorted(directory.glob("*.yml")):
        entry = yaml.safe_load(path.read_text())
        if not isinstance(entry, dict):
            raise SystemExit(f"{path.name}: expected a mapping")
        entry["_file"] = path.name
        out.append(entry)
    return out


def write_csv(path: Path, columns: list[str], rows: list[dict]) -> None:
    with path.open("w", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=columns, extrasaction="ignore")
        writer.writeheader()
        for row in rows:
            writer.writerow({c: row.get(c, "") for c in columns})


def main() -> int:
    sources = load_yaml_dir(SOURCES_DIR)
    tables = load_yaml_dir(TABLES_DIR)

    problems: list[str] = []
    dataset_rows = [INTERNAL_DATASET]
    for s in sources:
        row = {c: s.get(c, "") for c in DATASET_COLUMNS}
        # CSV has no booleans; normalise so DuckDB reads them consistently.
        row["revises_published_values"] = str(
            bool(s.get("revises_published_values", False))
        ).lower()
        dataset_rows.append(row)

    # Organisations referenced by datasets must exist in the registry, or
    # provenance points at nothing.
    orgs = set()
    org_csv = SEEDS_DIR / "seed_organisations.csv"
    if org_csv.exists():
        with org_csv.open() as handle:
            orgs = {row["org_id"] for row in csv.DictReader(handle)}
    for row in dataset_rows:
        for field in ("publisher_org_id", "acquired_from_org_id"):
            org = row.get(field)
            if org and orgs and org not in orgs:
                problems.append(
                    f"{row['dataset_id']}: {field} '{org}' is not in seed_organisations.csv"
                )

    known = {r["dataset_id"] for r in dataset_rows}
    link_rows = []
    for t in tables:
        for dataset_id in t.get("sources", []):
            if dataset_id not in known:
                problems.append(
                    f"{t['_file']}: source '{dataset_id}' has no entry in catalog/sources/"
                )
            link_rows.append({"table_name": t["table"], "dataset_id": dataset_id})

    if problems:
        for p in problems:
            print(f"  - {p}", file=sys.stderr)
        raise SystemExit("Catalog references unknown sources.")

    SEEDS_DIR.mkdir(parents=True, exist_ok=True)
    write_csv(SEEDS_DIR / "seed_datasets.csv", DATASET_COLUMNS, dataset_rows)
    write_csv(SEEDS_DIR / "seed_table_sources.csv", TABLE_SOURCE_COLUMNS, link_rows)

    print(
        f"Wrote {len(dataset_rows)} datasets and {len(link_rows)} table-source links."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())

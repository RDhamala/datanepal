"""Validate a completed export and atomically build its local DuckDB index."""

import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory

import duckdb

from catalog.load import REGISTRY_DIR, registry
from census_history import add_history
from census_social import add_social_history

ROOT = Path(__file__).resolve().parent
SQL = ROOT / "quality"
DIST = ROOT / "publish" / "dist"
INDEX = ROOT / "warehouse" / "release.duckdb"


def load_rules(db: duckdb.DuckDBPyConnection) -> None:
    """The series rules and breakdowns every dataset registers, as two tables."""
    for name, table in (("series", "rule_file"), ("breakdowns", "breakdown_file")):
        columns, rows = registry(name)
        db.execute(f"create table {table} ({', '.join(f'{c} varchar' for c in columns)})")
        db.executemany(
            f"insert into {table} values ({', '.join('?' for _ in columns)})",
            [[row[c] or None for c in columns] for row in rows],
        )


def build(dist: Path = DIST, target: Path = INDEX, registry_dir: Path = REGISTRY_DIR) -> str:
    """Leave any prior index intact on validation or database failure."""
    manifest = (dist / "manifest.json").read_bytes()
    meta = json.loads(manifest)
    digest = hashlib.sha256(manifest)
    target.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=target.parent) as work:
        candidate = Path(work) / "release.duckdb"
        with duckdb.connect(str(candidate)) as db:
            entries = {t["table"]: t for t in meta["tables"]}
            entries["observation_history"] = meta["history"]
            for name in ("datasets", "places", "observations", "observation_history"):
                entry = entries[name]
                path = dist / f"{name}.parquet"
                if entry["parquet"] != path.name or entry["bytes"] != path.stat().st_size:
                    raise ValueError(f"{name} file differs from manifest")
                with path.open("rb") as stream:
                    digest.update(hashlib.file_digest(stream, "sha256").digest())
                view = "ledger" if name == "observation_history" else name
                db.read_parquet(str(path)).create_view(view)
                count = db.execute(f"select count(*) from {view}").fetchone()[0]
                if not count or count != entry["row_count"]:
                    raise ValueError(f"{name} rows differ from manifest or table is empty")

            db.execute(
                "create temp table withdrawals "
                "(dataset_id varchar, indicator_id varchar, period_start date)"
            )
            for row in registry("expected_withdrawals", registry_dir)[1]:
                if not row["reason"].strip():
                    raise ValueError("Withdrawal requires a reason")
                db.execute(
                    "insert into withdrawals values (?, ?, ?)",
                    [row["dataset_id"], row["indicator_id"], row["period_start"] or None],
                )

            errors = db.execute((SQL / "exceptions.sql").read_text()).fetchmany(5)
            if errors:
                raise ValueError(f"Release rejected (up to five exceptions) {errors}")

            release_id = digest.hexdigest()
            db.execute((SQL / "release.sql").read_text())
            db.execute(
                "insert into data_release values (?, ?, ?)",
                [release_id, meta["generated_at"], meta["code_fingerprint"]],
            )
            db.execute((SQL / "populate.sql").read_text())
            load_rules(db)
            fiscal = ROOT / "transform" / "seeds" / "np_fiscal_years.csv"
            db.read_csv(str(fiscal), header=True).create_view("fiscal_file")
            # Nepali months, for NRB's monthly series (ADR-0023).
            months = ROOT / "transform" / "seeds" / "np_fiscal_months.csv"
            db.read_csv(str(months), header=True).create_view("fiscal_month_file")
            db.execute((SQL / "series.sql").read_text())
            if any(s["dataset_id"] == "nso-nphc-2021" for s in meta.get("sources", [])):
                add_history(db)
                add_social_history(db)
            db.execute("drop table rule_file")
            db.execute("drop table breakdown_file")
            db.execute("drop view fiscal_file")
            db.execute("drop view fiscal_month_file")
            # Relation.create_view can persist a file-backed view. Keep only
            # the materialized index so the database is portable.
            for view in ("datasets", "places", "observations", "ledger"):
                db.execute(f"drop view {view}")
        candidate.replace(target)
    return release_id


if __name__ == "__main__":
    print(f"Validated release {build()} at {INDEX}")

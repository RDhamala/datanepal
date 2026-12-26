"""Add the 2011 aggregate tables to the local release index."""

import hashlib
import json
from pathlib import Path

import duckdb

ROOT = Path(__file__).resolve().parent / "quality"
COUNTS = ROOT / "census_social.csv"
SOURCE = ROOT / "census_social.json"


def add_social_history(db: duckdb.DuckDBPyConnection, path: Path = COUNTS) -> None:
    meta = json.loads(SOURCE.read_text())
    if meta["contains_personal_data"] is not False:
        raise ValueError("Only public census aggregates can be compared")
    digest = hashlib.sha256(SOURCE.read_bytes() + b"\0" + path.read_bytes()).hexdigest()
    db.execute("""
        create table social_source as
        select ? as dataset_id, ? as publisher, ? as vintage, ? as source_url,
               ? as licence_id, ? as geography, ? as source_digest,
               ? as individual_url, ? as household_url
    """, [meta["dataset_id"], meta["publisher"], meta["vintage"], meta["url"],
          meta["licence_id"], meta["geography"], digest,
          meta["individual"]["url"], meta["household"]["url"]])
    db.read_csv(str(path), header=True, sample_size=-1).create_view("social_file")
    db.execute((ROOT / "census_social.sql").read_text())
    db.execute("drop view social_file")
    db.execute((ROOT / "census_social_checks.sql").read_text())
    errors = db.execute("""
        select * from social_errors limit 8
    """).fetchall()
    if errors:
        raise ValueError(f"Historical census reconciliation failed {errors}")
    db.execute("drop view social_errors")

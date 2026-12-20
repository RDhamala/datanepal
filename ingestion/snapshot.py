"""Committed copies of the slow sources' raw tables, so CI does not re-crawl them.

Three connectors took about 9 of CI's 11 minutes: NSO's census (one request
per census table to censusresults.nsonepal.gov.np), and the FCGO and MoF
PDFs (three to four documents of a minute or more each from
giwmscdnone.gov.np). Every pull request fetched all of it again, though
nothing in it can change between two pull requests: the census is the
final 2021 release, and the PDFs are published documents at URLs fixed in
the connectors. Re-fetching tested the government's servers, not the change.

So the monthly refresh, which ingests everything live, also writes each of
these sources' raw tables to ingestion/snapshots/raw/<source>/ as Parquet,
and CI loads those instead of the network. The refresh's CI run replays the
copy it has just written, so the published data and the snapshot it was
checked against are the same commit.

A snapshot is only valid for the code that produced it. `_meta.json` holds a
fingerprint of the connector and every ingestion module it imports; if a
pull request edits any of them, replay refuses and that source is ingested
live, which is the run that actually tests the edit. Run
`make snapshots` (or wait for the next refresh) to bring the copy back in
line, and CI is fast again.

What replay does not test: an upstream that changed shape or went offline,
and a dependency (pdfplumber, openpyxl) whose new release parses
differently. The refresh still meets both, live, every month.

Retrieval dates are carried, not invented. int_dataset_provenance reads
"retrieved" from `_dlt_loads.inserted_at`; a replayed load would otherwise
claim it was retrieved on the day CI ran. Replay stamps the recorded
retrieval time back onto its load.
"""

from __future__ import annotations

import ast
import hashlib
import json
import logging
import os
from pathlib import Path
from typing import Any

import dlt
import duckdb
import pyarrow.parquet as pq

logger = logging.getLogger(__name__)

PACKAGE = Path(__file__).resolve().parent
ROOT = PACKAGE / "snapshots" / "raw"

# The slow ones. A source that loads in seconds gains nothing from a copy and
# loses the live check, so it stays off this list.
SNAPSHOT_SOURCES = ("fcgo_statements", "mof_transfers", "nso_census")

_DLT_COLUMNS = ("_dlt_load_id", "_dlt_id")


# ------------------------------------------------------------- fingerprint


def _module_path(module: str) -> Path | None:
    """The file for an `ingestion.*` module, or None for anything else."""
    if not module.startswith("ingestion"):
        return None
    rel = Path(*module.split("."))
    base = PACKAGE.parent / rel
    for candidate in (base.with_suffix(".py"), base / "__init__.py"):
        if candidate.exists():
            return candidate
    return None


def _ingestion_imports(path: Path) -> set[Path]:
    found: set[Path] = set()
    for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
        names: list[str] = []
        if isinstance(node, ast.Import):
            names = [a.name for a in node.names]
        elif isinstance(node, ast.ImportFrom) and node.module and node.level == 0:
            # `from ingestion import http` names a module, not an attribute.
            names = [node.module] + [f"{node.module}.{a.name}" for a in node.names]
        for name in names:
            p = _module_path(name)
            if p is not None:
                found.add(p)
    return found


def fingerprint(name: str) -> str:
    """SHA-256 over the connector, every ingestion module it reaches, and
    this file. Anything that could change what the source loads is in it."""
    todo = [PACKAGE / "sources" / f"{name}.py", Path(__file__).resolve()]
    seen: set[Path] = set()
    while todo:
        path = todo.pop()
        if path in seen:
            continue
        seen.add(path)
        todo.extend(_ingestion_imports(path) - seen)
    digest = hashlib.sha256()
    for path in sorted(seen):
        digest.update(path.relative_to(PACKAGE.parent).as_posix().encode())
        digest.update(b"\0")
        digest.update(path.read_bytes())
    return digest.hexdigest()


# ------------------------------------------------------------------ record


def record(name: str, warehouse: Path) -> None:
    """Write raw_<name>'s data tables, as the live load left them, to
    snapshots/raw/<name>/. Rows are sorted and dlt's per-row ids dropped, so
    an unchanged source writes byte-identical files."""
    schema = f"raw_{name}"
    out = ROOT / name
    out.mkdir(parents=True, exist_ok=True)
    con = duckdb.connect(str(warehouse), read_only=True)
    try:
        tables = [
            t
            for (t,) in con.execute(
                "select table_name from information_schema.tables "
                "where table_schema = ? and not starts_with(table_name, '_dlt') order by 1",
                [schema],
            ).fetchall()
        ]
        if not tables:
            raise RuntimeError(f"{schema} has no tables to snapshot")
        nested = [t for t in tables if "__" in t]
        if nested:
            # dlt child tables join to their parent on _dlt_id, which a
            # snapshot drops. Nothing nests today; fail rather than lose rows.
            raise RuntimeError(f"{schema} has nested tables {nested}; snapshots do not carry them")

        counts: dict[str, int] = {}
        for table in tables:
            cols = [
                c
                for (c,) in con.execute(
                    "select column_name from information_schema.columns "
                    "where table_schema = ? and table_name = ? order by ordinal_position",
                    [schema, table],
                ).fetchall()
                if c not in _DLT_COLUMNS
            ]
            select = ", ".join(f'"{c}"' for c in cols)
            target = out / f"{table}.parquet"
            con.execute(
                f'copy (select {select} from "{schema}"."{table}" order by all) '
                f"to '{target}' (format parquet, compression zstd)"
            )
            counts[table] = con.execute(f'select count(*) from "{schema}"."{table}"').fetchone()[0]

        (retrieved,) = con.execute(
            f'select max(inserted_at) from "{schema}"."_dlt_loads" where status = 0'
        ).fetchone()
    finally:
        con.close()

    for stale in out.glob("*.parquet"):
        if stale.stem not in counts:
            stale.unlink()
    meta = {
        "source": name,
        "retrieved_at": retrieved.isoformat(),
        "fingerprint": fingerprint(name),
        "tables": counts,
    }
    (out / "_meta.json").write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")
    logger.info("Snapshot %s: %s", name, ", ".join(f"{t} {n:,}" for t, n in counts.items()))


# ------------------------------------------------------------------ replay


def _meta(name: str) -> dict[str, Any] | None:
    path = ROOT / name / "_meta.json"
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else None


def replay_source(name: str):
    """A dlt source that loads the committed snapshot, or None when there is
    no usable one -- the caller then ingests live."""
    meta = _meta(name)
    if meta is None:
        logger.warning("No snapshot for %s; ingesting live", name)
        return None
    if meta["fingerprint"] != fingerprint(name):
        logger.warning(
            "Snapshot for %s was recorded by different connector code; ingesting live. "
            "Run `make snapshots` to refresh it.",
            name,
        )
        return None

    tables = {}
    for table, rows in meta["tables"].items():
        arrow = pq.read_table(ROOT / name / f"{table}.parquet")
        if arrow.num_rows != rows:
            raise RuntimeError(
                f"snapshot {name}/{table} has {arrow.num_rows} rows, _meta says {rows}"
            )
        tables[table] = arrow

    # The same columns a live load has, so a later live run can load over a
    # replayed table and the other way round.
    os.environ.setdefault("NORMALIZE__PARQUET_NORMALIZER__ADD_DLT_LOAD_ID", "true")
    os.environ.setdefault("NORMALIZE__PARQUET_NORMALIZER__ADD_DLT_ID", "true")

    @dlt.source(name=name)
    def snapshot():
        for table, arrow in tables.items():
            yield dlt.resource(arrow, name=table, write_disposition="replace")

    logger.info(
        "Replaying %s from its snapshot (retrieved %s): %s",
        name,
        meta["retrieved_at"],
        ", ".join(f"{t} {n:,}" for t, n in meta["tables"].items()),
    )
    return snapshot()


def stamp_retrieved(name: str, warehouse: Path, load_ids: list[str]) -> None:
    """Give a replayed load the retrieval time of the live load it copies."""
    meta = _meta(name)
    con = duckdb.connect(str(warehouse))
    try:
        con.execute(
            f'update "raw_{name}"."_dlt_loads" set inserted_at = ?::timestamptz '
            f"where load_id in (select unnest(?::varchar[]))",
            [meta["retrieved_at"], load_ids],
        )
    finally:
        con.close()

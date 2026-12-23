"""Export published tables to static files for CDN hosting.

Every mart becomes a Parquet file, plus JSON for tables small enough that a
client should not need a Parquet reader. A manifest describes the set.

The serving model is deliberately boring: static files on a CDN, queried by the
build or by the browser. No API server means nothing to operate, nothing to
OOM, no database exposed to the internet, and no per-request cost.

Two things are enforced here rather than documented:

  1. A table with no catalog entry is not published. Undocumented data that
     looks authoritative is worse than absent data.

  2. A table's **effective licence is computed** from the sources it draws on,
     never restated by hand. If a share-alike source ever feeds a table, the
     manifest says so, because the obligation travels with the data whether or
     not we mention it.

    python -m publish.export
"""

from __future__ import annotations

import argparse
import json
import logging
import shutil
from datetime import UTC, datetime
from pathlib import Path

import duckdb
import yaml

from publish.fingerprint import fingerprint
from publish.revisions import HISTORY, HISTORY_GLOB

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
logger = logging.getLogger(__name__)

ROOT = Path(__file__).resolve().parent.parent
ORGANISATIONS_CSV = ROOT / "transform" / "seeds" / "seed_organisations.csv"
WAREHOUSE = ROOT / "warehouse" / "datanepal.duckdb"
TABLES_DIR = ROOT / "catalog" / "tables"
SOURCES_DIR = ROOT / "catalog" / "sources"

# dbt-duckdb prefixes custom schemas with the profile's default schema.
MARTS_SCHEMA = "main_marts"

# JSON alongside Parquet for tables a client can reasonably fetch whole.
JSON_ROW_LIMIT = 20_000

# Licence precedence when a table draws on several sources. The most
# restrictive wins, because that is the obligation a reuser actually inherits.
LICENCE_RANK = {
    "cc0-1.0": 0,
    "cc-by-4.0": 1,
    "cc-by-igo-3.0": 2,
    # ADB's KIDB terms: attribution like CC BY, plus passing the attribution
    # requirement into any sub-licence -- one obligation more than CC BY, and
    # explicit where gov-open is not.
    "adb-kidb-terms": 3,
    "gov-open": 4,
    # NSO's census notice reserves all rights and grants no licence; publishing
    # its aggregates is a recorded project decision (seed_licences.csv), so it
    # ranks above gov-open, which at least asserts nothing.
    "nso-official-statistics": 5,
    "cc-by-sa-4.0": 6,
    "odbl-1.0": 7,
    "unknown": 8,
}

# Licences whose terms propagate to a derived database. Checked against every
# contributing licence, not only the most restrictive one: "unknown" outranks
# ODbL, and a table drawing on both still inherits ODbL's share-alike.
SHARE_ALIKE = frozenset({"cc-by-sa-4.0", "odbl-1.0"})


# Credits a licence itself requires, in the licensor's wording, beyond the
# publisher. https://kidb.adb.org/terms
LICENCE_REQUIRED_CREDIT = {
    "adb-kidb-terms": "Asian Development Bank: Key Indicators Database Online (https://kidb.adb.org)",
}


def load_organisations() -> dict[str, dict]:
    """The source registry, so provenance can resolve org ids to names."""
    import csv

    with ORGANISATIONS_CSV.open() as handle:
        return {row["org_id"]: row for row in csv.DictReader(handle)}


def load_yaml_dir(directory: Path) -> dict[str, dict]:
    out = {}
    for path in sorted(directory.glob("*.yml")):
        entry = yaml.safe_load(path.read_text())
        key = entry.get("table") or entry.get("dataset_id")
        if not key:
            raise SystemExit(f"{path.name}: needs a 'table' or 'dataset_id' key")
        entry["_file"] = path.name
        out[key] = entry
    return out


def effective_licence(
    source_ids: list[str], sources: dict[str, dict], orgs: dict[str, dict]
) -> dict:
    """Resolve the licence and attribution a consumer of this table inherits."""
    licences = []
    attribution = []
    for sid in source_ids:
        if sid == "datanepal-internal":
            licences.append("cc0-1.0")
            continue
        src = sources.get(sid)
        if src is None:
            raise SystemExit(f"Unknown source '{sid}' referenced by a published table.")
        licences.append(src["licence_id"])
        # Attribution follows the PUBLISHER, never the acquisition source.
        # Crediting HDX for data UNFPA produced would be wrong, however the copy
        # reached us.
        pub = orgs.get(src["publisher_org_id"], {})
        name = pub.get("name_en") or src["publisher_org_id"]
        if name not in attribution:
            attribution.append(name)
        # The one exception, and it comes from the licence, not from where the
        # copy came from: ADB's KIDB terms make crediting ADB a condition of
        # reuse, in this wording. HDX imposes nothing similar and stays uncredited.
        credit = LICENCE_REQUIRED_CREDIT.get(src["licence_id"])
        if credit and credit not in attribution:
            attribution.append(credit)

    unranked = sorted(set(licences) - LICENCE_RANK.keys())
    if unranked:
        # An unranked licence used to sort as rank 99, above "unknown" and
        # ODbL, so it became every table's effective licence and hid any
        # share-alike source behind it. Rank it deliberately instead.
        raise SystemExit(
            f"Licence {', '.join(unranked)} has no rank in publish/export.py "
            "LICENCE_RANK; add it before publishing."
        )
    worst = max(licences, key=LICENCE_RANK.__getitem__)
    return {
        "effective_licence": worst,
        "share_alike": bool(SHARE_ALIKE & set(licences)),
        "contributing_licences": sorted(set(licences)),
        "attribution": attribution,
    }


# Tables whose rows each come from one source dataset, and how to name it.
# A table's catalog `sources` decide its licence and attribution, so a dataset
# feeding it that the catalog does not list is published under the wrong terms
# and without credit to its publisher. observation_dimensions listed COD-PS and
# the World Bank while 89% of its rows were the census and the
# World Bank contributed none.
DATASET_LINEAGE = {
    "observations": f"select distinct dataset_id from {MARTS_SCHEMA}.observations",
    "ward_observations": f"select distinct dataset_id from {MARTS_SCHEMA}.ward_observations",
    "observation_dimensions": (
        f"select distinct o.dataset_id from {MARTS_SCHEMA}.observation_dimensions d "
        f"join {MARTS_SCHEMA}.observations o using (observation_id)"
    ),
    "observation_intervals": (
        f"select distinct o.dataset_id from {MARTS_SCHEMA}.observation_intervals i "
        f"join {MARTS_SCHEMA}.observations o using (observation_id)"
    ),
}


def undeclared_sources(
    con: duckdb.DuckDBPyConnection,
    tables: dict[str, dict],
    marts: list[str] | None = None,
) -> list[str]:
    """Datasets that feed a table without appearing in its catalog sources.

    Only tables the warehouse holds are checked; a mart that does not exist
    has no rows to misattribute, and the catalog check below speaks for it.
    """
    problems = []
    for table, query in DATASET_LINEAGE.items():
        if marts is not None and not {table, "observations"} <= set(marts):
            continue
        declared = set(tables.get(table, {}).get("sources", []))
        actual = {row[0] for row in con.execute(query).fetchall()}
        missing = sorted(actual - declared)
        if missing:
            problems.append(f"{table}: {', '.join(missing)}")
    return problems


def export(out_dir: Path, warehouse: Path = WAREHOUSE) -> dict:
    """Export into a staging directory and swap it in only when complete.

    Every refusal below -- a table with no catalog entry, an undocumented
    source, a source never loaded -- is raised after files have started to be
    written. The export used to delete out_dir first, so a refused publish
    left publish/dist emptied or half-written: the site build and vitest then
    read a partial export, and a careless `git add -A` would commit the
    deletion. Now a refusal leaves the previous export exactly as it was.
    """
    if not warehouse.exists():
        raise SystemExit(f"No warehouse at {warehouse}. Run `dbt build` first.")

    staging = out_dir.with_name(out_dir.name + ".partial")
    if staging.exists():
        shutil.rmtree(staging)
    staging.mkdir(parents=True)
    try:
        manifest = _export_into(staging, warehouse)
    except BaseException:
        shutil.rmtree(staging, ignore_errors=True)
        raise
    if out_dir.exists():
        shutil.rmtree(out_dir)
    staging.rename(out_dir)
    return manifest


def _export_into(out_dir: Path, warehouse: Path) -> dict:
    tables = load_yaml_dir(TABLES_DIR)
    sources = load_yaml_dir(SOURCES_DIR)
    orgs = load_organisations()

    con = duckdb.connect(str(warehouse), read_only=True)
    marts = [
        row[0]
        for row in con.execute(
            """
            select table_name from information_schema.tables
            where table_schema = ? order by table_name
            """,
            [MARTS_SCHEMA],
        ).fetchall()
    ]
    if not marts:
        # Exporting nothing is almost never intended and would write an empty
        # manifest that reads like a successful publish.
        raise SystemExit(f"No tables in schema '{MARTS_SCHEMA}'. Run `dbt build` first.")

    undeclared = undeclared_sources(con, tables, marts)
    if undeclared:
        raise SystemExit(
            "Published rows come from datasets the catalog does not list as "
            f"sources, so their licence and attribution would be wrong -- "
            f"{'; '.join(undeclared)}. Add them to catalog/tables/<table>.yml."
        )

    entries = []
    for table in marts:
        meta = tables.get(table)
        if meta is None:
            raise SystemExit(
                f"marts.{table} has no catalog entry. Add catalog/tables/{table}.yml "
                "declaring its title, description, and sources."
            )

        parquet_path = out_dir / f"{table}.parquet"
        con.execute(
            # Snappy, not zstd. Zstd compresses better, but several Parquet
            # readers -- including hyparquet, which this project's own build
            # uses -- need a plugin for it. For published data, being readable
            # everywhere beats being 20% smaller.
            f"copy (select * from {MARTS_SCHEMA}.{table}) "
            f"to '{parquet_path}' (format parquet, compression snappy)"
        )
        rows = con.execute(f"select count(*) from {MARTS_SCHEMA}.{table}").fetchone()[0]

        json_path = None
        if rows <= JSON_ROW_LIMIT:
            json_path = out_dir / f"{table}.json"
            con.execute(
                f"copy (select * from {MARTS_SCHEMA}.{table}) "
                f"to '{json_path}' (format json, array true)"
            )

        lic = effective_licence(meta.get("sources", []), sources, orgs)
        entries.append(
            {
                "table": table,
                "title": meta.get("title", table),
                "title_ne": meta.get("title_ne"),
                "description": (meta.get("description") or "").strip() or None,
                "grain": meta.get("grain"),
                "geography_level": meta.get("geography_level"),
                "sources": meta.get("sources", []),
                **lic,
                "caveats": meta.get("caveats", []),
                "row_count": rows,
                "parquet": parquet_path.name,
                "json": json_path.name if json_path else None,
                "bytes": parquet_path.stat().st_size,
            }
        )
        logger.info("Exported %-24s %7s rows  %-14s", table, f"{rows:,}", lic["effective_licence"])

    # Revision history, when it exists. Published so a consumer can answer
    # "what did this say before, and when did it change?" -- which is the
    # difference between a dataset and a snapshot.
    history_entry = None
    if any(HISTORY.glob(HISTORY_GLOB)):
        # Committed in many files, published as one table.
        hist_path = out_dir / "observation_history.parquet"
        con.execute(
            f"copy (select * from '{HISTORY / HISTORY_GLOB}' "
            f"order by dataset_id, indicator_id, observation_id, revision) "
            f"to '{hist_path}' (format parquet)"
        )
        hist_rows = con.execute(f"select count(*) from '{hist_path}'").fetchone()[0]
        history_entry = {
            "table": "observation_history",
            "title": "Observation revision history",
            "description": (
                "Append-only history of every published observation. One row per "
                "revision; is_current marks the present value. A superseded row "
                "keeps its original value and records when it was replaced."
            ),
            "row_count": hist_rows,
            "parquet": "observation_history.parquet",
            "bytes": hist_path.stat().st_size,
        }
        logger.info(
            "Exported %-24s %7s rows  (revision history)",
            "observation_history",
            f"{hist_rows:,}",
        )

    # Retrieval date and coverage are derived in the warehouse, not read from
    # the catalog YAML -- see int_dataset_provenance. Reading them from the
    # datasets mart keeps the manifest and datasets.parquet saying the same
    # thing, which two independent paths to one date would not.
    dated = {
        row[0]: {"retrieved": row[1], "vintage": row[2], "time_coverage": row[3]}
        for row in con.execute(
            f"select dataset_id, cast(retrieved as varchar), vintage, time_coverage "
            f"from {MARTS_SCHEMA}.datasets"
        ).fetchall()
    }
    undated = sorted(
        sid for sid in sources if not (dated.get(sid) or {}).get("retrieved")
    )
    if undated:
        raise SystemExit(
            f"No retrieval date for {', '.join(undated)}: the warehouse has no "
            "successful load of the source. Ingest it before publishing."
        )

    con.close()

    def org_name(org_id: str) -> str:
        return orgs.get(org_id, {}).get("name_en") or org_id

    source_entries = []
    for s in sources.values():
        pub_id = s["publisher_org_id"]
        acq_id = s["acquired_from_org_id"]
        source_entries.append(
            {
                "dataset_id": s["dataset_id"],
                "title": s["title"],
                # Who produced it
                "publisher": org_name(pub_id),
                "publisher_org_id": pub_id,
                "publisher_name_ne": orgs.get(pub_id, {}).get("name_ne") or None,
                "publisher_homepage": orgs.get(pub_id, {}).get("homepage") or None,
                "source_tier": s.get("source_tier"),
                # Where this copy came from
                "acquired_from": org_name(acq_id),
                "acquired_from_org_id": acq_id,
                "acquisition_method": s.get("acquisition_method"),
                "acquisition_url": s.get("acquisition_url"),
                "acquired_indirectly": pub_id != acq_id,
                "url": s["url"],
                "licence": s["licence_id"],
                "licence_statement_url": s.get("licence_statement_url"),
                "commercial_reuse": s.get("commercial_reuse"),
                "rights_review_status": s.get("rights_review_status"),
                "retrieved": dated[s["dataset_id"]]["retrieved"],
                "vintage": dated[s["dataset_id"]]["vintage"],
                "time_coverage": dated[s["dataset_id"]]["time_coverage"],
                "geographic_granularity": s.get("geographic_granularity"),
                "methodology_url": s.get("methodology_url"),
                "update_frequency": s.get("update_frequency"),
                "revises_published_values": bool(s.get("revises_published_values", False)),
                "caveats": s.get("caveats", []),
            }
        )

    manifest = {
        "generated_at": datetime.now(UTC).isoformat(),
        # The code this export came from; tests/test_published_manifest.py
        # fails when the tree no longer matches it. See publish/fingerprint.py.
        "code_fingerprint": fingerprint(),
        "table_count": len(entries),
        "tables": entries,
        "history": history_entry,
        "sources": source_entries,
        "notes": {
            "licensing": (
                "Each table's effective_licence is computed from the sources it "
                "draws on, taking the most restrictive. DataNepal does not "
                "relicense upstream data; attribution requirements travel with it."
            ),
            "provenance": (
                "Every source records both who published the data and where "
                "DataNepal obtained this copy. Attribute the publisher, not the "
                "platform the copy came from."
            ),
            "additivity": (
                "Check the indicators table before aggregating. Rates, ratios, "
                "and per-capita measures are marked is_additive = false."
            ),
        },
    }
    (out_dir / "manifest.json").write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False)
    )
    logger.info("Wrote manifest: %d tables, %d sources", len(entries), len(source_entries))
    return manifest


def main() -> int:
    parser = argparse.ArgumentParser(description="Export published tables")
    parser.add_argument("--out", default=str(ROOT / "publish" / "dist"))
    args = parser.parse_args()
    export(Path(args.out))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

"""A fingerprint of the code that decides what publish/dist contains.

CI's `web` job builds the site from the committed publish/dist, never from
the export the `build` job produces, so a pull request that changes a model
and forgets `make publish` passed every check: the pages, vitest and the
page counts all read last month's export, exactly as datanepal-build-publish
warns. Nothing compared the export with the code it claimed to come from.

So the export records this fingerprint in manifest.json, and
tests/test_published_manifest.py recomputes it from the tree under test. A
change to any input below without a re-export fails there, in the `build`
job and in `make check`, with the command that fixes it.

Why a fingerprint rather than re-exporting in CI and diffing the rows: CI
ingests most sources live, so its export differs from the committed one
whenever an upstream has moved since the last refresh, and a check that
fails on the World Bank's schedule would be red for reasons no pull request
caused. Code is what a pull request changes; code is what this checks. It
does not prove the export ran against a current warehouse -- the row-level
tests and the monthly refresh cover that.

Inputs are the code and committed data the pipeline reads: connectors and
their committed snapshots, dbt models, macros, seeds and project files, the
catalog, and the publish package. dbt tests are left out, because they gate
the export without changing it. The same snapshot idea, per connector, is
ingestion/snapshot.py's.
"""

from __future__ import annotations

import hashlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

INPUTS = (
    "catalog",
    "ingestion",
    "publish",
    "transform/dbt_project.yml",
    "transform/packages.yml",
    "transform/package-lock.yml",
    "transform/macros",
    "transform/models",
    "transform/seeds",
)

# Text the pipeline reads. Parquet snapshots are left out: the refresh writes
# them beside their _meta.json, which is in, and rewrites both together.
SUFFIXES = frozenset({".csv", ".json", ".py", ".sql", ".yaml", ".yml"})

# Generated or local-only: the export itself, caches, and dbt's own output.
# dist.partial is the export's staging directory, which exists, full of JSON,
# at the moment the export computes this -- a first version hashed it, and
# no manifest ever matched its own tree.
SKIP = frozenset({"__pycache__", "dist", "dist.partial", "dbt_packages", "logs", "target"})

# What catalog/sync_seeds.py writes. The catalog it is written from is an input;
# hashing these as well would make a fresh clone differ from a built one.
GENERATED = frozenset(
    {
        "transform/seeds/expected_withdrawals.csv",
        *(
            f"transform/seeds/seed_{name}.csv"
            for name in (
                "datasets",
                "dimension_members",
                "dimensions",
                "indicators",
                "organisations",
                "table_sources",
                "units",
            )
        ),
        "transform/models/generated/gen_dataset_loads.sql",
        "transform/models/generated/gen_observation_parts.sql",
    }
)


def files(root: Path = ROOT) -> list[Path]:
    found: list[Path] = []
    for entry in INPUTS:
        path = root / entry
        candidates = [path] if path.is_file() else path.rglob("*")
        for f in candidates:
            rel = f.relative_to(root)
            if (
                f.is_file()
                and f.suffix in SUFFIXES
                and not SKIP.intersection(rel.parts)
                and rel.as_posix() not in GENERATED
            ):
                found.append(f)
    return sorted(found, key=lambda f: f.relative_to(root).as_posix())


def fingerprint(root: Path = ROOT) -> str:
    """SHA-256 over each input's path and bytes, in path order."""
    digest = hashlib.sha256()
    for f in files(root):
        digest.update(f.relative_to(root).as_posix().encode())
        digest.update(b"\0")
        digest.update(f.read_bytes())
        digest.update(b"\0")
    return digest.hexdigest()

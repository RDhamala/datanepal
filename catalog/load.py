"""Read the catalog, which is one set of files per dataset.

Every dataset used to add its lines to the same dozen files: the indicator,
dimension and unit seeds, the list of sources on each published table, the
series rules. Two dataset branches therefore always conflicted, at the last
line of each file, although neither had touched the other's data.

Now a dataset's lines live in files only that dataset owns, and the shared
files are put together from them here:

    catalog/sources/<dataset_id>.yml    provenance, the raw schemas it loads
                                        from, and the tables it feeds
    catalog/registry/<folder>/*.csv     its indicators, dimensions, members,
                                        units, organisations, series rules,
                                        breakdowns and expected withdrawals

A registry folder is usually named for its dataset. A second piece of work on
the same dataset, such as another census table, can take a folder of its own:
nothing reads the folder's name. `_shared` holds what several datasets use.
"""

from __future__ import annotations

import csv
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
SOURCES_DIR = ROOT / "catalog" / "sources"
TABLES_DIR = ROOT / "catalog" / "tables"
REGISTRY_DIR = ROOT / "catalog" / "registry"

# Each registry file, and the columns that identify a row in it. An empty key
# column is allowed only where the seed already allows it.
KEYS: dict[str, tuple[str, ...]] = {
    "breakdowns": ("indicator_id", "axis", "unit_id"),
    "dimension_members": ("dimension_id", "member_id"),
    "dimensions": ("dimension_id",),
    "expected_withdrawals": ("dataset_id", "indicator_id", "period_start"),
    "indicators": ("indicator_id",),
    "organisations": ("org_id",),
    "series": ("series_id",),
    "units": ("unit_id",),
}

# Where a row stands in lists readers see. Read here and never published.
ORDER = "list_order"


class CatalogError(ValueError):
    """The catalog's files do not fit together."""


def load_yaml_dir(directory: Path, key: str) -> dict[str, dict]:
    """Every YAML file in a directory, by its `key`."""
    out: dict[str, dict] = {}
    for path in sorted(directory.glob("*.yml")):
        entry = yaml.safe_load(path.read_text())
        if not isinstance(entry, dict) or not entry.get(key):
            raise CatalogError(f"{path.name}: needs a '{key}' key")
        entry["_file"] = path.name
        out[entry[key]] = entry
    return out


def load_sources() -> dict[str, dict]:
    return load_yaml_dir(SOURCES_DIR, "dataset_id")


def load_tables(sources: dict[str, dict] | None = None) -> dict[str, dict]:
    """The published tables, each with every dataset that feeds it.

    A table's own file lists only `datanepal-internal`, where that applies. A
    real dataset names the tables it feeds in its own file, under `feeds`.
    """
    sources = load_sources() if sources is None else sources
    tables = load_yaml_dir(TABLES_DIR, "table")
    for table in tables.values():
        table["sources"] = list(table.get("sources", []))
    for dataset_id, source in sorted(sources.items()):
        for name in source.get("feeds", []):
            if name not in tables:
                raise CatalogError(
                    f"{source['_file']}: feeds '{name}', which has no entry in catalog/tables/"
                )
            tables[name]["sources"].append(dataset_id)
    for table in tables.values():
        if not table["sources"]:
            raise CatalogError(
                f"{table['_file']}: no dataset in catalog/sources/ feeds this table"
            )
    return tables


def registry(name: str, directory: Path = REGISTRY_DIR) -> tuple[list[str], list[dict]]:
    """One registry file's columns and rows, gathered from every folder.

    A repeated key is refused, naming both files: two branches that each add
    the same dimension member merge without a conflict, so this is where the
    clash has to be caught.

    Rows come out in folder order. indicators.csv says otherwise in its
    `list_order` column: readers see indicators in this order inside a topic,
    and inflation should lead the economy whoever published it. Numbers step by
    ten, need not be unique, and are not published.
    """
    keys = KEYS[name]
    columns: list[str] = []
    rows: list[dict] = []
    seen: dict[tuple[str, ...], str] = {}
    for path in sorted(directory.glob(f"*/{name}.csv")):
        label = f"{path.parent.name}/{path.name}"
        with path.open(newline="") as handle:
            reader = csv.DictReader(handle, strict=True)
            found = list(reader.fieldnames or [])
            if columns and found != columns:
                raise CatalogError(f"{label}: columns are {found}, expected {columns}")
            columns = found
            for row in reader:
                if None in row or None in row.values():
                    raise CatalogError(
                        f"{label}: line {reader.line_num} does not have {len(columns)} columns"
                    )
                key = tuple(row[k] for k in keys)
                if key in seen:
                    raise CatalogError(f"{label}: {'/'.join(key)} is already in {seen[key]}")
                seen[key] = label
                rows.append(row)
    if not columns:
        raise CatalogError(f"no catalog/registry/*/{name}.csv found")
    if ORDER in columns:
        if odd := [seen[tuple(r[k] for k in keys)] for r in rows if not r[ORDER].isdigit()]:
            raise CatalogError(f"{odd[0]}: {ORDER} must be a whole number")
        rows.sort(key=lambda row: int(row[ORDER]))
        columns = [c for c in columns if c != ORDER]
        rows = [{c: row[c] for c in columns} for row in rows]
    return columns, rows


def unknown_registry_files(directory: Path = REGISTRY_DIR) -> list[str]:
    """Files nothing reads: `indicator.csv` would otherwise be skipped silently."""
    return sorted(
        path.relative_to(directory).as_posix()
        for path in directory.rglob("*")
        if path.is_file()
        and not (path.suffix == ".csv" and path.stem in KEYS and path.parent.parent == directory)
    )

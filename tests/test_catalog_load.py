"""The shared files are put together from one set of files per dataset."""

from __future__ import annotations

import subprocess
from pathlib import Path

import pytest

from catalog import load, sync_seeds
from ingestion import run
from publish.fingerprint import GENERATED

HEADER = "unit_id,name_en\n"


def add(root: Path, folder: str, rows: str, name: str = "units", header: str = HEADER) -> None:
    path = root / folder / f"{name}.csv"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(header + rows)


def test_a_new_dataset_adds_rows_without_touching_another_folder(tmp_path: Path) -> None:
    add(tmp_path, "one", "persons,Persons\n")
    add(tmp_path, "two", "metres,Metres\n")
    columns, rows = load.registry("units", tmp_path)
    assert columns == ["unit_id", "name_en"]
    assert [row["unit_id"] for row in rows] == ["persons", "metres"]


def test_two_datasets_cannot_register_the_same_thing(tmp_path: Path) -> None:
    """Git merges these two folders without a conflict, so this must refuse."""
    add(tmp_path, "one", "persons,Persons\n")
    add(tmp_path, "two", "persons,People\n")
    with pytest.raises(load.CatalogError, match="two/units.csv: persons is already in one"):
        load.registry("units", tmp_path)


@pytest.mark.parametrize("row", ["persons\n", "persons,Persons, people\n"])
def test_a_row_with_the_wrong_number_of_columns_is_refused(tmp_path: Path, row: str) -> None:
    add(tmp_path, "one", row)
    with pytest.raises(load.CatalogError, match="does not have 2 columns"):
        load.registry("units", tmp_path)


def test_a_file_with_other_columns_is_refused(tmp_path: Path) -> None:
    add(tmp_path, "one", "persons,Persons\n")
    add(tmp_path, "two", "Metres,metres\n", header="name_en,unit_id\n")
    with pytest.raises(load.CatalogError, match="columns are"):
        load.registry("units", tmp_path)


def test_a_misnamed_file_is_reported_rather_than_skipped(tmp_path: Path) -> None:
    add(tmp_path, "one", "persons,Persons\n")
    add(tmp_path, "one", "", name="unit")
    assert load.unknown_registry_files(tmp_path) == ["one/unit.csv"]


def test_list_order_sorts_and_is_not_published(tmp_path: Path) -> None:
    header = "indicator_id,list_order\n"
    add(tmp_path, "one", "b,20\n", "indicators", header)
    add(tmp_path, "two", "a,10\nc,20\n", "indicators", header)
    columns, rows = load.registry("indicators", tmp_path)
    assert columns == ["indicator_id"]
    assert [row["indicator_id"] for row in rows] == ["a", "b", "c"]
    add(tmp_path, "three", "d,\n", "indicators", header)
    with pytest.raises(load.CatalogError, match="three/indicators.csv: list_order"):
        load.registry("indicators", tmp_path)


def test_every_table_knows_the_datasets_that_feed_it() -> None:
    sources = load.load_sources()
    tables = load.load_tables(sources)
    assert "wfp-food-prices" in tables["observations"]["sources"]
    assert tables["units"]["sources"] == ["datanepal-internal"]
    sources["cod-ps-npl"]["feeds"].append("observatons")
    with pytest.raises(load.CatalogError, match="feeds 'observatons'"):
        load.load_tables(sources)


def test_every_observation_part_reaches_the_fact_table(tmp_path: Path) -> None:
    sql = sync_seeds.observation_parts()
    parts = {p.stem for p in sync_seeds.PARTS_DIR.glob("*.sql")}
    assert len(parts) >= 20
    assert all(f"ref('{p}')" in sql for p in parts)
    (tmp_path / "food.sql").write_text("select 1")
    with pytest.raises(load.CatalogError, match="named obs_"):
        sync_seeds.observation_parts(tmp_path)


def test_every_connector_loads_a_schema_some_dataset_claims() -> None:
    """Connectors are found by file name; a dataset names the ones it uses."""
    claimed = {s for source in load.load_sources().values() for s in source["raw_schemas"]}
    assert claimed == {f"raw_{name}" for name in run.SOURCES}


def test_generated_files_are_not_fingerprinted() -> None:
    sync_seeds.sync()
    seeds = {"seed_datasets", "seed_table_sources", *sync_seeds.REGISTRY_SEEDS.values()}
    written = {f"transform/seeds/{name}.csv" for name in seeds} | {
        p.relative_to(load.ROOT).as_posix() for p in sync_seeds.GENERATED_DIR.glob("*.sql")
    }
    ignored = (load.ROOT / ".gitignore").read_text().splitlines()
    assert written == GENERATED
    assert all(
        path in ignored or path.startswith("transform/models/generated/") for path in written
    )


def test_nothing_ignored_is_still_tracked() -> None:
    """Ignoring a file git already tracks does nothing, so builds keep changing it."""
    root = Path(__file__).resolve().parents[1]
    listed = subprocess.run(
        ["git", "ls-files", "--cached", "--ignored", "--exclude-standard"],
        cwd=root,
        capture_output=True,
        text=True,
        check=True,
    )
    assert listed.stdout.splitlines() == []

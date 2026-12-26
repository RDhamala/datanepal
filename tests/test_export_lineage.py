"""A table's catalog sources must cover every dataset its rows come from."""

from __future__ import annotations

import duckdb

from publish.export import MARTS_SCHEMA, undeclared_sources


def _warehouse() -> duckdb.DuckDBPyConnection:
    con = duckdb.connect()
    con.execute(f"create schema {MARTS_SCHEMA}")
    con.execute(
        f"create table {MARTS_SCHEMA}.observations as select * from (values "
        "('o1', 'cod-ps-npl'), ('o2', 'nso-nphc-2021'), ('o3', 'worldbank-npl')"
        ") t(observation_id, dataset_id)"
    )
    con.execute(
        f"create table {MARTS_SCHEMA}.observation_dimensions as select * from (values "
        "('o1', 'sex'), ('o2', 'sex')) t(observation_id, dimension_id)"
    )
    con.execute(
        f"create table {MARTS_SCHEMA}.observation_intervals as select 'o3' as observation_id"
    )
    con.execute(
        f"create table {MARTS_SCHEMA}.ward_observations as "
        "select 'nso-nphc-2021' as dataset_id"
    )
    return con


def test_undeclared_dataset_is_reported() -> None:
    tables = {
        "observations": {"sources": ["cod-ps-npl", "nso-nphc-2021", "worldbank-npl"]},
        "ward_observations": {"sources": ["nso-nphc-2021"]},
        "observation_intervals": {"sources": ["worldbank-npl"]},
        # What the catalog said before: the census feeds this table, the World
        # Bank does not.
        "observation_dimensions": {"sources": ["cod-ps-npl", "worldbank-npl"]},
    }
    assert undeclared_sources(_warehouse(), tables) == [
        "observation_dimensions: nso-nphc-2021"
    ]


def test_declaring_every_contributor_passes() -> None:
    tables = {
        "observations": {"sources": ["cod-ps-npl", "nso-nphc-2021", "worldbank-npl"]},
        "observation_dimensions": {"sources": ["cod-ps-npl", "nso-nphc-2021"]},
        "ward_observations": {"sources": ["nso-nphc-2021"]},
        "observation_intervals": {"sources": ["worldbank-npl"]},
    }
    assert undeclared_sources(_warehouse(), tables) == []

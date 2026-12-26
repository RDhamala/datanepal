"""A refused publish must leave the previous export untouched."""

from __future__ import annotations

from pathlib import Path

import duckdb
import pytest

from publish import export as export_module


def test_refused_export_keeps_previous_output(tmp_path: Path, monkeypatch) -> None:
    out = tmp_path / "dist"
    out.mkdir()
    (out / "manifest.json").write_text('{"previous": true}')

    # A warehouse whose only mart has no catalog entry: the export writes
    # nothing for it and refuses.
    warehouse = tmp_path / "datanepal.duckdb"
    con = duckdb.connect(str(warehouse))
    con.execute(f"create schema {export_module.MARTS_SCHEMA}")
    con.execute(f"create table {export_module.MARTS_SCHEMA}.uncatalogued as select 1 as x")
    con.close()

    with pytest.raises(SystemExit, match="no catalog entry"):
        export_module.export(out, warehouse=warehouse)

    assert (out / "manifest.json").read_text() == '{"previous": true}'
    assert not (tmp_path / "dist.partial").exists()

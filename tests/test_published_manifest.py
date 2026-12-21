"""publish/dist/manifest.json must describe the files committed beside it.

Re-exporting reorders rows in the two largest tables without changing them,
and a change that commits a fresh manifest but keeps the old Parquet (to keep
a diff small) publishes sizes that describe files nobody can download. That
happened once, in the commit that corrected four Nepali names.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from publish.fingerprint import fingerprint

DIST = Path(__file__).resolve().parent.parent / "publish" / "dist"


@pytest.mark.skipif(not (DIST / "manifest.json").exists(), reason="no export")
def test_manifest_sizes_match_the_committed_files() -> None:
    manifest = json.loads((DIST / "manifest.json").read_text())
    entries = manifest["tables"] + ([manifest["history"]] if manifest.get("history") else [])
    wrong = {
        e["table"]: (e["bytes"], (DIST / e["parquet"]).stat().st_size)
        for e in entries
        if (DIST / e["parquet"]).stat().st_size != e["bytes"]
    }
    assert not wrong, f"manifest bytes vs file size: {wrong}"


@pytest.mark.skipif(not (DIST / "manifest.json").exists(), reason="no export")
def test_the_export_comes_from_the_code_beside_it() -> None:
    """A model, seed, catalog or connector change must arrive re-exported.

    The web job reads the committed publish/dist, so without this a change
    that skipped `make publish` passes CI against the previous export. See
    publish/fingerprint.py for what counts as an input.
    """
    recorded = json.loads((DIST / "manifest.json").read_text()).get("code_fingerprint")
    assert recorded == fingerprint(), (
        "publish/dist was exported from different code than this tree holds. "
        "Run `make build && make publish` and commit publish/dist with the change."
    )

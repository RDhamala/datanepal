"""Refuse a refresh that would publish an older reading than the site has.

A source that is down is loaded from its committed copy (ingestion/fallback.py).
That copy is normally the very load the site was published from. It is not when
someone published a newer load without committing its
ingestion/snapshots/raw: the copy is then older than what is published, and
falling back to it would quietly undo the newer figures and record the undoing
in history as a revision by the publisher.

Every table carries the date its source was retrieved, so this is checkable
without knowing which source fell back: no dataset's date may move backwards.

    python -m publish.retrieval origin/live    # after publish.export
"""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = "publish/dist/manifest.json"


def gone_backwards(published: dict, exported: dict) -> list[str]:
    """Datasets whose retrieval date is earlier in `exported` than `published`."""
    now = {s["dataset_id"]: s.get("retrieved") for s in exported["sources"]}
    return [
        f"{s['dataset_id']} was retrieved {s['retrieved']}, this export has {now[s['dataset_id']]}"
        for s in published["sources"]
        if s.get("retrieved")
        and now.get(s["dataset_id"])
        and now[s["dataset_id"]] < s["retrieved"]
    ]


def main() -> int:
    # The live branch holds the export the site was built from.
    live = sys.argv[1] if len(sys.argv) > 1 else "origin/live"
    committed = subprocess.run(
        ["git", "show", f"{live}:{MANIFEST}"], cwd=ROOT, check=True, capture_output=True
    ).stdout
    problems = gone_backwards(json.loads(committed), json.loads((ROOT / MANIFEST).read_text()))
    for p in problems:
        print(f"::error title=Older than the published data::{p}")
    if problems:
        print("Commit a newer ingestion/snapshots/raw, or refresh when the source is back.")
        return 1
    print("No dataset is older than the one published.")
    return 0


if __name__ == "__main__":
    sys.exit(main())

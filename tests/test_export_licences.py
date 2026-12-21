"""The export's licence arithmetic, checked against the catalog's own lists.

A licence the schema accepts but the export cannot rank was ranked 99 by
default: above "unknown", above ODbL. nso-official-statistics was exactly that
from the day the census landed, so it became the effective licence of every
table it touched -- harmless until a share-alike source sits beside it, when
the manifest would have said share_alike: false and CI's guard would pass.
"""

from __future__ import annotations

import csv
import json
from pathlib import Path

import pytest

from publish.export import LICENCE_RANK, SHARE_ALIKE, effective_licence

ROOT = Path(__file__).resolve().parent.parent


def _schema_licences() -> set[str]:
    schema = json.loads((ROOT / "catalog" / "source.schema.json").read_text())
    return set(schema["properties"]["licence_id"]["enum"])


def _seed_licences() -> dict[str, dict]:
    with (ROOT / "transform" / "seeds" / "seed_licences.csv").open() as handle:
        return {row["licence_id"]: row for row in csv.DictReader(handle)}


def test_every_licence_the_catalog_accepts_is_ranked() -> None:
    assert _schema_licences() == set(LICENCE_RANK)


def test_every_ranked_licence_is_seeded() -> None:
    assert set(LICENCE_RANK) == set(_seed_licences())


def test_share_alike_matches_the_licence_seed() -> None:
    # "unknown" is marked share_alike in the seed as a do-not-reuse warning,
    # not because any terms propagate; the export treats it separately.
    seeded = {
        lid
        for lid, row in _seed_licences().items()
        if row["share_alike"] == "true" and lid != "unknown"
    }
    assert seeded == SHARE_ALIKE


def _sources(**licences: str) -> dict[str, dict]:
    return {
        sid: {"licence_id": lid, "publisher_org_id": sid}
        for sid, lid in licences.items()
    }


def test_share_alike_is_not_hidden_by_a_more_restrictive_licence() -> None:
    sources = _sources(osm="odbl-1.0", mystery="unknown")
    lic = effective_licence(["osm", "mystery"], sources, {})
    assert lic["effective_licence"] == "unknown"
    assert lic["share_alike"] is True


def test_census_does_not_outrank_share_alike() -> None:
    sources = _sources(census="nso-official-statistics", osm="odbl-1.0")
    lic = effective_licence(["census", "osm"], sources, {})
    assert lic["effective_licence"] == "odbl-1.0"
    assert lic["share_alike"] is True


def test_unranked_licence_is_refused() -> None:
    sources = _sources(odd="some-new-licence")
    with pytest.raises(SystemExit, match="some-new-licence"):
        effective_licence(["odd"], sources, {})

"""Check the bounded Wikidata request and the safeguards against short reads."""

import pytest

from ingestion import run
from ingestion.sources import wikidata_names as names


def test_wikidata_ci_uses_the_same_snapshot_path_as_the_monthly_refresh():
    assert "wikidata_names" in run.REPLAY_SOURCES


def test_place_query_filters_before_transferring_candidates():
    assert "VALUES ?typeLabel" in names.QUERY
    assert "SERVICE wikibase:label" not in names.QUERY
    for label in names.LOCAL_UNIT_TYPES:
        assert f'"{label}"@en' in names.QUERY


def test_short_read_counts_unique_local_units_and_never_guesses_names():
    row = {
        "item": {"value": "http://www.wikidata.org/entity/Q1"},
        "typeLabel": {"value": "municipality"},
    }
    rows = names._local_candidates([row] * 736)
    first = next(rows)
    assert first["qid"] == "Q1"
    assert first["name_ne"] is None
    with pytest.raises(ValueError, match="Only 1 local units"):
        next(rows)

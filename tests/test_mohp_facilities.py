"""The health facility registry reader: counts only, and never a partial list."""

import csv
import io

import pytest

from ingestion.sources.mohp_facilities import (
    COLUMNS,
    HEADER,
    check,
    count_facilities,
    read_recordings,
)


def export(rows):
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(HEADER)
    writer.writerows(rows)
    return out.getvalue()


def full_list():
    """753 local governments in 77 districts, 15 public health centres each."""
    return [
        [
            f"{10000 + unit}{n:05d}", f"Dr Someone Clinic {unit}-{n}", "Koshi Pradesh",
            f"District {unit % 77}", f" Place {unit}  Rural Municipality", "1", "Local",
            "Government", "Local Government", "Basic Health Service Centre",
        ]
        for unit in range(753)
        for n in range(15)
    ]


def test_a_full_list_becomes_counts_without_names():
    rows = count_facilities(export(full_list()))
    assert len(rows) == 753
    assert set(rows[0]) == set(COLUMNS)
    assert rows[0]["facilities"] == 15
    assert rows[0]["registry_name"] == "Place 0 Rural Municipality"
    assert "Someone" not in str(rows)


def test_a_missing_local_government_is_refused():
    with pytest.raises(ValueError, match="752 local governments"):
        count_facilities(export([r for r in full_list() if not r[0].startswith("10005")]))


def test_a_place_without_public_primary_care_is_refused():
    rows = full_list()
    for r in rows:
        if r[0].startswith("10005"):
            r[7] = "Non-Government"
    with pytest.raises(ValueError, match="10005"):
        count_facilities(export(rows))


def test_a_short_list_is_refused():
    with pytest.raises(ValueError, match="7530 facilities"):
        count_facilities(export([r for r in full_list() if int(r[0][5:]) < 10]))


def test_a_changed_header_or_repeated_facility_is_refused():
    with pytest.raises(ValueError, match="header changed"):
        count_facilities("HF Code,HF Name\n1010100061,X\n")
    rows = full_list()
    with pytest.raises(ValueError, match="repeated"):
        count_facilities(export([*rows, rows[0]]))


def test_the_committed_recordings_hold():
    rows = read_recordings()
    first = [r for r in rows if r["recorded_on"].isoformat() == "2026-12-23"]
    check(first)
    assert sum(r["facilities"] for r in first) == 11_833
    assert not {"HF Name", "facility_name"} & set(rows[0])

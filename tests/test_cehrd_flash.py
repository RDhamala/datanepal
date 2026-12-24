"""The Flash I annex reader: headings found by name, and an edition refused unless it adds up."""

import copy
from pathlib import Path

import duckdb
import pytest

from ingestion.sources.cehrd_flash import (
    REPORTED,
    TABLES,
    annex_links,
    check,
    find,
    header_paths,
)

SNAPSHOT = Path(__file__).parents[1] / "ingestion/snapshots/raw/cehrd_flash/flash_figures.parquet"


@pytest.fixture(scope="module")
def editions():
    result = duckdb.sql(f"select * from '{SNAPSHOT}'")
    out: dict[str, list[dict]] = {}
    for values in result.fetchall():
        r = dict(zip(result.columns, values, strict=True))
        out.setdefault(r["edition"], []).append(r)
    return out


def test_the_committed_copy_holds_both_editions(editions):
    assert sorted(editions) == ["2081", "2082"]
    for edition, rows in editions.items():
        check(rows, edition)
        assert {r["annex_table"] for r in rows} == set(TABLES)


def test_nepal_matches_the_report(editions):
    nepal = {
        (r["indicator"], r["school_level"], r["management"], r["sex"]): r["value"]
        for r in editions["2082"]
        if r["row_level"] == "country"
    }
    assert nepal[("schools", "all", "all", "all")] == 35_951
    assert (
        nepal[("students", "grades_1_5", "all", "all")]
        == REPORTED["2082"][("students", "grades_1_5", "all", "all")]
    )


def test_a_missing_local_government_is_refused(editions):
    rows = editions["2082"]
    drop = next(r for r in rows if r["row_level"] == "local" and r["annex_table"] == "4.1")
    short = [
        r for r in rows if not (r["annex_table"] == "4.1" and r["row_index"] == drop["row_index"])
    ]
    with pytest.raises(ValueError, match="annex 4.1"):
        check(short, "2082")


def test_a_figure_that_breaks_its_district_total_is_refused(editions):
    rows = copy.deepcopy(editions["2082"])
    r = next(r for r in rows if r["row_level"] == "local" and r["indicator"] == "schools")
    r["value"] += 1
    with pytest.raises(ValueError, match="subtotals do not add up"):
        check(rows, "2082")


def test_a_national_total_the_report_does_not_print_is_refused(editions):
    rows = copy.deepcopy(editions["2082"])
    # Move one school from community to institutional everywhere it shows, so
    # every subtotal still adds up and only the report can tell.
    for r in rows:
        if r["indicator"] == "schools" and r["local_name"] is None and r["district_name"] is None:
            if r["management"] == "community":
                r["value"] -= 1
            elif r["management"] == "institutional":
                r["value"] += 1
    with pytest.raises(ValueError, match="(subtotals|the report prints)"):
        check(rows, "2082")


def test_rows_out_of_step_between_tables_are_refused(editions):
    rows = copy.deepcopy(editions["2082"])
    a, b = sorted(
        {
            r["row_index"]
            for r in rows
            if r["annex_table"] == "11.1" and r["row_level"] == "district"
        }
    )[:2]
    for r in rows:
        if r["annex_table"] == "11.1" and r["row_index"] in (a, a + 1):
            r["district_name"] = "Somewhere Else"
    with pytest.raises(ValueError, match="annex 11.1"):
        check(rows, "2082")


def test_a_non_number_is_refused(editions):
    rows = copy.deepcopy(editions["2081"])
    rows[0]["value"], rows[0]["value_text"] = None, "-"
    with pytest.raises(ValueError, match="not a count"):
        check(rows, "2081")


def test_merged_headings_are_read_as_paths():
    rows = [
        ("Annex 4.1", None, None, None, None, None, None),
        (None, None, None, "Total Number of students in Community", None, None, None),
        ("Province", "District", "Local Level", "Basic (1-5)", None, "Basic (6-8)", None),
        (None, None, None, "Girls", "Boys", "Girls", "Boys"),
        ("Koshi", "Taplejung", "Phaktanglung Rural Municipality", 1, 2, 3, 4),
    ]
    first, paths = header_paths(rows)
    assert first == 4
    assert paths[4] == ("Total Number of students in Community", "Basic (1-5)", "Boys")
    assert paths[2] == ("Local Level",)
    assert find(paths, "Basic (6-8)", "Girls", first=r"Total Number of students in ") == 5
    with pytest.raises(ValueError, match="matched 2 columns"):
        find(paths, "Girls")


def test_an_annex_missing_from_the_page_is_refused():
    page = (
        '<a href="https://giwmscdnone.gov.np/media/files/Annex%202%20School.xlsx">2</a>'
        '<a href="https://giwmscdnone.gov.np/media/files/Annex%204%20Enrollment.xlsx">4</a>'
    )
    with pytest.raises(ValueError, match="annex 11"):
        annex_links(page)
    page += '<a href="https://giwmscdnone.gov.np/media/files/Annex%2011%20Teachers.xlsx">11</a>' * 2
    assert len(annex_links(page)["11"]) == 1

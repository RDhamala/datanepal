"""The parts of the MoF crosswalk check that do not need the book or the warehouse."""

import pytest

from ingestion.crosswalks.mof_budget_codes import assign_districts, kind, mechanical_pairs
from ingestion.sources.mof_transfers import Row, check_totals, parse, skeleton

# Fourteen amounts that satisfy the book's identities: equalization 1+2+3=6,
# conditional 4+5=9, special 0+1=1, complementary 2, current 6+4+0=10,
# capital 5+1+2=8, total 18.
GOOD = ["1", "2", "3", "6", "4", "5", "9", "0", "1", "1", "2", "10", "8", "18"]


def page(*blocks):
    return "\n".join(t for b in blocks for t in b)


def test_skeleton_drops_suffixes_and_vowel_signs():
    # The book's garbled form and the spine's form of the same unit.
    assert skeleton("भोजपुर नगरपा लका") == skeleton("भोजपुर नगरपालिका") == "भजपर"
    assert skeleton("तरहुत गाउंपा लका") == skeleton("तिरहुत गाउँपालिका")
    assert skeleton("इटहरB उप - महानगरपा लका") == skeleton("ईटहरी उपमहानगरपालिका")


def test_kind_reads_the_code_not_the_name():
    assert kind("80103011") == "0"  # metropolitan
    assert kind("80101031") == "0"  # sub-metropolitan
    assert kind("80101122") == "1"
    assert kind("80101338") == "3"


def test_parse_takes_the_district_from_the_bold_subtotal():
    text = page(
        ["भोजपुर", "भोजपुर", "36", "36"],            # district subtotal, rendered twice
        ["नगरपा लका", "नगरपा लका", "18", "18"],      # type subtotal: not a district
        ["80101122", "भोजपुर", "नगरपा लका", *GOOD],
        ["ज\"मा", "ज\"मा", "18", "18"],              # province total: not a district
        ["80101338", "अNण", "गाउँपा लका", *GOOD],
    )
    rows = parse([text], expected=2)
    assert [(r.code, r.header) for r in rows] == [("80101122", "भोजपुर"), ("80101338", "भोजपुर")]
    assert rows[0].amounts == [int(x) for x in GOOD]


def test_parse_refuses_amounts_that_break_the_identities():
    bad = GOOD[:-1] + ["19"]
    with pytest.raises(ValueError, match="identities"):
        parse([page(["80101122", "भोजपुर", *bad])], expected=1)


def test_parse_refuses_a_partial_book():
    with pytest.raises(ValueError, match="expected 753"):
        parse([page(["80101122", "भोजपुर", *GOOD])])


SPINE = {
    # pcode: (place_type, name_ne, district)
    "NP0101301": ("municipality", "क नगरपालिका", "NP0101"),
    "NP0101401": ("rural_municipality", "ख गाउँपालिका", "NP0101"),
    "NP0102401": ("rural_municipality", "ग गाउँपालिका", "NP0102"),
    "NP0102402": ("rural_municipality", "घ गाउँपालिका", "NP0102"),
}


def test_a_block_missing_its_subtotal_is_split_by_the_counts():
    # The second district's subtotal was lost, so all four codes sit under
    # the first header. The type counts allow exactly one split.
    rows = [
        Row("80101101", "A", "क", []),
        Row("80101301", "A", "ख", []),
        Row("80101302", "A", "ग", []),
        Row("80101303", "A", "?", []),
    ]
    districts = assign_districts(rows, SPINE)
    assert districts == {
        "80101101": "NP0101", "80101301": "NP0101",
        "80101302": "NP0102", "80101303": "NP0102",
    }
    pairs = mechanical_pairs(rows, SPINE, districts)
    assert pairs["80101302"] == ("NP0102401", "name")
    assert pairs["80101303"] == ("NP0102402", "elimination")


def test_no_fit_is_an_error_not_a_guess():
    rows = [Row("80101101", "A", "क", []), Row("80101102", "A", "x", [])]
    with pytest.raises(ValueError, match="no district fits"):
        assign_districts(rows, SPINE)


def test_a_book_that_lost_a_page_fails_the_stated_total():
    rows = [Row("80101101", None, "", [0, 0, 0, 800_000, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])]
    with pytest.raises(ValueError, match="A page may be missing"):
        check_totals("2081/82", rows)
    check_totals("2081/82", [Row("x", None, "", [0, 0, 0, 880_000] + [0] * 10)])

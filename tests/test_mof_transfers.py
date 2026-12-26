"""MoF transfer book, line layout (2079/80, 2080/81): rows and split repair."""

from __future__ import annotations

import pytest

from ingestion.sources.mof_transfers import parse_lines

# Phungling as 2079/80 prints it: a ninth code digit, fourteen amounts in lakh.
ROW_7980 = (
    "801011013 फुङ लङ नगरपा लका"
    " 3,25 13,41 63 17,29 26,07 2,82 28,89 2,00 1,00 3,00 1,70 45,36 5,52 50,88"
)
# Phungling as 2080/81 prints it: "11,00" split into "1 1,00".
ROW_8081 = (
    "80101101 फुङ लङ नगरपा लका"
    " 3,25 1 1,00 55 14,80 28,12 4,43 32,55 0 1,10 1,10 2,40 42,92 7,93 50,85"
)


def test_reads_a_row_with_a_ninth_code_digit():
    (r,) = parse_lines([ROW_7980], expected=1)
    assert r.code == "80101101"
    assert r.amounts[13] == 5088
    assert r.name == "फुङ लङ नगरपा लका"


def test_a_split_amount_is_rejoined_by_the_identities():
    (r,) = parse_lines([ROW_8081], expected=1)
    assert r.amounts[:4] == [325, 1100, 55, 1480]
    assert r.amounts[13] == 5085


def test_a_row_no_rejoining_can_satisfy_fails():
    broken = ROW_8081.replace("50,85", "50,86")
    with pytest.raises(ValueError, match="no single reading"):
        parse_lines([broken], expected=1)


def test_a_missing_row_fails_the_count():
    with pytest.raises(ValueError, match="book has 1 codes, expected 2"):
        parse_lines([ROW_7980], expected=2)


def test_lines_that_are_not_rows_are_ignored():
    subtotal = "ता4लेजुङता4लेजुङ 27,0027,00 75,3875,38"
    (r,) = parse_lines([subtotal + "\n" + ROW_7980], expected=1)
    assert r.code == "80101101"


def test_separate_cells_survive_flattened_pdf_text(monkeypatch):
    import pypdf

    from ingestion.sources import mof_transfers as mof

    fields = ROW_8081.replace("1 1,00", "11,00").split()

    class Page:
        def extract_text(self, *, visitor_text):
            for cell in ["", *fields, " "]:
                visitor_text(cell, None, None, None, None)
            return " ".join(fields)

    class Reader:
        pages = [Page()]

    monkeypatch.setattr(pypdf, "PdfReader", lambda _: Reader())
    parse = mof.parse
    monkeypatch.setattr(mof, "parse", lambda cells: parse(cells, expected=1))
    (row,) = mof.read_book(b"", "2081/82")
    assert row.code == "80101101"
    assert row.amounts == [325, 1100, 55, 1480, 2812, 443, 3255, 0, 110, 110, 240, 4292, 793, 5085]

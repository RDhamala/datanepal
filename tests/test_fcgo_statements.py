"""The FCGO ledger parser, on lines shaped like the 2081/82 statement's annex 2.12."""

import pytest

from ingestion.sources.fcgo_statements import EXPECTED_TOTALS, Row, check_totals, parse

# original, virement in, virement out, net, released, spent, unspent, source in, out.
# The last cell of the budget block and the first source cell print with no
# space between them, as they do in the statement.
LINE = (
    "{n} {code} म्याङलुङ नगरपाǓलका 310,807,000.00 15,197,000.00 191,000.00"
    " 325,813,000.00 313,507,417.00 313,507,417.00 12,305,583.000.00 0.00"
)


def line(n=1, code="80101120"):
    return LINE.format(n=n, code=code)


def test_reads_nine_amounts_including_cells_printed_together():
    (row,) = parse([line()], expected=1)
    assert row.code == "80101120"
    assert row["net_budget"] == 325_813_000.00
    assert row["released"] == 313_507_417.00
    assert row["unspent"] == 12_305_583.00
    assert row["source_transfer_in"] == 0.0


def test_skips_lines_that_are_not_local_government_rows():
    text = "\n".join(
        [
            "Đ.सं. मÛğालय/केÛġȣय Ǔनकाय/उपशीष[क शुǽ बजेट",
            # A federal sub-head: not an 801 code.
            "547 50201004 राǒƶय ऋण कǓमशन 130,000,000.00 0.00 0.00 130,000,000.00"
            " 6,830,172.16 6,830,172.16 123,169,827.840.00 0.00",
            # A ministry subtotal line, which starts with an amount.
            "96,450,950,210.00 735,037,000.00 735,037,000.00 96,450,950,210.00"
            " 1.00 1.00 0.00701 Ĥदेश 0",
            line(1, "80101120"),
            line(2, "80101121"),
        ]
    )
    assert [r.code for r in parse([text], expected=2)] == ["80101120", "80101121"]


def test_a_missing_row_fails_the_count():
    with pytest.raises(ValueError, match="1 local-government rows, expected 2"):
        parse([line()], expected=2)


def test_a_repeated_code_fails():
    with pytest.raises(ValueError, match="appears twice"):
        parse([line(1), line(2)], expected=2)


def test_a_row_that_breaks_the_ledger_identity_fails():
    broken = line().replace("325,813,000.00", "325,813,500.00")
    with pytest.raises(ValueError, match="net budget"):
        parse([broken], expected=1)


def test_a_statement_that_lost_a_page_fails_the_stated_total():
    # Rows that satisfy every identity but sum to less than annex 3.5 says.
    amounts = (100.0, 0.0, 0.0, 100.0, 90.0, 90.0, 10.0, 0.0, 0.0)
    rows = [Row(f"801{n:05d}", amounts) for n in range(753)]
    with pytest.raises(ValueError, match="released totals"):
        check_totals("2081/82", rows)


def test_stated_totals_are_declared_for_every_statement():
    from ingestion.sources.fcgo_statements import STATEMENTS

    assert set(EXPECTED_TOTALS) == set(STATEMENTS)

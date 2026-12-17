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


def test_a_ledger_printed_in_another_order_reads_into_columns():
    from ingestion.sources.fcgo_statements import LEDGER_COLUMNS

    # 2079/80 prints source transfers before net budget. Read in that order
    # the row satisfies every identity; read as 2081/82 it would not.
    printed = LEDGER_COLUMNS["2079/80"]
    values = {
        "original_budget": 100.0,
        "virement_in": 0.0,
        "virement_out": 0.0,
        "source_transfer_in": 5.0,
        "source_transfer_out": 0.0,
        "net_budget": 105.0,
        "released": 90.0,
        "spent": 90.0,
        "unspent": 15.0,
    }
    line = "1 80101011 " + " ".join(f"{values[c]:,.2f}" for c in printed)
    (row,) = parse([line], expected=1, printed=printed)
    assert row["net_budget"] == 105.0
    assert row["source_transfer_in"] == 5.0
    assert row["released"] == 90.0


def test_stated_totals_are_declared_for_every_statement():
    from ingestion.sources.fcgo_statements import (
        EXPECTED_ACCOUNT_TOTALS,
        LEDGER_YEARS,
        STATEMENTS,
    )

    # Every ledger read has a stated total, and every schedule read has its
    # printed totals: a year added to STATEMENTS without them cannot load.
    assert set(EXPECTED_TOTALS) == set(LEDGER_YEARS)
    assert set(LEDGER_YEARS) <= set(STATEMENTS)
    assert set(EXPECTED_ACCOUNT_TOTALS) == set(STATEMENTS)


# ------------------------------------------------------------ schedule 4.1

from ingestion.sources.fcgo_statements import parse_accounts  # noqa: E402

# opening, own revenue, adjustment, sharing, participation, other, subtotal,
# federal, province, receipts, expenditure, closing -- as 2081/82 prints row 1.
ACCOUNT = (
    "{n} फुङ्लिङ नििपागिका, ताप्िेजुङ ९४१६०५७७.५९ २१०६७०८६.१८ १०८७८९३६४.५४ ० ०"
    " २२४०१७०२८.३१ ४१९८४६७४०.७२ ३११५६१२८.१ ६७५०१९८९७.१३ ५५८८७७८६१.०९ ११६१४२०३६.०४"
)
MARK = "अनुसुची-४.१\nशुरुको मौज्दात आन्तरिक िाजस्व"


def account(n: str = "१") -> str:
    return ACCOUNT.format(n=n)


def test_reads_an_account_row_from_the_right():
    (a,) = parse_accounts([MARK + "\n" + account()], expected=1)
    assert a.serial == 1
    assert a.values["federal_grants"] == 419_846_740.72
    assert a.values["total_expenditure"] == 558_877_861.09
    # Only four revenue cells are printed (two are blank, one drops out):
    # their sum is kept, not their positions.
    assert a.values["own_and_shared_revenue"] == 21_067_086.18 + 108_789_364.54


def test_a_wrapped_name_and_a_parenthesised_district_still_parse():
    wrapped = (
        "२ ददक्ते ि रुपाकोट मझुवािढी \nनििपागिका, नविपिासी \n(बदमघाट सुस्ता पूवम)\n"
        + account().split("ताप्िेजुङ ", 1)[1]
    )
    rows = parse_accounts([MARK + "\n" + account() + "\n" + wrapped], expected=2)
    assert rows[1].district_text == "नविपिासी (बदमघाट सुस्ता पूवम)"


def test_the_printed_total_under_the_last_row_is_not_read_into_it():
    total = "६०५०८०५५८३०.१४ ३४५४३४४४०९७.४१ १.९५३८३E११ २.७२१४४E११ ४.३७३९८E११जम्मा"
    (a,) = parse_accounts([MARK + "\n" + account() + "\n" + total], expected=1)
    assert a.values["closing_balance"] == 116_142_036.04


def test_page_furniture_after_a_row_is_ignored():
    furniture = "नेपाि सिकाि\nअिम मन्िािय\nक्र.सं. स्िानीय तह"
    (a,) = parse_accounts([MARK + "\n" + account() + "\n" + furniture], expected=1)
    assert a.serial == 1


def test_an_account_row_that_breaks_an_identity_fails():
    broken = account().replace("५५८८७७८६१.०९", "५५८८७७८६२.०९")
    with pytest.raises(ValueError, match="closing balance"):
        parse_accounts([MARK + "\n" + broken], expected=1)


def test_a_missing_serial_fails_the_count():
    with pytest.raises(ValueError, match="1 rows, expected 2; missing \\[2\\]"):
        parse_accounts([MARK + "\n" + account()], expected=2)


def test_no_schedule_mark_fails():
    with pytest.raises(ValueError, match="no page carries"):
        parse_accounts([account()], expected=1)


# 2079/80 and 2080/81 print the schedule differently: ASCII amounts, no comma
# between name and district, the serial sometimes alone on its line,
# negatives in parentheses, the heading spelt अनुसूची. Row 2 as 2080/81
# prints it, with its parenthesised adjustment.
EARLIER_MARK = "अनुसूची-४.१\nशुरुको मौज्दात आन्तरिक राजस्व"
EARLIER_ROW = (
    "२\nआठिाई गिवेणी िाउाँपागिका \nताप्िेजुङ 151810048.06 4232752.00 (२००.००) 59643369.30"
    " 681155.00 ०.०० 216367124.36 304936841.50 14005575.00 535309540.86 467552005.93"
    " 67757534.93"
)


def test_reads_the_earlier_layout():
    rows = parse_accounts(
        [EARLIER_MARK + "\n" + account() + "\n" + EARLIER_ROW], expected=2
    )
    b = rows[1]
    assert b.serial == 2
    assert b.values["federal_grants"] == 304_936_841.50
    assert b.values["total_expenditure"] == 467_552_005.93
    # (२००.००) is a negative: the subtotal identity holds only if it is read so.
    assert b.values["own_and_shared_revenue"] == 4232752.00 - 200 + 59643369.30 + 681155.00
    assert b.district_text == ""


def test_the_earlier_total_line_is_not_read_into_the_last_row():
    total = (
        "102325820738.57 25735630330.92 83051460027.89 953311376.65 1163096991.16"
        " 213229319465.19 293546648090.23 25686162672.22 532462130227.64"
        " 453817729787.82 78644400439.82जʃा"
    )
    (a,) = parse_accounts([MARK + "\n" + account() + "\n" + total], expected=1)
    assert a.values["closing_balance"] == 116_142_036.04


def test_a_heading_over_another_table_is_passed_over():
    # 2080/81 prints the heading on page 197 over a table that is not the
    # schedule; the scan must not stop there.
    decoy = EARLIER_MARK + "\n१ कोशी प्रदेश 1.00 2.00 3.00"
    (a,) = parse_accounts([decoy, MARK + "\n" + account()], expected=1)
    assert a.serial == 1

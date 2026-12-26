"""Offline tests for the population projections reader.

Each test breaks one thing the report's PDF could hand us without an error.
"""

from __future__ import annotations

import pytest

from ingestion.sources import nso_projections as n


def _line(label: str, cells: list[tuple[int, int, int]]) -> str:
    return " ".join([label, *(f"{v:,}" for cell in cells for v in cell)])


def _block(years: int, each: int = 1000) -> list[str]:
    """Every age has `each` men and `each` women in every year."""
    def row(label: str, times: int) -> str:
        return _line(label, [(2 * each * times, each * times, each * times)] * years)

    return [row("Total", len(n.AGES)), *(row(age, 1) for age in n.AGES)]


def _named(*names: str) -> list[str]:
    lines = ["2021* 2026"]
    for name in names:
        lines += [name, *_block(2)]
    return lines


def test_a_block_belongs_to_the_name_above_it():
    blocks = n.read_by_age(_named("Ilam", "Jhapa"), names=True)
    assert [name for name, _ in blocks] == ["Ilam", "Jhapa"]
    assert blocks[0][1][(2026, "Total")] == (36_000, 18_000, 18_000)
    assert len(blocks[0][1]) == 2 * (len(n.AGES) + 1)


def test_two_numbers_run_together_are_still_two():
    # As Kathmandu's Total row prints: "2,711,3281,414,145".
    lines = [line.replace("36,000 18,000", "36,00018,000") for line in _named("Kathmandu")]
    assert n.read_by_age(lines, names=True)[0][1][(2021, "Total")] == (36_000, 18_000, 18_000)


@pytest.mark.parametrize(
    ("find", "replace", "message"),
    [
        ("05-09 2,000", "05-09 2,500", "male and"),
        ("85+ 2,000 1,000 1,000", "85+", "missing|out of order|figures"),
        ("Total 36,000 18,000 18,000", "Total 38,000 19,000 19,000", "all ages"),
        ("2021* 2026", "2021* 2026 2031", "figures for years"),
    ],
)
def test_a_misread_table_is_refused(find, replace, message):
    text = "\n".join(_named("Ilam"))
    assert find in text
    with pytest.raises(ValueError, match=message):
        n.read_by_age(text.replace(find, replace, 1).splitlines(), names=True)


def test_a_missing_age_is_refused():
    lines = [line for line in _named("Ilam") if not line.startswith("40-44")]
    with pytest.raises(ValueError, match="out of order"):
        n.read_by_age(lines, names=True)


def test_a_missing_year_is_refused():
    rows = [_line(str(y), [(2000, 1000, 1000)]) for y in n.YEARS if y != 2033]
    with pytest.raises(ValueError, match="expected 2021 to 2051"):
        n.read_yearly(rows, "medium")


def test_another_scenarios_table_is_refused():
    rows = [_line(str(y), [(2000, 1000, 1000)]) for y in n.YEARS]
    with pytest.raises(ValueError, match="expected 29356136"):
        n.read_yearly(rows, "medium")

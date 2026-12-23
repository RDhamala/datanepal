"""Rainfall coverage: every province and district, every ten days, whole."""

from __future__ import annotations

from datetime import date

import pytest

from ingestion.sources import wfp_rainfall as w

PLACES = [(1, f"NP{p:02d}") for p in range(1, 8)] + [(2, f"NP{d:04d}") for d in range(101, 178)]
DEKADS = w._dekads(w.FIRST_DEKAD, date(1981, 12, 21))


def _csv(header: tuple[str, ...] = w.COLUMNS, **change: str) -> str:
    lines = [",".join(header)]
    for level, pcode in PLACES:
        for d in DEKADS:
            row = dict(date=d.isoformat(), adm_level=str(level), PCODE=pcode, n_pixels="25.0",
                       rfh="1.5", rfh_avg="2", version="final")
            lines.append(",".join((row | change)[c] for c in w.COLUMNS))
    return "\n".join(lines)


def test_a_whole_file_passes():
    rows = w._parse(_csv())
    w._check(rows)
    assert len(DEKADS) == 36
    assert len(rows) == 84 * 36


def test_one_missing_dekad_is_caught():
    # The year would still have a total, and read as a dry one.
    rows = w._parse(_csv())
    with pytest.raises(ValueError, match="not 36 dekads each: NP01"):
        w._check(rows[1:])


def test_a_dekad_missing_everywhere_is_caught():
    rows = [r for r in w._parse(_csv()) if r["dekad_start"] != date(1981, 7, 11)]
    with pytest.raises(ValueError, match="not 36 dekads each"):
        w._check(rows)


def test_a_missing_district_and_a_repeat_are_caught():
    rows = w._parse(_csv())
    with pytest.raises(ValueError, match=r"level 2: 76 places \(expected 77\)"):
        w._check([r for r in rows if r["place_pcode"] != "NP0101"])
    with pytest.raises(ValueError, match="more than once"):
        w._check([*rows, rows[0]])


def test_an_empty_file_is_caught():
    with pytest.raises(ValueError, match="level 1: 0 places"):
        w._check(w._parse(",".join(w.COLUMNS)))


@pytest.mark.parametrize(
    ("change", "message"),
    [
        ({"PCODE": "524001"}, "is not a level"),
        ({"version": "revised"}, "unknown version"),
        ({"rfh": "-9999"}, "rainfall_mm is -9999"),
        ({"rfh": "nan"}, "rainfall_mm is nan"),
    ],
)
def test_changed_values_are_caught(change, message):
    with pytest.raises(ValueError, match=message):
        w._parse(_csv(**change))


def test_a_renamed_column_is_named():
    with pytest.raises(ValueError, match="lost columns: rfh_avg"):
        w._parse(_csv(header=("date", "adm_level", "PCODE", "n_pixels", "rfh", "avg", "version")))

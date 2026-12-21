"""COD-PS coverage: every expected admin level must arrive, whole.

dlt wraps an exception raised inside a resource, so the shape guard's
ValueError surfaces as ResourceExtractionError carrying its message.
"""

from __future__ import annotations

import pytest
from dlt.extract.exceptions import ResourceExtractionError

from ingestion.sources import hdx_population as pop

BANDS = [f"{lo:02d}_{lo + 4:02d}" for lo in range(0, 80, 5)] + ["80Plus", "TL"]
COLUMNS = [f"{sex}_{band}" for sex in "FMT" for band in BANDS]


def _csv(level: int, n_places: int) -> bytes:
    header = [f"ADM{level}_PCODE", "year", *COLUMNS]
    rows = [[f"NP{level}{i:03d}", "2021", *["1"] * len(COLUMNS)] for i in range(n_places)]
    return "\n".join(",".join(r) for r in [header, *rows]).encode()


class _Response:
    def __init__(self, content: bytes) -> None:
        self.content = content


def _load(monkeypatch: pytest.MonkeyPatch, files: dict[int, int]) -> list[dict]:
    monkeypatch.setattr(pop, "_resources", lambda: {lvl: f"adm{lvl}" for lvl in files})
    monkeypatch.setattr(
        pop.http, "get", lambda url, **_: _Response(_csv(int(url[3:]), files[int(url[3:])]))
    )
    return list(pop.population())


def test_a_full_package_loads(monkeypatch: pytest.MonkeyPatch) -> None:
    rows = _load(monkeypatch, {0: 1, 1: 7, 2: 77})
    assert len(rows) == (1 + 7 + 77) * pop.EXPECTED_MEASURES_PER_PLACE


def test_a_vanished_level_fails_rather_than_loading_the_rest(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    with pytest.raises(ResourceExtractionError, match="level 0: no admpop CSV"):
        _load(monkeypatch, {1: 7, 2: 77})


def test_a_short_level_still_fails(monkeypatch: pytest.MonkeyPatch) -> None:
    with pytest.raises(ResourceExtractionError, match="level 2: 76 places"):
        _load(monkeypatch, {0: 1, 1: 7, 2: 76})

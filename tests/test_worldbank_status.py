"""The World Bank names its modelled series; the connector must notice.

obs_status is blank on these, so without the name check ILO-modelled
unemployment was published as an `actual` figure. Names below are the World
Bank's own, as its API returned them on 2026-12-16.
"""

import pytest

from ingestion.sources.worldbank import MODELLED


@pytest.mark.parametrize(
    "name",
    [
        "Unemployment, total (% of total labor force) (modeled ILO estimate)",
        "Maternal mortality ratio (modeled estimate, per 100,000 live births)",
        "Ratio of female to male labor force participation rate (%) (modeled ILO estimate)",
    ],
)
def test_modelled_series_are_recognised(name):
    assert MODELLED.search(name)


@pytest.mark.parametrize(
    "name",
    [
        "Inflation, consumer prices (annual %)",
        "Mortality rate, under-5 (per 1,000 live births)",
        "GDP per capita (current US$)",
    ],
)
def test_other_series_are_left_as_published(name):
    assert not MODELLED.search(name)

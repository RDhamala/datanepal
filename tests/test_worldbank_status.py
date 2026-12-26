"""The World Bank names its modelled series; the connector must notice.

obs_status is blank on these, so without the name check ILO-modelled
unemployment was published as an `actual` figure. Names below are the World
Bank's own, as its API returned them on 2026-12-16.
"""

import pytest

from ingestion.sources.worldbank import INDICATORS, MODELLED, MODELLED_BY_PRODUCER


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
        "GDP per capita (current US$)",
    ],
)
def test_other_series_are_left_as_published(name):
    assert not MODELLED.search(name)


def test_unnamed_modelled_series_are_ones_we_ingest():
    # A code dropped from INDICATORS must leave this list too, or it is dead.
    assert set(MODELLED_BY_PRODUCER) <= set(INDICATORS)


@pytest.mark.parametrize(
    "code",
    ["SH.DYN.MORT", "SP.DYN.LE00.IN", "EN.ATM.PM25.MC.M3", "SH.IMM.IDPT", "EG.ELC.ACCS.ZS"],
)
def test_the_audits_five_are_estimates(code):
    assert code in MODELLED_BY_PRODUCER


def test_surveyed_and_administrative_series_stay_actual():
    for code in ("FP.CPI.TOTL.ZG", "NY.GDP.PCAP.CD", "IT.CEL.SETS.P2", "GC.TAX.TOTL.GD.ZS"):
        assert code not in MODELLED_BY_PRODUCER

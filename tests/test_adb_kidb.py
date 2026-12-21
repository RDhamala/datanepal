"""What the ADB KIDB connector must refuse before anything loads.

No network: each case builds an SDMX-CSV body shaped like the API's, then
breaks it the way upstream could. The failures that matter are the quiet
ones -- an error served as HTTP 200, a series reattributed or rescaled, a
code that stops returning -- because each would otherwise load and look fine.
"""

from __future__ import annotations

import csv
import io

import pytest

from ingestion.sources import adb_kidb

YEARS = range(2000, 2026)


def _rows(group: str, years=YEARS, **override) -> list[dict[str, str]]:
    rows = []
    for code, s in adb_kidb.SERIES[group].items():
        for y in years:
            rows.append(
                {
                    "DATAFLOW": "ADB:DF_KIDB(1.0)",
                    "FREQ": "A",
                    "INDICATOR": code,
                    "ECONOMY_CODE": "NEP",
                    "TIME_PERIOD": str(y),
                    "OBS_VALUE": "1.5",
                    "UNIT": s.unit,
                    "UNIT_MULT": s.unit_mult,
                    "DECIMALS": "1",
                    "FOOTNOTE": "",
                    "OBS_STATUS": "A",
                    "REF_YEAR": s.ref_year,
                    "BASE_YEAR": "",
                    "DATA_SOURCE": s.data_source,
                    "METHODOLOGY": "",
                    **override.get(code, {}),
                }
            )
    return rows


def _body(rows: list[dict[str, str]]) -> str:
    out = io.StringIO()
    writer = csv.DictWriter(out, fieldnames=adb_kidb.HEADER.split(","), lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
    return out.getvalue()


def test_accepts_a_well_formed_response():
    rows = adb_kidb.parse(_body(_rows("nrb")), adb_kidb.SERIES["nrb"])
    assert len(rows) == len(adb_kidb.SERIES["nrb"]) * len(YEARS)


def test_rejects_an_error_served_as_200():
    body = '<?xml version="1.0"?><message:Error><com:Text>Could not find indicators</com:Text>'
    with pytest.raises(ValueError, match="not the expected SDMX-CSV"):
        adb_kidb.parse(body, adb_kidb.SERIES["nrb"])


def test_rejects_a_reattributed_series():
    rows = _rows("nrb", TGB_XDC={"DATA_SOURCE": "International Monetary Fund"})
    with pytest.raises(ValueError, match="DATA_SOURCE"):
        adb_kidb.parse(_body(rows), adb_kidb.SERIES["nrb"])


def test_rejects_a_rescaled_series():
    rows = _rows("nrb", TGB_XDC={"UNIT_MULT": "9"})
    with pytest.raises(ValueError, match="UNIT_MULT"):
        adb_kidb.parse(_body(rows), adb_kidb.SERIES["nrb"])


def test_rejects_a_changed_reference_year():
    # "Ending 15 July" is what makes TIME_PERIOD a fiscal year. A calendar-year
    # series under the same code would publish a year out of place.
    rows = _rows("nrb", TGB_XDC={"REF_YEAR": "Calendar Year"})
    with pytest.raises(ValueError, match="REF_YEAR"):
        adb_kidb.parse(_body(rows), adb_kidb.SERIES["nrb"])


def test_rejects_a_missing_code():
    rows = [r for r in _rows("nrb") if r["INDICATOR"] != "BXIS_BP6_USD"]
    with pytest.raises(ValueError, match="returned nothing for"):
        adb_kidb.parse(_body(rows), adb_kidb.SERIES["nrb"])


def test_rejects_a_series_that_lost_its_newest_years():
    rows = [
        r for r in _rows("nrb") if not (r["INDICATOR"] == "TGB_XDC" and r["TIME_PERIOD"] >= "2023")
    ]
    with pytest.raises(ValueError, match="newest year"):
        adb_kidb.parse(_body(rows), adb_kidb.SERIES["nrb"])


def test_rejects_unknown_status_and_non_numeric_values():
    with pytest.raises(ValueError, match="OBS_STATUS"):
        adb_kidb.parse(_body(_rows("nrb", TGB_XDC={"OBS_STATUS": "U"})), adb_kidb.SERIES["nrb"])
    with pytest.raises(ValueError, match="not a number"):
        adb_kidb.parse(_body(_rows("nrb", TGB_XDC={"OBS_VALUE": "<0.1"})), adb_kidb.SERIES["nrb"])


def test_an_ellipsis_is_a_missing_value_not_an_error():
    rows = _rows("nrb")
    rows[0]["OBS_VALUE"] = " … "
    adb_kidb.parse(_body(rows), adb_kidb.SERIES["nrb"])


def _identity_rows(**values: float) -> list[dict[str, str]]:
    base = {
        "NGDPSO_AGR_XGDP_PS": 25.0,
        "NGDPSO_IND_XGDP_PS": 13.0,
        "NGDPSO_SER_XGDP_PS": 62.0,
        "NGDPVA_XDC": 900.0,
        "NGDPTXS_IM_XDC_PS": 100.0,
        "NGDP_XDC": 1000.0,
        "TXG_FOB_XDC": 150.0,
        "TMG_CIF_XDC": 1400.0,
        "TGB_XDC": -1250.0,
        **values,
    }
    return [{"INDICATOR": k, "TIME_PERIOD": "2024", "OBS_VALUE": str(v)} for k, v in base.items()]


def test_identities_hold_on_consistent_figures():
    adb_kidb.check_identities(_identity_rows())


@pytest.mark.parametrize(
    "broken, message",
    [
        ({"NGDPSO_SER_XGDP_PS": 61.0}, "sector shares"),
        ({"NGDP_XDC": 1010.0}, "GVA \\+ net taxes"),
        ({"TGB_XDC": -1200.0}, "trade balance"),
    ],
)
def test_identities_fail_on_inconsistent_figures(broken, message):
    with pytest.raises(ValueError, match=message):
        adb_kidb.check_identities(_identity_rows(**broken))


def test_request_url_matches_the_api_shape():
    url = adb_kidb.request_url(["A_X", "B_Y"], 2026)
    assert url == (
        "https://kidb.adb.org/api/v5/sdmx/data/ADB,DF_KIDB/A.A_X+B_Y.NEP"
        "?version=2.1&format=sdmx-csv&startPeriod=2000&endPeriod=2026"
    )

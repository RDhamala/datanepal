"""The land-cover counter, on a raster small enough to count by hand.

The real rasters need a sign-in and are gigabytes, so this builds a 12 x 12
geographic GeoTIFF with two square polygons over it and checks every way the
counter could be quietly wrong: a pixel counted twice or by its corner, a
nominal 900 m2 where the ellipsoid says otherwise, nodata folded into a class,
and an unknown value (a misread legend) slipping into nodata.
"""

from __future__ import annotations

import pytest

np = pytest.importorskip("numpy")
rasterio = pytest.importorskip("rasterio")
pytest.importorskip("pyproj")

from pyproj import Geod  # noqa: E402
from rasterio.transform import from_origin  # noqa: E402

from ingestion.sources import frtc_landcover as lc  # noqa: E402

CELL = 0.00027  # the NLCMS grid, about 30 m
WEST, NORTH = 85.0, 28.0


def _square(col0: int, row0: int, n: int) -> dict:
    """A polygon covering exactly n x n pixels from (col0, row0)."""
    x0, y0 = WEST + col0 * CELL, NORTH - row0 * CELL
    x1, y1 = x0 + n * CELL, y0 - n * CELL
    return {"type": "Polygon", "coordinates": [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]]}


def _write(path, values, nodata=255):
    with rasterio.open(
        path,
        "w",
        driver="GTiff",
        width=values.shape[1],
        height=values.shape[0],
        count=1,
        dtype="uint8",
        crs="EPSG:4326",
        transform=from_origin(WEST, NORTH, CELL, CELL),
        nodata=nodata,
    ) as dst:
        dst.write(values.astype("uint8"), 1)


def _pixel_area(row: int) -> float:
    top = NORTH - row * CELL
    lons = [WEST, WEST + CELL, WEST + CELL, WEST]
    lats = [top, top, top - CELL, top - CELL]
    return abs(Geod(ellps="WGS84").polygon_area_perimeter(lons, lats)[0])


@pytest.fixture
def grid():
    values = np.full((12, 12), 7)  # cropland everywhere
    values[0:4, 0:4] = 4  # forest in the first polygon
    values[0, 0] = 255  # one nodata pixel inside it
    values[10:12, 10:12] = 1  # water outside both polygons
    return values


SHAPES = [("NP0101101", _square(0, 0, 4)), ("NP0101102", _square(4, 4, 4))]


def test_every_pixel_counts_once_by_true_area(tmp_path, grid):
    _write(tmp_path / "lc_2000.tif", grid)
    result = lc.summarise(tmp_path / "lc_2000.tif", SHAPES)
    areas = result["areas"]

    forest_expected = sum(_pixel_area(r) * (3 if r == 0 else 4) for r in range(4))
    assert areas[1, 4] == pytest.approx(forest_expected, rel=1e-9)
    assert areas[1, 0] == pytest.approx(_pixel_area(0), rel=1e-9)  # nodata kept apart
    assert areas[1, 7] == 0
    assert areas[2, 7] == pytest.approx(sum(_pixel_area(r) * 4 for r in range(4, 8)), rel=1e-9)
    # Everything, inside and out, adds up to the whole grid exactly once.
    whole = sum(_pixel_area(r) * 12 for r in range(12))
    assert areas.sum() == pytest.approx(whole, rel=1e-9)
    # And a pixel is not the nominal 900 m2: at 28N it is about 30 x 26.5 m.
    assert 780 < _pixel_area(0) < 820


def test_unknown_values_fail_rather_than_hide(tmp_path, grid):
    grid[4:8, 4:8] = 12  # a legend with a twelfth class, or one shifted by one
    _write(tmp_path / "lc_2000.tif", grid)
    result = lc.summarise(tmp_path / "lc_2000.tif", SHAPES)
    assert result["unknown_values"] == [12]
    with pytest.raises(ValueError, match="outside 1-11"):
        lc.rows_for_year(2000, result, [p for p, _ in SHAPES])


def test_rows_keep_nodata_and_outside_apart():
    areas = np.zeros((3, lc.N_BUCKETS))
    areas[1, 1:] = 1e6  # every class present inside
    areas[2, 4] = 2e6
    areas[1, 0] = 10.0  # a little nodata inside
    areas[0, 1] = 5.0  # water just outside every polygon
    areas[0, 0] = 9e9  # the raster's frame: not reported
    result = {"areas": areas, "unknown_area": 0.0, "unknown_values": [], "nodata": 255}
    rows = lc.rows_for_year(2000, result, ["NP0101101", "NP0101102"])
    assert {"pcode": "NP0101101", "year": 2000, "class_value": None, "area_m2": 10.0} in rows
    assert {"pcode": None, "year": 2000, "class_value": 1, "area_m2": 5.0} in rows
    assert not any(r["pcode"] is None and r["class_value"] is None for r in rows)


def test_a_partial_file_fails():
    areas = np.zeros((2, lc.N_BUCKETS))
    areas[1, 1:] = 1.0
    areas[1, 0] = 1.0  # nodata is a twelfth of the place
    result = {"areas": areas, "unknown_area": 0.0, "unknown_values": [], "nodata": 255}
    with pytest.raises(ValueError, match="nodata"):
        lc.rows_for_year(2000, result, ["NP0101101"])


def test_the_folder_needs_every_year_once(tmp_path):
    for year in range(2000, 2022):  # 2022 missing
        (tmp_path / f"Nepal_LandCover_{year}.tif").touch()
    with pytest.raises(ValueError, match="no raster for 2022"):
        lc.rasters(tmp_path)
    (tmp_path / "Nepal_LandCover_2022.tif").touch()
    assert len(lc.rasters(tmp_path)) == 23

"""Land cover of every local unit and protected area, 2000-2022 -- FRTC via ICIMOD.

Source: https://rds.icimod.org/metadata/073f1390-3b0e-4320-8446-8466ad118c59
Licence: CC BY 4.0 (the record's "Access & Use Constraints")
Publisher: Forest Research and Training Centre (FRTC), Government of Nepal,
from the National Land Cover Monitoring System built with ICIMOD.

One classified 30 m raster per year, eleven classes. We do not copy FRTC's
statistics: FRTC rescales to its own 147,516 km2 outline and publishes no
P-codes. Instead this step counts the pixels inside each of COD-AB's 775
level-3 polygons -- the 753 local units and 22 protected-area pieces, which
tile Nepal without overlap -- so every row carries its P-code by construction
(ADR-0024).

How a pixel is counted:

- **One polygon each.** A pixel belongs to the polygon containing its centre
  (rasterize with all_touched=False). Districts and provinces are sums of
  their level-3 pieces downstream, never intersected separately, which is what
  makes the hierarchy reconcile exactly.
- **By its true area.** A 0.00027 degree cell is about 30 x 26.5 m at 28N and
  shrinks 4% between the Terai and the northern border, so each pixel is
  weighted by its area on the WGS84 ellipsoid, never a nominal 900 m2. A
  projected raster is weighted by the projection's areal scale at the pixel
  centre instead. The raster is never resampled: resampling a categorical
  map changes the class counts.
- **In blocks.** About 450 million pixels a year never sit in memory at once.

The rasters need an ICIMOD sign-in to download, so this connector reads a
local folder named by DATANEPAL_LANDCOVER_DIR and never the network for them.
Only the COD-AB geometry is fetched, at full resolution: hdx_boundaries
simplifies by 0.0015 degrees (about 150 m), far coarser than the grid. The
rasters are never stored; the output, about 230,000 rows, is committed as a
snapshot, which CI and the monthly refresh replay. When FRTC releases more
years, download them and re-run with --write-snapshots.

The failure to fear is a misread class value -- a 0-based palette, a
reordered legend. It would reconcile perfectly and be wholly wrong. The guards
here reject unknown values; assert_land_cover_matches_frtc_national compares
the national shares with FRTC's own report.
"""

from __future__ import annotations

import io
import json
import logging
import os
import re
import zipfile
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import dlt

from ingestion.sources import hdx_boundaries
from ingestion.sources.hdx_admin import legacy_pcode

logger = logging.getLogger(__name__)

FOLDER_VARIABLE = "DATANEPAL_LANDCOVER_DIR"

YEARS = range(2000, 2023)

# FRTC's pixel values (NLCMS report 2020-2022, and the RDS record).
CLASSES = {
    1: "water_body",
    2: "glacier",
    3: "snow",
    4: "forest",
    5: "riverbed",
    6: "built_up_area",
    7: "cropland",
    8: "bare_soil",
    9: "bare_rock",
    10: "grassland",
    11: "other_wooded_land",
}
N_BUCKETS = 12  # 0 = no data, then the eleven classes

# 775 = 753 local units + 22 protected-area pieces (type digit 5).
EXPECTED_POLYGONS = 775
EXPECTED_PROTECTED = 22

# Rows read at a time. At about 30,000 columns this is 60 million pixels: a
# uint16 label grid of 120 MB and a float area vector per row.
BLOCK_ROWS = 2048

# Above this, an unknown pixel value is a legend we have misread, not edge noise.
MAX_UNKNOWN_SHARE = 0.001
# Above this, nodata inside Nepal means a broken or partial file.
MAX_NODATA_SHARE = 0.005


# ------------------------------------------------------------------ inputs
def folder() -> Path:
    """The folder of downloaded rasters, or an error saying how to get them."""
    value = os.environ.get(FOLDER_VARIABLE)
    if not value:
        raise RuntimeError(
            f"{FOLDER_VARIABLE} is not set. Download the yearly GeoTIFFs of 'Land cover "
            "of Nepal' from rds.icimod.org (sign-in needed) into one folder and point "
            f"{FOLDER_VARIABLE} at it."
        )
    path = Path(value).expanduser()
    if not path.is_dir():
        raise RuntimeError(f"{FOLDER_VARIABLE}={value} is not a folder")
    return path


def rasters(path: Path) -> dict[int, Path]:
    """One GeoTIFF per year, 2000-2022, found by the year in its file name."""
    found: dict[int, list[Path]] = {}
    for file in sorted(path.rglob("*")):
        if file.suffix.lower() not in (".tif", ".tiff"):
            continue
        years = {int(y) for y in re.findall(r"(?<!\d)(20[0-2]\d)(?!\d)", file.name)}
        years &= set(YEARS)
        if len(years) == 1:
            found.setdefault(years.pop(), []).append(file)
    problems = []
    if missing := [y for y in YEARS if y not in found]:
        problems.append(f"no raster for {', '.join(map(str, missing))}")
    if doubled := {y: [f.name for f in fs] for y, fs in found.items() if len(fs) > 1}:
        problems.append(f"more than one raster for a year: {doubled}")
    if problems:
        raise ValueError(f"Land cover folder {path}: " + "; ".join(problems))
    return {y: fs[0] for y, fs in sorted(found.items())}


def polygons(archive: bytes | None = None) -> list[tuple[str, dict]]:
    """COD-AB's 775 level-3 polygons at full resolution, as (pcode, geometry)."""
    data = archive if archive is not None else hdx_boundaries._archive_bytes()
    with zipfile.ZipFile(io.BytesIO(data)) as zf:
        name = next((n for n in zf.namelist() if n.endswith("npl_admin3.geojson")), None)
        if name is None:
            raise RuntimeError("npl_admin3.geojson not found in the COD-AB archive")
        features = json.loads(zf.read(name))["features"]
    out = [(legacy_pcode(f["properties"].get("adm3_srcid"), 3), f["geometry"]) for f in features]
    codes = [p for p, _ in out]
    protected = sum(p[6] == "5" for p in codes)
    if len(set(codes)) != EXPECTED_POLYGONS or len(codes) != EXPECTED_POLYGONS:
        raise ValueError(f"COD-AB level 3: {len(codes)} polygons, expected {EXPECTED_POLYGONS}")
    if protected != EXPECTED_PROTECTED:
        raise ValueError(f"COD-AB level 3: {protected} protected areas, expected 22")
    return out


# ---------------------------------------------------------------- counting
def _bounds(geometry: dict) -> tuple[float, float, float, float]:
    xs: list[float] = []
    ys: list[float] = []

    def walk(c: Any) -> None:
        if isinstance(c[0], (int, float)):
            xs.append(c[0])
            ys.append(c[1])
        else:
            for part in c:
                walk(part)

    walk(geometry["coordinates"])
    return min(xs), min(ys), max(xs), max(ys)


def _reproject(geometry: dict, transformer: Any) -> dict:
    """The same GeoJSON geometry with every vertex passed through `transformer`."""

    def walk(c: Any) -> Any:
        if isinstance(c[0], (int, float)):
            return list(transformer.transform(c[0], c[1]))
        return [walk(part) for part in c]

    return {"type": geometry["type"], "coordinates": walk(geometry["coordinates"])}


def _row_areas(src: Any, row0: int, rows: int):
    """Area in m2 of every pixel in rows [row0, row0+rows), as a 2-D array.

    Geographic: one area per row, from the ellipsoid. Projected: the nominal
    cell area divided by the projection's areal scale at each pixel centre.
    """
    import numpy as np
    from pyproj import CRS, Geod, Proj, Transformer

    crs = CRS.from_user_input(src.crs)
    t = src.transform
    if t.b != 0 or t.d != 0:
        raise ValueError("land cover raster is rotated; refusing to guess pixel areas")
    width = src.width

    if crs.is_geographic:
        geod = Geod(ellps="WGS84")
        x0, dx, dy = t.c, t.a, t.e
        tops = t.f + dy * np.arange(row0, row0 + rows)
        areas = np.empty(rows)
        for i, top in enumerate(tops):
            lons = [x0, x0 + dx, x0 + dx, x0]
            lats = [top, top, top + dy, top + dy]
            areas[i] = abs(geod.polygon_area_perimeter(lons, lats)[0])
        return np.broadcast_to(areas[:, None], (rows, width))

    nominal = abs(t.a * t.e)
    cols = np.arange(width) + 0.5
    lines = np.arange(row0, row0 + rows) + 0.5
    xs = t.c + t.a * cols
    ys = t.f + t.e * lines
    gx, gy = np.meshgrid(xs, ys)
    to_lonlat = Transformer.from_crs(crs, "EPSG:4326", always_xy=True)
    lon, lat = to_lonlat.transform(gx, gy)
    factors = Proj(crs).get_factors(lon, lat)
    return nominal / np.asarray(factors.areal_scale)


def summarise(path: Path, shapes: list[tuple[str, dict]]) -> dict[str, Any]:
    """Area in m2 by (polygon index + 1, bucket) for one raster.

    Index 0 is outside every polygon; bucket 0 is nodata or any unknown value.
    Also returns how much area carried an unknown value, so a misread legend
    fails instead of hiding in bucket 0.
    """
    import numpy as np
    import rasterio
    from pyproj import CRS, Transformer
    from rasterio.features import rasterize
    from rasterio.windows import Window
    from rasterio.windows import transform as window_transform

    with rasterio.open(path) as src:
        if src.count != 1:
            raise ValueError(f"{path.name}: {src.count} bands, expected one")
        crs = CRS.from_user_input(src.crs)
        nodata = src.nodata
        if not crs.equals(CRS.from_epsg(4326)):
            to_raster = Transformer.from_crs("EPSG:4326", crs, always_xy=True)
            shapes = [(p, _reproject(g, to_raster)) for p, g in shapes]
        boxes = [_bounds(g) for _, g in shapes]

        n_labels = len(shapes) + 1
        totals = np.zeros(n_labels * N_BUCKETS)
        unknown_area = 0.0
        unknown_values: set[int] = set()

        for row0 in range(0, src.height, BLOCK_ROWS):
            rows = min(BLOCK_ROWS, src.height - row0)
            window = Window(0, row0, src.width, rows)
            wt = window_transform(window, src.transform)
            top, bottom = wt.f, wt.f + wt.e * rows
            lo, hi = min(top, bottom), max(top, bottom)
            todo = [
                (g, i + 1)
                for i, (b, (_, g)) in enumerate(zip(boxes, shapes, strict=True))
                if b[1] <= hi and b[3] >= lo
            ]
            labels = (
                rasterize(
                    todo,
                    out_shape=(rows, src.width),
                    transform=wt,
                    fill=0,
                    all_touched=False,
                    dtype="uint16",
                )
                if todo
                else np.zeros((rows, src.width), dtype="uint16")
            )
            values = src.read(1, window=window).astype("int64")
            area = _row_areas(src, row0, rows)

            known = (values >= 1) & (values <= 11)
            if nodata is not None:
                stray = ~known & (values != int(nodata))
            else:
                stray = ~known & (values != 0)
            if stray.any():
                unknown_values.update(np.unique(values[stray]).tolist()[:20])
                unknown_area += float(area[stray & (labels > 0)].sum())
            bucket = np.where(known, values, 0)

            key = labels.astype("int64") * N_BUCKETS + bucket
            totals += np.bincount(
                key.ravel(),
                weights=np.ascontiguousarray(area).ravel(),
                minlength=n_labels * N_BUCKETS,
            )

    return {
        "areas": totals.reshape(n_labels, N_BUCKETS),
        "unknown_area": unknown_area,
        "unknown_values": sorted(unknown_values),
        "nodata": nodata,
    }


def rows_for_year(year: int, result: dict[str, Any], codes: list[str]) -> list[dict[str, Any]]:
    """Check one year's counts and turn them into raw rows."""
    areas = result["areas"]
    inside = areas[1:]
    nepal = float(inside.sum())
    if nepal <= 0:
        raise ValueError(f"{year}: no pixels fell inside any polygon; wrong CRS or grid?")
    if result["unknown_area"] / nepal > MAX_UNKNOWN_SHARE:
        raise ValueError(
            f"{year}: {result['unknown_area'] / nepal:.2%} of Nepal carries pixel values "
            f"outside 1-11 ({result['unknown_values']}, nodata={result['nodata']}). "
            "The legend has changed or is being misread."
        )
    nodata_share = float(inside[:, 0].sum()) / nepal
    if nodata_share > MAX_NODATA_SHARE:
        raise ValueError(f"{year}: {nodata_share:.2%} of Nepal is nodata; partial file?")
    empty = [codes[i] for i in range(len(codes)) if inside[i, 1:].sum() <= 0]
    if empty:
        raise ValueError(f"{year}: no classified pixels in {', '.join(empty[:10])}")
    seen = [v for v in CLASSES if inside[:, v].sum() > 0]
    if len(seen) != len(CLASSES):
        missing = sorted(set(CLASSES) - set(seen))
        raise ValueError(f"{year}: classes {missing} absent from all of Nepal")

    out: list[dict[str, Any]] = []
    for i, code in enumerate([None, *codes]):
        for bucket in range(N_BUCKETS):
            value = float(areas[i, bucket])
            if code is None and bucket == 0:
                continue  # nodata outside Nepal is the raster's frame
            if value == 0 and bucket == 0:
                continue
            out.append(
                {
                    "pcode": code,
                    "year": year,
                    "class_value": bucket or None,
                    "area_m2": value,
                }
            )
    worst = max(range(len(codes)), key=lambda i: inside[i, 0] / max(inside[i].sum(), 1))
    logger.info(
        "Land cover %d: %.0f km2 inside, nodata %.3f%% (worst %s), %.1f km2 outside",
        year,
        nepal / 1e6,
        nodata_share * 100,
        codes[worst],
        float(areas[0, 1:].sum()) / 1e6,
    )
    return out


@dlt.resource(name="land_cover", write_disposition="replace")
def land_cover() -> Iterator[list[dict[str, Any]]]:
    """Yield one row per polygon, year and class, plus nodata and outside rows."""
    files = rasters(folder())
    shapes = polygons()
    codes = [p for p, _ in shapes]
    for year, path in files.items():
        logger.info("Land cover %d: counting %s", year, path.name)
        yield rows_for_year(year, summarise(path, shapes), codes)


@dlt.source(name="frtc_landcover")
def frtc_landcover_source():
    return [land_cover()]

# ADR-0024: Land cover is counted inside our own boundaries, and every figure is an estimate

**Status:** Proposed · 2026-12-23 · Extends
[ADR-0019](0019-gridded-measurements-on-todays-boundaries.md)

## Context

Nothing on the site says how much of a local government is forest. The only
published figures below province are FRTC's "Forest Cover Maps of Local Levels"
PDFs: about 2015 imagery, names rather than P-codes, no licence statement, and
a host (frtc.gov.np) that timed out on every request we made.

FRTC also publishes the map those figures come from. The *Land cover of Nepal*
record on ICIMOD's Regional Database System
(<https://rds.icimod.org/metadata/073f1390-3b0e-4320-8446-8466ad118c59>, DOI
10.26066/RDS.1972729) holds annual maps for 2000–2022 from the National Land
Cover Monitoring System (NLCMS). Its "Access & Use Constraints" field reads
**"Creative Commons Attribution 4.0 International (CC BY 4.0)"**, and the ISO
19139 record behind the page says the same under `useLimitation`. What the
record and FRTC's 2020–2022 report
(<https://lib.icimod.org/records/35630-n7h21>) establish:

- **Files and years.** One classified raster per year, 2000–2022 (23 years).
  2000–2019 was released in 2022 and 2020–2022 in 2024.
- **Resolution and grid.** 30 m Landsat pixels. The record gives "WGS 1984" as
  the reference system and a bounding box of 80.03–88.169°E, 26.344–30.417°N.
  FRTC computes its own statistics after reprojecting to a Nepal-datum Lambert
  Conformal Conic.
- **Classes.** Eleven, with pixel values: 1 water body, 2 glacier, 3 snow, 4
  forest, 5 riverbed, 6 built-up area, 7 cropland, 8 bare soil, 9 bare rock, 10
  grassland, 11 other wooded land. Each maps to one of six IPCC classes.
- **Accuracy.** 84.97% overall for 2022. Forest has 98.74% user's accuracy and
  86.31% producer's accuracy: what the map calls forest nearly always is
  forest, and about one forest sample in seven was mapped as something else.
  Other wooded land is 32.56% user's accuracy and grassland 40.42%.

**Not verified: the files themselves.** RDS asks for an ICIMOD sign-in before
it lists any download, so file names, sizes, nodata value and the GeoTIFF's
actual CRS are unknown. Account creation is the owner's step.

**robots.txt.** `rds.icimod.org/robots.txt` returns 404, so there are no
restrictions. `www.icimod.org` disallows only `/wp-admin/` and search pages.
`servir.icimod.org` serves a bot challenge rather than a file, and
`frtc.gov.np` timed out. Neither is needed.

Three things make this harder than a table download. The source is pixels, so a
P-code has to come from intersecting them with our boundaries. The series is
noisy from year to year. FRTC's own national table has built-up area going from
143,275 ha in 2021 to 475,877 ha in 2022, more than tripling in one year.
Riverbed falls from 163,989 ha in 2019 to 54,467 ha in 2020, the year the
second release begins, and snow moves by a third between neighbouring years.
And the report says the classifier took **"built-up area layers ... sourced
from Open Street Map"** as an input. Under
[ADR-0007](0007-licensing-boundaries.md), OpenStreetMap is the one source this
project has already refused on licence grounds.

## Decision

**1. We compute the statistics. We do not copy FRTC's.** The ingestion step
summarises the pixels inside each COD-AB polygon: the 753 local units and the
22 protected-area pieces at admin level 3. Those polygons carry their P-code by
construction (`adm3_srcid`), so the join to the spine is exact. No crosswalk
and no names are involved.

**2. Admin level 3 is a partition, and the step relies on that.** In COD-AB,
the 753 local units and the 22 protected-area pieces tile every district
without overlap. Today's export sums to 147,470 km² at level 3, and to the same
figure at district and at province level. So the step labels each pixel with
exactly one level-3 polygon, by the polygon that contains the pixel's centre.
Districts and provinces are sums of their level-3 pieces and are never
intersected separately. A protected area belongs to the district it is in, not
to any local unit, as the census does with institutional population. The
district total then includes Chitwan National Park, and no local government is
credited with its forest.

**3. Every pixel is weighted by its true area, never by a nominal 900 m².** A
0.00027° cell is about 30 × 26.5 m at 28°N, and its area changes by 4% between
the Terai and the northern border. Each pixel row is weighted by its area on
the WGS84 ellipsoid, computed with `pyproj.Geod` from the cell's corners. If
the delivered GeoTIFF turns out to be projected, the same corner computation
applies. The raster is never resampled, because resampling a categorical map
changes the class counts.

**4. The step lives in `ingestion/`, and the rasters are never stored.**
`ingestion/sources/frtc_landcover.py` reads a local folder of the downloaded
GeoTIFFs and the full-resolution COD-AB geometry. It has to run there for three
reasons. `hdx_boundaries` simplifies geometry by 0.004° (about 400 m) before
storing it, which is useless against a 30 m grid. DuckDB and dbt cannot read
rasters. And the rasters are gigabytes that the site never needs, so
aggregation belongs before storage. The step writes one raw table,
`raw_frtc_landcover`, with columns `pcode, year, class_value, area_m2`, plus
`area_m2` for nodata pixels inside the polygon and for classified pixels
outside every polygon. That table is committed as a snapshot under
`ingestion/snapshots/raw/frtc_landcover/` (775 × 23 × 13 rows, about 230,000,
estimated at 1–2 MB). CI and the monthly refresh read the snapshot. Because the
source needs a sign-in, a refresh is a manual re-run when FRTC releases new
years.

**5. Tooling: `rasterio`, `numpy`, `pyproj`.** That means rasterio 1.5.2
(BSD-3-Clause, with cp312 wheels for macOS and manylinux that bundle GDAL,
which is MIT) and pyproj 3.8.0 (MIT). `rasterio.features.rasterize` burns the
775 polygons into a label grid aligned to the land-cover raster. Then one
`numpy.bincount` over (label, class), weighted by row area, gives every unit's
class areas for that year. The work runs in row blocks so that about 450
million pixels a year never sit in memory at once. These would be optional
ingestion dependencies, not core ones. The web build and dbt do not need them.

**6. One indicator, `land_cover_share`, in percent.** It has one new dimension,
`land_cover_class`, with eleven members named as FRTC names them. Values are
published for 860 places: Nepal, 7 provinces, 77 districts, 753 local units and
22 protected areas, each with 11 classes for 23 years. That is about 217,600
observations, against 734,759 today. Areas are not published as an indicator.
They exist in the intermediate model, where the tests below use them. The page
headline is forest, with other wooded land beside it and never added into it.

**7. Status is `estimate`, never `actual`.** Each pixel's class is a model's
prediction, and FRTC's own accuracy table shows systematic disagreement. The
caveats quote the per-class accuracy above, including that forest is more
likely under-mapped than over-mapped. No `observation_intervals` rows are
written: the source gives accuracy nationally, not a standard error per place,
and ADR-0017 says a missing row means none was reported. We do not compute a
bias-adjusted area. That would be a second estimate laid over FRTC's, made by
us.

**8. A change is stated only within one release.** Pages may compare 2000 with
2019, or 2020 with 2022, but never a year in one release with a year in the
other. Built-up area is shown for a year, never as a trend. The release is
recorded as two dataset vintages in the catalog entry.

**9. Today's boundaries for every year.** For years before 2017, COD's level 3
did not yet exist. Land cover is a grid summarised over one fixed set of
polygons, which is the case ADR-0019 covers. `frtc-landcover-npl` joins
`wfp-rainfall-npl` in the exemption list of
`assert_observations_use_places_valid_at_period`, with its reason.

**What the decision refuses.** It refuses FRTC's statistics rescaled to 147,516
km², names as a join key, smoothing the year-to-year noise, a "forest including
OWL" total that FRTC reports but whose two parts have 98% and 33% user's
accuracy, and any value for a place whose pixels are mostly nodata.

## Tests

- **`assert_land_cover_shares_sum_to_100`.** For each place and year, the
  eleven shares sum to 100 within 0.01. The denominator is classified area, so
  nodata is reported separately and never folded into a class.
- **`assert_land_cover_reconciles_up_the_hierarchy`.** For each class and year,
  district area equals the sum of its local units plus its protected-area
  pieces. Province equals the sum of its districts, and Nepal the sum of its
  provinces, exactly, because every level is summed from the same level-3 rows.
- **`assert_land_cover_area_matches_boundaries`.** For every level-3 polygon,
  classified area plus nodata area is within 1% of COD's `area_sqkm`.
  Bhaktapur, the smallest at 6.55 km² or about 8,000 pixels, is the case that
  sets the tolerance. Nodata stays under 0.5% of any unit, and the worst unit
  is printed. Classified area outside every polygon is reported and is expected
  to be small. If it is not, the raster's national outline differs from COD's,
  and that is a finding.
- **`assert_land_cover_matches_frtc_national`** is the external check. Shares
  are unchanged by FRTC's rescaling, so our national shares must match FRTC's
  report, Annex 1, within 0.5 percentage points for each class in 2000, 2019,
  2020, 2021 and 2022. Annex 2's province tables give a second check for 2000
  and 2022. Internal agreement alone would not catch a misread class value.
- **Counts.** Exactly 753 local units, 22 protected-area pieces and 23 years,
  with every one of the eleven classes present for Nepal in every year.

## Alternatives considered

**FRTC's local-level PDFs.** One vintage, names only, an unreachable host and
no licence. Computing from the map gives the same indicator with P-codes and 23
years.

**ESA WorldCover 10 m.** CC BY 4.0, finer and well documented, but it covers
only 2020 and 2021, with an algorithm change between them, and it is not
Nepal's national figure. It would make a good cross-check, not the published
series.

**Fractional pixel coverage (`exactextract`).** It is more exact at polygon
edges, and it is Apache-2.0 licensed. But it is pre-1.0 (0.3.0), and fractions
break the property that every pixel belongs to exactly one unit, which is what
makes the hierarchy test exact. At 30 m, centre assignment errors cancel along
shared borders and cost Bhaktapur about 1% at worst.

**Reprojecting to an equal-area CRS first.** It gets the area right but
resamples a categorical map. Weighting by row area gets the area right without
changing any pixel.

**Publishing areas in km² as well.** That doubles the rows to about 435,000.
Area is the share times the place's published area, and a reader who wants km²
can multiply.

**Publishing four anchor years (2000, 2010, 2019, 2022).** That gives 37,840
rows instead of 217,600 and avoids most of the noise. We rejected it because
the series is the point, and because hiding years FRTC publishes is our edit,
not theirs. It is listed as an open question.

## Consequences

**Good.** Every local government gets a forest share, and so does every
protected area. The figures come from a national authority under CC BY 4.0,
with P-codes by construction. The hierarchy reconciles exactly. The method also
serves the next gridded source, CHIRPS or ERA5, unchanged.

**Costs.** `publish/dist` grows from 57 MB to about 70 MB. That is about 4.5 MB
in `observations.parquet`, 4 MB in `observation_dimensions.parquet` and 5 MB in
history, extrapolated from today's bytes per row and not measured. Every build
worker loads `observations` whole, so this is the largest single dataset yet
after the census. Refresh is manual. The numbers will not match FRTC's
published hectares, because FRTC rescales to 147,516 km² and we use COD's
outline. Shares should agree, and the caveat says why the hectares do not.

**New failure mode.** A misread class value, such as a 0-based palette or a
reordered legend, would produce a perfectly reconciling and wholly wrong table.
The FRTC national test exists for this, and it must stay a hard failure.

**Reversal cost.** Low for the data: one dataset and one dimension, no change
to the observation model. High for the licence: once published under CC BY, a
reuser has relied on it. That is why the OSM question below has to be settled
before anything ships.

## Open questions for the owner

1. **The OSM input.** FRTC's classifier used OpenStreetMap built-up layers as
   one input, and that affects every class through the assemblage order. Our
   reading is that the published raster is FRTC's work, and that the publisher
   states CC BY 4.0 for it, so OSM's share-alike does not propagate. ADR-0007
   was written to make this the owner's call rather than ours. Should we ask
   FRTC or ICIMOD in writing first?
2. **An ICIMOD account** is needed to download the rasters. Creating one, and
   accepting RDS's terms, is yours. The first download settles the file names,
   the nodata value and the CRS, and the record should be re-checked for terms
   the sign-in shows that the public page does not.
3. **All 23 years, or anchor years?** The noise in built-up, snow and riverbed
   argues for fewer years. The forest series, which moves smoothly from 40.0%
   to 43.4%, argues for all of them.
4. **Were 2000–2019 regenerated in the 2024 release?** If they were, the series
   is one release and decision 8 relaxes. If not, the 2019 to 2020 step is a
   method break. Only FRTC can say.
5. **Kalapani–Lipulekh.** FRTC uses the 2020 official area of 147,516 km², and
   COD sums to 147,470 km². If the raster classifies land that no COD polygon
   holds, it is reported, not assigned. Is that the right stance for Darchula?

## Owner's answers, 24 December 2026

1. **Ask first.** Nothing is built or published until FRTC or ICIMOD confirms
   in writing that CC BY 4.0 covers the raster despite the OpenStreetMap input.
   A licence cannot be withdrawn once reusers rely on it, and waiting costs
   only time.
2. **The account** stays the owner's to create, after a reply, since the
   download has no use before then.
3. **All 23 years.** The series is the point, and leaving out years FRTC
   publishes would be our edit. The noisy classes carry a caveat instead.
4. **Asked in the same letter** as question 1.
5. **Still open.**

The status stays Proposed until the reply arrives.

## Later the same day

The owner has spoken to the publisher and considers the licence settled, so
the written reply is no longer needed. Land cover then moved to **phase 2**:
the launch carries only figures that are clean and settled, and these are
model estimates whose built-up class triples in a single year, in a series
that may break between its two releases. The counting step
(`ingestion/sources/frtc_landcover.py`) is written and tested on a synthetic
raster. It reads the rasters from a folder named by `DATANEPAL_LANDCOVER_DIR`,
and every other run replays the committed snapshot. Nothing downstream of the
raw table exists yet. The rasters still need an ICIMOD sign-in. The status
stays Proposed until the dataset is built.

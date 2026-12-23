# Mountain relief on the homepage map

`nepal.avif` (1050 × 612) and `nepal-small.avif` (630 × 367, phones) are light
and shade only, with a transparent background, drawn over the district fills.

- Source: [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/), zoom 8.
  The tiles over Nepal are SRTM and GMTED2010, courtesy of the U.S. Geological
  Survey, both public domain. Credited under Map credits on the About page.
- Made on 2026-12-23. Elevation was placed on the atlas drawing
  (`lib/atlas/districts.json`) with an affine fit to the 77 district boxes, median
  error 0.3 of a drawing unit, then shaded from the north-west. Ground above about
  4,700 m is lightened, and lit slopes above about 3,300 m are warmed to gold, as
  at sunrise. The gold is decoration and carries no figure.
- It is a picture of the land, not a data layer: no figure is read from it.

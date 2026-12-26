# Mountain relief on the maps

`nepal.avif` (1050 × 612) is light and shade only, with a transparent background,
drawn over the district fills of the pictures shown when a link is shared. The
homepage map keeps its dot pattern instead; the owner preferred it.

The other 77 files, one per district (`kathmandu.avif`), do the same for the map of
a district's local governments. Each is 660 px on its longer side.

- Source: [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/), zoom 8
  for Nepal, 10 for the districts, and 11 for the smaller ones.
  The tiles over Nepal are SRTM and GMTED2010, courtesy of the U.S. Geological
  Survey, both public domain. Credited in the map line at the end of the Sources page.
- Made on 2026-12-23. Elevation was placed on the atlas drawing
  (`lib/atlas/districts.json`) with an affine fit to the 77 district boxes, median
  error 0.3 of a drawing unit, then shaded from the north-west. Ground above about
  4,700 m is lightened. A gold light on the peaks was tried and taken out: on a page of
  figures a colour that means nothing misleads.
- Each district picture is placed by fitting the boxes of its local governments in
  `lib/atlas/locals.json` to their published boundaries, within 1.5 units of 600.
  Boxes changed by a cut-out national park are left out of the fit.
- It is a picture of the land, not a data layer: no figure is read from it.

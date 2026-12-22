# Direct seats, 2017–2026

This offline review step reads the CSV and GeoPackage all-year Nepal archives from
[Noah Dasanaike's Small-Area Global Elections dataset](https://sage-elections.com/nepal/).
The upstream publisher is the Election Commission of Nepal. Keep both source ZIPs
outside the repository. Verify redistribution terms before publishing.

Run from the repository root after setup.

```sh
.venv/bin/python scripts/seat_history.py /path/SAGE_Nepal_all_years_csv.zip /path/SAGE_Nepal_all_years_gpkg.zip
```

The local output `warehouse/seat-history.json` joins on DataNepal place ID for
history and on **year and polygon_id** for the actual SAGE polygons in the GeoPackage
(EPSG:3857). Never use row order or assume stable polygon IDs. Reproject to geographic
coordinates before use on the site. Prior party labels are literal, with no inference
of party continuity after alliances or renames.

Only lower-house direct contests count. Shares and margins in percentage points
use the sum of included candidate votes. The Commission snapshot takes precedence
for the 2026 winner and denominator. In Dhanusa 1 (20-1), the archive contains an
additional 29,863 RSP votes. Exclude this exact entry and verify the remaining
41,328 votes and certified winning party and count. Stop on any new mismatch.
These checks do not independently certify the earlier results or runners-up.

The only person fields retained for review are public ballot names alongside party,
votes, share and winner for up to three leaders. Do not commit this artifact.
Keep this review file outside the public pipeline pending the publication policy
update and verification of the source licence. No voter or biographical data.

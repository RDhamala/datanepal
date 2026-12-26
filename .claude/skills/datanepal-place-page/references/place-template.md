# Place page template — as implemented

One template draws all 838 place pages: `web/components/place/PlaceProfile.tsx`.
The route files under `web/app/(en)/np/` only find the place and hand it over.
Read the comment at the top of the template before changing it.

## Section order

1. `LocalOverview` — name, map, switcher, headline figures and measure list
2. Topic sections — census sections from `PlaceProfile` and `CensusSections`,
   then budgets, wards and what each dataset brings from
   `web/datasets/<name>/sections.tsx`, sorted by `order`
3. Places — the ones inside this place, or beside it for a local government
4. All topics — Nepal's page only
5. Sources, then `CiteThis`

The section links list what is actually rendered, never a fixed list.

## What varies by level, and what doesn't

- **Varies**: Nepal has no parent to compare with, a local government has no
  children, and only a local government has wards. Some datasets stop at a
  level: election results at district, food prices at places with a priced town.
- **Doesn't vary**: the components, the order, the colours and type, the
  comparison with parent and Nepal, and how sources are shown.

## Adding a section

A new dataset adds its section in its own folder: `placeSections` in
`web/datasets/<name>/sections.tsx`, with an `order` and a `shows` rule. The types
are in `web/lib/registry.ts`. Do not edit the route files, and do not add a list
of datasets to the template
([ADR-0022](../../../../docs/adr/0022-a-dataset-owns-its-files.md)).

Page weight is budgeted. Run `npm run budget` after the build.

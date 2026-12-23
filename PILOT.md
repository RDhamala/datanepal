# DataNepal pilot

Visitors can send one fixed answer from the form on the About page. Feedback in
every page's footer opens it, and so does a shared link to `/about/#pilot`.
The optional checkbox enables search and profile counts for the current tab. It
starts off. Do Not Track and Global Privacy Control suppress optional counts.
Explicit feedback works independently.

## Enable collection

1. `web/wrangler.jsonc` binds the D1 database `datanepal-pilot` as `PILOT_DB`
   in production, and `datanepal-pilot-preview` in branch previews so trying the
   form there never adds to the real totals. Both hold the table in `pilot.sql`.
   While that file exists, Pages ignores bindings and variables set in its
   dashboard.
2. To use another database, create it, run `pilot.sql` in its D1 console, change
   the id in that file and deploy. Both project roots (repository and web) have
   an entry point for the Pages Function, but the bindings are read only when
   the project root is `web`, as it is now.
3. Open `/about/#pilot`, send an answer and verify a 204 from POST
   `/api/pilot`. A missing binding or table returns 503. There is no offline
   queue and no success message on failure. A GET to `/api/pilot` reads the
   table without counting and answers 204 or 503; the daily watchdog
   (`.github/workflows/watchdog.yml`) uses it, and fails on a 503 unless the
   repository variable `PILOT_EXPECTED` is set to `false`.
4. In D1, read the totals with the query below. At pilot end, export the totals
   if needed, clear the table, remove the binding and pilot UI, and set
   `PILOT_EXPECTED` to `false`.

```sql
SELECT page, event, total FROM pilot_counts ORDER BY page, total DESC;
```

## Interpretation

- Feedback counts submissions. Repeat submissions are possible. This public
  endpoint is for qualitative pilot signals, not a verified poll.
- Search counters record selected result categories and explicitly submitted
  empty results. A query that produces no selection or submission is invisible.
- Profile counters cover switched views and opened indicator rows. Rank
  direction and interpretation can be assessed with the comparison feedback option.
- The only client storage added is the tab consent flag. No free text, search
  strings, full URLs, identifiers, request logs or individual events are stored
  by the application. Cloudflare processes network requests separately. Keep
  request tracing off and avoid logging request bodies or headers.
- No public reporting route. Use the private D1 console. Counts cannot identify
  unique users, sessions, or abandonment paths. Existing Cloudflare Web Analytics
  remains separate.

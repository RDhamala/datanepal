# DataNepal pilot

Visitors can send one fixed answer from Feedback in the footer. Share a link
ending in `#pilot` to open it directly. The optional checkbox enables search
and profile counts for the current tab. It starts off. Do Not Track and Global
Privacy Control suppress optional counts. Explicit feedback works independently.

## Enable collection

1. Create a dedicated Cloudflare D1 database. Run `pilot.sql` in the D1 console.
2. Bind that database as `PILOT_DB` in the production Pages project and redeploy.
   Leave previews unbound or give them a separate test database. Both project
   roots (repository and web) have an entry point for the same Pages Function.
3. Open a page with `#pilot`, send an answer and verify a 204 from POST
   `/api/pilot`. A missing binding or table returns 503. There is no offline
   queue and no success message on failure. A GET to `/api/pilot` reads the
   table without counting and answers 204 or 503; the daily watchdog
   (`.github/workflows/watchdog.yml`) uses it, and reports a 503 only while
   `PILOT_DB` is meant to be bound (repository variable `PILOT_EXPECTED`).
4. In D1, read the totals with the query below. At pilot end, export the totals
   if needed, clear the table and remove the binding and pilot UI.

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

# DataNepal production release

## Before merging

- Review the web, scope and build jobs for the current PR commit. Check data warnings and confirm the affected series are withheld or documented.
- Inspect the responsive-qa artifact from the PR run. It contains the first 2,400 CSS pixels at most of each page at 375 and 1440 px, kept for seven days. The build also measures the main readers and two place profiles at 360 and 768 px.
- For a local run use Node 22 in web/ with the repository's committed publish/dist and quality inputs. Leave DESIGN_LAB and CF_PAGES_BRANCH unset.

```sh
npm ci
npm run check
npm run build
QA_SCREENSHOTS="$(mktemp -d)" npm run targets
npm run budget
```

On a phone and with keyboard only, check search, skip-map navigation, the Kathmandu district and local selections, Simkot, reset and a copied place link. Verify labels, focus visibility and that only the intended chart or table scrolls horizontally. Filter Indicators to district. Compare literacy in History and Table, reopen a 2011 link and verify the citation. Filter Sources and open a dataset link from another page. Check long names and readable contrast with the OS dark preference enabled.

## Release and smoke test

Cloudflare Pages should track main, with root web, Node 22, lockfile installation, build command npm run build and output out. Keep DESIGN_LAB unset. Branch previews include experimental pages and are unsuitable for promotion. Keep the generated _headers and _redirects. Confirm the Pages project watches changes to shared data outside web/ as well.

Merging can deploy automatically. Check the Pages build against the **merge commit**, then run from web/ with the full deployed SHA. Pages supplies CF_PAGES_COMMIT_SHA at build time.

```sh
node scripts/check-live.mjs https://datanepal.org "$(git rev-parse origin/main)"
```

Use a freshly fetched origin/main or substitute the exact deployed commit. The check reads eight public pages, verifies their revision and content, requests referenced scripts and styles, and checks the missing-page response and Sources redirect. Repeat the device checks on production. Record the deployment ID and last known good ID.

The verify-production job on main runs this check after the web build. It reads the public origin without Cloudflare credentials and allows time for Pages to finish. A green PR checks the export only. Confirm the production job on the merge commit before treating the release as live.

## Rollback

If core routes, data or interactions fail, restore the previous known-good production deployment in Cloudflare Pages. Run the smoke checks against that revision (use manual checks for builds predating revision metadata). Revert the faulty merge through a reviewed PR before the next production build. Keep the site and its committed data together.

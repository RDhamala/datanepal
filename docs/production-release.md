# DataNepal production release

## Before merging

- Review the web, scope and build jobs for the current PR commit. Check data warnings and confirm the affected series are withheld or documented.
- Inspect the responsive-qa artifact from the PR run. It contains the first 2,400 CSS pixels at most of each page at 375 and 1440 px, kept for seven days. The build also measures the main readers and two place profiles at 360 and 768 px.
- For a local run use Node 22 in web/ after `make data`. Leave DESIGN_LAB and CF_PAGES_BRANCH unset.

```sh
npm ci
npm run check
npm run build
QA_SCREENSHOTS="$(mktemp -d)" npm run targets
npm run budget
```

On a phone and with keyboard only, check search, skip-map navigation, the Kathmandu district and local selections, Simkot, reset and a copied place link. Verify labels, focus visibility and that only the intended chart or table scrolls horizontally. Filter Indicators to district. Compare literacy in History and Table, reopen a 2011 link and verify the citation. Filter Sources and open a dataset link from another page. Check long names and readable contrast with the OS dark preference enabled.

## Release and smoke test

Cloudflare Pages should track `live`, the branch CI writes after a merge passes its checks, with root web, Node 22, lockfile installation, build command npm run build and output out. Keep DESIGN_LAB unset. Branch previews include experimental pages and are unsuitable for promotion. Keep the generated _headers and _redirects.

The free Pages plan allows 500 builds a month, and a build that fails or shows nothing new still uses one. Settings on the Pages project, under Settings > Build, keep builds for changes readers can see:

- **Build watch paths**: include `*`. Every commit on `live` is one to deploy: scripts/publish_live.sh writes none when a merge changes nothing the site is made from. The verify-production workflow reads the same list of paths, and a test holds the two together.
- **Branch control > Preview branch**: Custom branches, include `preview/*`. A branch gets a preview only when its name asks for one. Pull requests from forks never had previews.

A merge deploys itself once its checks on main pass. The Pages build shows a generated commit named "Site built from" and the main commit; check the site against that **main commit**, then run from web/ with the full deployed SHA. The site reads it from web/source-revision.txt.

```sh
node scripts/check-live.mjs https://datanepal.org "$(git rev-parse origin/main)"
```

Use a freshly fetched origin/main or substitute the exact deployed commit. The check reads eight public pages, verifies their revision and content, requests referenced scripts and styles, and checks the missing-page response and Sources redirect. Repeat the device checks on production. Record the deployment ID and last known good ID.

The verify-production workflow runs this check once CI on main passes. When a merge changes nothing the site is built from, nothing is deployed and it accepts the last revision that was. It reads the public origin without Cloudflare credentials and waits up to about 17 minutes for Pages. A green PR checks the export only. Several merges close together share one CI run and one deploy, so confirm the newest production check, for your merge commit or a later one, before treating the release as live.

## Rollback

If core routes, data or interactions fail, restore the previous known-good production deployment in Cloudflare Pages. Run the smoke checks against that revision (use manual checks for builds predating revision metadata). Revert the faulty merge through a reviewed PR before the next production build. Keep the site and its committed data together.

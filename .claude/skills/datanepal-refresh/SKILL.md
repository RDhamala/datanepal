---
name: datanepal-refresh
description: Use when the monthly "Refresh data" GitHub Action or the CI workflow fails, when asked whether the refresh is working or to "fix the refresh", when triggering a refresh by hand, when reviewing the automated "Refresh published data" pull request before it merges, when editing anything in .github/workflows/, or when a scheduled run simply did not happen. Owns the operation of the pipeline in GitHub Actions -- triggers, tokens, repository settings, diagnosing a failed run, and reading a refresh's data diff. datanepal-build-publish owns running the same chain locally; datanepal-data-quality owns what the tests assert.
---

# DataNepal refresh and CI

Two workflows run the pipeline. The refresh ingests every source from the
network, so it fails when an upstream changes -- which is most of what goes
wrong here. CI ingests from the network too, except the three slow sources
(NSO census, FCGO and MoF PDFs): those replay Parquet copies in
`ingestion/snapshots/raw/` that the refresh writes from its live load
(`ingestion/snapshot.py`). A PR that edits one of those connectors no longer
matches the snapshot's fingerprint and ingests it live; `make snapshots`
re-records it.

Both runs pass `--fallback` (`ingestion/fallback.py`): a source that is down,
or still going after 15 minutes, loads its last good copy from the same
directory, keeping its real retrieval date. A source that answers with
something *wrong* -- a 404, a failed shape guard -- still stops the run, and so
does one whose connector or `ingestion/http.py` has changed since its copy was
recorded; the next good refresh records a new one.

**A green refresh may have kept an old copy.** The run warns and names the
source in its summary, and the PR body says so too. Run the refresh again within
two weeks: `scripts/watchdog.py` fails every day once a published source is more
than 45 days old, about a fortnight after the monthly refresh that missed it.

| Workflow | Trigger | What it does |
|---|---|---|
| `ci.yml` | push to `main`, every PR, `workflow_dispatch` | `build`: ingest all (slow sources from snapshots), `dbt build`, revisions (not committed), pytest, export, manifest checks. `data`: builds what the site publishes from committed copies (`make data`), and every job below uses it. `site`: typecheck, lint, vitest, `next build`, page/sitemap checks. `places` (pull requests only): opens and uses all 830 place pages, one job per width. `web`: the required check, which passes only when those two do |
| `verify-production.yml` | CI passing on `main`, `workflow_dispatch` | waits up to 17 minutes for Pages, then checks datanepal.org serves the commit |
| `refresh-data.yml` | cron `17 3 3 * *` (3rd of the month), `workflow_dispatch` | the same chain, live, then commits `history` + `ingestion/snapshots/raw` to `data/refresh-YYYY-MM-DD`, opens a PR, dispatches `ci.yml` on it, enables auto-merge |

`main` requires the `build` and `web` checks. Nothing reaches the site except
through a commit on `main` whose checks passed: `publish-live` then puts it,
with its export, on the `live` branch that Cloudflare Pages builds. There are no
deploy credentials anywhere in this repo, and adding a PAT or deploy key to
work around a GitHub limitation is not an option -- find the token-free path.

## The refresh's chain of dependencies

Every link below has broken at least once. When "the refresh isn't working",
walk it in order:

1. **The schedule fires.** GitHub disables scheduled workflows after 60 days
   without repository activity, silently (`state: disabled_inactivity`).
   Check `gh workflow list --all`; `gh workflow enable "Refresh data"` restores
   it. A manual dispatch also fails with "could not find any workflows" while
   it is disabled.
2. **Ingestion succeeds.** Upstream faults and shape changes -- see
   diagnosis below.
3. **dbt build and export succeed.** Usually a consequence of 2, or of a
   dependency moving (see below).
4. **The PR can be opened.** Repository setting: Settings → Actions →
   General → Workflow permissions → "Allow GitHub Actions to create and approve
   pull requests". Off by default. Check it with
   `gh api repos/RDhamala/datanepal/actions/permissions/workflow` →
   `can_approve_pull_request_reviews: true`. Changing it is the owner's call,
   not yours; ask, and note that the section has its own Save button. While it
   is off the run still succeeds: it leaves the tested data on its branch, with a
   warning and a link in the run summary for opening the PR by hand. Links 5-7
   then do not run, so nothing reaches the site until someone opens that PR and
   merges it.
5. **The PR gets checks.** Events caused by `GITHUB_TOKEN` start no workflows,
   with two exceptions: `workflow_dispatch` and `repository_dispatch`. So the
   PR the job opens gets no `build`/`web` of its own; the job dispatches
   `ci.yml` on the branch, whose checks land on the same commit. That needs
   `actions: write` in the workflow's permissions and `workflow_dispatch:` in
   `ci.yml`'s triggers -- remove either and auto-merge waits forever while the
   job reports success.
6. **Auto-merge completes.** Requires "Allow auto-merge" on the repository.
7. **The merge is published.** A merge by `GITHUB_TOKEN` starts no push run, so
   the `land` job waits for it and dispatches `ci.yml` on main, whose
   `publish-live` job writes the `live` branch Cloudflare deploys. If the data
   merged but the site did not move, run the CI workflow on main by hand.

Links 4-6 were added in October 2026 and first exercised on 2026-12-15, two
months later, because links 1-2 had been failing. A step that has never run is
not known to work; say so when reporting.

If you refresh by hand, commit `ingestion/snapshots/raw` with `history` (`make ingest` writes it). Otherwise the copies fall behind the
site, and `publish.retrieval` will stop a later refresh that has to use one.

## Diagnosing a failed run

```bash
gh run list --repo RDhamala/datanepal --workflow "Refresh data" --limit 5
gh run view <id> --repo RDhamala/datanepal --log-failed | tail -80
```

Then classify before fixing -- the fix differs completely:

- **Transient upstream fault** (timeout, 5xx, truncated download). Connectors
  go through `ingestion/http.py`, which retries these with backoff and honours
  `Retry-After`. `get_archive` also retries a zip that downloads but does not
  open (`BadZipFile`) -- the 2026-11-03 failure. If a new kind of transient
  fault got through, extend `_is_transient`; do not add a retry loop in a
  connector. Once the retries are spent the source's copy is used, so this
  class only fails the run when there is no usable copy.
- **Upstream changed shape.** A connector's shape guard fails loudly, as it
  should. Read the new upstream format before touching code -- download it and
  look. The COD-AB case (2026-12-08) is the template: P-codes moved from
  `admN_pcode` to `admN_srcid` and centroids moved to a separate points layer.
  The fix followed the data to its new place and kept every count assertion;
  it did not relax a guard to make the error go away. If identifiers move,
  `datanepal-geography` applies.
- **A dependency moved.** CI resolves fresh each run, so an unpinned upper
  bound bites without any change here. DuckDB 2.0.1 removed `x -> expr`
  lambdas (use `lambda x: expr`) and the pin is now `duckdb>=1.3,<2`; dbt is
  pinned below 1.10. Reproduce with the exact version CI used -- read it from
  the run log, and check the whole version string rather than a truncated
  column.
- **The repo or GitHub side** (permissions, settings, disabled schedule) --
  the chain above.

Reproduce locally before claiming a fix: `make ingest` (or
`.venv/bin/python -m ingestion.run --source <name>` for one connector -- it
takes `--source`, not a bare name) then `make build && make publish`, with the
proxy variables from `CLAUDE.md` set.

Never re-run a failed refresh blindly hoping it passes. If it was transient and
already retried, a re-run is fine; say that is what you are doing.

## Triggering a refresh by hand

`gh workflow run "Refresh data" --repo RDhamala/datanepal --ref main`. It hits
every upstream and, if anything changed, opens a PR that merges itself once
checks pass, or leaves a branch if Actions may not open one (link 4) -- an outward-facing action, so confirm with the user first. If the
data has not changed since the last refresh, the job exits with
"No data changes" and opens nothing; that is success.

## Reviewing a refresh PR

Auto-merge means nobody has to, but when asked -- or when a refresh follows an
upstream format change -- read what moved rather than trusting green checks.
Tests prove internal agreement; a refresh can pass them and still have lost a
cohort. The diff is Parquet, so compare tables, not bytes:
[`references/reviewing-a-refresh.md`](references/reviewing-a-refresh.md) has
the queries.

What to expect and what to question:

- **Counts unchanged:** 7 / 77 / 753 places, 22 protected areas, the census
  totals. Any change here is a finding, not a refresh.
- **World Bank:** some values added (new year), some revised. Expected.
- **COD-AB revision:** areas and geometry change; names, slugs and place_ids
  should not.
- **Revision history:** new rows only where `value_numeric`, `value_text` or
  `status` changed. Thousands of new revisions on an unchanged source mean the
  pipeline went non-deterministic.
- **Byte-only changes:** Parquet files re-written with identical rows are
  normal; `manifest.json` records byte sizes, so they are committed together.

## Editing the workflows

- Keep the explanatory comments; they are why each step exists, and most
  record an incident.
- Action versions: keep them on a current major (Node 24 since PR 16).
- A step that depends on a repository setting gets a comment naming the
  setting, because nothing in the file can enforce it.
- Test a workflow change on a branch with `workflow_dispatch` before relying on
  the schedule -- the next scheduled run is up to a month away.

# ADR-0021: Published data is built from main, onto its own branch

**Status:** Accepted · 2026-12-23. Amends [0001](0001-static-first-deployment.md)
and [0004](0004-revision-history.md).

## Context

`publish/dist` and the history file were committed with the change that altered
them. Every dataset rewrites the large tables, the history and the manifest's
fingerprint line, so any two dataset pull requests conflicted on about 12
generated files. On 23 December 2026 five were waiting at once and had to land
one at a time, each merging main, exporting again and repeating its checks.
Each export also added some 35 MB to the repository, then 360 MB.

The published tables do not need storing to be known. The refresh already
commits every source's raw tables (`ingestion/snapshots/raw`), and rebuilding
from those takes 73 seconds and gives the same rows in all 20 tables.

## Decision

Main holds what cannot be derived: code, source copies and history. The export
is built from them by `make data`, offline. CI builds it, tests it, builds and
checks the site on it, and after a merge puts main plus that export on a
branch called `live`, which Cloudflare Pages deploys. `live` is one generated
commit, replaced each time; `web/source-revision.txt` in it names the main
commit it came from.

History is one file per dataset and indicator. A new dataset adds files; a
refresh rewrites only those whose figures moved. CI fails a change whose build
would add history that is not committed.

This is done in two steps. First `live` is published while Pages still deploys
main and `publish/dist` stays committed. Once Pages deploys `live` and it has
proven itself, `publish/dist` leaves main and is ignored there.

## Consequences

**Good.** Datasets no longer collide on generated files. The site cannot
deploy a merge whose combined result fails its checks; before, Pages started
building at once.

**Costs.** A merge reaches the site some minutes later, after its checks. The
export behind an old release is rebuilt from its commit rather than read out
of git. Working on the site locally needs `make data` once first.

**Rejected.** Committing the export to main after each merge: between the two
commits the site would build new code on old data. Building it inside Pages:
a data fault would first show at release, and the build would need Python.
GitHub's merge queue: not offered to repositories a person owns.

**Reversal cost.** Low while `publish/dist` is still committed: point Pages
back at `main`. Afterwards, commit one `make data` export first.

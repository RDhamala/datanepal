#!/usr/bin/env bash
# Put a checked build on the `live` branch, which Cloudflare Pages deploys.
#
# Run by the publish-live job in ci.yml, at the main commit it checked, with
# publish/dist already replaced by the export the same run built and tested.
#
# `live` is one commit with no parent, replaced each time. The export is some
# 50 MB, and keeping every version is what had grown the repository to 360 MB.
# Nothing is lost: main holds the code, the source copies and the history of
# every figure, and `make data` rebuilds the rest from them.
set -euo pipefail

BRANCH="${LIVE_BRANCH:-live}"
MARK=web/source-revision.txt
# What the site is made from. A commit that touches none of these builds the
# same pages, and each Pages build counts against 500 a month.
INPUTS=(web publish transform ingestion catalog history quality functions)

head=$(git rev-parse HEAD)
built=$(git log -1 --first-parent --format=%H -- "${INPUTS[@]}")
test -n "$built" || { echo "::error::No commit changes the site"; exit 1; }
test -f publish/dist/manifest.json || { echo "::error::No export to publish"; exit 1; }

expect=$(git ls-remote origin "refs/heads/$BRANCH" | cut -f1)
if [ -n "$expect" ]; then
  git fetch --quiet --depth=1 origin "$expect"
  now=$(git show "$expect:$MARK" 2>/dev/null || true)
  # Already there, or a newer main commit's run got there first.
  if [ -n "$now" ] && git merge-base --is-ancestor "$built" "$now" 2>/dev/null; then
    echo "$BRANCH was built from $now, which already has $built. Nothing to publish."
    exit 0
  fi
fi

echo "$head" > "$MARK"
# Added by force: main ignores or may come to ignore what is generated.
git add --all --force publish/dist "$MARK"
# Left out: the workflows run on main only, and GitHub refuses this job's
# token any push that would add or change one.
git rm -r --quiet --cached .github
commit=$(git commit-tree "$(git write-tree)" -m "Site built from $head")
# Only over what was read above, so two runs cannot overwrite each other.
git push --force-with-lease="refs/heads/$BRANCH:$expect" origin "$commit:refs/heads/$BRANCH"
echo "Published $head to $BRANCH as $commit"

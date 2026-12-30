#!/usr/bin/env bash
# Runs one check and saves it to the katy-data branch, so the site itself never needs rebuilding.
set -euo pipefail
B=katy-data; W=$(mktemp -d)/data; OUT=$(mktemp)
# ls-remote exits 2 only when the branch is missing; any other failure must stop here, not start over.
OLD=""; rc=0; git ls-remote --exit-code origin "refs/heads/$B" >/dev/null || rc=$?
if [ "$rc" = 0 ]; then
  git fetch -q --depth=2 origin "+refs/heads/$B:refs/remotes/origin/$B"
  git worktree add -q -B "$B" "$W" "origin/$B"; OLD=$(git -C "$W" rev-parse HEAD)
elif [ "$rc" = 2 ]; then
  git worktree add -q --detach "$W"; git -C "$W" checkout -q --orphan "$B"; git -C "$W" rm -rfq .
else echo "Could not reach the repository"; exit 1; fi
GITHUB_OUTPUT=$OUT node .github/scripts/katy-check.mjs "$W" katy/extra-players.json
cd "$W"; git add -A
git config user.name "katy-scores"; git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
FRESH=$(sed -n 's/^fresh=//p' "$OUT")
# New scores get their own commit. Quiet checks replace the last one, which keeps the repo small.
if [ "$FRESH" = 0 ] && git rev-parse -q --verify HEAD^ >/dev/null; then git commit -q --amend --reset-author -m "Check: nothing new"
else git commit -q -m "Check: $FRESH new scores"; fi
git push -q "--force-with-lease=refs/heads/$B:$OLD" origin "HEAD:refs/heads/$B"

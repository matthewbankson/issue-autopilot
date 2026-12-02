#!/usr/bin/env bash
# Resets the repo for a demo run: closes agent PRs, deletes agent/* branches, closes old demo
# issues, and opens a fresh copy of the demo issue (unlabeled; add `agent` live).
#
# Usage: demo/reset.sh [--dry-run]
set -euo pipefail
cd "$(dirname "$0")/.."

dry_run=false
[ "${1:-}" = "--dry-run" ] && dry_run=true
run() { if $dry_run; then echo "would run: $*"; else "$@"; fi; }

title=$(sed -n '1s/^Title: //p' demo/issue-1.md)

# The demo needs the bug to still exist on main.
if gh api "repos/{owner}/{repo}/contents/src/cart.ts" --jq .content | base64 -d | grep -q "appliedCodes"; then
  echo "main already contains a stacking fix (a demo PR was merged). Revert it before demoing." >&2
  exit 1
fi

for pr in $(gh pr list --state open --json number,headRefName --jq '.[] | select(.headRefName | startswith("agent/")) | .number'); do
  run gh pr close "$pr" --comment "Closed by demo/reset.sh."
done

for branch in $(gh api "repos/{owner}/{repo}/branches" --paginate --jq '.[].name | select(startswith("agent/"))'); do
  run gh api -X DELETE "repos/{owner}/{repo}/git/refs/heads/$branch" --silent
done

for issue in $(gh issue list --state open --search "in:title \"$title\"" --json number --jq '.[].number'); do
  run gh issue close "$issue" --comment "Closed by demo/reset.sh." --reason "not planned"
done

body=$(tail -n +3 demo/issue-1.md)
if $dry_run; then
  echo "would open a new issue: $title"
else
  url=$(gh issue create --title "$title" --body "$body")
  echo "Ready: $url"
  echo "Add the 'agent' label to start the demo."
fi

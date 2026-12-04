#!/usr/bin/env bash
# Resets everything for a demo run:
#   - closes agent PRs and deletes agent/* branches
#   - closes old GitHub demo issues
#   - resets the Jira demo stories (KAN-4: a bug, KAN-5: too vague, shows the failure path,
#     KAN-6: a feature):
#     back to To Do, pipeline labels and 🤖 comments removed
# Then add the `agent` label to a story in Jira to start the demo.
#
# Jira credentials come from the environment or a git-ignored .env file:
#   JIRA_EMAIL=...  JIRA_API_TOKEN=...  (JIRA_BASE_URL defaults to the demo site)
#
# Usage: demo/reset.sh [--dry-run] [--story KAN-4] [--github-issue]
#   --story  reset only this story instead of all three
#   --github-issue  also open a fresh GitHub issue, for the fallback trigger
set -euo pipefail
cd "$(dirname "$0")/.."

dry_run=false
stories="KAN-4 KAN-5 KAN-6"
github_issue=false
while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) dry_run=true ;;
    --story) stories="$2"; shift ;;
    --github-issue) github_issue=true ;;
    *) echo "unknown option: $1" >&2; exit 2 ;;
  esac
  shift
done
run() { if $dry_run; then echo "would run: $*"; else "$@"; fi; }

if [ -f .env ]; then set -a; . ./.env; set +a; fi
export JIRA_BASE_URL="${JIRA_BASE_URL:-https://matthewbankson.atlassian.net}"

title=$(sed -n '1s/^Title: //p' demo/issue-1.md)

# The demo needs the bug to still exist on main.
cart=$(gh api "repos/{owner}/{repo}/contents/src/cart.ts" --jq .content | base64 -d)
if grep -q "appliedCodes" <<<"$cart"; then
  echo "main already contains a stacking fix (a demo PR was merged). Revert it before demoing." >&2
  exit 1
fi
if grep -q "updateQuantity" <<<"$cart"; then
  echo "Note: main already has updateQuantity (the KAN-6 PR was merged), so KAN-6 has nothing left to do." >&2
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

if [ -n "${JIRA_EMAIL:-}" ] && [ -n "${JIRA_API_TOKEN:-}" ]; then
  for story in $stories; do
    run node scripts/jira.ts reset "$story"
    echo "Ready: $JIRA_BASE_URL/browse/$story"
  done
  echo "Add the 'agent' label to start the demo."
else
  echo "Skipped Jira: set JIRA_EMAIL and JIRA_API_TOKEN (or put them in .env) to reset $stories." >&2
fi

if $github_issue; then
  if $dry_run; then
    echo "would open a new GitHub issue: $title"
  else
    url=$(gh issue create --title "$title" --body "$(tail -n +3 demo/issue-1.md)")
    echo "Fallback ready: $url (add the 'agent' label to start)"
  fi
fi

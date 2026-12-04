# issue-autopilot — plan and build log

Goal: automate the part of my workflow that goes from "a well-defined story" to "a reviewed PR I only have to merge".
A trigger starts it; it finishes without me. Constraint: **$0 to run**, so it uses my Claude subscription rather than the API.

**Status:** all three stages built and verified end to end, with Jira (KAN) as the primary trigger.
Failure paths tested. README and `demo/reset.sh` done.

The README is the reference for how it works. This file records what was decided, what was learned, and how to try it.

## The pipeline

```
① Jira story labeled `agent`   → Implementer → PR "KAN-n: …", story → In Review   (automatic)
   (GitHub issue labeled `agent` → same, as a fallback)
② PR opened or ready          → Reviewer   → review + inline notes               (automatic)
③ `/agent address` PR comment  → Addresser  → push + thread replies               (I trigger it)
✋ Merge                        → me, always
```

**Core idea:** Claude Code does the work *inside a box*. My TypeScript controls everything *around the box*:
what goes in (prompts), which tools it gets, what's allowed out (a tested patch, Zod-validated JSON),
and who can act on the result (privilege-split jobs). The agent never holds a token that can write to the repo.

## Decisions

| Decision | Choice | Why |
|---|---|---|
| Repo | One public repo: demo app + workflows + scripts | One place to browse; free Actions minutes |
| Language | TypeScript everywhere, Node 24 runs `.ts` directly | One toolchain, no build step |
| Agent | `anthropics/claude-code-action@v1` on my Claude subscription | $0; proven agent; my effort goes into controlling it |
| Ticket system | Jira (KAN), GitHub issues as fallback | Jira is my real workflow |
| Jira → GitHub | Automation rule → *Send web request* → `workflow_dispatch` | Built-in Jira webhooks can't send GitHub's auth header/body without a relay; token is Actions-only |
| Writes that must trigger workflows | GitHub App `issue-autopilot-bankson` | `GITHUB_TOKEN` events don't trigger workflows; App = scoped, 1-h tokens, own identity, no Workflows permission |
| Reviews | Built-in `GITHUB_TOKEN` (`github-actions[bot]`) | Different identity from the PR author → can REQUEST_CHANGES |
| Reviewer verdicts | `COMMENT` or `REQUEST_CHANGES`, never approve | Approval and merge stay human |
| Agent output | Structured output (`--json-schema`) from one Zod schema per role, re-validated before use | One source of truth; malformed output posts nothing |
| Addressing | Manual `/agent address`, not an auto loop | No AI↔AI ping-pong; a person decides which feedback is right |
| Demo app | Cart module with a planted "discount codes stack" bug | Testable, readable in 5 seconds |

## The two-job pattern (① and ③)

| Job | Has | Runs repo code? | Does |
|---|---|---|---|
| `agent` | `contents: read`, Claude token | Yes (vitest, tsc) | Claude Code edits the working tree → `git diff <base>` → `patch.diff` + `result.json` artifact → the workflow runs typecheck + tests itself |
| `publish` | App token (minted here), Jira token | **No**, only trusted scripts from `main` | Apply → commit as the bot → push → PR / thread replies → Jira write-back |

③ adds a `gate` job first: 👀 reaction, PR open and not from a fork, run cap (3), unresolved threads fetched.
On failure, `report-failure` comments where it stopped (Jira story or GitHub issue/PR) and sets `needs-human`.

### Why there's no patch guard (removed 2026-12-03)
An earlier version had a separate `verify` job running `guard.ts` (≤ 300 lines, only `src/`/`test/`, no deletions, no changed test lines).
Removed: the agent is meant for well-defined stories, where those rules block legitimate work, and the real protections don't depend on it:
the write token only exists in `publish`, the App has no Workflows permission, pipeline scripts run from `main`, tests run before publishing and again in CI, and a person merges.
With volume, I'd bring policy back as review flags (listed in the PR body) rather than hard blocks.

## What we learned about `claude-code-action@v1` (verified 2026-12-01/02)
- Auth with `claude_code_oauth_token` (from `claude setup-token`); pass our own `github_token` to skip its OIDC app path. A read-only token works.
- With `prompt` it runs in automation mode (no tracking comments). Works with `issues`, `pull_request`, `issue_comment`, `workflow_dispatch`, and `repository_dispatch`.
- **It commits and pushes by default** → deny `git push/commit/add` in `claude_args` and take the patch with `git diff <base-sha>`.
- **`--json-schema`** → `structured_output` step output. Pass it to scripts via `env:`.
- **Bots are ignored by default** → the reviewer sets `allowed_bots: issue-autopilot-bankson[bot]`.
- **`restrict_untrusted_prs`** blocks running checkout code when the PR author isn't confirmed as a writer (our App's PRs count). Fine for ②; ③ sets it to `"false"` and relies on its own gate.
- **No `model` input in v1**: pass `--model` in `claude_args`. Unpinned runs used the account default (`claude-sonnet-5-5` on my subscription), so all three stages now pin it.
- Other gotchas: `runner.temp` isn't allowed in job-level `env`; `setup-node@v7` caches automatically (`package-manager-cache: false` when the lockfile is outside the workspace); `create-github-app-token@v3` wants `client-id`.

## Setup (done)
- GitHub App: Contents / Issues / Pull requests RW, Workflows none, webhook off, installed on this repo only. Bot email `363755901+issue-autopilot-bankson[bot]@users.noreply.github.com`.
- Repo vars: `APP_ID`, `APP_CLIENT_ID`, `JIRA_BASE_URL`. Secrets: `APP_PRIVATE_KEY`, `CLAUDE_CODE_OAUTH_TOKEN`, `JIRA_EMAIL`, `JIRA_API_TOKEN`.
- Jira: KAN has an "In Review" status; Automation rule `issue-autopilot: start agent` (Labels value added → contains `agent` → POST to `agent-implement.yml/dispatches` with a fine-grained, Actions-only GitHub token in a hidden header).
- Local: `.env` (git-ignored) with `JIRA_EMAIL` / `JIRA_API_TOKEN` for `demo/reset.sh`.

## Build log
| Block | Result |
|---|---|
| Setup | Repo, App, secrets, labels, CI; smoke test confirmed App token scope and Claude with a read-only token |
| ① Implementer | Issue #1 → PR #2 in ~75 s; agent found the case/whitespace variant on its own |
| ② Reviewer | Flagged the duplicated `trim().toUpperCase()` as a suggestion; inline on the right line |
| ③ Addresser | Extracted `normalizeCode()`, replied, resolved, re-triggered CI |
| Jira | KAN-4 label → PR #4, story commented and moved to In Review, ~70 s |
| Failure paths | `/agent address` on a closed PR refused (gate only); vague KAN-5 → `cannot_fix`, useful Jira comment, `needs-human`, no PR |

Not tested live: `REQUEST_CHANGES` from `GITHUB_TOKEN`, a non-collaborator `/agent address`, a skipped thread.

## Trying it end to end (~5 min)

0. `demo/reset.sh` → KAN-4, KAN-5, and KAN-6 back in To Do, no labels, no 🤖 comments. Don't merge the resulting PR if you want to run it again: a merged fix removes the bug from main.
1. In Jira, add the `agent` label to KAN-4 ("Discount codes can be stacked by applying the same code twice").
2. ~70 s later: KAN-4 is In Review with a 🤖 comment linking the PR from `issue-autopilot-bankson[bot]`, with a failing-then-passing test, the fix, and the Jira link. CI green.
3. ~45 s later: a review from `github-actions[bot]`. It has reliably flagged the duplicated `trim().toUpperCase()`.
4. Optionally add your own review comment; it handles human feedback the same way. Comment `/agent address` and the 👀 reaction appears.
5. ~80 s later: the bot pushes, replies "Fixed in abc1234", resolves the thread(s), and posts a summary. CI runs again (the reviewer runs once per PR, not on every push). A person merges. ✋
- **A feature instead of a bug:** add `agent` to KAN-6 ("Let customers change an item's quantity in the cart"). It has acceptance criteria, so the agent writes tests for each one and implements `Cart.updateQuantity`.
- **To see the failure path:** KAN-5 ("Make checkout better") is too vague, so it ends with a 🤖 comment explaining why and the `needs-human` label, and no PR.

# issue-autopilot — Issue → PR → Review → Address, end to end

Interview take-home: automate part of my daily workflow with AI. A trigger starts it; it finishes without me.
Budget: ~4 hours of building with Claude Code, interview in 3 days, **$0 spend**.

**Status (2026-12-02):** ①, ②, ③ built and verified end to end; Jira (KAN) is now the primary trigger via an Automation rule → `workflow_dispatch`, verified on KAN-4 → PR #4. README, `demo/reset.sh` done.
Remaining: two full dry runs of the demo script, then record the backup video.

## The pipeline

```
① Issue labeled `agent`        → Implementer → PR "Fixes #N"         (automatic)
② PR opened / pushed           → Reviewer   → review + inline notes  (automatic)
③ `/agent address` PR comment  → Addresser  → push + thread replies  (I trigger it)
✋ Merge                        → me, always
```

**Core idea:** Claude Code does the work *inside a box*. My TypeScript controls everything *around the box*:
what goes in (context/prompts), which tools it gets, what's allowed out (guarded patch / Zod-validated JSON),
and who can act on the result (privilege-split jobs). The agent never holds a token that can write to the repo.

## Decisions (locked)

| Decision | Choice | Why |
|---|---|---|
| Repo | One public repo: demo app + workflows + scripts | One place to browse; free Actions minutes |
| Language | TypeScript everywhere, Node 24 runs `.ts` directly | One toolchain, no build step |
| Agent | `anthropics/claude-code-action` on my Claude subscription (`CLAUDE_CODE_OAUTH_TOKEN`) | $0; proven agent; my effort goes into controlling it |
| Ticket system | GitHub Issues + `agent` label | No Jira needed |
| Writes that must trigger workflows (PRs, pushes) | GitHub App `issue-autopilot-bankson` | `GITHUB_TOKEN` events don't trigger workflows; App = scoped, 1-h tokens, own identity, no Workflows permission |
| Reviews | Built-in `GITHUB_TOKEN` (`github-actions[bot]`) | Different identity from PR author → can REQUEST_CHANGES; least privilege |
| Reviewer verdicts | `COMMENT` or `REQUEST_CHANGES`, **never APPROVE** | Approval/merge stays human |
| Addressing | Manual `/agent address` command, not an auto loop | No AI↔AI ping-pong; human decides which feedback to act on |
| Demo app | Cart/pricing module, planted "discount codes stack" bug | Multi-file fix, trivially testable, readable in 5 s |

## Repo layout

```
src/cart.ts, src/discounts.ts     demo app (~80 lines, money as floats on purpose: reviewer bait)
test/*.test.ts                    vitest, green on main
prompts/implement.md              role prompts, versioned and reviewable
prompts/review.md
prompts/address.md
scripts/
  guard.ts                        patch policy checker (the most important file)
  post-review.ts                  Zod-validate .agent/review.json → post PR review
  threads.ts                      fetch unresolved review threads (GraphQL) → threads.json
  reply-threads.ts                reply to + resolve threads from .agent/address.json
  lib/github.ts                   Octokit helpers
  lib/diff.ts                     unified-diff parsing (or `parse-diff` package)
.github/workflows/
  ci.yml  agent-implement.yml  agent-review.yml  agent-address.yml
README.md                         architecture diagram, trade-offs, security, next steps
```

`package.json`: `"type": "module"`. `tsconfig.json`: `erasableSyntaxOnly: true`, `noEmit: true`,
`allowImportingTsExtensions: true` (Node's type stripping: no enums/namespaces/parameter properties; imports use `.ts`).

## The three-job pattern (used by ① and ③)

| Job | Has | Runs repo code? | Does |
|---|---|---|---|
| `agent` | `contents: read`, `CLAUDE_CODE_OAUTH_TOKEN` | Yes (agent runs vitest) | Run Claude Code → `git diff` → upload `patch.diff` + `.agent/*` artifacts |
| `verify` | `contents: read`, **no secrets** | Yes | Run `guard.ts` (from a trusted `main` checkout) → apply patch → `npm ci --ignore-scripts` → `npx vitest run` |
| `publish` | App token (minted here only) | **Never** | Apply patch → commit as `issue-autopilot-bankson[bot]` → push / open PR / reply |

The job that runs untrusted code has no write token; the job with the write token runs no untrusted code.
`.agent/` (summary, review.json, address.json) is excluded from the patch and shipped as a separate artifact.

### `guard.ts` rules (reject → comment why + label `needs-human`)
- Patch is non-empty and ≤ ~300 changed lines.
- Only touches `src/**` and `test/**`. Anything else (`.github/`, `scripts/`, `package.json`, lockfile, configs) → reject.
- Existing test files: **additions only** — any removed/modified line → reject (stops "fix the test instead of the code").
- No added `.skip`, `.only`, `.todo`, or `expect(true)`-style trivial assertions in tests.
- Always executed from a `main` checkout, never from the PR head (a PR could edit `guard.ts` itself).

## ① Implementer — `agent-implement.yml`

- **Trigger:** `issues: [labeled]`, `if: github.event.label.name == 'agent'` (labeling requires triage rights → trusted).
- **agent job:** checkout `main` → `npm ci --ignore-scripts` → `claude-code-action` with `prompts/implement.md` + issue title/body.
  - `--allowedTools "Read,Grep,Glob,Edit,Write,Bash(npx vitest:*)"`, `--max-turns ~30`. No git, no gh, no network tools.
  - Prompt essentials: reproduce with a **new failing test first**, then fix in `src/`, run the full suite, write `.agent/summary.md` (root cause, test added, fix). Never modify existing tests.
- **verify → publish:** branch `agent/issue-<N>`, commit `fix: <title> (#N)`, push, `gh pr create` with body = summary + `Fixes #N`.
- **Failure paths:** no diff / guard rejects / tests fail → comment on the issue with the reason + label `needs-human`. Never open a broken PR.

## ② Reviewer — `agent-review.yml`

- **Trigger:** `pull_request: [opened, synchronize, reopened]`; skip forks (`head.repo.full_name == github.repository`).
- `concurrency: review-${{ PR number }}`, `cancel-in-progress: true`.
- **Single job**, `permissions: { contents: read, pull-requests: write }`:
  1. Checkout PR head (safe: we read it, never execute it — no `npm ci`, no tests).
  2. `claude-code-action` with `prompts/review.md` + `--allowedTools "Read,Grep,Glob,Write,Bash(git diff:*),Bash(git log:*)"`.
     Prompt: review the diff against the rest of the codebase (callers, related code, existing tests); focus on bugs, missing tests, unclear naming; skip nits; write `.agent/review.json`.
  3. `node scripts/post-review.ts`:
     - Zod schema: `{ verdict: "comment" | "request_changes", summary, comments: [{ path, line, severity: "blocking" | "suggestion", body }] }`.
     - Invalid / missing JSON → log and post nothing (never spam).
     - Inline comments only on lines that are in the PR diff (GitHub rejects others) → move the rest into the summary.
     - `request_changes` only if ≥1 blocking comment. Post one review via `GITHUB_TOKEN`.
- Diff and file contents are untrusted (prompt injection): worst case is a bad comment — the job can't push, and Claude can't post directly.

## ③ Addresser — `agent-address.yml`

- **Trigger:** `issue_comment: [created]`, `if:` all of:
  - `github.event.issue.pull_request` (PR, not issue)
  - `startsWith(github.event.comment.body, '/agent address')`
  - `author_association` ∈ `OWNER, MEMBER, COLLABORATOR`
  - PR head repo == this repo (no forks: this job runs PR code with a secret present)
- React 👀 on the command comment immediately (feedback that it started).
- **agent job:** checkout `main` to `./trusted` (scripts) and PR head to `./pr` → `threads.ts` → `threads.json` (unresolved threads only) → `claude-code-action` in `./pr` with `prompts/address.md`, the threads, and any extra text after the command (e.g. `/agent address but keep the public API`). Same tools as ①.
  Writes `.agent/address.json`: `[{ threadId, status: "fixed" | "skipped", note }]`.
- **verify → publish:** push one commit to the PR branch, then `reply-threads.ts`: reply "Fixed in `<sha>`: <note>" + resolve, or "Skipped: <reason>" and leave open.
- **Cap:** max 3 `/agent address` runs per PR (count bot commits with a trailer like `Agent-Run: address`); beyond that, reply and stop.
- The push re-triggers CI and ② (App token) → fresh review. No automatic ③ — no loop.

## ci.yml
`pull_request` + `push: main`: setup-node 24 → `npm ci` → `npx tsc --noEmit` → `npx vitest run`.

## Setup (block 1)

1. `npm init`, add `vitest`, `typescript`, `zod`, `@octokit/rest` (+ `@octokit/graphql`), demo app + tests, `ci.yml`. Make the repo **public** on GitHub.
2. GitHub App (Settings → Developer settings → GitHub Apps → New): webhook **off**; Repository permissions:
   Contents RW, Pull requests RW, Issues RW, **Workflows: none**. Install on this repo only. Generate private key.
3. Repo secrets/vars: `vars.APP_ID`, `vars.APP_CLIENT_ID` (create-github-app-token@v3 wants `client-id`; `app-id` is deprecated), `secrets.APP_PRIVATE_KEY`, `secrets.CLAUDE_CODE_OAUTH_TOKEN` (from `claude setup-token`).
4. Labels: `agent`, `needs-human`.
5. Bot email: `363755901+issue-autopilot-bankson[bot]@users.noreply.github.com` (bot user id 363755901).

### `claude-code-action@v1` — verified from its docs (main branch, 2026-12-01)
- Auth: `claude_code_oauth_token: ${{ secrets.CLAUDE_CODE_OAUTH_TOKEN }}` (Pro/Max, from `claude setup-token`).
- Inputs: `prompt`, `claude_args` (tools/turns/model go here; old `allowed_tools`/`max_turns` inputs are deprecated), `github_token`.
- With `prompt` it runs in **automation mode**: no tracking comments (`track_progress` defaults to false).
- **Pass our own `github_token`** so it skips its default GitHub-App/OIDC path (which needs `id-token: write`).
  Whether it tolerates a *read-only* token is undocumented → test in block 1.
- **It commits/pushes by default.** Deny in `claude_args` (settings-file denies don't cover its wrapper scripts):
  `--disallowedTools "Bash(git push:*),Bash(git commit:*),Bash(git add:*)"` + `--permission-mode default`.
  Docs hint the action may also commit after the session → extract the patch with `git diff <base-sha>`, which works either way.
- **Structured output is built in:** `--json-schema '<schema>'` → step output `structured_output` (JSON string, empty if skipped).
  → ② uses this instead of writing `review.json`; `post-review.ts` still re-validates with Zod. Pass it via `env:`, never inline `${{ }}`.
- **Bots are blocked by default** → ② must set `allowed_bots: "issue-autopilot-bankson[bot]"` or it ignores PRs our App opens.
- **`restrict_untrusted_prs` (default true) denies commands that run checkout code when the PR author isn't confirmed to have write access — and our App's PRs count as unconfirmed.** Fine for ② (read-only). ③ needs `restrict_untrusted_prs: "false"` so the agent can run vitest; our own gates (author_association, same-repo, run cap) take over that job.
- `setup-node@v7` caches automatically; set `package-manager-cache: false` when the lockfile lives outside the workspace.
- Triggering actor needs write access (checked on issue/PR/comment events); `allow_fork_prs` defaults false. Good defaults — keep them.

### Still to verify
- Action versions (checked 2026-12-01): checkout@v7, setup-node@v7, create-github-app-token@v3, upload-artifact@v7, download-artifact@v8. App tokens can be narrowed per job with `permission-contents: write` etc.
- Anthropic's current terms/usage limits for using a subscription token in CI. **Iterate locally with `claude -p ... --allowedTools ...`** so CI runs are mostly dry runs and the demo.

## Time plan (~4 h)

| Time | Block | Done when |
|---|---|---|
| 0:00–0:30 | Setup (above) | CI green on main; a test workflow mints an App token |
| 0:30–1:45 | ① Implementer + `guard.ts` + verify/publish jobs | Labeling issue #1 produces a green PR from `issue-autopilot-bankson[bot]` |
| 1:45–2:30 | ② Reviewer + `post-review.ts` | That PR gets a sensible review with inline comments |
| 2:30–3:15 | ③ `/agent address` | A human review comment gets fixed, replied to, and resolved |
| 3:15–4:00 | README + 2 full dry runs + record backup video | Could present right now |

**Cut line:** if ② isn't done by 2:30, ③ becomes a designed-but-not-built section in the README.
**Rule:** every script runs locally first; push to Actions only when it works on my machine.

## Demo script (~5 min)

0. Before: `demo/reset.sh` → KAN-4 back in To Do, no labels, no 🤖 comments. In dry runs, stop before merging (a merged fix removes the bug from main).
1. Show KAN-4 in Jira ("Discount codes can be stacked by applying the same code twice"). Add label `agent`.
2. While it runs (~75 s), show the architecture: the trust grid and the three-job split.
3. Back in Jira: KAN-4 has moved to In Review with a 🤖 comment linking the PR. Open the PR from `issue-autopilot-bankson[bot]`: the failing-then-passing test, the fix, the Jira link. CI green.
4. Review from `github-actions[bot]` appears (~45 s). It has reliably flagged the duplicated `trim().toUpperCase()`.
5. Optionally add my own review comment to show it handles human feedback too. Comment `/agent address`; point out the 👀 reaction.
6. (~80 s) Bot pushes, replies "Fixed in abc1234", resolves the thread(s), posts a summary; CI and a fresh review run. I merge. ✋
- **Backup:** pre-recorded 90 s video of a full successful run.

## README outline
- What it does (the 4-line pipeline) + architecture diagram
- Why Claude Code for the work and my code for control ("inside the box / around the box")
- Security: untrusted inputs (issue text, diffs, review comments) → prompt injection; three-job privilege split;
  App without Workflows permission; guard rules; fork handling; `author_association` check; never APPROVE/merge
- Failure handling: no diff / guard reject / test failure / invalid JSON → explain + `needs-human`, never spam
- Trade-offs: subscription action vs. own SDK agent loop (control vs. cost/time); manual ③ vs. auto loop
- Considered & rejected: AI reviewer-only bot (doesn't finish the job); CI-diagnosis comments (human still applies);
  self-healing CI (good, folded into the same core); standup generator (standups are spoken on my team)
- Next steps: own SDK agent with custom tools + structured outputs; evals on a set of seeded bugs;
  comment idempotency; cost/latency telemetry; Slack/Jira intake; two Apps for distinct reviewer identity

# issue-autopilot

Label an issue. Get a tested pull request. A person still merges.

issue-autopilot automates the loop I spend a lot of my week on: picking up a bug, writing the fix and a test, getting it reviewed, and applying review feedback. It runs entirely in GitHub Actions, with Claude Code doing the work and my code deciding what it sees, which tools it gets, what's allowed out, and who can act on the result.

| Stage | Trigger | What happens | Runs |
|---|---|---|---|
| ① Implement | Label an issue `agent` | Claude writes a failing test that reproduces the bug, fixes it, and a PR opens | Automatically |
| ② Review | PR opened or updated | A separate, read-only Claude reviews the change against the whole codebase and posts a review | Automatically |
| ③ Address | Comment `/agent address` on the PR | Claude applies the unresolved review feedback, pushes one commit, replies on each thread, and resolves the fixed ones | When you ask |
| ✋ Merge | You | The bots can comment or request changes, but never approve or merge | Always a person |

On the demo bug, the whole chain takes about two minutes of machine time: label to green PR in ~75 seconds, a review ~45 seconds later, and ~80 seconds from `/agent address` to resolved threads.

## How it works

```mermaid
flowchart LR
  I[Issue labeled agent] --> A1
  subgraph implement [① agent-implement.yml]
    A1[agent<br/>read-only, runs Claude + tests] -->|patch.diff| V1[verify<br/>no secrets: guard + tests]
    V1 -->|patch.diff| P1[publish<br/>App token, runs no repo code]
  end
  P1 --> PR[Pull request]
  PR --> CI[ci.yml]
  PR --> R
  subgraph review [② agent-review.yml]
    R[Claude reviews, read-only] -->|JSON| PV[post-review.ts<br/>Zod-validates, posts]
  end
  PV --> C{You}
  C -->|/agent address| A3
  subgraph address [③ agent-address.yml]
    G[gate] --> A3[agent] -->|patch.diff| V3[verify] -->|patch.diff| P3[publish + replies]
  end
  P3 --> PR
  C -->|merge| M[main]
```

### The rule that shapes everything

The agent reads text anyone could write (issue bodies, diffs, review comments) and runs tests. Assume it can be tricked. So **no job both runs untrusted code and holds a token that can push**:

| Job | Runs code / reads untrusted input | Can push |
|---|---|---|
| `agent` | Yes | No: read-only `GITHUB_TOKEN`, checkout credentials not persisted |
| `verify` | Yes | No: no secrets at all |
| `publish` | No: only `git apply`, `commit`, `push`, and trusted scripts from `main` | Yes: a GitHub App token minted in this job, scoped to this repo, expiring in an hour |

A fully hijacked agent can, at worst, produce a bad `patch.diff`. That patch still has to pass the guard and the full test suite in a job with no secrets, and a person reviews the PR before anything reaches `main`.

### What else limits the blast radius

- **Patch guard** ([`scripts/guard.ts`](scripts/guard.ts)): only `src/` and `test/` may change; existing test lines may not be modified or removed (so "make the tests pass" can't mean "weaken the test"); no `.skip` / `.only`; no deletions, binaries, or patches over 300 lines. It always runs from `main`, so a PR can't weaken the checks on its own patches.
- **Narrow tools**: Claude Code gets Read, Grep, Glob, Edit, Write, and `npx vitest` / `npx tsc`, nothing else. Git commit and push are explicitly denied (the action does both by default).
- **Trusted scripts**: in ② and ③ the PR's code is checked out to be read or tested, while every script that holds a token comes from `main`, outside the workspace.
- **Structured output, validated**: the reviewer and addresser return JSON matching a schema defined once in Zod ([`review-schema.ts`](scripts/review-schema.ts), [`address-schema.ts`](scripts/address-schema.ts)). The same definition generates the JSON Schema Claude must follow and validates the result. Invalid output posts nothing. The review schema has no "approve" option.
- **Untrusted text is marked as data** in every prompt ([`prompts/`](prompts/)). This is a mitigation, not the defense; the job split is.
- **Who can trigger**: labeling needs triage access; `/agent address` checks the commenter is an owner, member, or collaborator, refuses fork PRs, and caps runs at 3 per PR.
- **The App can't edit workflows**: it has no Workflows permission, so even a successful push can't grant the bot more power.
- **Failure is loud, not messy**: any failed stage comments where it stopped (and labels the issue `needs-human`), and never opens a broken PR or pushes untested changes.

### Identities

| Actor | Does | Credential |
|---|---|---|
| You | Label issues, review, run `/agent address`, merge | Your account |
| Claude Code | Reads, edits, runs tests inside a job | Claude subscription token + read-only `GITHUB_TOKEN` |
| `issue-autopilot-bankson[bot]` | Commits, pushes, opens PRs, replies on threads | GitHub App token: 1 hour, this repo, no Workflows |
| `github-actions[bot]` | Posts reviews and failure comments | Built-in `GITHUB_TOKEN`, scoped per job |

Two identities matter for more than looks: PRs opened with the App token trigger CI and the reviewer (events from `GITHUB_TOKEN` don't trigger workflows), and the reviewer being a different account from the PR author is what lets it request changes.

## Design decisions

- **Claude Code for the work, my code for control.** I used [`anthropics/claude-code-action`](https://github.com/anthropics/claude-code-action) on my Claude subscription instead of writing my own agent loop on the API. It costs nothing to run and it's a proven agent, so my effort went into the parts where the risk is: prompts, tool allowlists, schemas, the guard, the job split, and triggers. With an API budget, I'd write a narrow agent on the Anthropic SDK with a handful of custom tools for tighter control.
- **Test first.** The implementer must reproduce the bug with a failing test before fixing it, so the test proves it fixed the reported behavior rather than something nearby.
- **③ is manual on purpose.** Deciding which review feedback is right is a judgment call, and an automatic reviewer↔fixer loop can ping-pong or rubber-stamp itself. Cheap, safe steps run on their own; the step that changes code based on opinion waits for a person. The command works the same for comments from the AI reviewer, from me, or from a coworker.
- **An independent reviewer.** It starts with a fresh context, never sees the implementer's reasoning, reads beyond the diff (callers, related code, tests), and only requests changes when a comment is marked blocking.

### Considered and not built

- **A review-only bot**: useful, but it ends with a comment, and a person still has to act. It became stage ②.
- **CI failure diagnosis comments**: same problem, a suggestion a person still has to apply.
- **A daily standup generator**: my team's standups are spoken, so it wasn't true to my workflow.

## Repo layout

```
src/, test/                 demo app: a cart with a planted bug (discount codes stack)
prompts/                    role prompts for the implementer, reviewer, and addresser
scripts/guard.ts            patch policy
scripts/render-prompt.ts    fills prompt templates safely from env
scripts/*-schema.ts         Zod schemas → JSON Schema for Claude, validation for us
scripts/post-review.ts      validates and posts reviews (inline only where GitHub allows)
scripts/threads.ts          fetches unresolved review threads
scripts/reply-threads.ts    replies on and resolves threads
.github/workflows/          ci, agent-implement, agent-review, agent-address
demo/                       the demo issue and a reset script
```

The scripts have their own tests (`npm test`), alongside the demo app's.

## Run it yourself

1. Create a GitHub App with Contents, Issues, and Pull requests read & write (no webhook, no Workflows permission), install it on the repo, and generate a private key.
2. Add repo variables `APP_ID` and `APP_CLIENT_ID`, and secrets `APP_PRIVATE_KEY` and `CLAUDE_CODE_OAUTH_TOKEN` (from `claude setup-token`; an Anthropic API key also works with the action's `anthropic_api_key` input).
3. Update the bot name and email in the workflows to match your App.
4. Create the `agent` and `needs-human` labels, then label an issue.

`demo/reset.sh` closes agent PRs, deletes `agent/*` branches, and opens a fresh demo issue.

## What I'd add next

- **Evals**: a set of seeded bugs to measure fix rate, false-positive review comments, and cost when I change a prompt.
- **Cost and latency tracking** per run, from the action's execution log.
- **Intake beyond GitHub Issues**: Slack or Jira.
- **A custom SDK agent** with purpose-built tools, if API budget allows.
- **Idempotent reviews**: update one review per PR instead of adding one per push.

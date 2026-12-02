// Replies on each review thread the addresser handled, resolves the fixed ones, and posts a summary.
// Only threads we fetched are touched; thread ids from the model are matched against that list.
//
// Env: GITHUB_TOKEN, GITHUB_REPOSITORY, PR_NUMBER, THREADS_FILE, RESULT_FILE, COMMIT_SHA (empty if nothing was pushed)
// Set DRY_RUN=1 to print the plan instead of posting.
import { readFileSync } from "node:fs";
import { Octokit } from "@octokit/rest";
import { AddressResult } from "./address-schema.ts";
import type { Thread } from "./threads.ts";

export type Reply = { threadId: string; body: string; resolve: boolean };

export function planReplies(threads: Thread[], result: AddressResult, commitSha: string): Reply[] {
  const outcomes = new Map(result.threads.map((t) => [t.id, t]));
  return threads.map((thread) => {
    const outcome = outcomes.get(thread.id);
    if (!outcome) {
      return { threadId: thread.id, body: "🤖 Not addressed in this run; leaving it for a person.", resolve: false };
    }
    if (outcome.status === "fixed" && commitSha) {
      return { threadId: thread.id, body: `🤖 Fixed in ${commitSha.slice(0, 7)}: ${outcome.note}`, resolve: true };
    }
    return { threadId: thread.id, body: `🤖 Skipped: ${outcome.note}`, resolve: false };
  });
}

export function summaryComment(replies: Reply[], result: AddressResult, commitSha: string): string {
  const fixed = replies.filter((r) => r.resolve).length;
  const skipped = replies.length - fixed;
  const where = commitSha ? ` in ${commitSha.slice(0, 7)}` : "";
  return `🤖 Addressed review feedback${where}: ${fixed} fixed, ${skipped} left open.\n\n${result.summary}`;
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (value === undefined) throw new Error(`missing environment variable ${name}`);
  return value;
}

async function main(): Promise<void> {
  const threads = JSON.parse(readFileSync(requireEnv("THREADS_FILE"), "utf8")) as Thread[];
  const parsed = AddressResult.safeParse(JSON.parse(readFileSync(requireEnv("RESULT_FILE"), "utf8")));
  if (!parsed.success) {
    console.error("Addresser output failed validation; replying nowhere.");
    console.error(parsed.error.message);
    process.exit(1);
  }
  const commitSha = requireEnv("COMMIT_SHA");
  const replies = planReplies(threads, parsed.data, commitSha);
  const summary = summaryComment(replies, parsed.data, commitSha);

  if (process.env.DRY_RUN) {
    console.log(JSON.stringify({ replies, summary }, null, 2));
    return;
  }

  const [owner, repo] = requireEnv("GITHUB_REPOSITORY").split("/") as [string, string];
  const octokit = new Octokit({ auth: requireEnv("GITHUB_TOKEN") });
  for (const reply of replies) {
    await octokit.graphql(
      `mutation ($id: ID!, $body: String!) {
        addPullRequestReviewThreadReply(input: { pullRequestReviewThreadId: $id, body: $body }) { clientMutationId }
      }`,
      { id: reply.threadId, body: reply.body },
    );
    if (reply.resolve) {
      await octokit.graphql(
        `mutation ($id: ID!) { resolveReviewThread(input: { threadId: $id }) { clientMutationId } }`,
        { id: reply.threadId },
      );
    }
  }
  await octokit.issues.createComment({ owner, repo, issue_number: Number(requireEnv("PR_NUMBER")), body: summary });
  console.log(summary);
}

if (import.meta.main) {
  await main();
}

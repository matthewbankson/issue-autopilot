// Validates the reviewer's structured output and posts it as one PR review.
// Claude never holds the token that posts; this script does, and it only posts what validates.
//
// Env: RESULT (Claude's JSON), GITHUB_TOKEN, GITHUB_REPOSITORY, PR_NUMBER, HEAD_SHA
// Set DRY_RUN=1 to print the review instead of posting it.
import { Octokit } from "@octokit/rest";
import { Review, type ReviewComment } from "./review-schema.ts";

const FOOTER = "🤖 Automated review by issue-autopilot. It can comment or request changes; a person approves and merges.";

type ChangedFile = { filename: string; patch?: string };

export type ReviewPayload = {
  event: "COMMENT" | "REQUEST_CHANGES";
  body: string;
  comments: { path: string; line: number; side: "RIGHT"; body: string }[];
};

// Lines in the new version of a file that GitHub accepts inline comments on: added and context lines in the diff.
export function commentableLines(patch: string): Set<number> {
  const lines = new Set<number>();
  let newLine = 0;
  for (const line of patch.split("\n")) {
    const hunk = line.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (hunk) {
      newLine = Number(hunk[1]);
    } else if (line.startsWith("+") || line.startsWith(" ")) {
      lines.add(newLine++);
    }
  }
  return lines;
}

function label(c: ReviewComment): string {
  return c.severity === "blocking" ? "**Blocking:**" : "**Suggestion:**";
}

export function buildReview(review: Review, files: ChangedFile[]): ReviewPayload {
  const commentable = new Map(files.map((f) => [f.filename, commentableLines(f.patch ?? "")]));
  const inline: ReviewPayload["comments"] = [];
  const elsewhere: ReviewComment[] = [];

  for (const c of review.comments) {
    if (commentable.get(c.path)?.has(c.line)) {
      inline.push({ path: c.path, line: c.line, side: "RIGHT", body: `${label(c)} ${c.body}` });
    } else {
      elsewhere.push(c);
    }
  }

  const sections = [`## AI review\n\n${review.summary}`];
  if (elsewhere.length > 0) {
    // Comments on lines outside the diff can't be inline, so they go in the body instead.
    sections.push(
      "### Outside the diff\n\n" + elsewhere.map((c) => `- \`${c.path}:${c.line}\` ${label(c)} ${c.body}`).join("\n"),
    );
  }
  sections.push(`---\n${FOOTER}`);

  // The model's verdict is advisory; requesting changes needs at least one blocking comment.
  const blocking = review.comments.some((c) => c.severity === "blocking");
  return { event: blocking ? "REQUEST_CHANGES" : "COMMENT", body: sections.join("\n\n"), comments: inline };
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`missing environment variable ${name}`);
  return value;
}

async function main(): Promise<void> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(requireEnv("RESULT"));
  } catch (err) {
    console.error(`Reviewer returned no usable output; posting nothing. ${err}`);
    process.exit(1);
  }
  const result = Review.safeParse(parsed);
  if (!result.success) {
    console.error("Reviewer output failed validation; posting nothing.");
    console.error(result.error.message);
    process.exit(1);
  }

  const [owner, repo] = requireEnv("GITHUB_REPOSITORY").split("/") as [string, string];
  const pull_number = Number(requireEnv("PR_NUMBER"));
  const octokit = new Octokit({ auth: requireEnv("GITHUB_TOKEN") });

  const files = await octokit.paginate(octokit.pulls.listFiles, { owner, repo, pull_number, per_page: 100 });
  const review = buildReview(result.data, files);

  if (process.env.DRY_RUN) {
    console.log(JSON.stringify(review, null, 2));
    return;
  }
  await octokit.pulls.createReview({ owner, repo, pull_number, commit_id: requireEnv("HEAD_SHA"), ...review });
  console.log(`Posted ${review.event} with ${review.comments.length} inline comment(s).`);
}

if (import.meta.main) {
  await main();
}

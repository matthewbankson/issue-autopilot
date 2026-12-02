// Fetches a PR's unresolved review threads for the addresser.
//
// Env: GITHUB_TOKEN, GITHUB_REPOSITORY, PR_NUMBER
// Usage: node scripts/threads.ts > threads.json
import { Octokit } from "@octokit/rest";

export type Thread = {
  id: string;
  path: string;
  line: number | null;
  comments: { author: string; body: string }[];
};

type ThreadNode = {
  id: string;
  isResolved: boolean;
  path: string;
  line: number | null;
  comments: { nodes: { author: { login: string } | null; body: string }[] };
};

const QUERY = `
  query ($owner: String!, $repo: String!, $number: Int!) {
    repository(owner: $owner, name: $repo) {
      pullRequest(number: $number) {
        reviewThreads(first: 100) {
          nodes {
            id
            isResolved
            path
            line
            comments(first: 50) { nodes { author { login } body } }
          }
        }
      }
    }
  }`;

export function unresolvedThreads(nodes: ThreadNode[]): Thread[] {
  return nodes
    .filter((t) => !t.isResolved)
    .map((t) => ({
      id: t.id,
      path: t.path,
      line: t.line,
      comments: t.comments.nodes.map((c) => ({ author: c.author?.login ?? "ghost", body: c.body })),
    }));
}

if (import.meta.main) {
  const [owner, repo] = (process.env.GITHUB_REPOSITORY ?? "").split("/");
  const octokit = new Octokit({ auth: process.env.GITHUB_TOKEN });
  const data = await octokit.graphql<{ repository: { pullRequest: { reviewThreads: { nodes: ThreadNode[] } } } }>(
    QUERY,
    { owner, repo, number: Number(process.env.PR_NUMBER) },
  );
  console.log(JSON.stringify(unresolvedThreads(data.repository.pullRequest.reviewThreads.nodes), null, 2));
}

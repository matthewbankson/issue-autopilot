// Reports back to the Jira story that started a run. Used only by the publish and failure jobs,
// which never run the agent's code, and by demo/reset.sh.
//
// Env: JIRA_BASE_URL, JIRA_EMAIL, JIRA_API_TOKEN
// Usage:
//   node scripts/jira.ts opened KAN-12 <pr-url>        comment with the PR, move to In Review, remove `agent`
//   node scripts/jira.ts failed KAN-12 <message> <run-url>   comment why, swap `agent` for `needs-human`
//   node scripts/jira.ts reset KAN-12                  back to To Do, pipeline labels and 🤖 comments removed

const REVIEW_STATUS = "In Review";
const START_STATUS = "To Do";
const BOT_MARKER = "🤖";
export const KEY_PATTERN = /^[A-Z][A-Z0-9]+-\d+$/;

type AdfText = { type: "text"; text: string; marks?: { type: "link"; attrs: { href: string } }[] };

// Jira Cloud's REST API v3 takes comments as Atlassian Document Format, not plain text.
export function adfComment(parts: (string | { text: string; href: string })[]) {
  const content: AdfText[] = parts.map((p) =>
    typeof p === "string" ? { type: "text", text: p } : { type: "text", text: p.text, marks: [{ type: "link", attrs: { href: p.href } }] },
  );
  return { body: { type: "doc", version: 1, content: [{ type: "paragraph", content }] } };
}

type AdfNode = { text?: string; content?: AdfNode[] };

export function adfText(node: AdfNode): string {
  return (node.text ?? "") + (node.content ?? []).map(adfText).join("");
}

// Every comment the pipeline writes starts with the robot emoji.
export function isBotComment(body: AdfNode): boolean {
  return adfText(body).trimStart().startsWith(BOT_MARKER);
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`missing environment variable ${name}`);
  return value;
}

async function jira(method: string, path: string, body?: unknown): Promise<unknown> {
  const auth = Buffer.from(`${requireEnv("JIRA_EMAIL")}:${requireEnv("JIRA_API_TOKEN")}`).toString("base64");
  const response = await fetch(`${requireEnv("JIRA_BASE_URL")}/rest/api/3${path}`, {
    method,
    headers: { Authorization: `Basic ${auth}`, Accept: "application/json", "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(`Jira ${method} ${path} failed: ${response.status} ${await response.text()}`);
  }
  return response.status === 204 ? undefined : response.json();
}

async function moveTo(key: string, status: string): Promise<void> {
  const { transitions } = (await jira("GET", `/issue/${key}/transitions`)) as {
    transitions: { id: string; to: { name: string } }[];
  };
  const transition = transitions.find((t) => t.to.name.toLowerCase() === status.toLowerCase());
  if (!transition) {
    // Not fatal: the PR is open either way.
    console.warn(`No transition to "${status}" from ${key}'s current status; leaving the status as is.`);
    return;
  }
  await jira("POST", `/issue/${key}/transitions`, { transition: { id: transition.id } });
}

async function opened(key: string, prUrl: string): Promise<void> {
  await jira("POST", `/issue/${key}/comment`, adfComment([`${BOT_MARKER} Opened a pull request: `, { text: prUrl, href: prUrl }]));
  await jira("PUT", `/issue/${key}`, { update: { labels: [{ remove: "agent" }] } });
  await moveTo(key, REVIEW_STATUS);
}

async function failed(key: string, message: string, runUrl: string): Promise<void> {
  await jira(
    "POST",
    `/issue/${key}/comment`,
    adfComment([`${BOT_MARKER} issue-autopilot stopped: ${message.replace(/[.\s]+$/, "")}. `, { text: "Run details", href: runUrl }, ". Re-add the agent label to try again."]),
  );
  await jira("PUT", `/issue/${key}`, { update: { labels: [{ remove: "agent" }, { add: "needs-human" }] } });
}

async function reset(key: string): Promise<void> {
  const { comments } = (await jira("GET", `/issue/${key}/comment?maxResults=100`)) as {
    comments: { id: string; body: AdfNode }[];
  };
  for (const comment of comments.filter((c) => isBotComment(c.body))) {
    await jira("DELETE", `/issue/${key}/comment/${comment.id}`);
  }
  await jira("PUT", `/issue/${key}`, { update: { labels: [{ remove: "agent" }, { remove: "needs-human" }] } });
  await moveTo(key, START_STATUS);
}

if (import.meta.main) {
  const [command, key, ...rest] = process.argv.slice(2);
  if (!key || !KEY_PATTERN.test(key)) {
    console.error(`invalid Jira key: ${key}`);
    process.exit(2);
  }
  if (command === "opened" && rest[0]) await opened(key, rest[0]);
  else if (command === "failed" && rest[0] && rest[1]) await failed(key, rest[0], rest[1]);
  else if (command === "reset") await reset(key);
  else {
    console.error("usage: node scripts/jira.ts opened <key> <pr-url> | failed <key> <message> <run-url> | reset <key>");
    process.exit(2);
  }
}

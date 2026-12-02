import { describe, expect, it } from "vitest";
import { AddressResult } from "../scripts/address-schema.ts";
import { planReplies, summaryComment } from "../scripts/reply-threads.ts";
import { unresolvedThreads, type Thread } from "../scripts/threads.ts";

const threads: Thread[] = [
  { id: "T1", path: "src/cart.ts", line: 36, comments: [{ author: "github-actions", body: "Share the normalization." }] },
  { id: "T2", path: "src/cart.ts", line: 12, comments: [{ author: "matthewbankson", body: "Rename this." }] },
  { id: "T3", path: "test/cart.test.ts", line: 5, comments: [{ author: "matthewbankson", body: "Change this test." }] },
];

const result: AddressResult = {
  threads: [
    { id: "T1", status: "fixed", note: "Extracted normalizeCode into discounts.ts." },
    { id: "T3", status: "skipped", note: "Existing tests can't be modified." },
    { id: "T9", status: "fixed", note: "A thread that doesn't exist." },
  ],
  summary: "Shared the normalization.",
};

describe("planReplies", () => {
  it("resolves fixed threads, leaves skipped and unmentioned ones open, and ignores unknown ids", () => {
    expect(planReplies(threads, result, "abc1234def")).toEqual([
      { threadId: "T1", body: "🤖 Fixed in abc1234: Extracted normalizeCode into discounts.ts.", resolve: true },
      { threadId: "T2", body: "🤖 Not addressed in this run; leaving it for a person.", resolve: false },
      { threadId: "T3", body: "🤖 Skipped: Existing tests can't be modified.", resolve: false },
    ]);
  });

  it("doesn't resolve anything when nothing was pushed", () => {
    expect(planReplies(threads, result, "").every((r) => !r.resolve)).toBe(true);
  });
});

describe("summaryComment", () => {
  it("counts fixed and open threads", () => {
    const replies = planReplies(threads, result, "abc1234def");
    expect(summaryComment(replies, result, "abc1234def")).toBe(
      "🤖 Addressed review feedback in abc1234: 1 fixed, 2 left open.\n\nShared the normalization.",
    );
  });
});

describe("unresolvedThreads", () => {
  it("drops resolved threads and flattens comments", () => {
    const nodes = [
      { id: "A", isResolved: false, path: "src/a.ts", line: 3, comments: { nodes: [{ author: { login: "x" }, body: "hi" }] } },
      { id: "B", isResolved: true, path: "src/b.ts", line: 4, comments: { nodes: [] } },
      { id: "C", isResolved: false, path: "src/c.ts", line: null, comments: { nodes: [{ author: null, body: "outdated" }] } },
    ];
    expect(unresolvedThreads(nodes)).toEqual([
      { id: "A", path: "src/a.ts", line: 3, comments: [{ author: "x", body: "hi" }] },
      { id: "C", path: "src/c.ts", line: null, comments: [{ author: "ghost", body: "outdated" }] },
    ]);
  });
});

describe("AddressResult schema", () => {
  it("rejects unknown statuses", () => {
    expect(AddressResult.safeParse({ threads: [{ id: "T1", status: "merged", note: "n" }], summary: "s" }).success).toBe(false);
  });
});

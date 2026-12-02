import { describe, expect, it } from "vitest";
import { buildReview, commentableLines } from "../scripts/post-review.ts";
import { Review } from "../scripts/review-schema.ts";

const patch = [
  "@@ -10,6 +10,7 @@ export type CartItem = {",
  " export class Cart {",
  "   items: CartItem[] = [];",
  "   discounts: number[] = [];",
  "+  private appliedCodes = new Set<string>();",
  " ",
  "   addItem(item: CartItem): void {",
  "     if (item.quantity <= 0) {",
  "@@ -32,6 +33,8 @@ export class Cart {",
  "     if (percentOff === undefined) {",
  "-      return;",
  "+      throw new Error();",
  "+    }",
].join("\n");

const files = [{ filename: "src/cart.ts", patch }];

describe("commentableLines", () => {
  it("includes added and context lines with new-file numbering, and skips removed lines", () => {
    expect([...commentableLines(patch)]).toEqual([10, 11, 12, 13, 14, 15, 16, 33, 34, 35]);
  });

  it("returns nothing for a file without a patch", () => {
    expect(commentableLines("").size).toBe(0);
  });
});

describe("buildReview", () => {
  it("posts in-diff comments inline and moves the rest into the body", () => {
    const review = buildReview(
      {
        verdict: "comment",
        summary: "Looks good.",
        comments: [
          { path: "src/cart.ts", line: 13, severity: "suggestion", body: "Name this appliedDiscountCodes." },
          { path: "src/discounts.ts", line: 3, severity: "suggestion", body: "Share the normalization." },
        ],
      },
      files,
    );
    expect(review.event).toBe("COMMENT");
    expect(review.comments).toEqual([
      { path: "src/cart.ts", line: 13, side: "RIGHT", body: "**Suggestion:** Name this appliedDiscountCodes." },
    ]);
    expect(review.body).toContain("`src/discounts.ts:3` **Suggestion:** Share the normalization.");
  });

  it("requests changes only when a comment is blocking", () => {
    const comment = { path: "src/cart.ts", line: 34, body: "This now throws for a valid code." };
    expect(buildReview({ verdict: "comment", summary: "s", comments: [{ ...comment, severity: "blocking" }] }, files).event)
      .toBe("REQUEST_CHANGES");
    expect(buildReview({ verdict: "request_changes", summary: "s", comments: [{ ...comment, severity: "suggestion" }] }, files).event)
      .toBe("COMMENT");
  });
});

describe("Review schema", () => {
  it("rejects an approve verdict", () => {
    expect(Review.safeParse({ verdict: "approve", summary: "LGTM", comments: [] }).success).toBe(false);
  });

  it("rejects unexpected fields", () => {
    expect(Review.safeParse({ verdict: "comment", summary: "s", comments: [], merge: true }).success).toBe(false);
  });
});

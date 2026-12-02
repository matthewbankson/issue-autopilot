// The reviewer's output format, defined once. Claude gets it as a JSON Schema (--json-schema),
// and post-review.ts validates the result against the same definition before posting anything.
//
// Usage: node scripts/review-schema.ts > review.schema.json
import { z } from "zod";

export const ReviewComment = z.strictObject({
  path: z.string().min(1),
  // Line number in the file after the change.
  line: z.number().int().positive(),
  severity: z.enum(["blocking", "suggestion"]),
  body: z.string().min(1),
});

// There is deliberately no "approve": approving stays with a person.
export const Review = z.strictObject({
  verdict: z.enum(["comment", "request_changes"]),
  summary: z.string().min(1),
  comments: z.array(ReviewComment),
});

export type ReviewComment = z.infer<typeof ReviewComment>;
export type Review = z.infer<typeof Review>;

if (import.meta.main) {
  const { $schema: _, ...schema } = z.toJSONSchema(Review);
  console.log(JSON.stringify(schema));
}

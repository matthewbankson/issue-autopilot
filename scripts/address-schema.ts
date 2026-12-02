// The addresser's output format, defined once: Claude gets it as a JSON Schema, and
// reply-threads.ts validates the result against it before replying anywhere.
//
// Usage: node scripts/address-schema.ts > address.schema.json
import { z } from "zod";

export const AddressResult = z.strictObject({
  threads: z.array(
    z.strictObject({
      id: z.string().min(1),
      status: z.enum(["fixed", "skipped"]),
      // One sentence: what changed, or why it was skipped.
      note: z.string().min(1),
    }),
  ),
  summary: z.string().min(1),
});

export type AddressResult = z.infer<typeof AddressResult>;

if (import.meta.main) {
  const { $schema: _, ...schema } = z.toJSONSchema(AddressResult);
  console.log(JSON.stringify(schema));
}

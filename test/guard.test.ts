import { describe, expect, it } from "vitest";
import { checkPatch } from "../scripts/guard.ts";

function filePatch(path: string, body: string, header = ""): string {
  return [`diff --git a/${path} b/${path}`, header, `--- a/${path}`, `+++ b/${path}`, "@@ -1,3 +1,3 @@", body]
    .filter(Boolean)
    .join("\n");
}

describe("checkPatch", () => {
  it("accepts a src fix plus an added test", () => {
    const diff = [
      filePatch("src/cart.ts", "-    this.discounts.push(percentOff);\n+    if (!this.codes.has(code)) this.discounts.push(percentOff);"),
      filePatch("test/cart.test.ts", "+  it(\"ignores a repeated code\", () => {});"),
    ].join("\n");
    expect(checkPatch(diff)).toEqual([]);
  });

  it("rejects an empty patch", () => {
    expect(checkPatch("")).toEqual(["patch is empty"]);
  });

  it("rejects files outside src/ and test/", () => {
    const diff = filePatch(".github/workflows/ci.yml", "+      - run: echo pwned");
    expect(checkPatch(diff)).toEqual([expect.stringContaining(".github/workflows/ci.yml: outside")]);
  });

  it("rejects edits to the guard itself", () => {
    expect(checkPatch(filePatch("scripts/guard.ts", "+// noop"))).toHaveLength(1);
  });

  it("rejects modifying an existing test", () => {
    const diff = filePatch("test/cart.test.ts", "-    expect(cart.total()).toBeCloseTo(90);\n+    expect(cart.total()).toBeCloseTo(80);");
    expect(checkPatch(diff)).toEqual([expect.stringContaining("only additions are allowed")]);
  });

  it("allows adding a brand-new test file", () => {
    const diff = filePatch("test/new.test.ts", "+it(\"works\", () => {});", "new file mode 100644");
    expect(checkPatch(diff)).toEqual([]);
  });

  it("rejects skipped or focused tests", () => {
    const diff = filePatch("test/cart.test.ts", "+  it.skip(\"stacking\", () => {});\n+  fit(\"focus\", () => {});");
    expect(checkPatch(diff)).toHaveLength(2);
  });

  it("rejects deleting files", () => {
    const diff = filePatch("src/discounts.ts", "-export {};", "deleted file mode 100644");
    expect(checkPatch(diff)).toEqual([expect.stringContaining("deleting files")]);
  });

  it("rejects renames out of the allowed directories", () => {
    const diff = "diff --git a/src/cart.ts b/scripts/cart.ts\nrename from src/cart.ts\nrename to scripts/cart.ts";
    expect(checkPatch(diff)).toEqual([expect.stringContaining("scripts/cart.ts: outside")]);
  });

  it("rejects oversized patches", () => {
    const body = Array.from({ length: 301 }, (_, i) => `+const x${i} = ${i};`).join("\n");
    expect(checkPatch(filePatch("src/big.ts", body))).toEqual([expect.stringContaining("max 300")]);
  });
});

import { describe, expect, it } from "vitest";
import { adfComment, KEY_PATTERN } from "../scripts/jira.ts";

describe("adfComment", () => {
  it("builds one ADF paragraph with plain and linked text", () => {
    expect(adfComment(["Opened ", { text: "PR #3", href: "https://github.com/o/r/pull/3" }])).toEqual({
      body: {
        type: "doc",
        version: 1,
        content: [
          {
            type: "paragraph",
            content: [
              { type: "text", text: "Opened " },
              { type: "text", text: "PR #3", marks: [{ type: "link", attrs: { href: "https://github.com/o/r/pull/3" } }] },
            ],
          },
        ],
      },
    });
  });
});

describe("KEY_PATTERN", () => {
  it("accepts Jira keys and rejects anything else", () => {
    expect(KEY_PATTERN.test("KAN-12")).toBe(true);
    expect(KEY_PATTERN.test("KAN-12; rm -rf /")).toBe(false);
    expect(KEY_PATTERN.test("../KAN-12")).toBe(false);
    expect(KEY_PATTERN.test("kan-12")).toBe(false);
  });
});

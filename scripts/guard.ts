// Patch policy for agent-written changes. Run from a trusted checkout of main, never from the
// code under review, so a patch can't weaken its own checks.
//
// Usage: node scripts/guard.ts patch.diff   (exits 1 and prints each violation if rejected)
import { readFileSync } from "node:fs";

const MAX_CHANGED_LINES = 300;
const ALLOWED_DIRS = ["src/", "test/"];
// Ways to make a test suite pass without fixing anything.
const TEST_ESCAPE_HATCH = /\.(skip|only|todo)\b|\b(xit|xdescribe|xtest|fit|fdescribe)\s*\(/;

type FilePatch = {
  oldPath: string;
  newPath: string;
  isNew: boolean;
  isDeleted: boolean;
  isBinary: boolean;
  added: string[];
  removed: string[];
};

export function parsePatch(diff: string): FilePatch[] {
  const files: FilePatch[] = [];
  let current: FilePatch | undefined;

  for (const line of diff.split("\n")) {
    const header = line.match(/^diff --git a\/(.+) b\/(.+)$/);
    if (header) {
      current = {
        oldPath: header[1]!,
        newPath: header[2]!,
        isNew: false,
        isDeleted: false,
        isBinary: false,
        added: [],
        removed: [],
      };
      files.push(current);
      continue;
    }
    if (!current) continue;

    if (line.startsWith("new file mode")) current.isNew = true;
    else if (line.startsWith("deleted file mode")) current.isDeleted = true;
    else if (line.startsWith("GIT binary patch") || line.startsWith("Binary files")) current.isBinary = true;
    else if (line.startsWith("+++") || line.startsWith("---")) continue;
    else if (line.startsWith("+")) current.added.push(line.slice(1));
    else if (line.startsWith("-")) current.removed.push(line.slice(1));
  }
  return files;
}

export function checkPatch(diff: string): string[] {
  const files = parsePatch(diff);
  if (files.length === 0) return ["patch is empty"];

  const violations: string[] = [];
  const changed = files.reduce((n, f) => n + f.added.length + f.removed.length, 0);
  if (changed > MAX_CHANGED_LINES) {
    violations.push(`patch changes ${changed} lines (max ${MAX_CHANGED_LINES})`);
  }

  for (const f of files) {
    for (const path of new Set([f.oldPath, f.newPath])) {
      if (!ALLOWED_DIRS.some((dir) => path.startsWith(dir)) || path.includes("..")) {
        violations.push(`${path}: outside ${ALLOWED_DIRS.join(" and ")}`);
      }
    }
    if (f.isBinary) violations.push(`${f.newPath}: binary changes are not allowed`);
    if (f.isDeleted) violations.push(`${f.oldPath}: deleting files is not allowed`);

    if (f.newPath.startsWith("test/")) {
      if (!f.isNew && f.removed.length > 0) {
        violations.push(`${f.newPath}: modifies or removes ${f.removed.length} existing test line(s); only additions are allowed`);
      }
      for (const line of f.added) {
        if (TEST_ESCAPE_HATCH.test(line)) {
          violations.push(`${f.newPath}: adds a skipped/focused test: ${line.trim()}`);
        }
      }
    }
  }
  return violations;
}

if (import.meta.main) {
  const path = process.argv[2];
  if (!path) {
    console.error("usage: node scripts/guard.ts <patch.diff>");
    process.exit(2);
  }
  const violations = checkPatch(readFileSync(path, "utf8"));
  if (violations.length > 0) {
    console.error("Patch rejected:");
    for (const v of violations) console.error(`  - ${v}`);
    process.exit(1);
  }
  console.log("Patch accepted.");
}

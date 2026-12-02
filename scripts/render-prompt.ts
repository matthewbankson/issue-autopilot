// Fills {{NAME}} placeholders in a prompt template from environment variables.
// In Actions it writes `prompt` (and `schema`, if given) to $GITHUB_OUTPUT; locally it prints the prompt.
//
// Usage: node scripts/render-prompt.ts prompts/implement.md [prompts/implement.schema.json]
import { randomUUID } from "node:crypto";
import { appendFileSync, readFileSync } from "node:fs";

export function render(template: string, env: Record<string, string | undefined>): string {
  // A single pass over the template, so placeholder-looking text inside a value is left alone.
  return template.replace(/\{\{([A-Z_]+)\}\}/g, (_, name: string) => {
    const value = env[name];
    if (value === undefined) throw new Error(`missing environment variable ${name}`);
    return value;
  });
}

// Multi-line outputs use a heredoc delimiter; a random one means untrusted text can't end it early.
function writeOutput(file: string, name: string, value: string): void {
  const delimiter = `EOF_${randomUUID()}`;
  appendFileSync(file, `${name}<<${delimiter}\n${value}\n${delimiter}\n`);
}

if (import.meta.main) {
  const [templatePath, schemaPath] = process.argv.slice(2);
  if (!templatePath) {
    console.error("usage: node scripts/render-prompt.ts <template> [schema.json]");
    process.exit(2);
  }
  const prompt = render(readFileSync(templatePath, "utf8"), process.env);
  const outputFile = process.env.GITHUB_OUTPUT;
  if (!outputFile) {
    console.log(prompt);
  } else {
    writeOutput(outputFile, "prompt", prompt);
    if (schemaPath) {
      writeOutput(outputFile, "schema", JSON.stringify(JSON.parse(readFileSync(schemaPath, "utf8"))));
    }
  }
}

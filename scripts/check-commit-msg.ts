/// <reference types="node" />
// The commit-msg hook (.vite-hooks/commit-msg): a commit message says what kind of change it is
// (Conventional Commits), so the history reads at a glance.
//   feat: ...  fix: ...  docs(manual): ...  refactor!: ...  (see COMMIT_TYPES)
import { readFileSync } from "node:fs";

/** The kinds of change a commit message can start with. */
export const COMMIT_TYPES = [
  "feat",
  "fix",
  "perf",
  "docs",
  "refactor",
  "test",
  "ci",
  "chore",
  "build",
  "style",
  "revert",
] as const;

const MESSAGE = /^([a-z]+)(?:\(([^)]+)\))?(!)?: (.+)$/;

/** Whether `subject` starts with a known type: `type(scope)!: description`. */
export function isConventional(subject: string): boolean {
  const m = MESSAGE.exec(subject.trim());
  return m !== null && (COMMIT_TYPES as readonly string[]).includes(m[1]);
}

/** Messages git or tools write, which the check lets through. */
export function isAutomaticMessage(subject: string): boolean {
  return /^(Merge |Revert "|fixup! |squash! |amend! )/.test(subject);
}

const file = process.argv.slice(2).find((a) => a !== "--");
if (!file) {
  console.error("usage: check-commit-msg <message file>");
  process.exit(2);
}
const subject =
  readFileSync(file, "utf8")
    .split("\n")
    .filter((line) => !line.startsWith("#"))
    .join("\n")
    .trim()
    .split("\n")[0] ?? "";

if (!isAutomaticMessage(subject) && !isConventional(subject)) {
  console.error(`The commit message must start with a type, like "feat: ..." or "fix(enemies): ...".
Types: ${COMMIT_TYPES.join(", ")}. Add ! after the type for a breaking change.
Got: "${subject}"`);
  process.exit(1);
}

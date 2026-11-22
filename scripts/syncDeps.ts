/// <reference types="node" />
// Keeps the packages that must match the installed Vite+ in step with it, and the versions shown
// in the README and the manual current:
//   vp run deps:sync    fix package.json, reinstall, rewrite the versions blocks
//   vp run deps:check   fail if a pin doesn't match Vite+ (what CI does first)
//
// Why: Vite+ ships its own Vite core and Vitest. Two of our pins must follow it, and Dependabot
// can't move them right: the `vite` alias (npm:@voidzero-dev/vite-plus-core@...), which it doesn't
// update at all, and @vitest/browser-playwright, which it moves to the newest Vitest rather than
// the one Vite+ ships. Mismatched, the tests warn about mixed Vitest versions. The workflow
// dependabot-sync.yml runs this on Dependabot's pull requests (see the manual, "Releases").
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

interface Manifest {
  version?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

/** A pin that doesn't match what Vite+ ships. */
export interface Mismatch {
  name: string;
  section: "dependencies" | "devDependencies";
  have: string;
  want: string;
}

/**
 * What our package.json should pin, given Vite+'s own package.json: the `vite` alias to the same
 * Vite core Vite+ depends on, and Vitest's browser provider to the Vitest it ships. Returns only
 * the pins that differ (none: all in step). A pin our package.json doesn't have is left alone.
 */
export function vitePlusMismatches(ours: Manifest, vitePlus: Manifest): Mismatch[] {
  const theirs = vitePlus.dependencies ?? {};
  const wanted: Record<string, string | undefined> = {
    vite: theirs.vite,
    "@vitest/browser-playwright": theirs.vitest,
  };
  const out: Mismatch[] = [];
  for (const [name, want] of Object.entries(wanted)) {
    if (!want) continue;
    for (const section of ["dependencies", "devDependencies"] as const) {
      const have = ours[section]?.[name];
      if (have !== undefined && have !== want) out.push({ name, section, have, want });
    }
  }
  return out;
}

/** package.json's text with the mismatched pins set to what they should be (formatting kept). */
export function withPins(text: string, mismatches: Mismatch[]): string {
  let out = text;
  for (const { name, have, want } of mismatches) {
    out = out.replace(`"${name}": "${have}"`, `"${name}": "${want}"`);
  }
  return out;
}

const readJson = (path: string) => JSON.parse(readFileSync(path, "utf8")) as Manifest;

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const vitePlus = readJson("node_modules/vite-plus/package.json");
  const mismatches = vitePlusMismatches(readJson("package.json"), vitePlus);
  const list = mismatches.map((m) => `  ${m.name}: ${m.have} → ${m.want}`).join("\n");

  if (process.argv.includes("--check")) {
    if (mismatches.length > 0) {
      console.error(
        `These pins don't match the installed Vite+ ${vitePlus.version}:\n${list}\n` +
          "Run `vp run deps:sync` (it also updates the versions in the README and the manual)."
      );
      process.exit(1);
    }
    console.log(`The pins match Vite+ ${vitePlus.version}.`);
  } else {
    if (mismatches.length > 0) {
      writeFileSync("package.json", withPins(readFileSync("package.json", "utf8"), mismatches));
      console.log(`Pinned to Vite+ ${vitePlus.version}:\n${list}`);
      // The lockfile must change with the pins, CI or not
      execSync("vp install --no-frozen-lockfile", { stdio: "inherit" });
    } else {
      console.log(`The pins match Vite+ ${vitePlus.version}.`);
    }
    execSync("vp run docs:versions", { stdio: "inherit" });
  }
}

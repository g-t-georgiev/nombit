import { describe, expect, it } from "vite-plus/test";
import { readFileSync } from "node:fs";
import { vitePlusMismatches, withPins } from "../../scripts/syncDeps";

/** Vite+ 1.7.0's own dependencies, as far as they matter here. */
const VITE_PLUS_170 = {
  version: "1.7.0",
  dependencies: { vite: "npm:@voidzero-dev/vite-plus-core@8.3.8000", vitest: "5.1.0" },
};

describe("Keeping the Vite+ pins in step (deps:sync)", () => {
  it("finds the pins Dependabot leaves behind: the vite alias and the browser provider", () => {
    // What Dependabot's Vite+ 1.7.0 pull request (#23) looked like
    const ours = {
      dependencies: { vite: "npm:@voidzero-dev/vite-plus-core@1.4.0", react: "^19.3.1" },
      devDependencies: { "@vitest/browser-playwright": "5.1.1", "vite-plus": "1.7.0" },
    };
    expect(vitePlusMismatches(ours, VITE_PLUS_170)).toEqual([
      {
        name: "vite",
        section: "dependencies",
        have: "npm:@voidzero-dev/vite-plus-core@1.4.0",
        want: "npm:@voidzero-dev/vite-plus-core@8.3.8000",
      },
      {
        name: "@vitest/browser-playwright",
        section: "devDependencies",
        have: "5.1.1",
        want: "5.1.0",
      },
    ]);
  });

  it("finds nothing when they match, and leaves pins we don't have alone", () => {
    const ours = {
      dependencies: { vite: "npm:@voidzero-dev/vite-plus-core@8.3.8000" },
      devDependencies: { "@vitest/browser-playwright": "5.1.0" },
    };
    expect(vitePlusMismatches(ours, VITE_PLUS_170)).toEqual([]);
    expect(vitePlusMismatches({}, VITE_PLUS_170)).toEqual([]);
  });

  it("rewrites only those pins, keeping package.json's formatting", () => {
    const text = '{\n  "dependencies": {\n    "vite": "npm:x@1.4.0",\n    "react": "^19"\n  }\n}\n';
    const fixed = withPins(text, [
      { name: "vite", section: "dependencies", have: "npm:x@1.4.0", want: "npm:x@8.3.8000" },
    ]);
    expect(fixed).toBe(text.replace("npm:x@1.4.0", "npm:x@8.3.8000"));
  });

  it("this checkout's pins match its installed Vite+", () => {
    type Manifest = Parameters<typeof vitePlusMismatches>[0];
    const read = (p: string) => JSON.parse(readFileSync(p, "utf8")) as Manifest;
    expect(
      vitePlusMismatches(read("package.json"), read("node_modules/vite-plus/package.json")),
      "run vp run deps:sync"
    ).toEqual([]);
  });
});

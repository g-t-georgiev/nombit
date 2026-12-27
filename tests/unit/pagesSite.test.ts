/// <reference types="node" />
import { afterEach, describe, expect, it } from "vite-plus/test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { basePath, type Branch, hasBuild, makeSite, slugFor } from "../../scripts/pagesSite";

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
const temp = () => {
  const d = mkdtempSync(join(tmpdir(), "pages-"));
  dirs.push(d);
  return d;
};
const newSite = () => join(temp(), "site");
/** A fake build: index.html naming the branch and its base path, and an assets folder. */
function build({ branch }: Branch, base: string): string {
  const dist = temp();
  writeFileSync(join(dist, "index.html"), `${branch} at ${base}`);
  mkdirSync(join(dist, "assets"));
  writeFileSync(join(dist, "assets", "game.js"), branch);
  return dist;
}
const at = (date: string, branch: string): Branch => ({ branch, sha: `${branch}0000000`, date });
const read = (...path: string[]) => readFileSync(join(...path), "utf8");

describe("Branch builds on GitHub Pages", () => {
  it("gives every branch a folder in its URL, main included", () => {
    expect(basePath("main", "/lab/")).toBe("/lab/main/");
    expect(basePath("dev", "/lab/")).toBe("/lab/dev/");
    expect(basePath("refactor/pass-2")).toBe("/refactor-pass-2/"); // the site at a domain's root
    expect(slugFor("Feature/Enemy_House!!")).toBe("feature-enemy-house");
    // The site's own files can't be taken by a branch
    expect(slugFor("branches")).toBe("branch-branches");
    expect(slugFor("index.html")).toBe("branch-index.html");
  });

  it("builds every branch into its folder, for the path it is served from", () => {
    const site = newSite();
    const branches = [at("2026-11-19 12:00", "feature/x"), at("2026-11-19 10:00", "main")];
    makeSite(site, branches, build, "/lab/");
    expect(read(site, "main", "index.html")).toBe("main at /lab/main/");
    expect(read(site, "feature-x", "index.html")).toBe("feature/x at /lab/feature-x/");
    expect(read(site, "feature-x", "assets", "game.js")).toBe("feature/x");
    expect(existsSync(join(site, ".nojekyll"))).toBe(true);
    expect(read(site, "index.html")).toContain('href="/lab/main/"');
    // The old address of the list sends the browser on to the front page
    expect(read(site, "branches", "index.html")).toContain('content="0; url=/lab/"');
  });

  it("two branches on the same commit both get their build", () => {
    const site = newSite();
    const same = { sha: "448e844", date: "2026-12-27 12:59" };
    makeSite(
      site,
      ["dev", "main"].map((branch) => ({ branch, ...same })),
      build
    );
    expect(existsSync(join(site, "dev", "index.html"))).toBe(true);
    expect(existsSync(join(site, "main", "index.html"))).toBe(true);
  });

  it("leaves out Dependabot's branches, gh-pages and HEAD", () => {
    expect(["main", "dev", "dependabot-notes"].every(hasBuild)).toBe(true);
    const site = newSite();
    const names = ["HEAD", "gh-pages", "dependabot/npm/vite", "dev"];
    const made = makeSite(
      site,
      names.map((n) => at("2026-11-19 10:00", n)),
      build
    );
    expect(made.branches.map((b) => b.branch)).toEqual(["dev"]);
  });

  it("a branch that doesn't build is listed as failed, and the others are published", () => {
    const site = newSite();
    const branches = [at("2026-11-19 11:00", "broken"), at("2026-11-19 10:00", "main")];
    makeSite(site, branches, (b, base) => (b.branch === "broken" ? null : build(b, base)));
    expect(existsSync(join(site, "main", "index.html"))).toBe(true);
    expect(existsSync(join(site, "broken"))).toBe(false);
    const page = read(site, "index.html");
    expect(page).toContain("build failed");
    expect(page).not.toContain('href="/broken/"');
  });

  it("two names that give one folder: the first keeps it, the other is listed as failed", () => {
    const site = newSite();
    const branches = [at("2026-11-19 11:00", "feature/x"), at("2026-11-19 10:00", "feature-x")];
    const made = makeSite(site, branches, build);
    expect(read(site, "feature-x", "assets", "game.js")).toBe("feature/x");
    expect(made.branches.map((b) => b.failed ?? false)).toEqual([false, true]);
  });

  it("only makes a site in a new folder, never over files that are there", () => {
    expect(() => makeSite(temp(), [], build)).toThrow("already exists");
  });

  it("lists main first, then the other branches newest first, with their last commit", () => {
    const site = newSite();
    const branches = [
      at("2026-11-19 11:00", "dev"),
      at("2026-11-19 10:00", "main"),
      { ...at("2026-11-19 12:00", "feature/<b>"), subject: "feat: a <new> thing" },
    ];
    makeSite(site, branches, build, "/lab/", "https://github.com/someone/lab");
    const page = read(site, "index.html");
    expect(page.indexOf(">main<")).toBeLessThan(page.indexOf("feature/&lt;b&gt;"));
    expect(page.indexOf("feature/&lt;b&gt;")).toBeLessThan(page.indexOf(">dev<"));
    expect(page).toContain('href="/lab/feature-b/"');
    expect(page).toContain("feat: a &lt;new&gt; thing");
    expect(page).toContain('href="https://github.com/someone/lab/commit/');
    expect(page).toContain('href="https://github.com/someone/lab/tree/feature/&lt;b&gt;"');
  });
});

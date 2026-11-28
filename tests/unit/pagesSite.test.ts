/// <reference types="node" />
import { afterEach, describe, expect, it } from "vite-plus/test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { basePath, publish, readManifest, remove, slugFor } from "../../scripts/pagesSite";

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
const temp = () => {
  const d = mkdtempSync(join(tmpdir(), "pages-"));
  dirs.push(d);
  return d;
};
/** A fake build: index.html naming the branch, and an assets folder. */
function build(name: string): string {
  const dist = temp();
  writeFileSync(join(dist, "index.html"), `<title>${name}</title>`);
  mkdirSync(join(dist, "assets"));
  writeFileSync(join(dist, "assets", `${name}.js`), name);
  return dist;
}
const at = (date: string, branch: string) => ({ branch, sha: `${branch}0000000`, date });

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

  it("every build sits in its folder; the front page is the list", () => {
    const site = temp();
    publish(site, build("main1"), at("2026-11-19 10:00", "main"));
    publish(site, build("dev"), at("2026-11-19 11:00", "dev"));
    publish(site, build("feature"), at("2026-11-19 12:00", "feature/x"));
    publish(site, build("main2"), at("2026-11-19 13:00", "main"));

    expect(readFileSync(join(site, "main", "index.html"), "utf8")).toBe("<title>main2</title>");
    expect(readdirSync(join(site, "main", "assets"))).toEqual(["main2.js"]); // the old build went
    expect(readFileSync(join(site, "dev", "index.html"), "utf8")).toBe("<title>dev</title>");
    expect(existsSync(join(site, "feature-x", "assets", "feature.js"))).toBe(true);
    expect(existsSync(join(site, ".nojekyll"))).toBe(true);
    expect(readFileSync(join(site, "index.html"), "utf8")).toContain('href="/main/"');
    // The old address of the list sends the browser on to the front page
    expect(readFileSync(join(site, "branches", "index.html"), "utf8")).toContain(
      'http-equiv="refresh" content="0; url=/"'
    );
    expect(
      readManifest(site)
        .branches.map((b) => b.slug)
        .sort()
    ).toEqual(["dev", "feature-x", "main"]);
  });

  it("a new push of a branch replaces its build; a deleted branch's build goes", () => {
    const site = temp();
    publish(site, build("main"), at("2026-11-19 10:00", "main"));
    publish(site, build("old"), at("2026-11-19 11:00", "dev"));
    publish(site, build("new"), at("2026-11-19 12:00", "dev"));
    expect(readdirSync(join(site, "dev", "assets"))).toEqual(["new.js"]);
    expect(readManifest(site).branches).toHaveLength(2);

    remove(site, "dev");
    expect(existsSync(join(site, "dev"))).toBe(false);
    expect(readManifest(site).branches.map((b) => b.branch)).toEqual(["main"]);
  });

  it("lists main first, then the other branches newest first, with their last commit", () => {
    const site = temp();
    publish(site, build("main"), at("2026-11-19 10:00", "main"));
    publish(site, build("dev"), at("2026-11-19 11:00", "dev"));
    publish(
      site,
      build("f"),
      { ...at("2026-11-19 12:00", "feature/<b>"), subject: "feat: a <new> thing" },
      "/lab/",
      "https://github.com/someone/lab"
    );
    const page = readFileSync(join(site, "index.html"), "utf8");
    expect(page.indexOf(">main<")).toBeLessThan(page.indexOf("feature/&lt;b&gt;"));
    expect(page.indexOf("feature/&lt;b&gt;")).toBeLessThan(page.indexOf(">dev<"));
    expect(page).toContain('href="/lab/feature-b/"');
    expect(page).toContain("feat: a &lt;new&gt; thing");
    expect(page).toContain('href="https://github.com/someone/lab/commit/');
    expect(page).toContain('href="https://github.com/someone/lab/tree/feature/&lt;b&gt;"');
  });

  it("takes main's old root build off a site made before every branch had a folder", () => {
    const site = temp();
    mkdirSync(join(site, "assets"));
    writeFileSync(join(site, "assets", "old.js"), "old");
    writeFileSync(join(site, "index.html"), "<title>old root</title>");
    writeFileSync(
      join(site, "previews.json"),
      JSON.stringify({ root: { files: ["index.html", "assets"] }, branches: [] })
    );
    publish(site, build("dev"), at("2026-11-19 11:00", "dev"));
    expect(existsSync(join(site, "assets"))).toBe(false);
    expect(readFileSync(join(site, "index.html"), "utf8")).toContain("builds per branch");
    expect(readManifest(site).root).toBeUndefined();
  });
});

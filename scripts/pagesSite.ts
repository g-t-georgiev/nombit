/// <reference types="node" />
// The GitHub Pages site, one build per branch (see the manual, "Testing and CI" > "The live site
// and branch builds"):
//
//   /<repo>/                 the list of builds: every branch, with its last commit
//   /<repo>/<branch>/        each branch's build, main included: /<repo>/main/, /<repo>/dev/, ...
//   /<repo>/branches/        the old address of the list: sends the browser on to /<repo>/
//
// Every run builds every branch of origin afresh, so nothing is kept between runs and a deleted
// branch simply isn't there. CI (.github/workflows/pages.yml) calls:
//   vpx ./scripts/pagesSite.ts --site <new dir> [--root /<repo>/] [--repo <GitHub URL>]
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { GAME_TAGLINE, GAME_TITLE } from "../src/brand";

/** The branch listed first, as the one to play. */
export const MAIN_BRANCH = "main";
/** Names the site's own files use: a branch can't take them as its folder. */
const RESERVED = new Set(["branches", "index.html", "previews.json", "404.html"]);

/** A branch's folder: lowercase, anything but letters, digits, dots and dashes becomes a dash. */
export function slugFor(branch: string): string {
  const slug = branch
    .toLowerCase()
    .replace(/[^a-z0-9.-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "");
  const safe = slug || "branch";
  return RESERVED.has(safe) ? `branch-${safe}` : safe;
}

/** Branches with no build: Dependabot's, and gh-pages (where the site was once stored). */
export const hasBuild = (branch: string): boolean =>
  branch !== "HEAD" && branch !== "gh-pages" && !branch.startsWith("dependabot/");

/** The path a branch's build is served from: `/<repo>/<slug>/`, main included. */
export function basePath(branch: string, root = "/"): string {
  return `${root}${slugFor(branch)}/`;
}

/** A branch and its last commit. */
export interface Branch {
  branch: string;
  sha: string;
  /** When the commit was made, "YYYY-MM-DD HH:MM UTC". */
  date: string;
  /** The first line of the commit's message. */
  subject?: string;
}

export interface PreviewEntry extends Branch {
  slug: string;
  /** The branch didn't build: it is listed, without a link to play it. */
  failed?: boolean;
}

/** What the site holds, also kept in its previews.json. */
export interface SiteManifest {
  /** The repository's GitHub URL, for links to branches and commits. */
  repo?: string;
  branches: PreviewEntry[];
}

const escape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Main first, then the other branches, the latest commit first. */
export function orderedBuilds(manifest: SiteManifest): PreviewEntry[] {
  const others = manifest.branches
    .filter((b) => b.branch !== MAIN_BRANCH)
    .sort((x, y) => y.date.localeCompare(x.date));
  const main = manifest.branches.find((b) => b.branch === MAIN_BRANCH);
  return main ? [main, ...others] : others;
}

/** One build's row: its link, what its last commit says, the commit and its date. */
function row(b: PreviewEntry, root: string, repo: string | undefined): string {
  const short = escape(b.sha.slice(0, 7));
  const commit = repo
    ? `<a class="sha" href="${escape(repo)}/commit/${escape(b.sha)}">${short}</a>`
    : `<code class="sha">${short}</code>`;
  const source = repo
    ? ` <a class="src" href="${escape(repo)}/tree/${escape(b.branch)}" title="The branch on GitHub">source</a>`
    : "";
  const tag = b.branch === MAIN_BRANCH ? ' <span class="tag">main line</span>' : "";
  const name = `<span class="name">${escape(b.branch)}</span>`;
  const play = b.failed
    ? `<b>${name}</b> <span class="tag failed">build failed</span>`
    : `<a class="play" href="${root}${b.slug}/">▶ ${name}</a>`;
  return `<li>
  ${play}${tag}
  <p class="subject">${b.subject ? escape(b.subject) : "&nbsp;"}</p>
  <p class="meta">${commit} · ${escape(b.date)}${source}</p>
</li>`;
}

/** The site's front page: every build on the site, main first. */
export function renderIndex(manifest: SiteManifest, root = "/"): string {
  const builds = orderedBuilds(manifest);
  const list =
    builds.length > 0
      ? `<ul>\n${builds.map((b) => row(b, root, manifest.repo)).join("\n")}\n</ul>`
      : "<p>No builds yet: push a branch to publish one.</p>";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(GAME_TITLE)}: builds per branch</title>
<style>
  body { font-family: system-ui, sans-serif; background: #0a0a0a; color: #e5e5e5; margin: 0; padding: 24px 16px; }
  main { max-width: 760px; margin: 0 auto; }
  h1 { color: #fde047; font-size: 1.4rem; margin-bottom: 4px; }
  .lead { color: #a3a3a3; margin-top: 0; }
  .how { color: #a3a3a3; font-size: 0.9rem; border-left: 3px solid #262626; padding-left: 12px; }
  ul { list-style: none; padding: 0; }
  li { border: 1px solid #262626; border-radius: 10px; padding: 12px 14px; margin: 10px 0; background: #111; }
  li:first-child { border-color: #854d0e; }
  a { color: #67e8f9; }
  .play { font-weight: bold; font-size: 1.05rem; text-decoration: none; }
  .play:hover .name { text-decoration: underline; }
  .tag { font-size: 0.75rem; color: #fde68a; border: 1px solid #854d0e; border-radius: 6px; padding: 1px 6px; margin-left: 6px; }
  .failed { color: #fca5a5; border-color: #7f1d1d; }
  .subject { margin: 6px 0 2px; }
  .meta { margin: 0; color: #a3a3a3; font-size: 0.85rem; }
  .sha { color: #fde68a; font-family: ui-monospace, monospace; }
</style>
</head>
<body>
<main>
<h1>${escape(GAME_TITLE)}</h1>
<p class="lead">${escape(GAME_TAGLINE)}</p>
<p class="how">Every branch of the repository is built and published here on each push, so a
change can be played before it is merged. Pick a branch to load its build; <b>main</b> is the
main line. Each entry shows the branch's last commit and its date. A deleted branch's build goes
away.</p>
${list}
</main>
</body>
</html>
`;
}

/** The old address of the list (/branches/): sends the browser on to the front page. */
function renderRedirect(root: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="refresh" content="0; url=${root}">
<link rel="canonical" href="${root}">
<title>${escape(GAME_TITLE)}: builds per branch</title>
</head>
<body><p>The list of builds moved to <a href="${root}">${root}</a>.</p></body>
</html>
`;
}

function writeSiteFiles(site: string, manifest: SiteManifest, root: string): void {
  writeFileSync(join(site, "previews.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  writeFileSync(join(site, "index.html"), renderIndex(manifest, root));
  mkdirSync(join(site, "branches"), { recursive: true });
  writeFileSync(join(site, "branches", "index.html"), renderRedirect(root));
  writeFileSync(join(site, ".nojekyll"), ""); // serve the files as they are
}

/**
 * Makes the whole site in a new folder: every branch's build in its own, and the list. `build`
 * makes one branch's build for a base path and returns its folder, or null when it fails: one
 * broken branch doesn't keep the others off the site.
 */
export function makeSite(
  site: string,
  branches: Branch[],
  build: (branch: Branch, base: string) => string | null,
  root = "/",
  repo?: string
): SiteManifest {
  if (existsSync(site)) throw new Error(`${site} already exists: the site is made in a new folder`);
  mkdirSync(site, { recursive: true });
  const manifest: SiteManifest = { repo, branches: [] };
  for (const entry of branches.filter((b) => hasBuild(b.branch))) {
    const slug = slugFor(entry.branch);
    // Two names can give one folder (feature/x and feature-x): the first keeps it
    const taken = manifest.branches.some((b) => b.slug === slug);
    const dist = taken ? null : build(entry, basePath(entry.branch, root));
    if (dist) cpSync(dist, join(site, slug), { recursive: true });
    manifest.branches.push(dist ? { ...entry, slug } : { ...entry, slug, failed: true });
  }
  writeSiteFiles(site, manifest, root);
  return manifest;
}

/** Origin's branches as last fetched, the latest commit first. */
function originBranches(): Branch[] {
  const format = ["%(refname:lstrip=3)", "%(objectname)", "%(committerdate:unix)", "%(subject)"];
  const refs = execFileSync(
    "git",
    [
      "for-each-ref",
      "--sort=-committerdate",
      `--format=${format.join("%09")}`,
      "refs/remotes/origin",
    ],
    { encoding: "utf8" }
  );
  return refs
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [branch, sha, seconds, ...subject] = line.split("\t");
      const date = new Date(Number(seconds) * 1000).toISOString();
      return {
        branch,
        sha,
        date: `${date.slice(0, 16).replace("T", " ")} UTC`,
        subject: subject.join("\t") || undefined,
      };
    });
}

/** Builds a branch from its own checkout (a git worktree in `work`), with its own packages. */
function buildBranch(work: string, { branch, sha }: Branch, base: string): string | null {
  const tree = join(work, slugFor(branch));
  const run = (command: string, args: string[], cwd?: string) =>
    spawnSync(command, args, {
      cwd,
      stdio: "inherit",
      // Every build shows its branch in the footer
      env: { ...process.env, VITE_BUILD_BRANCH: branch },
    }).status === 0;
  console.log(`::group::${branch} → ${base}`);
  const ok =
    run("git", ["worktree", "add", "--detach", tree, sha]) &&
    run("vp", ["install"], tree) &&
    run("vp", ["build", "--base", base], tree);
  console.log("::endgroup::");
  if (!ok) console.log(`::warning::${branch} didn't build: the site lists it as failed`);
  return ok ? join(tree, "dist") : null;
}

// Run as a script
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const opt = (name: string) => {
    const i = process.argv.indexOf(name);
    return i >= 0 ? process.argv[i + 1] : undefined;
  };
  const site = opt("--site");
  if (!site) {
    console.error("usage: pagesSite.ts --site <new dir> [--root /<repo>/] [--repo <GitHub URL>]");
    process.exit(2);
  }
  const work = mkdtempSync(join(tmpdir(), "branch-builds-"));
  try {
    const { branches } = makeSite(
      resolve(site),
      originBranches(),
      (branch, base) => buildBranch(work, branch, base),
      opt("--root"),
      opt("--repo")
    );
    const built = branches.filter((b) => !b.failed).length;
    console.log(`Built ${built} of ${branches.length} branches.`);
    // Nothing built is a fault of the run, not of a branch: keep the site that is up
    if (built === 0) process.exitCode = 1;
  } finally {
    rmSync(work, { recursive: true, force: true });
    execFileSync("git", ["worktree", "prune"]);
  }
}

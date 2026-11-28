/// <reference types="node" />
// The GitHub Pages site, one build per branch (see the manual, "Testing and CI" > "The live site
// and branch builds"). The site lives in the gh-pages branch:
//
//   /<repo>/                 the list of builds: every branch, with its last commit
//   /<repo>/<branch>/        each branch's build, main included: /<repo>/main/, /<repo>/dev/, ...
//   /<repo>/branches/        the old address of the list: sends the browser on to /<repo>/
//
// CI (.github/workflows/pages.yml) builds a branch and calls:
//   vpx ./scripts/pagesSite.ts base <branch> [--root /<repo>/]     the build's base path
//   vpx ./scripts/pagesSite.ts publish --site <dir> --dist dist --branch <b> --sha <sha>
//                                       [--subject <commit subject>] [--repo <GitHub URL>]
//   vpx ./scripts/pagesSite.ts remove --site <dir> --branch <b>    (a deleted branch)
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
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

/** The path a branch's build is served from: `/<repo>/<slug>/`, main included. */
export function basePath(branch: string, root = "/"): string {
  return `${root}${slugFor(branch)}/`;
}

export interface PreviewEntry {
  branch: string;
  slug: string;
  sha: string;
  /** When it was built, "YYYY-MM-DD HH:MM UTC". */
  date: string;
  /** The first line of the commit's message. */
  subject?: string;
}

/** What the site holds, kept in its previews.json. */
export interface SiteManifest {
  /** The repository's GitHub URL, for links to branches and commits. */
  repo?: string;
  branches: PreviewEntry[];
  /**
   * Sites made before every branch had its own folder kept main's build at the root, with the
   * files it owned listed here. Removed (with those files) on the next publish.
   */
  root?: { files: string[] } | null;
}

const MANIFEST = "previews.json";
const emptyManifest = (): SiteManifest => ({ branches: [] });

export function readManifest(site: string): SiteManifest {
  const path = join(site, MANIFEST);
  return existsSync(path)
    ? (JSON.parse(readFileSync(path, "utf8")) as SiteManifest)
    : emptyManifest();
}

const escape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Main first, then the other branches, most recently built first. */
export function orderedBuilds(manifest: SiteManifest): PreviewEntry[] {
  const others = manifest.branches
    .filter((b) => b.branch !== MAIN_BRANCH)
    .sort((x, y) => y.date.localeCompare(x.date));
  const main = manifest.branches.find((b) => b.branch === MAIN_BRANCH);
  return main ? [main, ...others] : others;
}

/** One build's row: its link, what its last commit says, the commit and when it was built. */
function row(b: PreviewEntry, root: string, repo: string | undefined): string {
  const short = escape(b.sha.slice(0, 7));
  const commit = repo
    ? `<a class="sha" href="${escape(repo)}/commit/${escape(b.sha)}">${short}</a>`
    : `<code class="sha">${short}</code>`;
  const source = repo
    ? ` <a class="src" href="${escape(repo)}/tree/${escape(b.branch)}" title="The branch on GitHub">source</a>`
    : "";
  const tag = b.branch === MAIN_BRANCH ? ' <span class="tag">main line</span>' : "";
  return `<li>
  <a class="play" href="${root}${b.slug}/">▶ <span class="name">${escape(b.branch)}</span></a>${tag}
  <p class="subject">${b.subject ? escape(b.subject) : "&nbsp;"}</p>
  <p class="meta">${commit} · built ${escape(b.date)}${source}</p>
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
main line. Each entry shows the branch's last commit and when it was built. A deleted branch's
build goes away.</p>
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
  writeFileSync(join(site, MANIFEST), `${JSON.stringify(manifest, null, 2)}\n`);
  writeFileSync(join(site, "index.html"), renderIndex(manifest, root));
  mkdirSync(join(site, "branches"), { recursive: true });
  writeFileSync(join(site, "branches", "index.html"), renderRedirect(root));
  writeFileSync(join(site, ".nojekyll"), ""); // serve the files as they are
}

/** A site from before every branch had a folder: take main's old root build off it. */
function dropLegacyRoot(site: string, manifest: SiteManifest): void {
  for (const f of manifest.root?.files ?? []) {
    if (f === "index.html") continue; // the front page now
    rmSync(join(site, f), { recursive: true, force: true });
  }
  delete manifest.root;
}

/** Puts a branch's build on the site, in its folder (main's too). */
export function publish(
  site: string,
  dist: string,
  entry: { branch: string; sha: string; date: string; subject?: string },
  root = "/",
  repo?: string
): SiteManifest {
  mkdirSync(site, { recursive: true });
  const manifest = readManifest(site);
  dropLegacyRoot(site, manifest);
  if (repo) manifest.repo = repo;
  const slug = slugFor(entry.branch);
  rmSync(join(site, slug), { recursive: true, force: true });
  cpSync(dist, join(site, slug), { recursive: true });
  manifest.branches = [...manifest.branches.filter((b) => b.slug !== slug), { ...entry, slug }];
  writeSiteFiles(site, manifest, root);
  return manifest;
}

/** Takes a deleted branch's build off the site. */
export function remove(site: string, branch: string, root = "/"): SiteManifest {
  const manifest = readManifest(site);
  dropLegacyRoot(site, manifest);
  const slug = slugFor(branch);
  rmSync(join(site, slug), { recursive: true, force: true });
  manifest.branches = manifest.branches.filter((b) => b.slug !== slug);
  writeSiteFiles(site, manifest, root);
  return manifest;
}

// Run as a script
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [command, ...rest] = process.argv.slice(2).filter((a) => a !== "--");
  const opt = (name: string) => {
    const i = rest.indexOf(name);
    return i >= 0 ? rest[i + 1] : undefined;
  };
  const root = opt("--root") ?? "/";
  const need = (name: string) => {
    const v = opt(name);
    if (!v) {
      console.error(`missing ${name}`);
      process.exit(2);
    }
    return v;
  };
  if (command === "base") {
    const base = basePath(rest[0], root);
    console.log(base);
    // In GitHub Actions, also as the step's output
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `base=${base}\n`);
  } else if (command === "publish") {
    const m = publish(
      need("--site"),
      need("--dist"),
      {
        branch: need("--branch"),
        sha: need("--sha"),
        date: new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC",
        subject: opt("--subject") || undefined,
      },
      root,
      opt("--repo") || undefined
    );
    console.log(
      `Published ${opt("--branch")} at ${basePath(need("--branch"), root)} (${m.branches.length} builds on the site).`
    );
  } else if (command === "remove") {
    remove(need("--site"), need("--branch"), root);
    console.log(`Removed the build of ${opt("--branch")}.`);
  } else {
    console.error("usage: pagesSite.ts base <branch> | publish ... | remove ...");
    process.exit(2);
  }
}

/// <reference types="node" />
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build, type Rolldown } from "vite-plus";
import { afterEach, expect, it } from "vite-plus/test";
import { pageStart } from "../../pageStart";

let root = "";
afterEach(() => rmSync(root, { recursive: true, force: true }));

it("a built page shows its loading screen before the styles, and asks for the art at once", async () => {
  root = realpathSync.native(mkdtempSync(join(tmpdir(), "page-start-")));
  mkdirSync(join(root, "art"));
  const write = (path: string, text: string) => writeFileSync(join(root, path), text);
  write("art/sheet.png", "x".repeat(5000)); // smaller ones go into the code
  write("other.png", "y".repeat(5000));
  write("main.css", "body { margin: 0 }");
  write(
    "main.ts",
    'import "./main.css"; import art from "./art/sheet.png"; import other from "./other.png"; console.log(art, other);'
  );
  write(
    "index.html",
    '<html><head></head><body><p id="loading"></p><script type="module" src="/main.ts"></script></body></html>'
  );
  const result = (await build({
    root,
    base: "/game/",
    configFile: false,
    logLevel: "silent",
    build: { write: false },
    plugins: [pageStart("art/")],
  })) as Rolldown.RolldownOutput;
  const page = result.output.find((file) => file.fileName === "index.html");
  const html = page?.type === "asset" ? String(page.source) : "";

  const styles = html.match(/<link rel="stylesheet"/g);
  expect(styles).toHaveLength(1);
  expect(html.indexOf('<link rel="stylesheet"')).toBeGreaterThan(html.indexOf('id="loading"'));
  const early = [...html.matchAll(/<link rel="preload" as="image" href="([^"]+)">/g)];
  expect(early.map((m) => m[1])).toEqual([
    expect.stringMatching(/^\/game\/assets\/sheet-.+\.png$/),
  ]);
});

import { afterEach, describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser/context";
import { createRoot, type Root } from "react-dom/client";
import App from "../../src/App";
import { LevelLibrary } from "../../src/game/levelLibrary";
import good from "../../assets/levels/maze.ldtk?raw";
import { setArtProblems } from "../../src/assets/artProblems";
import { loadSheets } from "../../src/assets/loadSheets";
import { SkinRegistry } from "../../src/assets/SkinRegistry";
import { freshBrowser, mountApp, unmountApp } from "./app";

/** The page when the game's maze file can't be used: development and production builds. */
describe("e2e: a broken maze file", () => {
  let root: Root | null = null;
  let host: HTMLElement | null = null;
  const open = (file: string, fallback: boolean) => {
    freshBrowser();
    const library = new LevelLibrary();
    library.setFiles({ "/assets/levels/maze.ldtk": file });
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    root.render(<App library={library} fallback={fallback} />);
    return library;
  };
  const noticeText = () => document.querySelector('[role="alert"]')?.textContent ?? "";
  afterEach(() => {
    root?.unmount();
    host?.remove();
  });

  it("development: the game plays on, a notice says so until the file is fixed", async () => {
    const library = open("{ nope", true);
    await expect.poll(noticeText).toContain("assets/levels/maze.ldtk");
    await expect.poll(noticeText).toContain("isn't valid JSON");
    await expect.poll(noticeText).toContain("built-in maze as a fallback");
    await expect.poll(() => window.gameAgent).toBeDefined(); // the game is there

    library.setFiles({ "/assets/levels/maze.ldtk": good }); // saved again, fixed
    await expect.poll(() => document.querySelector('[role="alert"]')).toBeNull();
    expect(window.gameAgent!.engine.mazeTemplate).not.toBeNull();

    // Broken again: news again, and it can be closed
    library.setFiles({ "/assets/levels/maze.ldtk": "{ nope" });
    await page.getByRole("button", { name: "Close this notice" }).click();
    await expect.poll(() => document.querySelector('[role="alert"]')).toBeNull();
  });

  it("production: no game and no fallback, what went wrong instead", async () => {
    open("{ nope", false);
    await expect.poll(noticeText).toContain("The game can't start");
    expect(document.querySelector("canvas")).toBeNull();
    expect(window.gameAgent).toBeUndefined();
  });

  it("a good file: the game plays it, with no notice", async () => {
    open(good, false);
    await expect.poll(() => window.gameAgent).toBeDefined();
    expect(window.gameAgent!.engine.mazeTemplate).not.toBeNull();
    expect(document.querySelector('[role="alert"]')).toBeNull();
  });
});

describe("e2e: drawings that can't be used", () => {
  const PIXEL =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  const sheet = (sprites: string[]) => ({
    version: 1,
    kind: "spritesheet",
    id: "s",
    name: "s",
    image: "s.png",
    width: 1,
    height: 1,
    frames: Object.fromEntries(sprites.map((n) => [n, { x: 0, y: 0, w: 1, h: 1 }])),
  });
  const load = (raw: unknown, url: string | undefined) =>
    loadSheets(new SkinRegistry(), { "/assets/sprites/s.sheet.json": raw }, () => url, [
      "life",
      "pellet.dot",
    ]);

  it("says what is wrong: no image, one that doesn't load, a broken sheet, a drawing missing", async () => {
    const good = sheet(["life", "pellet.dot"]);
    expect((await load(good, PIXEL)).problems).toEqual([]);
    const nothing = "There is no drawing for anything in the game.";
    expect((await load(good, undefined)).problems).toEqual([
      "s.sheet.json: its image s.png is missing.",
      nothing,
    ]);
    expect((await load(good, "/nowhere/s.png")).problems).toEqual([
      "s.sheet.json: its image s.png can't be loaded, or isn't an image.",
      nothing,
    ]);
    expect((await load({ ...good, width: 0 }, PIXEL)).problems[0]).toMatch(
      /^s\.sheet\.json: width/
    );
    expect((await load(sheet(["life"]), PIXEL)).problems).toEqual([
      "There is no drawing called pellet.dot.",
    ]);
  });

  it("read again, a sheet that can't be used leaves what it gave; one taken away goes", async () => {
    const registry = new SkinRegistry();
    const [S, T] = ["/assets/sprites/s.sheet.json", "/assets/sprites/t.sheet.json"];
    const read = (files: Record<string, unknown>, before = {}, url: string | undefined = PIXEL) =>
      loadSheets(registry, files, () => url, ["life", "pellet.dot"], before);
    const good = sheet(["life", "pellet.dot"]);
    const other = { ...sheet(["fruit.Cherry"]), id: "t" };

    const first = await read({ [S]: good, [T]: other });
    expect(first).toEqual({ ids: { [S]: "s", [T]: "t" }, problems: [] });
    // Its name can't be read either
    const broken = await read(
      { [S]: { kind: "spritesheet", image: "s.png" }, [T]: other },
      first.ids
    );
    expect(broken.ids).toEqual(first.ids);
    expect(broken.problems).toHaveLength(1);
    expect(broken.problems[0]).toMatch(/^s\.sheet\.json: .+ The old drawings stay\.$/);
    expect(registry.clipNames().sort()).toEqual(["fruit.Cherry", "life", "pellet.dot"]);
    const noImage = await read({ [S]: good, [T]: other }, broken.ids, "/nowhere/s.png");
    expect(noImage.problems).toHaveLength(2);
    expect(registry.clipNames()).toHaveLength(3);

    const gone = await read({ [T]: other }, noImage.ids);
    expect(gone.ids).toEqual({ [T]: "t" });
    expect(registry.clipNames()).toEqual(["fruit.Cherry"]);
    expect(gone.problems).toEqual(["There is no drawing for anything in the game."]);
    const renamed = await read({ [T]: { ...other, id: "t2" } }, gone.ids);
    expect(renamed.ids).toEqual({ [T]: "t2" });
    expect(registry.hasAsset("t")).toBe(false);
  });

  it("the page shows the notice until the drawings are fixed; the game goes on", async () => {
    freshBrowser();
    await mountApp();
    const notice = () => document.querySelector('[role="alert"]')?.textContent ?? "";
    expect(notice()).toBe(""); // the game's own art is complete
    setArtProblems("game", "assets/sprites/", [
      "sprites.sheet.json: its image sprites.png is missing.",
    ]);
    await expect.poll(notice).toContain("its image sprites.png is missing");
    expect(notice()).toContain("assets/sprites/");
    setArtProblems("game", "assets/sprites/", []);
    await expect.poll(notice).toBe("");
    unmountApp();
  });
});

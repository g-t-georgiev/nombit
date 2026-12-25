import { afterEach, describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser/context";
import { createRoot, type Root } from "react-dom/client";
import App from "../../src/App";
import { LevelLibrary } from "../../src/game/levelLibrary";
import good from "../../assets/levels/maze.ldtk?raw";
import { freshBrowser } from "./app";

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

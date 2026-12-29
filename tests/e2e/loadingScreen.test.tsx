import { expect, it, describe, vi } from "vite-plus/test";
import indexHtml from "../../index.html?raw";
import { GAME_TITLE_CAPS } from "../../src/brand";
import { freshBrowser } from "./app";

/** Holds the page's drawings back until a test lets them through. */
const drawings = vi.hoisted(() => {
  let arrive = () => {};
  const arrived = new Promise<void>((resolve) => (arrive = resolve));
  return { arrive, arrived };
});
vi.mock("../../src/game/assetFolders", async (original) => {
  await original();
  return { assetsReady: drawings.arrived };
});

/** index.html's own loading screen, in a page whose code is `script`. */
async function openPage(script: string): Promise<() => string | undefined> {
  const frame = document.createElement("iframe");
  frame.srcdoc = indexHtml.replace(/(<script type="module") src="[^"]*">/, `$1${script}`);
  document.body.appendChild(frame);
  await new Promise((resolve) => frame.addEventListener("load", resolve, { once: true }));
  return () => frame.contentDocument?.querySelector("#loading p")?.textContent ?? undefined;
}

describe("e2e: the loading screen", () => {
  it("stays until the drawings are read; no game can begin before that", async () => {
    freshBrowser();
    const page = new DOMParser().parseFromString(indexHtml, "text/html");
    document.body.appendChild(document.adoptNode(page.querySelector("#root")!));
    const loading = () => document.querySelector("#loading");
    await import("../../src/main");
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(loading()?.querySelector("h1")?.textContent).toBe(GAME_TITLE_CAPS);
    expect(document.querySelector("canvas")).toBeNull();
    expect(window.gameAgent).toBeUndefined();

    drawings.arrive();
    await expect.poll(() => document.querySelector("canvas")).not.toBeNull();
    expect(loading()).toBeNull();
    expect(window.gameAgent).toBeDefined();
  });

  it.each([
    ["doesn't arrive", ' src="/nowhere/main.js">'],
    ["can't run", '>throw new Error("on purpose");'],
  ])("says so when the code %s", async (_what, script) => {
    const text = await openPage(script);
    await expect.poll(text).toContain("The game didn't load.");
  });

  it("says that it loads while the code is on its way", async () => {
    const text = await openPage(">");
    expect(text()).toBe("Loading…");
  });
});

import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser/context";
import type { Replay } from "../../src/game/replay";
import { artProblems } from "../../src/assets/artProblems";
import { colorOf } from "../../src/assets/colors";
import { skin } from "../../src/assets/skin";
import { levelLibrary } from "../../src/game/levelLibrary";
import { skinLibrary } from "../../src/game/skinLibrary";
import maze from "../../assets/levels/maze.ldtk?raw";
import { PREF_MAZE, loadPreference } from "../../src/utils/preferences";
import { skinToOpen } from "../../src/utils/skinChoice";
import gameSound from "../../src/game/sound/GameSound";
import { uiConfig } from "../../src/config/ui.config";
import { freshBrowser, mountApp, playingApp, unmountApp, wait } from "./app";
import l1ClearToL2 from "../golden/l1-clear-to-l2.json";
import l3FruitEaten from "../golden/l3-fruit-eaten.json";

beforeEach(freshBrowser);
afterEach(unmountApp);

/** Every golden replay, read by the bundler (the browser has no file system). */
const goldens = import.meta.glob<Replay>("../golden/*.json", { eager: true, import: "default" });

describe("e2e: options, presets and remapped keys", () => {
  it("a remapped key steers Nibble, and the mapping survives a reload", async () => {
    let agent = await playingApp();
    await page.getByRole("button", { name: /Options/ }).click();
    // Left: remove the arrow, add J by pressing it
    await page.getByRole("button", { name: "Left: ←. Press to remove." }).click();
    await page.getByRole("button", { name: "Left: add a key" }).click();
    await userEvent.keyboard("j");
    await expect
      .element(page.getByRole("button", { name: "Left: J. Press to remove." }))
      .toBeVisible();
    await page.getByRole("button", { name: "Done" }).click();
    await expect.poll(() => agent.view().pausedBy).toEqual([]);

    await userEvent.keyboard("{ArrowRight}");
    await expect.poll(() => agent.view().nibble.dir).toBe("RIGHT");
    await userEvent.keyboard("j");
    await expect.poll(() => agent.view().nibble.dir).toBe("LEFT");
    await userEvent.keyboard("{ArrowRight}");
    await userEvent.keyboard("{ArrowLeft}"); // no longer bound: Left has A and J now
    await wait(200);
    expect(agent.view().nibble.dir).toBe("RIGHT");

    // Reload: the binding is read back from storage
    unmountApp();
    agent = await playingApp();
    await userEvent.keyboard("{ArrowRight}");
    await expect.poll(() => agent.view().nibble.dir).toBe("RIGHT");
    await userEvent.keyboard("j");
    await expect.poll(() => agent.view().nibble.dir).toBe("LEFT");
  });

  it("display options and the rules preset survive a reload", async () => {
    let agent = await mountApp();
    expect(agent.engine.settings.reducedFlash).toBe(false);
    expect(agent.engine.rules.emulateRomQuirks).toBe(true); // Arcade by default

    await page.getByRole("button", { name: /Options/ }).click();
    await page.getByRole("checkbox", { name: /Reduce flashing/ }).click();
    await page.getByRole("checkbox", { name: /Colorblind-safe colors/ }).click();
    // The rules preset and the joystick feel are in Options too
    await page.getByRole("button", { name: /^Modern/ }).click();
    await page.getByRole("checkbox", { name: /Joystick feel/ }).click();
    await page.getByRole("button", { name: "Done" }).click();
    expect(agent.engine.settings.reducedFlash).toBe(true);
    expect(agent.engine.settings.colorblindPalette).toBe(true);
    expect(agent.engine.settings.releaseClearsBuffer).toBe(true);
    // The page opens on the attract loop: the preset waits for the game, then applies
    expect(agent.playerRules().emulateRomQuirks).toBe(false);

    unmountApp();
    agent = await mountApp();
    expect(agent.engine.settings.reducedFlash).toBe(true);
    expect(agent.engine.settings.colorblindPalette).toBe(true);
    expect(agent.playerRules().emulateRomQuirks).toBe(false);
    expect(agent.engine.settings.releaseClearsBuffer).toBe(true);
    await page.getByRole("button", { name: /Options/ }).click();
    await expect
      .element(page.getByRole("button", { name: /^Modern/ }))
      .toHaveAttribute("aria-pressed", "true");
  });

  it("Options taller than the window opens at its top, and scrolls to its end", async () => {
    await page.viewport(700, 500);
    await mountApp();
    await page.getByRole("button", { name: /Options/ }).click();
    const dialog = page.getByRole("dialog");
    await expect.element(dialog).toBeVisible();
    const view = dialog.element();
    const panel = view.firstElementChild!;
    expect(view.scrollTop).toBe(0);
    expect(panel.getBoundingClientRect().height).toBeGreaterThan(window.innerHeight);
    // Its entrance animation may still be moving it a little
    await expect.poll(() => panel.getBoundingClientRect().top).toBeGreaterThanOrEqual(0);
    view.scrollTop = view.scrollHeight;
    await expect
      .poll(() => panel.getBoundingClientRect().bottom)
      .toBeLessThanOrEqual(window.innerHeight);
  });

  it("a skin's maze takes the place of the game's own, which can still be chosen", async () => {
    const FILE = "skins/moss/assets/levels/maze.ldtk";
    const own = page.getByRole("button", { name: /^\S+ assets\/levels\/maze\.ldtk/ });
    const skins = page.getByRole("button", { name: new RegExp(FILE) });
    const plays = () => window.gameAgent!.engine.mazeId;
    try {
      await mountApp();
      await page.getByRole("button", { name: /Options/ }).click();
      await expect.element(own).toHaveAttribute("aria-pressed", "true");
      levelLibrary.setSkinFiles({ [`/${FILE}`]: maze });
      await expect.element(skins).toHaveAttribute("aria-pressed", "true");
      await expect.element(own).toHaveAttribute("aria-pressed", "false");
      expect(plays()).toBe("skin:moss:classic");
      await own.click();
      await expect.element(own).toHaveAttribute("aria-pressed", "true");
      expect([plays(), loadPreference(PREF_MAZE)]).toEqual(["classic", "own"]);
      await skins.click();
      expect([plays(), loadPreference(PREF_MAZE)]).toEqual(["skin:moss:classic", "classic"]);
      levelLibrary.setSkinFiles({}); // the skin is taken off
      await expect.element(own).toHaveAttribute("aria-pressed", "true");
      expect(plays()).toBe("classic");
    } finally {
      levelLibrary.setSkinFiles({});
    }
  });

  it("a skin chosen in Options changes what is seen and heard, and is kept", async () => {
    const own = page.getByRole("button", { name: "Nombit", exact: true });
    const moss = page.getByRole("button", { name: "Moss" });
    const openOptions = () => page.getByRole("button", { name: /Options/ }).click();
    const look = () => [skin.clip("maze.walls")?.sheet.id, colorOf("ready")];
    const address = location.href;
    const isSkin = (id: string) => skinLibrary.has(id);
    try {
      await mountApp();
      await openOptions();
      await expect.element(own).toHaveAttribute("aria-pressed", "true");
      await expect.poll(look).toEqual(["sprites", "#ffff00"]);
      await moss.click();
      await expect.element(moss).toHaveAttribute("aria-pressed", "true");
      await expect.poll(look).toEqual(["moss", "#ffe08a"]);
      expect(skin.clip("nibble.death")?.sheet.id).toBe("sprites"); // it has none
      expect(gameSound.soundSet).toBe("moss");
      expect(new URL(location.href).searchParams.get("skin")).toBe("moss");
      expect(artProblems()).toEqual([]);

      // Opened again without it in the address: the last choice
      history.replaceState(null, "", address);
      expect(skinToOpen(isSkin)).toBe("moss");
      await own.click();
      await expect.poll(look).toEqual(["sprites", "#ffff00"]);
      expect(gameSound.soundSet).toBeNull();
      expect(location.href).toBe(address);
      expect(skinToOpen(isSkin)).toBeNull();
      // The address counts for its visit, if there is such a skin
      const withSkin = (id: string) => {
        const url = new URL(address);
        url.searchParams.set("skin", id);
        history.replaceState(null, "", url);
        return skinToOpen(isSkin);
      };
      expect(withSkin("moss")).toBe("moss");
      expect(withSkin("nothing")).toBeNull();
    } finally {
      history.replaceState(null, "", address);
      await skinLibrary.choose(null);
      gameSound.chooseSet(null);
    }
  });
});

describe("e2e: replays", () => {
  it("a replay link opens the viewer, which plays the clip to its end", async () => {
    let agent = await playingApp();
    await wait(1500); // record some live play
    const link = await agent.replayLink(1);
    unmountApp();

    history.replaceState(null, "", new URL(link).hash);
    agent = await mountApp();
    await expect.poll(() => agent.watching()?.active, { timeout: 5000 }).toBe(true);
    const state = agent.watching()!;
    await expect
      .poll(() => agent.watching()!.tick, { timeout: 8000, interval: 100 })
      .toBe(state.endTick);
    expect(agent.watching()!.divergedAt).toBeNull();
    // Escape leaves the viewer, back to the live game, and the link is used up
    await userEvent.keyboard("{Escape}");
    expect(agent.watching()!.active).toBe(false);
    expect(location.hash).toBe("");
  });

  it("every golden replay runs in the browser exactly as headless", async () => {
    const agent = await mountApp();
    const names = Object.keys(goldens);
    expect(names.length).toBeGreaterThanOrEqual(8);
    for (const name of names) {
      // On a separate engine, checking every recorded state hash
      expect(agent.verifyReplay(goldens[name]), name).toMatchObject({
        matched: true,
        divergedAt: null,
      });
    }
  });

  it.each([
    ["l1-clear-to-l2", l1ClearToL2],
    ["l3-fruit-eaten", l3FruitEaten],
  ])(
    "%s plays in the live game's viewer without diverging",
    async (_name, golden) => {
      const agent = await mountApp();
      const replay = golden as unknown as Replay;
      agent.setSpeed(12); // 60 s of play in seconds; the real-time loop still runs every tick
      agent.watchReplay(replay);
      await expect
        .poll(() => agent.watching()!.tick, { timeout: 40_000, interval: 100 })
        .toBe(replay.endTick);
      expect(agent.watching()!.divergedAt).toBeNull();
      // Bug fixed 2026-11-18: a game over inside the clip (l3-fruit-eaten ends in one) opened the
      // Restart panel, which held the game and froze the viewer 130 frames before the end
      await wait(uiConfig.timings.gameOverRestartDelayMs + 300);
      expect(document.body.innerText).not.toMatch(/START NEW GAME/);
    },
    45_000
  );
});

import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import GameEngine from "../../src/game/GameEngine";
import {
  HUD_LAYOUT,
  formatScore,
  fruitShown,
  livesShown,
  renderArcadeHud,
} from "../../src/game/arcadeHud";
import { FRUIT_CATALOG, type FruitName, RENDER_TILE_SIZE as T } from "../../src/game/constants";
import { CLIP, skin } from "../../src/assets/skin";

/** A skin where each icon is its own 1-pixel sprite, so a draw names what it drew. */
const ICONS = [CLIP.life, ...(Object.keys(FRUIT_CATALOG) as FruitName[]).map(CLIP.fruit)];
beforeAll(() => {
  skin.clear();
  skin.addSheet(
    {
      version: 1,
      kind: "spritesheet",
      id: "test-icons",
      name: "Test icons",
      image: "test.png",
      width: ICONS.length,
      height: 1,
      frames: Object.fromEntries(ICONS.map((name, i) => [name, { x: i, y: 0, w: 1, h: 1 }])),
    },
    {} as CanvasImageSource
  );
  skin.addAnimation({
    version: 1,
    kind: "animation",
    id: "test-icons-anim",
    name: "Test icons",
    sheet: "test-icons",
    clips: Object.fromEntries(ICONS.map((name) => [name, { frames: [{ sprite: name, ms: 100 }] }])),
  });
});
afterAll(() => skin.clear());

/** A canvas context that records the text drawn and how many icons were filled. */
function recordingContext() {
  const texts: Array<{ text: string; col: number; row: number }> = [];
  let fills = 0;
  const sprites: Array<{ name: string; col: number; row: number }> = [];
  let at = { x: 0, y: 0 };
  const ctx = {
    save() {},
    restore() {},
    translate(x: number, y: number) {
      at = { x, y };
    },
    scale() {},
    rotate() {},
    drawImage(_img: unknown, sx: number) {
      sprites.push({ name: ICONS[sx], col: Math.floor(at.x / T), row: Math.floor(at.y / T) });
    },
    beginPath() {},
    moveTo() {},
    arc() {},
    closePath() {},
    fill() {
      fills++;
    },
    fillText(text: string, x: number, y: number) {
      texts.push({ text, col: Math.floor(x / T), row: Math.floor(y / T) });
    },
    font: "",
    textAlign: "",
    textBaseline: "",
    fillStyle: "",
  };
  return {
    ctx: ctx as unknown as CanvasRenderingContext2D,
    texts,
    sprites,
    fills: () => fills,
    /** Spare-life icons drawn. */
    lives: () => sprites.filter((s) => s.name === CLIP.life).length,
    /** Fruit icons drawn, by fruit. */
    fruit: () => sprites.filter((s) => s.name.startsWith("fruit.")),
    /** The characters drawn on a row, as a string indexed by column ("." where empty). */
    row(r: number, width = 28) {
      const line = Array.from({ length: width }, () => ".");
      for (const t of texts) if (t.row === r && t.text.length === 1) line[t.col] = t.text;
      return line.join("");
    },
  };
}

describe("Arcade HUD in the maze's blank rows (T13)", () => {
  it("1UP and HIGH SCORE on row 0, the scores right-aligned under them on row 1", () => {
    const engine = new GameEngine(10000);
    engine.score = 1230;
    const r = recordingContext();
    renderArcadeHud(r.ctx, engine);
    expect(r.row(0)).toBe("...1UP...HIGH SCORE.........");
    expect(r.row(1)).toBe("...1230.....10000...........");
  });

  it("a zero score shows as 00", () => {
    expect(formatScore(0)).toBe("00");
    expect(formatScore(70)).toBe("70");
    const engine = new GameEngine(0);
    const r = recordingContext();
    renderArcadeHud(r.ctx, engine);
    expect(r.row(1)).toBe(".....00........00..........."); // both end at their column (6, 16)
  });

  it("1UP blinks through a game (PLAYER ONE, READY, play, deaths), steady after it", () => {
    const engine = new GameEngine(0);
    const blinks = () =>
      [0, HUD_LAYOUT.oneUpBlinkFrames].map((tick) => {
        engine.tick = tick;
        const r = recordingContext();
        renderArcadeHud(r.ctx, engine);
        return r.row(0).startsWith("...1UP");
      });
    for (const phase of ["PLAYER_ONE", "READY", "PLAYING", "DEATH_ANIM", "MAZE_FLASH"] as const) {
      engine.enterPhase(phase);
      expect(blinks(), phase).toEqual([true, false]);
    }
    engine.enterPhase("GAME_OVER");
    expect(blinks()).toEqual([true, true]);
    engine.enterPhase("PLAYING");
    engine.paused = true;
    expect(blinks()).toEqual([true, true]);
  });

  it("spare lives: the lives beyond the one in play, up to 5", () => {
    expect([1, 2, 3, 4, 9].map((n) => livesShown(n))).toEqual([0, 1, 2, 3, 5]);
    expect(livesShown(3, true)).toBe(3); // before the first life starts
    const engine = new GameEngine(0);
    const icons = () => {
      const r = recordingContext();
      renderArcadeHud(r.ctx, engine);
      return r.lives();
    };
    // A new game: all 3 lives during PLAYER ONE, then 2 once the player appears
    expect(engine.phase).toBe("PLAYER_ONE");
    expect(icons()).toBe(3);
    while (engine.phase === "PLAYER_ONE") engine.update();
    expect(icons()).toBe(2);
  });

  it("fruit: the last 7 levels', the oldest at the right (column 24), newer ones to its left", () => {
    const sym = (name: FruitName) => name;
    expect(fruitShown(1)).toEqual([sym("Cherry")]);
    expect(fruitShown(3)).toEqual([sym("Cherry"), sym("Strawberry"), sym("Peach")]);
    expect(fruitShown(9)).toHaveLength(7);
    expect(fruitShown(9).at(-1)).toBe(sym("Galaxian"));
    expect(fruitShown(9)[0]).toBe(sym("Peach")); // levels 3..9 shown, oldest (level 3) left

    const engine = new GameEngine(0);
    engine.level = 3;
    const r = recordingContext();
    renderArcadeHud(r.ctx, engine);
    const fruit = r.fruit().filter((t) => t.row === 35 || t.row === 34);
    const cols = fruit.map((t) => t.col);
    expect(Math.max(...cols)).toBe(HUD_LAYOUT.fruitEndCol + 1); // centered on the 2-tile icon
    expect(cols).toEqual([25, 23, 21]);
    // Left to right on screen: the newest first, as on footage of the original
    const leftToRight = [...fruit].sort((a, b) => a.col - b.col).map((t) => t.name);
    expect(leftToRight).toEqual(
      ["Peach", "Strawberry", "Cherry"].map((n) => CLIP.fruit(n as FruitName))
    );
  });

  it("without the score rows (an intermission): no 1UP or scores, the fruit row stays", () => {
    const engine = new GameEngine(0);
    engine.level = 2;
    const r = recordingContext();
    renderArcadeHud(r.ctx, engine, { scoreRows: false });
    expect(r.row(0)).toBe(".".repeat(28));
    expect(r.row(1)).toBe(".".repeat(28));
    expect(r.fruit().filter((t) => t.row >= 34)).toHaveLength(fruitShown(2).length);
  });

  it("with a credits text (the attract loop): that text at the bottom, no lives or fruit", () => {
    const engine = new GameEngine(0);
    const r = recordingContext();
    renderArcadeHud(r.ctx, engine, { credits: "FREE PLAY" });
    expect(r.row(35)).toBe("..FREE PLAY.................");
    expect(r.lives()).toBe(0); // no life icons
    expect(r.fruit()).toHaveLength(0);
    expect(r.row(0)).toBe("...1UP...HIGH SCORE.........");
  });
});

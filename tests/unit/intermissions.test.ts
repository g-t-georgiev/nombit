import { describe, expect, it } from "vite-plus/test";
import type GameEngine from "../../src/game/GameEngine";
import { PHASE_FRAMES } from "../../src/game/RoundSequencer";
import { IntermissionController } from "../../src/game/intermissions/IntermissionController";
import { FirstIntermission } from "../../src/game/intermissions/FirstIntermission";
import { ARCADE_REFRESH_HZ, SIM_FPS } from "../../src/game/constants";
import { playing } from "../helpers";

/** Clears the level now: the player on the last dot left, one frame. */
function clearLevel(level: number): GameEngine {
  const agent = playing(level);
  const e = agent.engine;
  agent.scenario({ dotsRemaining: 1 });
  const last = e.maze.tiles.flatMap((row, r) =>
    row.flatMap((t, c) => (t === "DOT" || t === "ENERGIZER" ? [{ col: c, row: r }] : []))
  )[0];
  agent.scenario({ player: { col: last.col, row: last.row } });
  e.update();
  expect(e.phase).toBe("LEVEL_CLEAR_FREEZE");
  return e;
}

function runPhase(e: GameEngine): number {
  const phase = e.phase;
  let frames = 0;
  while (e.phase === phase && frames < 5000) {
    e.update();
    frames++;
  }
  return frames;
}

describe("Intermissions", () => {
  it("the first follows level 2 only; one instance per level", () => {
    const c = new IntermissionController();
    expect(c.after(1)).toBeNull();
    expect(c.after(2)?.number).toBe(1);
    expect(c.after(2)).toBe(c.after(2));
    expect(c.after(3)).toBeNull();
  });

  it("after level 2: the black screen, intermission #1 (still level 2), then level 3's READY", () => {
    const e = clearLevel(2);
    while (e.phase !== "LEVEL_BLANK") e.update();
    expect(e.level).toBe(2);
    runPhase(e);

    expect(e.phase).toBe("INTERMISSION");
    expect(e.playState).toBe("LEVEL_CLEAR");
    expect(e.intermission?.number).toBe(1);
    expect(e.level).toBe(2); // the fruit row still shows level 2 through it
    expect(e.intermissionFrame).toBe(0);
    expect([e.boardVisible, e.playerVisible, e.enemiesVisible]).toEqual([false, false, false]);

    const frames = runPhase(e);
    expect(frames).toBe(new FirstIntermission().frames);
    expect(e.phase).toBe("READY");
    expect(e.level).toBe(3);
    expect(e.intermission).toBeNull();
    expect(e.phaseFramesLeft).toBe(PHASE_FRAMES.READY);
  });

  it("after level 1 the next level starts at once, as before", () => {
    const e = clearLevel(1);
    while (e.phase !== "LEVEL_BLANK") e.update();
    runPhase(e);
    expect(e.phase).toBe("READY");
    expect(e.level).toBe(2);
  });

  it("counts down whole seconds to the next READY", () => {
    const first = new FirstIntermission();
    expect(first.title).toBe("INTERMISSION #1");
    expect(first.secondsLeft(0)).toBe(Math.ceil(first.frames / SIM_FPS));
    expect(first.secondsLeft(first.frames - 1)).toBe(1);
    expect(first.secondsLeft(first.frames)).toBe(0);
  });

  it("may be skipped: the rest of it runs at once, landing on the frame watching would", () => {
    const watched = clearLevel(2);
    while (watched.phase !== "INTERMISSION") watched.update();
    const skipped = clearLevel(2);
    while (skipped.phase !== "INTERMISSION") skipped.update();
    for (let i = 0; i < 100; i++) skipped.update(); // watched a little first

    expect(skipped.intermission?.skippable).toBe(true);
    expect(skipped.skipIntermission()).toBe(true);
    expect(skipped.phase).toBe("READY");
    expect(skipped.level).toBe(3);

    runPhase(watched);
    expect(skipped.tick).toBe(watched.tick);
    expect(skipped.getState()).toEqual(watched.getState());
    expect(skipped.skipIntermission()).toBe(false); // none playing now
  });

  it("not while paused", () => {
    const e = clearLevel(2);
    while (e.phase !== "INTERMISSION") e.update();
    e.paused = true;
    expect(e.skipIntermission()).toBe(false);
    expect(e.phase).toBe("INTERMISSION");
  });
});

describe("Intermission #1's scene (measured on footage)", () => {
  const scene = new FirstIntermission();
  const at = (seconds: number) => scene.actorsAt(Math.round(seconds * ARCADE_REFRESH_HZ));
  const find = (seconds: number, who: string) => at(seconds).find((a) => a.who === who);

  it("The player runs left off the board with Blinky after him, closing in", () => {
    expect(find(0, "PLAYER")?.x).toBeCloseTo(28, 0);
    const early = at(0.5);
    const late = at(2.8);
    const gap = (actors: typeof early) =>
      actors.find((a) => a.who === "BLINKY")!.x - actors.find((a) => a.who === "PLAYER")!.x;
    expect(gap(late)).toBeLessThan(gap(early));
    expect(gap(late)).toBeGreaterThan(0.8); // never caught
    expect(find(2.8, "PLAYER")?.dir).toBe("LEFT");
    expect(at(3.4)).toEqual([]); // both gone, an empty board
  });

  it("then Blinky comes back blue, a giant the player after him, both off to the right", () => {
    expect(at(4.0)).toEqual([]);
    expect(find(5, "BLUE_BLINKY")?.dir).toBe("RIGHT");
    expect(find(5, "GIANT_PLAYER")).toBeUndefined();
    const both = at(8.5);
    const blue = both.find((a) => a.who === "BLUE_BLINKY")!;
    const giant = both.find((a) => a.who === "GIANT_PLAYER")!;
    expect(giant.x).toBeLessThan(blue.x); // chasing it
    expect(giant.y).toBeLessThan(blue.y); // bigger, standing on the same floor
    expect(at(10.3)).toEqual([]); // off the board before level 3 comes up
  });

  it("matches the footage's positions within half a tile", () => {
    // Centres read from recording 5 (seconds from the scene's start)
    expect(find(1.4, "PLAYER")!.x).toBeCloseTo(14.9, 0);
    expect(find(6.0, "BLUE_BLINKY")!.x).toBeCloseTo(9.3, 0);
    expect(find(8.6, "GIANT_PLAYER")!.x).toBeCloseTo(16.77, 0);
  });
});

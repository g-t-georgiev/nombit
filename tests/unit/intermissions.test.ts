import { describe, expect, it } from "vite-plus/test";
import type GameEngine from "../../src/game/GameEngine";
import { PHASE_FRAMES } from "../../src/game/RoundSequencer";
import { IntermissionController } from "../../src/game/intermissions/IntermissionController";
import { FirstIntermission } from "../../src/game/intermissions/FirstIntermission";
import {
  SECOND_INTERMISSION_SCRIPT,
  SecondIntermission,
} from "../../src/game/intermissions/SecondIntermission";
import { ThirdIntermission } from "../../src/game/intermissions/ThirdIntermission";
import { ARCADE_REFRESH_HZ, SIM_FPS } from "../../src/game/constants";
import { playing } from "../helpers";

/** Clears the level now: Nibble on the last dot left, one frame. */
function clearLevel(level: number): GameEngine {
  const agent = playing(level);
  const e = agent.engine;
  agent.scenario({ dotsRemaining: 1 });
  const last = e.maze.tiles.flatMap((row, r) =>
    row.flatMap((t, c) => (t === "DOT" || t === "ENERGIZER" ? [{ col: c, row: r }] : []))
  )[0];
  agent.scenario({ nibble: { col: last.col, row: last.row } });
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

  it("the second follows level 5, the third levels 9, 13 and 17, and none after that", () => {
    const c = new IntermissionController();
    const played = Array.from({ length: 60 }, (_, i) => [i + 1, c.after(i + 1)?.number]).filter(
      ([, number]) => number
    );
    expect(played).toEqual([
      [2, 1],
      [5, 2],
      [9, 3],
      [13, 3],
      [17, 3],
    ]);
  });

  it.each([5, 9])("after level %i the next one waits for the whole scene", (level) => {
    const e = clearLevel(level);
    while (e.phase !== "INTERMISSION") e.update();
    const { frames } = e.intermission!;
    expect(runPhase(e)).toBe(frames);
    expect([e.phase, e.level]).toEqual(["READY", level + 1]);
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
    expect([e.boardVisible, e.nibbleVisible, e.enemiesVisible]).toEqual([false, false, false]);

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

  it("Nibble runs left off the board with Vex after him, closing in", () => {
    expect(find(0, "NIBBLE")?.x).toBeCloseTo(28, 0);
    const early = at(0.5);
    const late = at(2.8);
    const gap = (actors: typeof early) =>
      actors.find((a) => a.who === "VEX")!.x - actors.find((a) => a.who === "NIBBLE")!.x;
    expect(gap(late)).toBeLessThan(gap(early));
    expect(gap(late)).toBeGreaterThan(0.8); // never caught
    expect(find(2.8, "NIBBLE")?.dir).toBe("LEFT");
    expect(at(3.4)).toEqual([]); // both gone, an empty board
  });

  it("then Vex comes back blue, a giant Nibble after him, both off to the right", () => {
    expect(at(4.0)).toEqual([]);
    expect(find(5, "BLUE_VEX")?.dir).toBe("RIGHT");
    expect(find(5, "GIANT_NIBBLE")).toBeUndefined();
    const both = at(8.5);
    const blue = both.find((a) => a.who === "BLUE_VEX")!;
    const giant = both.find((a) => a.who === "GIANT_NIBBLE")!;
    expect(giant.x).toBeLessThan(blue.x); // chasing it
    expect(giant.y).toBeLessThan(blue.y); // bigger, standing on the same floor
    expect(at(10.3)).toEqual([]); // off the board before level 3 comes up
  });

  it("matches the footage's positions within half a tile", () => {
    // Centres read from recording 5 (seconds from the scene's start)
    expect(find(1.4, "NIBBLE")!.x).toBeCloseTo(14.9, 0);
    expect(find(6.0, "BLUE_VEX")!.x).toBeCloseTo(9.3, 0);
    expect(find(8.6, "GIANT_NIBBLE")!.x).toBeCloseTo(16.77, 0);
  });
});

describe("Intermission #2's scene", () => {
  const scene = new SecondIntermission();
  const frames = Array.from({ length: scene.frames }, (_, f) => scene.sceneAt(f));

  it("Vex's flame catches on the thorn, stretches step by step and tears", () => {
    const steps = frames.map((s) => s.flame).filter((f, i, all) => i === 0 || f !== all[i - 1]);
    expect(steps).toEqual(["NONE", 0, 1, 2, "SCRAP"]);
    for (const { vex, flame } of frames) if (vex) expect(vex.torn).toBe(flame === "SCRAP");
    // It never jumps, but for the tear
    const xs = frames.flatMap((s) => (s.vex ? [s.vex.x] : []));
    const moves = xs.slice(1).map((x, i) => xs[i] - x);
    expect(moves.every((m) => m >= 0)).toBe(true);
    expect(moves.filter((m) => m > 0.2)).toHaveLength(1);
  });

  it("Nibble gets away; Vex, held, looks up, then down at the scrap", () => {
    const { tear } = SECOND_INTERMISSION_SCRIPT;
    expect(frames[Math.ceil(tear.at * ARCADE_REFRESH_HZ)].nibble).toBeNull();
    const eyes = frames.flatMap((s) => (s.vex ? [s.vex.eyes] : []));
    expect(eyes.filter((e, i) => e !== eyes[i - 1])).toEqual(["LEFT", "UP", "DOWN_RIGHT"]);
  });
});

describe("Intermission #3's scene", () => {
  const scene = new ThirdIntermission();
  const frames = Array.from({ length: scene.frames }, (_, f) => scene.sceneAt(f));

  it("Vex chases Nibble off to the left, then comes back alone, dragging its flame", () => {
    const back = frames.findIndex((s) => s.bareVex !== null);
    expect(frames.slice(back).every((s) => s.nibble === null && s.vex === null)).toBe(true);
    for (const { nibble, vex } of frames) if (nibble && vex) expect(vex).toBeGreaterThan(nibble);
    const xs = frames.flatMap((s) => (s.bareVex === null ? [] : [s.bareVex]));
    expect(xs[0]).toBeCloseTo(-2, 0);
    expect(xs.at(-1)).toBeCloseTo(30, 0);
    expect(frames.at(-1)).toEqual({ nibble: null, vex: null, bareVex: null });
  });
});

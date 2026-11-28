import { describe, expect, it } from "vite-plus/test";
import GameEngine from "../../src/game/GameEngine";
import { PHASE_FRAMES, READY_FRAMES_GAME_START } from "../../src/game/RoundSequencer";
import { EXTRA_LIFE_SCORE, FRUIT_EXTRA_FRAMES, FRUIT_MIN_FRAMES } from "../../src/game/constants";
import type { RoundPhase } from "../../src/game/RoundSequencer";
import { playing } from "../helpers";
import { faceBlinky } from "../helpers";

/** Steps until the phase changes; returns how many frames the phase lasted. */
function phaseLength(engine: GameEngine): { frames: number; next: RoundPhase } {
  const start = engine.phase;
  let frames = 0;
  while (engine.phase === start && frames < 1000) {
    engine.update();
    frames++;
  }
  return { frames, next: engine.phase };
}

describe("Round sequencer (A2)", () => {
  it("a new game: PLAYER ONE with no actors, then a longer READY with them, then play", () => {
    const engine = new GameEngine(0);
    expect(engine.phase).toBe("PLAYER_ONE");
    expect(engine.playState).toBe("READY");
    expect([engine.playerVisible, engine.enemiesVisible]).toEqual([false, false]);
    expect(phaseLength(engine)).toEqual({ frames: PHASE_FRAMES.PLAYER_ONE, next: "READY" });
    expect([engine.playerVisible, engine.enemiesVisible]).toEqual([true, true]);
    expect(phaseLength(engine)).toEqual({ frames: READY_FRAMES_GAME_START, next: "PLAYING" });
    expect(READY_FRAMES_GAME_START).toBeGreaterThan(PHASE_FRAMES.READY);
  });

  it("death: freeze with enemies visible, then the animation, then a wait, then READY", () => {
    const agent = playing();
    const e = agent.engine;
    const b = agent.view().enemies.BLINKY;
    // One tile left of Blinky, facing him: they meet in the same tile on the next frame
    agent.scenario({ player: { col: b.col - 1, row: b.row, dir: "RIGHT" } });
    e.drainEvents();
    e.update();

    expect(e.phase).toBe("DEATH_FREEZE");
    expect(e.enemiesVisible).toBe(true);
    expect(e.player.isDying).toBe(false);
    // A phase entered during a play frame runs its full length after that frame
    expect(phaseLength(e)).toEqual({ frames: PHASE_FRAMES.DEATH_FREEZE, next: "DEATH_ANIM" });

    // The death sound starts with the animation, not at the collision
    expect(e.drainEvents().map((ev) => ev.type)).toContain("PLAYER_DIED");
    expect(e.enemiesVisible).toBe(false);
    expect(e.player.isDying).toBe(true);

    // The animation runs on sim frames, so it slows down with the practice speed
    e.update();
    expect(e.player.deathProgress).toBeCloseTo(1 / PHASE_FRAMES.DEATH_ANIM);
    expect(phaseLength(e).next).toBe("DEATH_WAIT");
    expect(e.player.deathProgress).toBe(1);
    expect(e.playerVisible).toBe(false);

    expect(phaseLength(e)).toEqual({ frames: PHASE_FRAMES.DEATH_WAIT, next: "READY" });
    expect(e.lives).toBe(2);
    expect(e.phaseFramesLeft).toBe(PHASE_FRAMES.READY);
  });

  it("after the last death the enemies stay gone through game over", () => {
    const agent = playing();
    const e = agent.engine;
    e.lives = 1;
    faceBlinky(agent);
    agent.runUntil((v) => v.phase === "GAME_OVER", 600);
    expect(e.phase).toBe("GAME_OVER");
    expect(e.enemiesVisible).toBe(false);
    expect(e.playerVisible).toBe(false);
    agent.advance(120);
    expect(e.enemiesVisible).toBe(false);
  });

  it("eating an enemy pauses the action; eyes already going home keep moving", () => {
    const agent = playing();
    const e = agent.engine;
    agent.scenario({
      frightened: true,
      player: { col: 6, row: 8, dir: "LEFT" },
      enemies: {
        BLINKY: { col: 6, row: 8, dir: "RIGHT" },
        PINKY: { col: 21, row: 8, dir: "LEFT", location: "EYES" },
      },
    });
    const frightenedLeft = e.frightenedGlobalTimer;
    const waveTimer = e.waveTimer;
    e.update();

    expect(e.phase).toBe("ENEMY_EATEN_PAUSE");
    expect(e.sequencer.state).toMatchObject({ eatenEnemy: "BLINKY", eatenPoints: 200 });
    expect(e.playerVisible).toBe(false);

    const pac = { x: e.player.x, y: e.player.y };
    const blinky = { x: e.enemies.BLINKY.x, y: e.enemies.BLINKY.y };
    const pinkyX = e.enemies.PINKY.x;
    const frightAfterEat = e.frightenedGlobalTimer;

    const { frames, next } = phaseLength(e);
    expect(next).toBe("PLAYING");
    expect(frames).toBe(PHASE_FRAMES.ENEMY_EATEN_PAUSE);

    // The player, the eaten enemy and every timer are frozen; Pinky's eyes moved
    expect({ x: e.player.x, y: e.player.y }).toEqual(pac);
    expect({ x: e.enemies.BLINKY.x, y: e.enemies.BLINKY.y }).toEqual(blinky);
    expect(e.enemies.PINKY.x).not.toBe(pinkyX);
    expect(e.frightenedGlobalTimer).toBe(frightAfterEat);
    expect(frightAfterEat).toBe(frightenedLeft - 1);
    expect(e.waveTimer).toBe(waveTimer);
  });

  it("two frightened enemies on the player's tile: one per pause, the second after it", () => {
    const agent = playing();
    const e = agent.engine;
    agent.scenario({
      frightened: true,
      player: { col: 6, row: 8, dir: "LEFT" },
      enemies: { BLINKY: { col: 6, row: 8 }, INKY: { col: 6, row: 8 } },
    });
    e.maze.tiles[8][6] = "EMPTY";
    e.update();
    expect(e.score).toBe(200);
    phaseLength(e); // the pause
    e.update();
    expect(e.score).toBe(600); // 200 + 400
    expect(e.sequencer.state.eatenPoints).toBe(400);
  });

  it("level clear: freeze, maze flash with enemies hidden, a black screen, then READY on the next level", () => {
    const agent = playing();
    const e = agent.engine;
    agent.scenario({ dotsRemaining: 1 });
    const last = e.maze.tiles.flatMap((row, r) =>
      row.flatMap((t, c) => (t === "DOT" || t === "ENERGIZER" ? [{ col: c, row: r }] : []))
    )[0];
    agent.scenario({ player: { col: last.col, row: last.row } });
    e.update();

    expect(e.phase).toBe("LEVEL_CLEAR_FREEZE");
    expect(phaseLength(e)).toEqual({
      frames: PHASE_FRAMES.LEVEL_CLEAR_FREEZE,
      next: "MAZE_FLASH",
    });
    expect(e.enemiesVisible).toBe(false);
    let whiteFrames = 0;
    while (e.phase === "MAZE_FLASH") {
      if (e.isMazeFlashWhite) whiteFrames++;
      e.update();
    }
    expect(whiteFrames).toBeGreaterThan(0);
    expect(e.phase).toBe("LEVEL_BLANK");
    expect(e.level).toBe(1); // the next level loads when its READY starts
    expect([e.boardVisible, e.playerVisible, e.enemiesVisible]).toEqual([false, false, false]);
    expect(phaseLength(e)).toEqual({ frames: PHASE_FRAMES.LEVEL_BLANK, next: "READY" });
    expect(e.level).toBe(2);
    expect([e.boardVisible, e.playerVisible, e.enemiesVisible]).toEqual([true, true, true]);
    expect(e.phaseFramesLeft).toBe(PHASE_FRAMES.READY);
  });
});

describe("Extra life (F19)", () => {
  it("awards one life at 10,000 points, once", () => {
    const agent = playing();
    const e = agent.engine;
    e.score = EXTRA_LIFE_SCORE - 10;
    agent.scenario({ player: { col: 1, row: 8, dir: "RIGHT" } });
    e.maze.tiles[8][2] = "DOT";
    e.maze.tiles[8][3] = "DOT";

    const { events } = agent.runUntil((v) => v.player.col === 2, 30);
    expect(e.lives).toBe(4);
    expect(events.map((ev) => ev.type)).toContain("EXTRA_LIFE");

    agent.runUntil((v) => v.player.col === 3, 30);
    expect(e.lives).toBe(4);
  });

  it("a new game gives it again", () => {
    const e = new GameEngine(0);
    e.extraLifeAwarded = true;
    e.initGame(1);
    expect(e.extraLifeAwarded).toBe(false);
  });
});

describe("Fruit timer (F22)", () => {
  it("lasts 9-10 s, drawn from the sim stream, the same on every run", () => {
    const durations = (): number[] => {
      const e = new GameEngine(0);
      const out: number[] = [];
      for (let i = 0; i < 20; i++) {
        e.spawnFruit();
        out.push(e.fruit!.duration);
      }
      return out;
    };
    const first = durations();
    expect(durations()).toEqual(first);
    for (const d of first) {
      expect(d).toBeGreaterThanOrEqual(FRUIT_MIN_FRAMES);
      expect(d).toBeLessThan(FRUIT_MIN_FRAMES + FRUIT_EXTRA_FRAMES);
    }
    expect(new Set(first).size).toBeGreaterThan(1);
  });

  it("drawing a fruit timer doesn't touch the frightened enemy PRNG", () => {
    const e = new GameEngine(0);
    const before = e.prng.state;
    e.spawnFruit();
    expect(e.prng.state).toBe(before);
  });
});

describe("Sequencer state in GameState", () => {
  it("save/load mid-pause resumes the same pause", () => {
    const agent = playing();
    const e = agent.engine;
    agent.scenario({
      frightened: true,
      player: { col: 6, row: 8, dir: "LEFT" },
      enemies: { BLINKY: { col: 6, row: 8 } },
    });
    agent.step(10);
    const saved = agent.save();
    const hash = agent.hash();
    const later = agent.trace(80, (v) => `${v.playState}:${v.player.x}`);
    agent.load(saved);
    expect(e.phase).toBe("ENEMY_EATEN_PAUSE");
    expect(agent.hash()).toBe(hash);
    expect(agent.trace(80, (v) => `${v.playState}:${v.player.x}`)).toEqual(later);
  });
});

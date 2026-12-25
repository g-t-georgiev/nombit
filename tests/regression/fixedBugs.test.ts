import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import GameEngine from "../../src/game/GameEngine";
import { AgentDriver } from "../../src/agent/AgentDriver";
import { HouseController } from "../../src/controllers/HouseController";
import {
  frightenEnemies,
  practiceBlockedBy,
  sendEnemiesHome,
  spawnFruitNow,
} from "../../src/game/practiceActions";
import { GameRunner } from "../../src/game/GameRunner";
import { playReplay } from "../../src/game/replay";
import { applyRulesPresetTo } from "../../src/game/presets";
import { faceBlinky, playing, randomInput } from "../helpers";
import { live } from "../helpers";
import { type Replay } from "../../src/game/replay";
import doubleEat from "../fixtures/double-eat.json";
import { renderEnemies } from "../../src/game/render/actors";
import { CLIP, skin } from "../../src/assets/skin";
import type { Direction } from "../../src/types";

/**
 * Regression suite (plan T6), part 2: one test per bug fixed so far, named after what went
 * wrong, so it can't come back unnoticed. Every new bug fix adds its test here.
 */

/** An engine with its real-time shell, as the page makes it (the cabinet in a game). */
function liveCabinet(): { engine: GameEngine; runner: GameRunner } {
  const engine = new GameEngine(0);
  return { engine, runner: new GameRunner(engine) };
}

/** Random play with one life until game over; returns the tick of the fatal collision. */
function playToGameOver(agent: AgentDriver): number {
  const e = agent.engine;
  e.lives = 1;
  const input = randomInput(7, 20);
  let deathTick = -1;
  for (let i = 0; i < 20000 && e.phase !== "GAME_OVER"; i++) {
    const dir = input(e.tick + 1);
    if (dir) e.setInputDirection(dir);
    e.update();
    if (deathTick < 0 && e.phase === "DEATH_FREEZE") deathTick = e.tick;
  }
  return deathTick;
}

describe("Fixed bugs (regression)", () => {
  it("2026-11-11: enemies (and the player) reappeared at game over", () => {
    const agent = playing(1);
    agent.engine.lives = 1;
    faceBlinky(agent);
    agent.runUntil((v) => v.phase === "GAME_OVER", 600);
    agent.advance(120);
    expect(agent.engine.enemiesVisible).toBe(false);
    expect(agent.engine.playerVisible).toBe(false);
  });

  it("2026-11-12: setting playState or starting a game released the agent's hold", () => {
    const { engine, runner, agent } = live();
    agent.pause();
    agent.scenario({ phase: "PLAYING" });
    engine.initGame(1);
    const tick = engine.tick;
    for (let i = 0; i < 30; i++) runner.tick();
    expect(engine.tick).toBe(tick);
  });

  it("2026-11-12: frame stepping stopped working once holds were re-applied every frame", () => {
    const { engine, runner } = live();
    runner.setPaused("panel", true);
    const tick = engine.tick;
    expect(runner.stepWhilePaused(10)).toBe(10);
    expect(engine.tick).toBe(tick + 10);
    expect(engine.paused).toBe(true);
  });

  it("2026-11-12: R after a game over landed inside the death animation", () => {
    const agent = playing(1);
    const deathTick = playToGameOver(agent);
    const e = agent.engine;
    e.timeline.rewindBeforeDeath(2);
    expect(e.phase).toBe("PLAYING");
    expect(e.tick).toBeLessThan(deathTick);
  });

  it("2026-11-11: the Restart panel stayed open after rewinding out of a game over", () => {
    const agent = playing(1);
    playToGameOver(agent);
    agent.events();
    agent.engine.timeline.rewindSeconds(6);
    const rewound = agent.engine.drainEvents().find((ev) => ev.type === "REWOUND");
    expect(rewound).toMatchObject({ type: "REWOUND" });
  });

  it("2026-11-12: Restart Level kept the global dot counter and Elroy suspension of a death", () => {
    const agent = playing(3);
    faceBlinky(agent);
    agent.runUntil((v) => v.phase === "READY", 600);
    expect(agent.engine.houseController.state.globalCounterActive).toBe(true);
    agent.engine.restartLevel();
    expect(agent.engine.houseController.state).toEqual(HouseController.initialState());
  });

  it("2026-11-12: house releases follow the Dossier: in order, one per frame, no door wait", () => {
    const e = new GameEngine(0);
    e.initGame(3); // every dot limit is 0
    const order: Array<[string, number]> = [];
    for (let i = 0; i < 400 && order.length < 3; i++) {
      e.update();
      for (const g of ["PINKY", "INKY", "CLYDE"] as const) {
        if (e.enemies[g].location !== "HOUSE" && !order.some(([n]) => n === g)) {
          order.push([g, e.tick]);
        }
      }
    }
    expect(order.map(([g]) => g)).toEqual(["PINKY", "INKY", "CLYDE"]);
    expect(order[1][1] - order[0][1]).toBe(1);
    expect(order[2][1] - order[1][1]).toBe(1);
  });

  it("2026-11-12: the no-dot timer kept time from before a death", () => {
    const agent = playing(1);
    agent.advance(200);
    faceBlinky(agent);
    agent.runUntil((v) => v.phase === "READY", 600);
    expect(agent.engine.houseController.state.idleFrames).toBe(0);
  });

  it("2026-11-11: a paused flag in the saved state broke exact restores", () => {
    expect(Object.keys(new GameEngine(0).getState())).not.toContain("paused");
  });

  it("2026-11-09: paused frames advanced the frame counter and shifted the speed masks", () => {
    const agent = playing(1);
    const e = agent.engine;
    const frame = e.lifeFrame;
    e.paused = true;
    for (let i = 0; i < 10; i++) e.update();
    expect(e.lifeFrame).toBe(frame);
  });

  it("2026-11-12: the eyes siren played over the eat-enemy sound during the eat pause", () => {
    const agent = playing(1);
    agent.scenario({
      frightened: true,
      player: { col: 6, row: 8, dir: "LEFT" },
      enemies: { BLINKY: { col: 6, row: 8, dir: "RIGHT" } },
    });
    agent.engine.update();
    expect(agent.engine.phase).toBe("ENEMY_EATEN_PAUSE");
    expect(agent.engine.getSirenState()).toEqual({ kind: "OFF" });
  });

  it("2026-11-12: the player started each life half open (it starts as a closed circle)", () => {
    const agent = playing(1);
    agent.advance(30);
    faceBlinky(agent);
    agent.runUntil((v) => v.phase === "READY", 600);
    expect(agent.engine.player.mouthFrame).toBe(0);
  });

  it("2026-11-12: the start tune is for fresh starts only, not after a death", () => {
    const agent = playing(1);
    faceBlinky(agent);
    const { events } = agent.runUntil((v) => v.phase === "READY", 600);
    expect(events.map((ev) => ev.type)).not.toContain("INTRO");
  });

  it("2026-11-17: 'send enemies home' edited the game without restarting the recording", () => {
    const agent = playing(1);
    agent.advance(240);
    sendEnemiesHome(agent.engine);
    agent.advance(120);
    // A clip across the edit would replay from before it: the recording must start at the edit
    expect(agent.verifyReplay(agent.saveReplay()).matched).toBe(true);
  });

  it("2026-11-17: the fruit's floating points vanished at once when the agent stepped", () => {
    const { engine, runner, agent } = live(3);
    agent.scenario({ player: { col: 11, row: 20, dir: "RIGHT" } });
    engine.spawnFruit();
    agent.pause();
    let eaten = false;
    for (let i = 0; i < 60 && !eaten; i++) {
      const score = engine.score;
      agent.step(1); // steps and refreshes the UI, as the console tools do
      eaten = engine.score > score;
    }
    expect(eaten).toBe(true);
    expect(runner.popups.count).toBe(1);
  });

  it("2026-11-11: enemies inside the house didn't turn blue on an energizer (F8)", () => {
    const agent = playing(1);
    agent.scenario({ frightened: true });
    const inside = Object.values(agent.engine.enemies).filter((g) => g.inHouse);
    expect(inside.length).toBeGreaterThan(0);
    for (const g of inside) expect(g.mode).toBe("FRIGHTENED");
  });

  // Footage of the original: Pinky faces down, Inky and Clyde face up
  // and bob up first. A first fix the same day had it the other way round.
  it("2026-11-19: the enemies waiting in the house didn't face the original's ways (Pinky down, Inky and Clyde up)", () => {
    // A level start: every waiting enemy faces its own way from the first frame
    const agent = new AgentDriver(new GameEngine(0));
    agent.scenario({ level: 1 });
    const dirs = () => {
      const g = agent.view().enemies;
      return [g.PINKY.dir, g.INKY.dir, g.CLYDE.dir];
    };
    expect(dirs()).toEqual(["DOWN", "UP", "UP"]);

    // ...and moves that way when play starts (Inky and Clyde wait on level 1; Pinky leaves)
    const y = () => [agent.view().enemies.INKY.y, agent.view().enemies.CLYDE.y];
    agent.scenario({ phase: "PLAYING" });
    const [inky0, clyde0] = y();
    agent.step(4);
    expect(y()[0]).toBeLessThan(inky0);
    expect(y()[1]).toBeLessThan(clyde0);

    // A new life starts the same way
    faceBlinky(agent);
    agent.runUntil((v) => v.phase === "READY", 600);
    expect(dirs(), "after a death").toEqual(["DOWN", "UP", "UP"]);
  });
});

describe("Options, toggles and game states that contradicted each other (2026-11-28)", () => {
  it("2026-11-28: a direction pressed while the Lab showed a rewound frame was played but not recorded", () => {
    const agent = playing(1);
    const engine = agent.engine;
    agent.step(150);
    engine.timeline.rewindSeconds(1); // the Lab shows a frame a second back
    engine.setInputDirection("UP"); // the player presses a direction meanwhile
    engine.timeline.resume();
    agent.step(90);
    // The recording must reproduce what was played since its oldest keyframe
    const replay = engine.replayLog.export(engine);
    expect(playReplay(new GameEngine(0), replay).matched).toBe(true);
  });

  it("2026-11-28: Practice's frighten and fruit actions weren't recorded, so a clip across them played differently", () => {
    for (const act of [frightenEnemies, spawnFruitNow]) {
      const agent = playing(1);
      const engine = agent.engine;
      agent.step(150);
      act(engine);
      agent.step(120);
      const replay = engine.replayLog.export(engine, 10);
      expect(playReplay(new GameEngine(0), replay).matched, act.name).toBe(true);
    }
  });

  it("2026-11-28: turbo or a rules preset changed during the attract demo was undone when the demo ended", () => {
    const { runner, engine } = liveCabinet();
    runner.cabinet.enterAttract();
    for (let i = 0; i < 2000 && !runner.cabinet.inDemo; i++) runner.tick();
    expect(runner.cabinet.inDemo).toBe(true);
    runner.changeRules({ turbo: true });
    applyRulesPresetTo(runner, "MODERN");
    expect(engine.rules.turbo).toBe(false); // the demo keeps its recording's rules
    for (let i = 0; i < 6000 && runner.cabinet.inDemo; i++) runner.tick();
    expect(runner.cabinet.inDemo).toBe(false);
    expect(engine.rules.turbo).toBe(true);
    expect(engine.rules.emulateRomQuirks).toBe(false);
  });

  it("2026-11-28: turbo changed while watching a replay made the clip diverge, then was lost on leaving", () => {
    const { runner, engine } = liveCabinet();
    runner.cabinet.pressStart(1);
    for (let i = 0; i < 400; i++) runner.tick();
    runner.viewer.start(engine.replayLog.export(engine, 5));
    runner.changeRules({ turbo: true });
    for (let i = 0; i < 400 && runner.viewer.state.playing; i++) runner.tick();
    expect(runner.viewer.state.divergedAt).toBeNull();
    runner.viewer.stop();
    expect(engine.rules.turbo).toBe(true);
  });

  it("2026-11-28: a display option changed while watching a replay was undone on leaving it", () => {
    const { runner, engine } = liveCabinet();
    runner.cabinet.pressStart(1);
    for (let i = 0; i < 200; i++) runner.tick();
    runner.viewer.start(engine.replayLog.export(engine, 2));
    engine.settings.reducedFlash = true; // Options → Reduce flashing, while watching
    runner.viewer.stop();
    expect(engine.settings.reducedFlash).toBe(true);
  });

  it("2026-11-28: the Practice tab acted on the attract demo and on watched replays", () => {
    const { runner, engine } = liveCabinet();
    runner.cabinet.enterAttract();
    expect(practiceBlockedBy(runner)).not.toBeNull();
    runner.cabinet.pressStart(1);
    expect(practiceBlockedBy(runner)).toBeNull();
    for (let i = 0; i < 200; i++) runner.tick();
    runner.viewer.start(engine.replayLog.export(engine, 2));
    expect(practiceBlockedBy(runner)).not.toBeNull();
  });
});

describe("Practice aids and the high score table (2026-11-28)", () => {
  it("2026-11-28: Reset Enemies during frightened time left the fright timer, its siren and the score chain running", () => {
    const agent = playing(1);
    agent.step(300);
    frightenEnemies(agent.engine);
    agent.step(30);
    sendEnemiesHome(agent.engine);
    expect(agent.engine.frightenedGlobalTimer).toBe(0);
    expect(agent.engine.eatenEnemiesInEnergizer).toBe(0);
  });

  it("2026-11-28: a game played with invincibility, a rewind, slow motion, a Practice action or a continue could enter the high score table", () => {
    const fresh = () => {
      const agent = playing(1);
      agent.engine.initGame(1);
      agent.scenario({ phase: "PLAYING" });
      return agent;
    };
    let agent = fresh();
    agent.step(60);
    expect(agent.engine.practiceAssisted).toBe(false);

    agent.engine.settings.gameSpeed = 0.5;
    agent.step(1);
    expect(agent.engine.practiceAssisted, "slow motion").toBe(true);

    agent = fresh();
    agent.step(120);
    agent.engine.timeline.rewindSeconds(1);
    agent.engine.timeline.resume();
    expect(agent.engine.practiceAssisted, "rewind").toBe(true);
    // A rewind can't clear it: it isn't part of the saved state
    agent.engine.timeline.rewindSeconds(1);
    agent.engine.timeline.resume();
    expect(agent.engine.practiceAssisted).toBe(true);

    agent = fresh();
    spawnFruitNow(agent.engine);
    expect(agent.engine.practiceAssisted, "practice action").toBe(true);

    agent = fresh();
    agent.engine.restartLevel();
    expect(agent.engine.practiceAssisted, "restart level").toBe(true);
    agent.engine.initGame(1); // a new game starts clean
    expect(agent.engine.practiceAssisted).toBe(false);
  });
});

describe("Restarting a two-player game (2026-11-29)", () => {
  /** A two-player game in free play, both players out: player one at level 1, two at level 3. */
  function twoPlayerGameOver(): { engine: GameEngine; runner: GameRunner } {
    const { engine, runner } = liveCabinet();
    const cabinet = runner.cabinet;
    cabinet.enterAttract();
    expect(cabinet.pressStart(2)).toBe(true);
    engine.score = 1200;
    engine.lives = 1;
    engine.enterPhase("DEATH_WAIT", 1);
    engine.update(); // player one's last life: their GAME OVER
    for (let i = 0; i < 200; i++) {
      cabinet.beforeTick(false);
      engine.update();
      if (cabinet.currentPlayer === 2) break;
    }
    expect(cabinet.currentPlayer).toBe(2);
    engine.score = 12_500;
    engine.level = 3;
    engine.lives = 1;
    engine.enterPhase("DEATH_WAIT", 1);
    engine.update();
    expect(engine.phase).toBe("GAME_OVER");
    expect(cabinet.gameOverIsFinal).toBe(true);
    return { engine, runner };
  }

  it("2026-11-29: Start New Game after a two-player game over started a one-player game", () => {
    const { engine, runner } = twoPlayerGameOver();
    runner.cabinet.newGame();
    runner.cabinet.beforeTick(false);
    expect(runner.cabinet.players).toBe(2);
    expect(runner.cabinet.currentPlayer).toBe(1);
    expect(runner.cabinet.scores).toEqual([0, 0]);
    expect(engine.level).toBe(1);
    expect(engine.phase).toBe("PLAYER_ONE");
  });

  it("2026-11-29: Restart Level after a two-player game over started a one-player game", () => {
    const { engine, runner } = twoPlayerGameOver();
    const cabinet = runner.cabinet;
    cabinet.restartLevel();
    cabinet.beforeTick(false);
    expect(cabinet.players).toBe(2);
    expect(cabinet.currentPlayer).toBe(1); // player one first, on their own level and score
    expect(engine.level).toBe(1);
    expect(cabinet.scores).toEqual([1200, 12_500]);
    expect(engine.lives).toBe(3);
    // Player one loses a life: player two goes on from their level, fresh lives, score kept
    engine.enterPhase("DEATH_WAIT", 1);
    engine.update();
    expect(cabinet.currentPlayer).toBe(2);
    expect(engine.level).toBe(3);
    expect(engine.score).toBe(12_500);
    expect(engine.lives).toBe(3);
    expect(engine.extraLifeAwarded).toBe(true); // their score had passed it
  });

  it("2026-11-29: restarting a one-player game stays a one-player game", () => {
    const { engine, runner } = liveCabinet();
    engine.score = 700;
    engine.level = 2;
    runner.cabinet.restartLevel();
    expect(runner.cabinet.players).toBe(1);
    expect(engine.level).toBe(2);
    expect(engine.score).toBe(700);
  });
});

describe("The eaten enemy's score in the attract demo (2026-11-29)", () => {
  beforeAll(() => {
    skin.clear();
    skin.addSheet(
      {
        version: 1,
        kind: "spritesheet",
        id: "test-frightened",
        name: "Test",
        image: "test.png",
        width: 2,
        height: 1,
        frames: {
          [CLIP.enemyFrightened]: { x: 0, y: 0, w: 1, h: 1 },
          [CLIP.enemyFrightenedFlash]: { x: 1, y: 0, w: 1, h: 1 },
        },
      },
      {} as CanvasImageSource
    );
  });
  afterAll(() => skin.clear());

  it("2026-11-29: two enemies eaten on one tile: the first score was drawn under the second enemy", () => {
    // The demo's Blinky and Inky reach the player on one tile in one frame: Blinky is eaten (800),
    // Inky waits there frozen through the pause and is eaten on the next frame (1600)
    const engine = new GameEngine(0);
    // (the demo as it was then, kept for this test: the shipped one follows the maze file)
    const demo = doubleEat as unknown as Replay;
    Object.assign(engine.rules, demo.settings);
    engine.playMaze(demo.maze?.data ?? null, demo.maze?.id);
    engine.setState(demo.start);
    engine.watchingReplay = true;
    const inputs = new Map<number, Direction[]>();
    for (const [t, d] of demo.inputs) inputs.set(t, [...(inputs.get(t) ?? []), d]);
    const scores: number[] = [];
    let atPause: { blinky: string; inky: string } | null = null;
    while (engine.tick < demo.endTick && scores.length < 4) {
      for (const d of inputs.get(engine.tick + 1) ?? []) engine.setInputDirection(d, true);
      engine.update();
      for (const e of engine.drainEvents()) if (e.type === "ENEMY_EATEN") scores.push(e.points);
      if (scores.length === 3 && !atPause) {
        const tile = (t: { col: number; row: number }) => `${t.col},${t.row}`;
        atPause = {
          blinky: tile(engine.enemies.BLINKY.tileCoord),
          inky: tile(engine.enemies.INKY.tileCoord),
        };
        // Drawn now: Inky (blue, on the same tile) first, the 800 over it
        const drawn: string[] = [];
        const ctx = {
          save() {},
          restore() {},
          translate() {},
          scale() {},
          rotate() {},
          drawImage: () => drawn.push("enemy"),
          fillText: (text: string) => drawn.push(text),
          font: "",
          textAlign: "",
          textBaseline: "",
          fillStyle: "",
        } as unknown as CanvasRenderingContext2D;
        renderEnemies(ctx, engine);
        expect(drawn.at(-1)).toBe("800");
        expect(drawn).toContain("enemy");
      }
    }
    expect(atPause?.blinky).toBe(atPause?.inky);
    expect(scores).toEqual([200, 400, 800, 1600]); // the fourth enemy of one energizer: 1600
  });
});

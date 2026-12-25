import { describe, expect, it } from "vite-plus/test";
import GameEngine from "../../src/game/GameEngine";
import {
  Cabinet,
  DEMO_REPLAY,
  GAME_OVER_HOLD_FRAMES,
  MAX_CREDITS,
} from "../../src/game/cabinet/Cabinet";
import { StartScreen } from "../../src/game/cabinet/StartScreen";
import { playReplay } from "../../src/game/replay";
import { IntroScreen } from "../../src/game/cabinet/IntroScreen";
import { getMazeData, sameMaze } from "../../src/game/mazes";
import { gameMaze, recordDemo } from "../../scripts/record-demo";

/** A frame as the runner runs it: the cabinet first, then the engine. */
function frame(cabinet: Cabinet, engine: GameEngine, held = false): void {
  cabinet.beforeTick(held);
  engine.paused = held;
  engine.update();
}

describe("The cabinet (attract loop)", () => {
  it("the attract loop idles the engine and shows the intro, looping it", () => {
    const engine = new GameEngine(0);
    const cabinet = new Cabinet(engine, null); // no demo: the intro alone
    cabinet.enterAttract();
    expect(cabinet.state).toBe("ATTRACT");
    expect(engine.phase).toBe("MENU");
    expect(cabinet.screen).toBeInstanceOf(IntroScreen);
    expect(cabinet.creditText).toBe("FREE PLAY");

    const length = cabinet.screens[0].frames;
    for (let i = 0; i < 10; i++) frame(cabinet, engine);
    expect(cabinet.screenFrame).toBe(10);
    // A held game (a panel, the pause key) holds the loop too
    for (let i = 0; i < 10; i++) frame(cabinet, engine, true);
    expect(cabinet.screenFrame).toBe(10);
    for (let i = 10; i < length; i++) frame(cabinet, engine);
    expect(cabinet.screenFrame).toBe(0); // around again
    expect(engine.phase).toBe("MENU"); // nothing started a game
  });

  it("start begins a one-player game from the loop, and only from there", () => {
    const engine = new GameEngine(0);
    const cabinet = new Cabinet(engine);
    cabinet.enterAttract();
    expect(cabinet.pressStart(1)).toBe(true);
    expect(cabinet.state).toBe("GAME");
    expect(engine.phase).toBe("PLAYER_ONE");
    expect(engine.level).toBe(1);
    expect(cabinet.screen).toBeNull();
    expect(cabinet.pressStart(1)).toBe(false); // already playing
  });

  it("follows a game started some other way (a button, the agent driver)", () => {
    const engine = new GameEngine(0);
    const cabinet = new Cabinet(engine);
    cabinet.enterAttract();
    engine.initGame(3);
    frame(cabinet, engine);
    expect(cabinet.state).toBe("GAME");
  });

  it("goes back to the loop once GAME OVER has stood 5.5 s unheld", () => {
    const engine = new GameEngine(0);
    const cabinet = new Cabinet(engine);
    cabinet.enterAttract();
    cabinet.pressStart(1);
    engine.enterPhase("GAME_OVER");

    // Held (the Restart panel open): it waits
    for (let i = 0; i < GAME_OVER_HOLD_FRAMES + 10; i++) frame(cabinet, engine, true);
    expect(cabinet.state).toBe("GAME");

    for (let i = 0; i < GAME_OVER_HOLD_FRAMES - 1; i++) frame(cabinet, engine);
    expect(cabinet.state).toBe("GAME");
    frame(cabinet, engine);
    expect(cabinet.state).toBe("ATTRACT");
    expect(engine.phase).toBe("MENU");
  });

  it("the demo replay still plays exactly as recorded (else: vp run demo:record)", () => {
    const engine = new GameEngine(0);
    const result = playReplay(engine, DEMO_REPLAY);
    expect(result.matched, "the demo no longer plays as recorded: run vp run demo:record").toBe(
      true
    );
    // It ends after the player is caught, as the original's does, within the recording's limit
    expect(engine.phase).toBe("GAME_OVER");
    const seconds = (DEMO_REPLAY.endTick - DEMO_REPLAY.start.tick) / 60.606;
    expect(seconds).toBeGreaterThan(10);
    expect(seconds).toBeLessThan(80);
  });

  it("the demo is on the game's own maze, as its file has it now", () => {
    expect(
      sameMaze(DEMO_REPLAY.maze?.data ?? getMazeData(), gameMaze()),
      "assets/levels/maze.ldtk changed since the demo was recorded: run vp run demo:record"
    ).toBe(true);
  });

  it("recorded on an edited maze, the demo carries it and plays on it", () => {
    const maze = getMazeData();
    maze.tiles[4][1] = "ENERGIZER"; // a dot on the arcade's
    maze.wallColor = "#00aa00";
    const { replay } = recordDemo(maze);
    expect(replay.maze?.data.wallColor).toBe("#00aa00");
    const engine = new GameEngine(0);
    const cabinet = new Cabinet(engine, replay);
    cabinet.enterAttract();
    for (let i = 0; i < cabinet.screens[0].frames; i++) frame(cabinet, engine);
    expect(cabinet.inDemo).toBe(true);
    expect(engine.maze.tiles[4][1]).toBe("ENERGIZER");
    expect(engine.maze.wallColor).toBe("#00aa00");
    expect(playReplay(new GameEngine(0), replay).matched).toBe(true);
  });

  it("after the intro, the demo plays (the player can't steer it), then the intro again", () => {
    const engine = new GameEngine(0);
    engine.highScore = 12345;
    const cabinet = new Cabinet(engine);
    cabinet.enterAttract();
    for (let i = 0; i < cabinet.screens[0].frames; i++) frame(cabinet, engine);
    expect(cabinet.inDemo).toBe(true);
    expect(cabinet.screen).toBeNull(); // the board shows
    expect(engine.phase).toBe("READY");
    expect(cabinet.shownHighScore).toBe(12345);

    engine.setInputDirection("UP"); // the player's input is ignored
    const length = DEMO_REPLAY.endTick - DEMO_REPLAY.start.tick;
    for (let i = 0; i <= length; i++) frame(cabinet, engine);
    expect(cabinet.inDemo).toBe(false);
    expect(cabinet.state).toBe("ATTRACT");
    expect(cabinet.screen).toBeInstanceOf(IntroScreen);
    expect(engine.phase).toBe("MENU");
    expect(engine.highScore).toBe(12345); // the demo's own score never counts
    expect(engine.watchingReplay).toBe(false);
  });

  it("start during the demo begins a game, with the player's mode and high score", () => {
    const engine = new GameEngine(0);
    engine.highScore = 500;
    const cabinet = new Cabinet(engine);
    cabinet.enterAttract();
    for (let i = 0; i < cabinet.screens[0].frames + 600; i++) frame(cabinet, engine);
    expect(cabinet.inDemo).toBe(true);
    expect(cabinet.pressStart(1)).toBe(true);
    expect(cabinet.inDemo).toBe(false);
    expect(engine.phase).toBe("PLAYER_ONE");
    expect(engine.score).toBe(0);
    expect(engine.highScore).toBe(500);
    expect(engine.watchingReplay).toBe(false);
  });

  it("a game started another way during the demo takes over", () => {
    const engine = new GameEngine(0);
    const cabinet = new Cabinet(engine);
    cabinet.enterAttract();
    for (let i = 0; i < cabinet.screens[0].frames + 300; i++) frame(cabinet, engine);
    expect(cabinet.inDemo).toBe(true);
    engine.initGame(3); // e.g. a restart from the Restart panel, or the agent driver
    frame(cabinet, engine);
    expect(cabinet.state).toBe("GAME");
    expect(cabinet.inDemo).toBe(false);
    expect(engine.level).toBe(3);
  });
});

describe("The cabinet in coin mode", () => {
  function coinCabinet(): { engine: GameEngine; cabinet: Cabinet } {
    const engine = new GameEngine(0);
    const cabinet = new Cabinet(engine);
    cabinet.freePlay = false;
    cabinet.enterAttract();
    return { engine, cabinet };
  }

  it("start needs a credit: a coin brings up the start screen, start uses the credit", () => {
    const { engine, cabinet } = coinCabinet();
    expect(cabinet.creditText).toBe("CREDIT 0");
    expect(cabinet.pressStart(1)).toBe(false); // no credit
    expect(cabinet.state).toBe("ATTRACT");

    expect(cabinet.insertCoin()).toBe(true);
    expect(cabinet.state).toBe("CREDIT");
    expect(cabinet.screen).toBeInstanceOf(StartScreen);
    expect(cabinet.creditText).toBe("CREDIT 1");
    expect(engine.phase).toBe("MENU");

    expect(cabinet.pressStart(1)).toBe(true);
    expect(cabinet.state).toBe("GAME");
    expect(cabinet.credits).toBe(0);
    expect(engine.phase).toBe("PLAYER_ONE");
  });

  it("credits stop at 99; free play ignores coins", () => {
    const { cabinet } = coinCabinet();
    for (let i = 0; i < MAX_CREDITS + 5; i++) cabinet.insertCoin();
    expect(cabinet.credits).toBe(MAX_CREDITS);
    expect(cabinet.insertCoin()).toBe(false);

    const free = new Cabinet(new GameEngine(0));
    free.enterAttract();
    expect(free.insertCoin()).toBe(false);
    expect(free.credits).toBe(0);
  });

  it("the start screen waits for start, however long it takes", () => {
    const { engine, cabinet } = coinCabinet();
    cabinet.insertCoin();
    for (let i = 0; i < 5000; i++) frame(cabinet, engine);
    expect(cabinet.state).toBe("CREDIT");
    expect(engine.phase).toBe("MENU");
  });

  it("a coin during the demo ends it and gives back the high score", () => {
    const { engine, cabinet } = coinCabinet();
    engine.highScore = 777;
    for (let i = 0; i < cabinet.screens[0].frames + 600; i++) frame(cabinet, engine);
    expect(cabinet.inDemo).toBe(true);
    cabinet.insertCoin();
    expect(cabinet.inDemo).toBe(false);
    expect(cabinet.state).toBe("CREDIT");
    expect(engine.highScore).toBe(777);
    expect(engine.watchingReplay).toBe(false);
  });

  it("after a game over: the start screen with credits left, else the attract loop", () => {
    const { engine, cabinet } = coinCabinet();
    cabinet.insertCoin();
    cabinet.insertCoin();
    cabinet.pressStart(1); // one credit left
    engine.enterPhase("GAME_OVER");
    for (let i = 0; i < GAME_OVER_HOLD_FRAMES; i++) frame(cabinet, engine);
    expect(cabinet.state).toBe("CREDIT");

    cabinet.pressStart(1); // none left
    engine.enterPhase("GAME_OVER");
    for (let i = 0; i < GAME_OVER_HOLD_FRAMES; i++) frame(cabinet, engine);
    expect(cabinet.state).toBe("ATTRACT");
  });
});

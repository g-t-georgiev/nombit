/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vite-plus/test";
import GameEngine from "../../src/game/GameEngine";
import { LevelLibrary, pickMaze } from "../../src/game/levelLibrary";
import { playReplay } from "../../src/game/replay";
import { Cabinet } from "../../src/game/cabinet/Cabinet";
import { GameRunner } from "../../src/game/GameRunner";
import type { MazeData } from "../../src/types";
import { playing } from "../helpers";

/**
 * A maze is saved while the game is played (in LDtk, from Game Studio 2D or not). The round in
 * play keeps its maze, so nobody ends up in a wall; the next level or game takes the new one.
 */
const FILE = "/assets/levels/maze.ldtk";
const text = readFileSync("tests/fixtures/maze.ldtk", "utf8");

/** The corridor just left of the player's start; without it, the maze has no dead end. */
const CORRIDOR = [
  [10, 26],
  [11, 26],
] as const;

interface Layer {
  __identifier: string;
  __cWid: number;
  intGridCsv: number[];
  entityInstances: Array<{ __identifier: string; __grid: [number, number] }>;
}
type Project = { levels: Array<{ identifier: string; layerInstances: Layer[] }> };

/** The file as saved with two levels, walls in the corridor of one of them. */
function saved(walled?: "classic" | "second"): string {
  const json = JSON.parse(text) as Project;
  json.levels.push({ ...structuredClone(json.levels[0]), identifier: "second" });
  const level = json.levels.find((l) => l.identifier === walled);
  for (const layer of level?.layerInstances ?? []) {
    if (layer.__identifier === "collision") {
      for (const [col, row] of CORRIDOR) layer.intGridCsv[row * layer.__cWid + col] = 1;
    }
    layer.entityInstances = layer.entityInstances.filter(
      ({ __grid: [x, y] }) => !CORRIDOR.some(([col, row]) => col === x && row === y)
    );
  }
  return JSON.stringify(json);
}

/** A game in play whose maze comes from the file, as the page has it (ArcadeCabinet.tsx). */
function wired() {
  const library = new LevelLibrary();
  library.setFiles({ [FILE]: saved() });
  const agent = playing();
  const { engine } = agent;
  const apply = () => {
    const { maze, id, problem } = pickMaze(library, "classic", true);
    expect(problem).toBeNull();
    engine.setMaze(maze, id);
  };
  apply();
  engine.initGame(1);
  library.onChange(apply);
  agent.scenario({ phase: "PLAYING" });
  return { agent, engine, save: (file: string) => library.setFiles({ [FILE]: file }) };
}

/** The same walls, with things in other places that the saved state doesn't hold. */
const movedStarts = (maze: MazeData): MazeData => ({
  ...maze,
  wallColor: "#00aa00",
  scatterTargets: { ...maze.scatterTargets, BLINKY: { col: 1, row: 1 } },
});

const isWalled = (engine: GameEngine) =>
  CORRIDOR.map(([col, row]) => engine.maze.tiles[row][col] === "WALL");
const WALLED = [true, true];
const OPEN = [false, false];

/** Everybody who isn't on a tile that can be stood on. */
const inWalls = (engine: GameEngine) =>
  [engine.player, ...Object.values(engine.enemies)].filter(
    ({ x, y }) => engine.maze.tiles[Math.floor(y / 8)]?.[Math.floor(x / 8)] === "WALL"
  );

/** Walks into the corridor. */
function enter({ agent }: ReturnType<typeof wired>): void {
  agent.input("LEFT");
  const there = () =>
    CORRIDOR.some(([c, r]) => agent.view().player.col === c && agent.view().player.row === r);
  for (let i = 0; i < 60 && !there(); i++) agent.step(1);
  expect(there()).toBe(true);
}

/** Eats the last dot, as in play: the recording goes on into the next level. */
function clearLevel({ agent, engine }: ReturnType<typeof wired>): number {
  const last = engine.tick;
  engine.dotsRemaining = 1;
  engine.replayLog.reset(engine);
  const { level } = engine;
  for (let i = 0; i < 2000 && engine.level === level; i++) agent.step(1);
  expect(engine.level).toBe(level + 1);
  return last;
}

describe("A maze saved while the game is played", () => {
  it("the player in a corridor that gets walls plays on exactly as if nothing was saved", () => {
    const [game, untouched] = [wired(), wired()];
    enter(game);
    enter(untouched);
    game.save(saved("classic"));
    expect(isWalled(game.engine)).toEqual(OPEN);
    for (let i = 0; i < 600; i++) {
      game.agent.step(1);
      untouched.agent.step(1);
      expect(game.agent.hash()).toBe(untouched.agent.hash());
    }
  });

  it("the next level is played on the new maze, with nobody in a wall", () => {
    const game = wired();
    enter(game);
    game.save(saved("classic"));
    clearLevel(game);
    expect(isWalled(game.engine)).toEqual(WALLED);
    for (let i = 0; i < 600; i++) {
      game.agent.step(1);
      expect(inWalls(game.engine)).toEqual([]);
    }
  });

  it("another level of the file changes nothing here", () => {
    const game = wired();
    enter(game);
    game.save(saved("second"));
    expect(isWalled(game.engine)).toEqual(OPEN);
    clearLevel(game);
    expect(isWalled(game.engine)).toEqual(OPEN);
  });

  it("rewinding within the round stays on its maze", () => {
    const game = wired();
    enter(game);
    game.save(saved("classic"));
    game.agent.step(120);
    game.engine.timeline.rewindSeconds(2);
    expect(isWalled(game.engine)).toEqual(OPEN);
    expect(inWalls(game.engine)).toEqual([]);
  });

  it("rewinding into the level before shows it on the maze it was played on", () => {
    const game = wired();
    enter(game);
    game.save(saved("classic"));
    const before = clearLevel(game);
    game.engine.showRecordedFrame(before);
    expect(game.engine.level).toBe(1);
    expect(isWalled(game.engine)).toEqual(OPEN);
    expect(inWalls(game.engine)).toEqual([]);
  });

  it("a replay over both levels plays back exactly, with a maze saved between", () => {
    const game = wired();
    enter(game);
    game.save(saved("classic"));
    clearLevel(game);
    game.agent.step(300);
    const replay = game.engine.replayLog.export(game.engine);
    expect(playReplay(new GameEngine(0), replay).matched).toBe(true);
  });

  it("a replay over both levels plays back exactly, with nothing saved", () => {
    const game = wired();
    enter(game);
    clearLevel(game);
    game.agent.step(300);
    const replay = game.engine.replayLog.export(game.engine);
    expect(playReplay(new GameEngine(0), replay).matched).toBe(true);
  });

  it("two players: each goes on with the maze their round started on", () => {
    const game = wired();
    const { engine, agent } = game;
    engine.initGame(2);
    agent.scenario({ phase: "PLAYING" });
    enter(game);
    game.save(saved("classic"));
    const state = engine.getState();
    engine.loadLevel(1); // the other player's round starts
    expect(isWalled(engine)).toEqual(WALLED);
    engine.setState(state); // and the first one is back
    expect(isWalled(engine)).toEqual(OPEN);
    expect(inWalls(engine)).toEqual([]);
  });

  it("rewinding into the level before brings back all of its maze, not only the walls", () => {
    const game = wired();
    const before = game.engine.mazeInPlay.template!;
    game.engine.setMaze(movedStarts(before), "classic");
    const tick = clearLevel(game);
    const [after, afterObject] = [game.engine.mazeInPlay.template, game.engine.maze];
    expect(after).not.toBe(before);
    game.engine.showRecordedFrame(tick);
    expect(game.engine.mazeInPlay.template).toBe(before);
    expect(game.engine.maze.scatterTargets).toEqual(before.scatterTargets);
    expect(game.engine.maze.wallColor).toBe(before.wallColor);
    // Another object than the newer maze's: the renderer keeps the walls it drew by maze object
    expect(game.engine.maze).not.toBe(afterObject);
  });

  it("rewinding, then forward again, goes into the maze that was played, not one saved since", () => {
    const game = wired();
    const start = clearLevel(game);
    game.agent.step(20); // before level 2's first keyframe: its start runs again
    const [tick, hash] = [game.engine.tick, game.agent.hash()];
    game.save(saved("classic")); // for level 3
    game.engine.showRecordedFrame(start);
    game.engine.showRecordedFrame(tick);
    expect(isWalled(game.engine)).toEqual(OPEN);
    expect(game.agent.hash()).toBe(hash);
    // Played on from level 1, the next level takes the newest maze, as in play
    game.engine.showRecordedFrame(start);
    game.engine.leaveScrub();
    for (let i = 0; i < 2000 && game.engine.level === 1; i++) game.agent.step(1);
    expect(isWalled(game.engine)).toEqual(WALLED);
  });

  it("a replay on another maze plays the next level on it too, in the viewer as well", () => {
    const game = wired();
    game.save(saved("classic"));
    game.engine.initGame(1);
    game.agent.scenario({ phase: "PLAYING" });
    clearLevel(game);
    game.agent.step(300);
    const replay = game.engine.replayLog.export(game.engine);
    expect(replay.maze).toBeDefined();
    expect(replay.laterMazes).toBeUndefined(); // the same maze all along
    expect(playReplay(new GameEngine(0), replay).matched).toBe(true);

    const live = new GameEngine(0);
    const runner = new GameRunner(live);
    runner.viewer.start(replay);
    while (live.tick < replay.endTick) runner.tick();
    expect(runner.viewer.state.divergedAt).toBeNull();
    expect(live.level).toBe(2);
    expect(isWalled(live)).toEqual(WALLED);
    runner.viewer.stop();
    live.loadLevel(2); // the player's own game goes on with their own maze
    expect(isWalled(live)).toEqual(OPEN);
  });

  it("a replay carries a later maze only when it plays or looks different", () => {
    const game = wired();
    game.save(saved()); // saved again, unchanged
    clearLevel(game);
    const same = game.engine.replayLog.export(game.engine);
    expect(same.maze).toBeUndefined();
    expect(same.laterMazes).toBeUndefined();
    game.save(saved("classic"));
    clearLevel(game);
    const changed = game.engine.replayLog.export(game.engine);
    expect(changed.maze).toBeUndefined();
    expect(changed.laterMazes).toHaveLength(1);
  });

  it("two players: a turn comes back with all of its maze", () => {
    const { engine } = wired();
    const cabinet = new Cabinet(engine, null);
    const first = engine.mazeInPlay.template!;
    cabinet.enterAttract();
    cabinet.pressStart(2);
    engine.setMaze(movedStarts(first), "classic");
    engine.loadLevel(2); // player one goes on to the new maze
    const second = engine.mazeInPlay.template;
    expect(second).not.toBe(first);
    engine.onTurnEnd!(); // a life lost: player two's turn, still on the first maze
    expect(cabinet.currentPlayer).toBe(2);
    expect(engine.mazeInPlay.template).toBe(first);
    expect(engine.maze.scatterTargets).toEqual(first.scatterTargets);
    engine.onTurnEnd!(); // and back
    expect(engine.mazeInPlay.template).toBe(second);
    expect(engine.maze.wallColor).toBe("#00aa00");
  });

  it("watching a replay leaves the live game's recording as it was", () => {
    const game = wired();
    game.agent.step(300);
    const clip = game.engine.replayLog.export(game.engine);
    const live = wired();
    live.agent.step(500);
    const [oldest, head, hash] = [
      live.engine.replayLog.oldestTick,
      live.engine.replayLog.headTick,
      live.agent.hash(),
    ];
    const runner = new GameRunner(live.engine);
    runner.viewer.start(clip);
    for (let i = 0; i < 100; i++) runner.tick();
    runner.viewer.stop();
    expect(live.agent.hash()).toBe(hash);
    expect([live.engine.replayLog.oldestTick, live.engine.replayLog.headTick]).toEqual([
      oldest,
      head,
    ]);
    const replay = live.engine.replayLog.export(live.engine);
    expect(playReplay(new GameEngine(0), replay).matched).toBe(true);
  });
});

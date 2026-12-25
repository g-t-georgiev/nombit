/// <reference types="node" />
import { describe, expect, it } from "vite-plus/test";
import { readFileSync } from "node:fs";
import GameEngine from "../../src/game/GameEngine";
import { AgentDriver } from "../../src/agent/AgentDriver";
import { getMazeData, isBuiltInMaze } from "../../src/game/mazes";
import { LEVEL_REQUIREMENTS, levelFromMaze, mazeFromLevel } from "../../src/game/levels";
import { LevelLibrary, pickMaze } from "../../src/game/levelLibrary";
import { playReplay } from "../../src/game/replay";
import { REQUIRED_CLIPS } from "../../src/assets/skin";
import type { MazeData } from "../../src/types";

/** The classic maze with the dot at (1, 4) made an energizer: a different maze, still valid. */
function otherMaze(): MazeData {
  const level = levelFromMaze(getMazeData(), "other", "Other");
  level.entities!.find((e) => e.x === 12 && e.y === 36)!.type = "Energizer";
  level.entities!.find((e) => e.x === 12 && e.y === 36)!.fields = { points: "P50" };
  return mazeFromLevel(level).maze!;
}

describe("Choosing the maze", () => {
  it("a chosen maze applies from the next new game, not to the one in play", () => {
    const engine = new GameEngine(0);
    const maze = otherMaze();
    engine.setMaze(maze, "file:other");
    expect(engine.maze.tiles[4][1]).toBe("DOT"); // the game in play keeps its maze
    engine.initGame(1);
    expect(engine.maze.tiles[4][1]).toBe("ENERGIZER");
    expect(engine.mazeInPlay.id).toBe("file:other");
    engine.setMaze(null);
    engine.restartLevel();
    expect(engine.maze.tiles[4][1]).toBe("DOT");
    expect(engine.mazeInPlay.id).toBe("classic");
  });

  it("a replay made on another maze carries it, and plays back on it anywhere", () => {
    const agent = new AgentDriver(new GameEngine(0));
    agent.engine.setMaze(otherMaze(), "file:other");
    agent.engine.initGame(1);
    agent.scenario({ phase: "PLAYING" });
    agent.step(300);
    const replay = agent.engine.replayLog.export(agent.engine);
    expect(replay.maze?.id).toBe("file:other");
    // A fresh engine on the classic maze plays it back exactly, on the replay's maze
    const fresh = new GameEngine(0);
    expect(playReplay(fresh, replay).matched).toBe(true);
    expect(fresh.maze.tiles[4][1]).toBe("ENERGIZER");
    // A replay on the classic maze carries none
    const classic = new AgentDriver(new GameEngine(0));
    classic.scenario({ phase: "PLAYING" });
    classic.step(60);
    expect(classic.engine.replayLog.export(classic.engine).maze).toBeUndefined();
  });

  it("a replay on a maze just like the built-in one, as the game's own file has, carries none", () => {
    const library = new LevelLibrary();
    library.setFiles({
      "/assets/levels/maze.ldtk": readFileSync("tests/fixtures/maze.ldtk", "utf8"),
    });
    const { maze } = library.get("classic")!;
    expect(isBuiltInMaze(maze!)).toBe(true);
    expect(isBuiltInMaze(otherMaze())).toBe(false);
    const agent = new AgentDriver(new GameEngine(0));
    agent.engine.setMaze(maze!, "classic");
    agent.scenario({ level: 1, phase: "PLAYING" });
    agent.step(300);
    const replay = agent.engine.replayLog.export(agent.engine);
    expect(replay.maze).toBeUndefined();
    expect(playReplay(new GameEngine(0), replay).matched).toBe(true);
  });

  it("the library lists every level file, the game's own maze first, with why one can't be played", () => {
    const library = new LevelLibrary();
    let changes = 0;
    library.onChange(() => changes++);
    const good = levelFromMaze(otherMaze(), "other", "Other maze");
    const edited = levelFromMaze(getMazeData(), "classic", "Classic");
    const broken = { ...levelFromMaze(getMazeData(), "broken", "Broken"), entities: [] };
    library.setFiles({
      "/assets/levels/other.level.json": good,
      "/assets/levels/classic.level.json": edited,
      "/assets/levels/broken.level.json": broken,
    });
    expect(changes).toBe(1);
    expect(library.entries.map((e) => e.key)).toEqual([
      "classic", // maze.ldtk isn't there
      "file:broken",
      "file:classic",
      "file:other",
    ]);
    expect(library.get("classic")!.errors!.join(" ")).toMatch(/missing/);
    expect(library.get("file:other")!.maze!.tiles[4][1]).toBe("ENERGIZER");
    expect(library.get("file:broken")!.errors!.join(" ")).toMatch(/exactly one Player/);
  });
});

describe("LDtk projects", () => {
  const text = readFileSync("tests/fixtures/maze.ldtk", "utf8");
  const libraryOf = (project: string) => {
    const library = new LevelLibrary();
    library.setFiles({ "/assets/levels/maze.ldtk": project });
    return library;
  };

  it("the classic maze drawn in LDtk plays as the built-in one", () => {
    const entry = libraryOf(text).get("classic")!;
    expect(entry.errors).toBeUndefined();
    const { drawLayers, ...maze } = entry.maze!;
    const { drawLayers: _, ...classic } = getMazeData();
    expect(maze).toMatchObject({ tiles: classic.tiles, playerSpawn: classic.playerSpawn });
    expect(maze.dotPoints).toBeUndefined(); // its Points enum gives the arcade's 10 and 50
    expect(maze.enemySpawns).toEqual(classic.enemySpawns);
    expect(maze.scatterTargets).toEqual(classic.scatterTargets);
    // The characters have a layer of their own there, under the HUD's
    expect(drawLayers!.parts.player).toBe("actors");
    expect(drawLayers!.order.at(-1)).toBe("hud");
  });

  it("a project that can't be read is listed with the reason", () => {
    expect(libraryOf("{ nope").get("classic")!.errors![0]).toMatch(/isn't valid JSON/);
    const old = text.replace(/"jsonVersion": "[^"]*"/, '"jsonVersion": "1.4.0"');
    expect(libraryOf(old).get("classic")!.errors![0]).toMatch(/saved by LDtk 1\.4\.0/);
  });

  it("the game's own maze file can be played (assets/levels/maze.ldtk)", () => {
    const own = libraryOf(readFileSync("assets/levels/maze.ldtk", "utf8")).get("classic")!;
    expect(own.errors).toBeUndefined();
    expect(own.maze).toBeDefined();
  });

  it("its own maze is played by default, and when the chosen one is gone", () => {
    const library = libraryOf(text);
    for (const key of ["classic", "file:gone"]) {
      const { id, maze, problem } = pickMaze(library, key, true);
      expect(id).toBe("classic");
      expect(maze).toBe(library.get("classic")!.maze);
      expect(problem).toBeNull();
    }
  });

  it("its own maze broken: development plays the built-in one, production has nothing to play", () => {
    const library = libraryOf("{ nope");
    const dev = pickMaze(library, "classic", true);
    expect(dev.maze).toBeNull(); // the built-in one
    expect(dev.problem).toMatchObject({ path: "assets/levels/maze.ldtk", instead: "built-in" });
    expect(dev.problem!.errors[0]).toMatch(/isn't valid JSON/);
    expect(pickMaze(library, "classic", false).problem!.instead).toBeNull();
  });

  it("another chosen maze broken: the game's own is played, and the problem reported", () => {
    const library = new LevelLibrary();
    library.setFiles({
      "/assets/levels/maze.ldtk": text,
      "/assets/levels/broken.level.json": {
        ...levelFromMaze(getMazeData(), "broken", "Broken"),
        entities: [],
      },
    });
    const { id, maze, problem } = pickMaze(library, "file:broken", false);
    expect([id, maze]).toEqual(["classic", library.get("classic")!.maze]);
    expect(problem).toMatchObject({ name: "Broken", instead: "default" });
  });
});

describe("gs2d.json (what the Studio writes, where)", () => {
  const manifest = JSON.parse(readFileSync("gs2d.json", "utf8")) as {
    contracts: { level: number };
    assets: Record<string, string | { dir: string }>;
    requires: {
      animation: { clips: string[] };
      level: { grids: Record<string, string[]>; entities: string[] };
    };
  };
  const dir = (kind: string) => {
    const a = manifest.assets[kind];
    return typeof a === "string" ? a : a.dir;
  };

  it("names the folders the game reads", () => {
    const folders = readFileSync("src/game/assetFolders.ts", "utf8");
    expect(folders).toContain(`"/${dir("level")}/*.level.json"`);
    expect(folders).toContain(`"/${dir("level")}/*.ldtk"`);
    expect(manifest.contracts.level).toBe(2); // LDtk projects
    expect(folders).toContain(`"/${dir("spritesheet")}/*.json"`);
    expect(dir("animation")).toBe(dir("spritesheet"));
    expect(dir("sound")).toBe("src/audio/sounds");
  });

  it("asks for exactly the clips and the level contents the game needs", () => {
    expect(manifest.requires.animation.clips).toEqual([...REQUIRED_CLIPS]);
    expect(manifest.requires.level.grids).toEqual(LEVEL_REQUIREMENTS.grids);
    expect(manifest.requires.level.entities).toEqual(LEVEL_REQUIREMENTS.entities);
  });
});

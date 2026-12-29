/// <reference types="node" />
import { describe, expect, it } from "vite-plus/test";
import { readFileSync } from "node:fs";
import GameEngine from "../../src/game/GameEngine";
import { AgentDriver } from "../../src/agent/AgentDriver";
import { getMazeData, isBuiltInMaze } from "../../src/game/mazes";
import { defaultDrawLayers } from "../../src/game/drawLayers";
import { LEVEL_REQUIREMENTS, levelFromMaze, mazeFromLevel } from "../../src/game/levels";
import { LevelLibrary, levelRef, pickMaze } from "../../src/game/levelLibrary";
import { GAME_TITLE } from "../../src/brand";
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
    expect(library.get("file:broken")!.errors!.join(" ")).toMatch(/exactly one Nibble/);
  });
});

describe("A skin's mazes", () => {
  const text = readFileSync("tests/fixtures/maze.ldtk", "utf8");
  const OWN = "assets/levels/maze.ldtk";
  const MOSS = "skins/moss/assets/levels/maze.ldtk";
  const other = JSON.stringify(levelFromMaze(otherMaze(), "other", "Other"));
  const libraryOf = (skinFiles: Record<string, unknown>) => {
    const library = new LevelLibrary();
    library.setFiles({ [`/${OWN}`]: text, "/assets/levels/other.level.json": JSON.parse(other) });
    library.setSkinFiles(skinFiles);
    return library;
  };
  const played = (library: LevelLibrary, choice: string) => {
    const { id, problem } = pickMaze(library, choice, false);
    return [id, library.get(id)?.file, problem?.path];
  };

  it("its maze.ldtk is played in place of the game's own, which can still be chosen", () => {
    const library = libraryOf({ [`/${MOSS}`]: text });
    expect(library.entries.map((e) => [e.key, e.file])).toEqual([
      ["skin:moss:classic", MOSS],
      ["classic", OWN],
      ["file:other", "assets/levels/other.level.json"],
    ]);
    expect(played(library, "classic")).toEqual(["skin:moss:classic", MOSS, undefined]);
    // What is kept of each choice, and what it plays with the skin and without
    const kept = library.entries.map((e) => library.choiceOf(e));
    expect(kept).toEqual(["classic", "own", "file:other"]);
    const all = () => kept.map((choice) => played(library, choice)[0]);
    expect(all()).toEqual(["skin:moss:classic", "classic", "file:other"]);
    library.setSkinFiles({});
    expect(all()).toEqual(["classic", "classic", "file:other"]);
    expect(library.choiceOf(library.own)).toBe("classic");
  });

  it("one under another name is only offered, while the skin is on", () => {
    const file = "skins/moss/assets/levels/garden.ldtk";
    const library = libraryOf({ [`/${file}`]: text });
    expect(played(library, "classic")).toEqual(["classic", OWN, undefined]);
    const choice = library.choiceOf(library.find({ file, level: "classic" }));
    expect(played(library, choice)).toEqual(["skin:moss:classic", file, undefined]);
    library.setSkinFiles({});
    expect(played(library, choice)).toEqual(["classic", OWN, undefined]);
  });

  it("one that can't be played: the game's own is, and the notice names the skin's file", () => {
    for (const fallback of [true, false]) {
      const { id, maze, problem } = pickMaze(
        libraryOf({ [`/${MOSS}`]: "{ nope" }),
        "classic",
        fallback
      );
      expect([id, maze === null]).toEqual(["classic", false]);
      expect(problem).toMatchObject({ path: MOSS, instead: "default" });
    }
  });

  it("tells who listens when they change, and not when there are none", () => {
    const library = libraryOf({});
    let changes = 0;
    library.onChange(() => changes++);
    library.setSkinFiles({});
    expect(changes).toBe(0);
    library.setSkinFiles({ [`/${MOSS}`]: "{ nope" });
    library.setFile(MOSS, text); // the skin's file, saved again
    expect(library.find({ file: MOSS, level: "classic" }).maze).toBeDefined();
    library.setSkinFiles({});
    expect([changes, library.entries.length]).toEqual([3, 2]);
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
    expect(maze).toMatchObject({ tiles: classic.tiles, nibbleSpawn: classic.nibbleSpawn });
    expect(maze.dotPoints).toBeUndefined(); // its Points enum gives the arcade's 10 and 50
    expect(maze.enemySpawns).toEqual(classic.enemySpawns);
    expect(maze.scatterTargets).toEqual(classic.scatterTargets);
    // Its layers are the game's own: the characters on theirs, under the HUD's
    expect(drawLayers).toEqual(defaultDrawLayers());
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

describe("A level the Studio asks for (its Play button)", () => {
  const FILE = "assets/levels/maze.ldtk";
  const text = readFileSync("tests/fixtures/maze.ldtk", "utf8");
  type Project = { levels: Array<{ identifier: string; layerInstances: unknown }> };
  /** The fixture with a second level, changed by `edit`. */
  const project = (edit: (second: Project["levels"][number]) => void = () => {}) => {
    const json = JSON.parse(text) as Project;
    const second = structuredClone(json.levels[0]);
    second.identifier = "second";
    edit(second);
    json.levels.push(second);
    return JSON.stringify(json);
  };
  const libraryOf = (file: string) => {
    const library = new LevelLibrary();
    library.setFiles({ [`/${FILE}`]: file });
    return library;
  };

  it("is found by its file and its name in LDtk, the game's own maze too", () => {
    const library = libraryOf(project());
    const own = library.find({ file: FILE, level: "classic" });
    expect(own.key).toBe("classic");
    expect(levelRef(own)).toEqual({ file: FILE, level: "classic" });
    const second = library.find({ file: FILE, level: "second" });
    expect(second.key).toBe("file:second");
    expect(second.maze.tiles).toEqual(getMazeData().tiles);
  });

  it("says why it can't be played: no such file or level, or what is wrong with it", () => {
    const why = (file: string, ref = { file: FILE, level: "second" }) => {
      const library = libraryOf(file);
      return () => library.find(ref);
    };
    expect(why(text, { file: "assets/levels/no.ldtk", level: "x" })).toThrow(
      "The game has no level file assets/levels/no.ldtk."
    );
    expect(why(text)).toThrow(`${FILE} has no level called "second".`);
    expect(why("{ nope")).toThrow(/^It isn't valid JSON/);
    // One LDtk's reader refuses, and one the game does
    const unread = project((l) => (l.layerInstances = null));
    expect(why(unread)).toThrow(/^Its layers are in/);
    expect(why(unread, { file: FILE, level: "classic" })).not.toThrow();
    expect(why(unread, { file: FILE, level: "third" })).toThrow(/has no level called "third"/);
    const empty = project((l) => {
      for (const layer of l.layerInstances as Array<{ entityInstances: unknown[] }>) {
        layer.entityInstances = [];
      }
    });
    expect(why(empty)).toThrow(/^The level needs .*exactly one Nibble/);
  });

  it("a file read again replaces what was loaded, and keeps the others", () => {
    const library = libraryOf(text);
    library.setFile("assets/levels/more.ldtk", project());
    library.setFile(FILE, project());
    expect(library.find({ file: FILE, level: "second" }).maze).toBeDefined();
    expect(library.find({ file: "assets/levels/more.ldtk", level: "second" }).maze).toBeDefined();
  });

  it("the game has the same name on the link as in gs2d.json", () => {
    const { game } = JSON.parse(readFileSync("gs2d.json", "utf8")) as { game: string };
    expect(GAME_TITLE).toBe(game);
  });
});

describe("gs2d.json (what the Studio writes, where)", () => {
  const manifest = JSON.parse(readFileSync("gs2d.json", "utf8")) as {
    contracts: { level: number };
    assets: Record<string, string | { dir: string; sets?: string }>;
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
    const sounds = readFileSync("src/audio/soundFiles.ts", "utf8");
    expect(sounds).toContain(`"/${dir("sound")}/*.sound.json"`);
  });

  it("asks for exactly the clips and the level contents the game needs", () => {
    expect(manifest.requires.animation.clips).toEqual([...REQUIRED_CLIPS]);
    expect(manifest.requires.level.grids).toEqual(LEVEL_REQUIREMENTS.grids);
    expect(manifest.requires.level.entities).toEqual(LEVEL_REQUIREMENTS.entities);
  });
});

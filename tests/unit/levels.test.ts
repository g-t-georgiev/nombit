import { describe, expect, it } from "vite-plus/test";
import { type LevelAsset, type LevelEntity, validateLevel } from "@gs2d/contracts";
import { AgentDriver } from "../../src/agent/AgentDriver";
import GameEngine from "../../src/game/GameEngine";
import { getMazeData } from "../../src/game/mazes";
import {
  CLASSIC_LEVEL_ID,
  ENEMY_ENTITIES,
  LEVEL_REQUIREMENTS,
  levelFromMaze,
  mazeFromLevel,
} from "../../src/game/levels";

const classicLevel = () => levelFromMaze(getMazeData(), CLASSIC_LEVEL_ID, "Classic");
const at = (level: LevelAsset, col: number, row: number) => row * level.columns + col;
/** Sets a collision cell by its value's name ("" for empty). */
function setCollision(level: LevelAsset, col: number, row: number, name: string): void {
  const g = level.grids.collision;
  g.cells[at(level, col, row)] = name ? g.values[name] : 0;
}
/** The dot or energizer on a tile. */
const eaten = (level: LevelAsset, col: number, row: number) =>
  level.entities!.find(
    (e) =>
      (e.type === "Dot" || e.type === "Energizer") && e.x === col * 8 + 4 && e.y === row * 8 + 4
  )!;
/** The level as made before dots were entities: on a `collectibles` grid. */
function withGrid(level: LevelAsset): LevelAsset {
  const values: Record<string, number> = { dot: 1, energizer: 2 };
  const cells = level.grids.collision.cells.map(() => 0);
  for (const e of level.entities!) {
    const value = values[e.type.toLowerCase()];
    if (value) cells[at(level, Math.floor(e.x / 8), Math.floor(e.y / 8))] = value;
  }
  return {
    ...level,
    grids: { ...level.grids, collectibles: { values, cells } },
    entities: level.entities!.filter((e) => !(e.type.toLowerCase() in values)),
  };
}

describe("Levels (the Studio's level contract)", () => {
  it("the classic maze as a level is valid, and reads back into exactly the same maze", () => {
    const level = classicLevel();
    expect(validateLevel(level)).toEqual({ valid: true, errors: [] });
    expect(Object.keys(level.grids.collision.values)).toEqual([
      ...LEVEL_REQUIREMENTS.grids.collision,
    ]);
    const read = mazeFromLevel(level);
    expect(read.errors).toBeUndefined();
    expect(read.maze).toEqual(getMazeData());
  });

  it("the classic level lists its layers back to front: the maze, what is to eat, targets, actors, the HUD", () => {
    const level = classicLevel();
    expect(level.drawOrder).toEqual(["collision", "collectibles", "targets", "actors", "hud"]);
    expect(validateLevel(level).valid).toBe(true);
  });

  it("drawOrder (the Studio's contract): each layer once, none missing; without it, the game's order", () => {
    const twice = {
      ...classicLevel(),
      drawOrder: ["collision", "collision", "collectibles", "targets", "actors", "hud"],
    };
    expect(validateLevel(twice).errors).toContain("drawOrder must name each layer once.");
    const short = { ...classicLevel(), drawOrder: ["collision", "targets", "actors"] };
    expect(validateLevel(short).errors).toContain(
      "drawOrder must list every layer; missing: collectibles, hud."
    );
    const none = classicLevel();
    delete none.drawOrder;
    expect(mazeFromLevel(none).errors).toBeUndefined();
  });

  it("walls, dots, tunnels, no-up tiles, Nibble's spawn and the corners can change", () => {
    const level = classicLevel();
    // An energizer instead of the first dot, and no dot two tiles further
    eaten(level, 1, 4).type = "Energizer";
    level.entities!.splice(level.entities!.indexOf(eaten(level, 3, 4)), 1);
    // A no-up tile of our own
    setCollision(level, 9, 8, "no_up");
    // Nibble starts two tiles to the right, facing right
    const nibble = level.entities!.find((e) => e.type === "Nibble")!;
    nibble.x += 16;
    nibble.fields = { dir: "RIGHT" };
    // Vex's corner moves
    const corner = level.entities!.find((e) => e.id === "vex-corner")!;
    corner.x = 4;
    level.background = "#ff00ff";

    const { maze, errors } = mazeFromLevel(level);
    expect(errors).toBeUndefined();
    expect(maze!.tiles[4][1]).toBe("ENERGIZER");
    expect(maze!.tiles[4][3]).toBe("EMPTY");
    expect(maze!.specialNoUpTiles).toContainEqual({ col: 9, row: 8 });
    expect(maze!.nibbleSpawn).toMatchObject({
      dir: "RIGHT",
      candidates: [
        { col: 15, row: 26 },
        { col: 16, row: 26 },
      ],
    });
    expect(maze!.scatterTargets.VEX).toEqual({ col: 0, row: 0 });
    expect(maze!.bgColor).toBe("#ff00ff");
  });

  it("dots and energizers are entities, with the points the level's enum gives them", () => {
    const level = classicLevel();
    expect(eaten(level, 1, 4).fields).toEqual({ points: "P10" });
    expect(eaten(level, 1, 6)).toMatchObject({ type: "Energizer", fields: { points: "P50" } });
    eaten(level, 1, 4).fields = { points: "P30" };
    delete eaten(level, 2, 4).fields; // the arcade's
    const maze = mazeFromLevel(level).maze!;
    expect(maze.dotPoints).toEqual({ "1,4": 30 });
    expect(eaten(levelFromMaze(maze, "a", "A"), 1, 4).fields).toEqual({ points: "P30" });

    const agent = new AgentDriver(new GameEngine(0));
    agent.engine.setMaze(maze, "file:points");
    agent.engine.initGame(1);
    agent.scenario({ phase: "PLAYING", nibble: { col: 3, row: 4, dir: "LEFT" } });
    agent.engine.maze.tiles[4][3] = "EMPTY"; // his own tile
    agent.runUntil((v) => v.nibble.col === 2, 30);
    expect(agent.engine.score).toBe(10);
    agent.runUntil((v) => v.nibble.col === 1, 30);
    expect(agent.engine.score).toBe(40);
  });

  it("a level with the older collectibles grid is the same maze", () => {
    const older = withGrid(classicLevel());
    expect(validateLevel(older).errors).toEqual([]);
    expect(mazeFromLevel(older).maze).toEqual(getMazeData());
  });

  it("says which dot is wrong, and why", () => {
    const errorsOf = (change: (level: LevelAsset) => void) => {
      const level = classicLevel();
      change(level);
      return mazeFromLevel(level).errors?.join(" ");
    };
    expect(errorsOf((l) => (eaten(l, 1, 4).x += 2))).toMatch(
      /Dot must stand in the middle.*14, 36/
    );
    expect(errorsOf((l) => (eaten(l, 1, 4).x -= 8))).toMatch(/Dot at tile \(0, 4\) is on a wall/);
    expect(errorsOf((l) => (eaten(l, 1, 4).x += 8))).toMatch(/Dot at tile \(2, 4\) is on a dot/);
    expect(errorsOf((l) => (eaten(l, 1, 4).fields = { points: "ten" }))).toMatch(/such as P10/);
    expect(errorsOf((l) => (eaten(l, 1, 4).layer = "hud"))).toMatch(/must share one layer/);
    expect(
      errorsOf((l) => (l.entities = l.entities!.filter((e) => e.layer !== "collectibles")))
    ).toMatch(/something to eat|drawOrder/);
  });

  it("each enemy is an entity of its own type, once; its target names it", () => {
    const errorsOf = (change: (entities: LevelEntity[]) => void) => {
      const level = classicLevel();
      change(level.entities!);
      return mazeFromLevel(level).errors?.join(" ");
    };
    const find = (list: LevelEntity[], id: string) => list.find((e) => e.id === id)!;
    const types = classicLevel().entities!.map((e) => e.type);
    for (const type of Object.values(ENEMY_ENTITIES)) {
      expect(types.filter((t) => t === type)).toHaveLength(1);
    }
    expect(errorsOf((l) => l.push({ ...find(l, "vex"), id: "vex-2" }))).toMatch(
      /exactly one Vex \(it has 2\)/
    );
    expect(errorsOf((l) => (find(l, "vex").type = "Enemy"))).toMatch(/Unknown entity types: Enemy/);
    expect(errorsOf((l) => (find(l, "mope-corner").fields = { name: "DRIFT" }))).toMatch(
      /More than one ScatterTarget named DRIFT.*needs a ScatterTarget for: MOPE/
    );
    expect(errorsOf((l) => (find(l, "mope-corner").fields = { name: "Mope" }))).toMatch(
      /name must be one of VEX, LOOM, DRIFT, MOPE/
    );
  });

  it("says why it can't play a level: size, grids, entities, the house, a broken maze", () => {
    const sized = { ...classicLevel(), columns: 20 };
    expect(mazeFromLevel(sized).errors!.join(" ")).toMatch(/cells must hold|28 × 36/);

    const noGrid = classicLevel();
    noGrid.grids = {};
    noGrid.drawOrder = undefined;
    expect(mazeFromLevel(noGrid).errors).toContain('The level needs a "collision" grid.');

    const noLoom = classicLevel();
    noLoom.entities = noLoom.entities!.filter((e) => e.id !== "loom");
    expect(mazeFromLevel(noLoom).errors!.join(" ")).toMatch(/exactly one Loom \(it has 0\)/);

    const halfDoor = classicLevel();
    setCollision(halfDoor, 13, 15, "wall"); // half the door (the house's rules: movableHouse.test.ts)
    expect(mazeFromLevel(halfDoor).errors!.join(" ")).toMatch(/two gate cells side by side/);

    const offSeam = classicLevel();
    offSeam.entities!.find((e) => e.type === "Nibble")!.x += 3;
    expect(mazeFromLevel(offSeam).errors!.join(" ")).toMatch(/seam between two tiles/);

    const deadEnd = classicLevel();
    deadEnd.entities!.splice(deadEnd.entities!.indexOf(eaten(deadEnd, 1, 5)), 1);
    setCollision(deadEnd, 1, 5, "wall"); // the corridor down the left edge, cut
    expect(mazeFromLevel(deadEnd).errors!.join(" ")).toMatch(/The maze: (dead end|unreachable)/);

    expect(mazeFromLevel({ kind: "level" }).errors!.length).toBeGreaterThan(0);
  });
});

import { describe, expect, it } from "vite-plus/test";
import { type LevelAsset, validateLevel } from "../../src/assets/contracts";
import { getMazeData } from "../../src/game/mazes";
import {
  CLASSIC_LEVEL_ID,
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
function setCollectible(level: LevelAsset, col: number, row: number, name: string): void {
  const g = level.grids.collectibles;
  g.cells[at(level, col, row)] = name ? g.values[name] : 0;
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

  it("the classic level lists its layers back to front: the maze, what is to eat, actors, the HUD", () => {
    const level = classicLevel();
    expect(level.drawOrder).toEqual(["collision", "collectibles", "entities", "hud"]);
    expect(validateLevel(level).valid).toBe(true);
  });

  it("drawOrder (the Studio's contract): each layer once, none missing; without it, the game's order", () => {
    const twice = {
      ...classicLevel(),
      drawOrder: ["collision", "collision", "collectibles", "entities", "hud"],
    };
    expect(validateLevel(twice).errors).toContain("drawOrder must name each layer once.");
    const short = { ...classicLevel(), drawOrder: ["collision", "entities"] };
    expect(validateLevel(short).errors).toContain(
      "drawOrder must list every layer; missing: collectibles, hud."
    );
    const none = classicLevel();
    delete none.drawOrder;
    expect(mazeFromLevel(none).errors).toBeUndefined();
  });

  it("walls, dots, tunnels, no-up tiles, the player's spawn and the corners can change", () => {
    const level = classicLevel();
    // An energizer instead of the first dot, and no dot two tiles further
    setCollectible(level, 1, 4, "energizer");
    setCollectible(level, 3, 4, "");
    // A no-up tile of our own
    setCollision(level, 9, 8, "no_up");
    // The player starts two tiles to the right, facing right
    const player = level.entities!.find((e) => e.type === "Player")!;
    player.x += 16;
    player.fields = { dir: "RIGHT" };
    // Blinky's corner moves
    const corner = level.entities!.find((e) => e.id === "blinky-corner")!;
    corner.x = 4;
    level.fields = { ...level.fields, wallColor: "#ff00ff" };

    const { maze, errors } = mazeFromLevel(level);
    expect(errors).toBeUndefined();
    expect(maze!.tiles[4][1]).toBe("ENERGIZER");
    expect(maze!.tiles[4][3]).toBe("EMPTY");
    expect(maze!.specialNoUpTiles).toContainEqual({ col: 9, row: 8 });
    expect(maze!.playerSpawn).toMatchObject({
      dir: "RIGHT",
      candidates: [
        { col: 15, row: 26 },
        { col: 16, row: 26 },
      ],
    });
    expect(maze!.scatterTargets.BLINKY).toEqual({ col: 0, row: 0 });
    expect(maze!.wallColor).toBe("#ff00ff");
  });

  it("says why it can't play a level: size, grids, entities, the house, a broken maze", () => {
    const sized = { ...classicLevel(), columns: 20 };
    expect(mazeFromLevel(sized).errors!.join(" ")).toMatch(/cells must hold|28 × 36/);

    const noGrid = classicLevel();
    delete (noGrid.grids as Record<string, unknown>).collectibles;
    expect(mazeFromLevel(noGrid).errors).toContain('The level needs a "collectibles" grid.');

    const noPinky = classicLevel();
    noPinky.entities = noPinky.entities!.filter((e) => e.id !== "pinky");
    expect(mazeFromLevel(noPinky).errors!.join(" ")).toMatch(/needs a Enemy for: PINKY/);

    const halfDoor = classicLevel();
    setCollision(halfDoor, 13, 15, "wall"); // half the door (the house's rules: movableHouse.test.ts)
    expect(mazeFromLevel(halfDoor).errors!.join(" ")).toMatch(/two gate cells side by side/);

    const offSeam = classicLevel();
    offSeam.entities!.find((e) => e.type === "Player")!.x += 3;
    expect(mazeFromLevel(offSeam).errors!.join(" ")).toMatch(/seam between two tiles/);

    const deadEnd = classicLevel();
    setCollision(deadEnd, 1, 5, "wall"); // the corridor down the left edge, cut
    expect(mazeFromLevel(deadEnd).errors!.join(" ")).toMatch(/The maze: (dead end|unreachable)/);

    expect(mazeFromLevel({ kind: "level" }).errors!.length).toBeGreaterThan(0);
  });
});

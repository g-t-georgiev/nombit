import { describe, expect, it } from "vite-plus/test";
import { getMazeData } from "../../src/game/mazes";
import {
  corridorTiles,
  deriveIntersections,
  isTunnelSlowZone,
  validateMaze,
} from "../../src/game/mazeAnalysis";
import type { MazeData } from "../../src/types";

const key = (t: { col: number; row: number }) => `${t.col},${t.row}`;

/**
 * The classic arcade maze's intersections, as hand-listed before A4 (col,row). These are the arcade
 * maze's decision tiles; the derived set must equal them exactly.
 */
// prettier-ignore
const CLASSIC_INTERSECTIONS = [
  "6,4", "21,4",
  "1,8", "6,8", "9,8", "12,8", "15,8", "18,8", "21,8", "26,8",
  "6,11", "21,11",
  "12,14", "15,14",
  "6,17", "9,17", "18,17", "21,17",
  "9,20", "18,20",
  "6,23", "9,23", "18,23", "21,23",
  "6,26", "9,26", "12,26", "15,26", "18,26", "21,26",
  "3,29", "24,29",
  "12,32", "15,32",
];

/** A fresh copy of a maze to break on purpose. */
function copy(): MazeData {
  const maze = getMazeData();
  return { ...maze, tiles: maze.tiles.map((row) => [...row]) };
}

describe("Maze analysis (A4)", () => {
  it("the maze is valid", () => {
    expect(validateMaze(getMazeData())).toEqual([]);
  });

  it("corridors are only what the player can reach (no dead rows, no outside areas)", () => {
    const corridors = corridorTiles(getMazeData());
    expect(corridors.has("13,0")).toBe(false); // blank row above the maze
    expect(corridors.has("1,14")).toBe(false); // outside the walls beside the tunnel
    expect(corridors.has("0,17")).toBe(true); // the tunnel itself
    expect(corridors.has("1,4")).toBe(true);
  });

  it("The player's derived intersections are exactly the classic arcade ones", () => {
    const derived = deriveIntersections(getMazeData()).map(key).sort();
    expect(derived).toEqual([...CLASSIC_INTERSECTIONS].sort());
  });

  it("the maze carries its derived intersections", () => {
    const maze = getMazeData();
    expect(maze.intersections).toEqual(deriveIntersections(maze));
  });

  it("the tunnel slow zone is the 6 tiles at each end of a tunnel row", () => {
    const maze = getMazeData();
    expect(isTunnelSlowZone(maze, 0, 17)).toBe(true);
    expect(isTunnelSlowZone(maze, 5, 17)).toBe(true);
    expect(isTunnelSlowZone(maze, 6, 17)).toBe(false);
    expect(isTunnelSlowZone(maze, 22, 17)).toBe(true);
    expect(isTunnelSlowZone(maze, 21, 17)).toBe(false);
    expect(isTunnelSlowZone(maze, 2, 8)).toBe(false); // not a tunnel row
  });
});

describe("Maze validator catches broken mazes", () => {
  it("a dot walled in", () => {
    const maze = copy();
    // Wall off (1,4): the top-left corner dot's two neighbors
    maze.tiles[4][2] = "WALL";
    maze.tiles[5][1] = "WALL";
    expect(validateMaze(maze)).toEqual(expect.arrayContaining(["unreachable dot at (1, 4)"]));
  });

  it("a dead end", () => {
    const maze = copy();
    maze.tiles[4][3] = "WALL"; // cuts the top-left corridor: (1..2, 4) becomes a dead end
    expect(validateMaze(maze).some((p) => p.startsWith("dead end"))).toBe(true);
  });

  it("a tunnel closed at one end", () => {
    const maze = copy();
    maze.tiles[17][0] = "WALL";
    expect(validateMaze(maze)).toEqual(
      expect.arrayContaining(["tunnel row 17 is not open at both edges"])
    );
  });

  it("a no-up tile inside a wall", () => {
    const maze = copy();
    maze.specialNoUpTiles = [{ col: 0, row: 0 }];
    expect(validateMaze(maze)).toEqual(
      expect.arrayContaining(["no-up tile (0, 0) is not a corridor"])
    );
  });
});

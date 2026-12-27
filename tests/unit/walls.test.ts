import { describe, expect, it } from "vite-plus/test";
import { getMazeData } from "../../src/game/mazes";
import { wallQuarters } from "../../src/game/render/walls";
import type { MazeData } from "../../src/types";

const TILES = { "#": "WALL", "=": "GATE", " ": "EMPTY" } as const;

/** A maze from a picture: # wall, = door. */
function maze(...rows: string[]): Pick<MazeData, "tiles" | "width" | "height"> {
  const tiles = rows.map((row) => row.split("").map((c) => TILES[c as keyof typeof TILES]));
  return { tiles, width: rows[0].length, height: rows.length };
}

describe("The walls are put together from quarters of five drawings", () => {
  it("a wall alone has four outer corners", () => {
    const m = maze("   ", " # ", "   ");
    expect(wallQuarters(m, 1, 1)).toEqual(["single", "single", "single", "single"]);
  });

  it("a bar runs on where it has a neighbor, and ends in corners", () => {
    const m = maze("     ", " ### ", "     ");
    expect(wallQuarters(m, 2, 1)).toEqual(["horizontal", "horizontal", "horizontal", "horizontal"]);
    expect(wallQuarters(m, 1, 1)).toEqual(["single", "horizontal", "single", "horizontal"]);
  });

  it("a thick block has its edges outside and is full inside", () => {
    const m = maze("     ", " ### ", " ### ", " ### ", "     ");
    expect(wallQuarters(m, 1, 1)).toEqual(["single", "horizontal", "vertical", "full"]);
    expect(wallQuarters(m, 2, 2)).toEqual(["full", "full", "full", "full"]);
  });

  it("where bars meet there are inner corners", () => {
    const m = maze("  #  ", "  #  ", "#####", "  #  ", "  #  ");
    expect(wallQuarters(m, 2, 2)).toEqual(["inner", "inner", "inner", "inner"]);
  });

  it("a wall runs up to the door, and past the screen's edge beside a tunnel", () => {
    const door = maze("       ", " ##=## ", "       ");
    expect(wallQuarters(door, 2, 1)).toEqual([
      "horizontal",
      "horizontal",
      "horizontal",
      "horizontal",
    ]);
    const tunnel = maze("   ", "## ", "   ");
    expect(wallQuarters(tunnel, 0, 1)).toEqual([
      "horizontal",
      "horizontal",
      "horizontal",
      "horizontal",
    ]);
    // A border down the edge is a wall with an outside, not one that goes on
    const border = maze("#  ", "#  ", "#  ");
    expect(wallQuarters(border, 0, 1)).toEqual(["vertical", "vertical", "vertical", "vertical"]);
  });

  it("the arcade maze is the same on both sides", () => {
    const m = getMazeData();
    for (let row = 0; row < m.height; row++) {
      for (let col = 0; col < m.width / 2; col++) {
        if (m.tiles[row][col] !== "WALL") continue;
        const [a, b, c, d] = wallQuarters(m, col, row);
        expect(wallQuarters(m, m.width - 1 - col, row)).toEqual([b, a, d, c]);
      }
    }
  });
});

/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vite-plus/test";
import { SpriteSheet } from "../../src/assets/SpriteSheet";
import type { SpriteSheetAsset } from "../../src/assets/contracts";
import { getMazeData } from "../../src/game/mazes";
import {
  type Plan,
  around,
  planOf,
  planOfRows,
  quarterAt,
  sampleFor,
  samplePlan,
} from "../../src/game/render/wallPlan";

/** Every quarter of a plan's walls. */
function wallQuarters(plan: Plan): Array<[number, number]> {
  const quarters: Array<[number, number]> = [];
  for (let y = 0; y < plan.rows * 2; y++) {
    for (let x = 0; x < plan.cols * 2; x++) {
      if (plan.ground(x >> 1, y >> 1) === "wall") quarters.push([x, y]);
    }
  }
  return quarters;
}

/** A row of a plan's quarters, a letter each: Body, Edge, Thin, Corridor, House, Outside. */
const rowOf = (plan: Plan, y: number) =>
  Array.from({ length: plan.cols * 2 }, (_, x) => quarterAt(plan, x, y)[0].toUpperCase()).join("");

describe("The walls' quarters", () => {
  it("a wall keeps half a tile from a corridor", () => {
    const block = planOfRows([".....", ".###.", ".###.", "....."]);
    expect(rowOf(block, 2)).toBe("CCEEEEEECC");
    expect(rowOf(block, 3)).toBe("CCEBBBBECC");
    expect(rowOf(block, 4)).toBe("CCEBBBBECC");
    expect(rowOf(block, 5)).toBe("CCEEEEEECC");
  });

  it("and none from the outside or the house, so there it has a second line", () => {
    const wall = planOfRows([" #.", " #.", " #."]);
    expect(rowOf(wall, 2)).toBe("OOBECC");
    const house = planOfRows([".....", ".#HH.", ".#HH.", "....."]);
    expect(rowOf(house, 3)).toBe("CCEBHHHHCC");
  });

  it("a wall one tile thick between corridors is thin", () => {
    expect(rowOf(planOfRows([".....", "..##.", "....."]), 2)).toBe("CCCCTTTTCC");
  });

  it("a wall beside a tunnel goes on past the edge, and the outer wall ends there", () => {
    const tunnel = planOfRows(["  #.", "###.", "....", "###.", "  #."]);
    expect(quarterAt(tunnel, -1, 2)).toBe("body");
    expect(quarterAt(tunnel, -1, 4)).toBe("corridor");
    const border = planOfRows(["#..", "#..", "#.."]);
    expect(quarterAt(border, -1, 2)).toBe("outside");
  });
});

describe("The walls' drawing", () => {
  it("has every turn of the arcade's maze", () => {
    const plan = planOf(getMazeData());
    const without = wallQuarters(plan).filter(([x, y]) => sampleFor(plan, x, y).unlike > 0);
    expect(without).toEqual([]);
  });

  it("a wall takes a part of it with the same around it, from the same side of a tile", () => {
    const plan = planOf(getMazeData());
    for (const [x, y] of wallQuarters(plan)) {
      const from = sampleFor(plan, x, y);
      expect(around(samplePlan, from.x, from.y)).toEqual(around(plan, x, y));
      expect([from.x & 1, from.y & 1], `the quarter at ${x},${y}`).toEqual([x & 1, y & 1]);
    }
  });

  it("a turn it hasn't got takes the most alike", () => {
    // A thin wall into the corner of a block
    const plan = planOfRows(["......", ".####.", "...##.", "......"]);
    for (const [x, y] of wallQuarters(plan)) {
      const from = sampleFor(plan, x, y);
      expect(quarterAt(samplePlan, from.x, from.y)).toBe(quarterAt(plan, x, y));
    }
  });

  it("is as large as the maze in it, plain and for the flash", () => {
    const path = "assets/sprites/sprites.sheet.json";
    const asset = JSON.parse(readFileSync(path, "utf8")) as SpriteSheetAsset;
    const sheet = new SpriteSheet(asset, {} as CanvasImageSource);
    for (const drawing of [0, 1]) {
      expect(sheet.sizeOf(`maze.walls/${drawing}`)).toEqual({
        w: samplePlan.cols * 8,
        h: samplePlan.rows * 8,
      });
    }
  });
});

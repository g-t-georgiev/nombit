import { describe, expect, it } from "vite-plus/test";
import { TILE_SIZE } from "../../src/game/constants";
import { getMazeData } from "../../src/game/mazes";
import { EnemyAiController } from "../../src/controllers/EnemyAiController";
import { Enemy } from "../../src/core/Enemy";
import { Nibble } from "../../src/core/Nibble";

describe("Layer 1 Unit Tests: Enemy Targeting & 1980 Z80 ROM Quirks", () => {
  const maze = getMazeData();

  it("should calculate Loom target 4 tiles forward when ROM quirks are disabled", () => {
    const ai = new EnemyAiController(false);
    const nibble = new Nibble(14 * TILE_SIZE + 4, 20 * TILE_SIZE + 4, "UP");
    const loom = new Enemy("LOOM", 14 * TILE_SIZE + 4, 14 * TILE_SIZE + 4, "UP", false);
    const vex = new Enemy("VEX", 14 * TILE_SIZE + 4, 11 * TILE_SIZE + 4, "LEFT", false);
    loom.wave = "CHASE";

    const target = ai.calculateTarget(loom, nibble, vex, maze)!;

    // Facing UP: col 14, row 16 (exactly 4 tiles UP, 0 tiles LEFT)
    expect(target.col).toBe(14);
    expect(target.row).toBe(16);
  });

  it("should emulate authentic 1980 Z80 bug for Loom facing UP (4 tiles UP + 4 tiles LEFT)", () => {
    const ai = new EnemyAiController(true); // emulateRomQuirks = true
    const nibble = new Nibble(14 * TILE_SIZE + 4, 20 * TILE_SIZE + 4, "UP");
    const loom = new Enemy("LOOM", 14 * TILE_SIZE + 4, 14 * TILE_SIZE + 4, "UP", false);
    const vex = new Enemy("VEX", 14 * TILE_SIZE + 4, 11 * TILE_SIZE + 4, "LEFT", false);
    loom.wave = "CHASE";

    const target = ai.calculateTarget(loom, nibble, vex, maze)!;

    // Facing UP with 1980 ROM quirk: col 14 - 4 = 10, row 20 - 4 = 16
    expect(target.col).toBe(10);
    expect(target.row).toBe(16);
  });

  it("should emulate authentic 1980 Z80 bug for Drift facing UP (pivot shifted 2 UP + 2 LEFT)", () => {
    const aiNorm = new EnemyAiController(false);
    const aiQuirk = new EnemyAiController(true);

    const nibble = new Nibble(14 * TILE_SIZE + 4, 20 * TILE_SIZE + 4, "UP");
    const vex = new Enemy("VEX", 14 * TILE_SIZE + 4, 24 * TILE_SIZE + 4, "UP", false);
    const drift = new Enemy("DRIFT", 12 * TILE_SIZE + 4, 14 * TILE_SIZE + 4, "UP", false);
    drift.wave = "CHASE";

    // Normalized: Pivot = (14, 18). Target = 2*(14, 18) - (14, 24) = (14, 12)
    const normTarget = aiNorm.calculateTarget(drift, nibble, vex, maze)!;
    expect(normTarget.col).toBe(14);
    expect(normTarget.row).toBe(12);

    // Quirk: Pivot = (12, 18). Target = 2*(12, 18) - (14, 24) = (10, 12)
    const quirkTarget = aiQuirk.calculateTarget(drift, nibble, vex, maze)!;
    expect(quirkTarget.col).toBe(10);
    expect(quirkTarget.row).toBe(12);
  });

  it("should make Mope flee to bottom-left scatter corner when within 8 tiles of Nibble", () => {
    const ai = new EnemyAiController(false);
    const nibble = new Nibble(5 * TILE_SIZE + 4, 26 * TILE_SIZE + 4, "LEFT");
    const mope = new Enemy("MOPE", 7 * TILE_SIZE + 4, 26 * TILE_SIZE + 4, "LEFT", false);
    const vex = new Enemy("VEX", 20 * TILE_SIZE + 4, 5 * TILE_SIZE + 4, "LEFT", false);
    mope.wave = "CHASE";

    // Distance is 2 tiles (< 8 tiles)
    const target = ai.calculateTarget(mope, nibble, vex, maze)!;

    // Should retreat to Mope's scatter target (bottom-left corner)
    expect(target).toEqual(maze.scatterTargets.MOPE);
  });
});

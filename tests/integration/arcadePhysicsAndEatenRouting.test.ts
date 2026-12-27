import { describe, expect, it } from "vite-plus/test";
import { houseOf } from "../../src/game/enemyHouse";
import GameEngine from "../../src/game/GameEngine";
import { TILE_SIZE } from "../../src/game/constants";
import { Enemy } from "../../src/core/Enemy";
import { MovementController } from "../../src/controllers/MovementController";
import { getMazeData } from "../../src/game/mazes";
import { actorsDiagnostics } from "../../src/diagnostics/actorData";

describe("Arcade Faithful Physics, Integer Tile Collision & Eaten Descent", () => {
  it("should trigger collision only when Nibble and Enemy occupy the exact same integer tile", () => {
    const engine = new GameEngine(0);
    engine.initGame(1);
    engine.enterPhase("PLAYING");

    const vex = engine.enemies.VEX;
    vex.location = "ACTIVE";
    vex.wave = "CHASE";

    // Place Nibble at tile (10, 11)
    engine.nibble.x = 10 * TILE_SIZE + TILE_SIZE / 2;
    engine.nibble.y = 11 * TILE_SIZE + TILE_SIZE / 2;

    // Place Vex at adjacent tile (11, 11). One frame moves him at most 2 px, so he stays in col 11.
    vex.x = 11 * TILE_SIZE + 4;
    vex.y = 11 * TILE_SIZE + TILE_SIZE / 2;

    engine.update();

    // Since they occupy different integer tiles (10 vs 11), Nibble must NOT die!
    expect(engine.nibble.isDying).toBe(false);
    expect(engine.playState).toBe("PLAYING");

    // Now place Vex in the exact same integer tile (10, 11)
    vex.x = 10 * TILE_SIZE + 7;
    vex.y = 11 * TILE_SIZE + TILE_SIZE / 2;

    engine.update();

    // Now occupying same integer tile: Nibble dies (the freeze before the animation)
    expect(engine.phase).toBe("DEATH_FREEZE");
    expect(engine.playState).toBe("DYING");
  });

  it("should replicate the authentic arcade pass-through glitch when crossing boundaries on the same frame", () => {
    const engine = new GameEngine(0);
    engine.initGame(1);
    engine.enterPhase("PLAYING");

    const vex = engine.enemies.VEX;
    vex.location = "ACTIVE";
    vex.wave = "CHASE";

    // Nibble at tile 10 moving RIGHT towards tile 11 (at the right edge of tile 10)
    engine.nibble.x = 10 * TILE_SIZE + TILE_SIZE - 1;
    engine.nibble.y = 11 * TILE_SIZE + TILE_SIZE / 2;
    engine.nibble.dir = "RIGHT";
    engine.nibble.nextDir = "RIGHT";

    // Vex at tile 11 moving LEFT towards tile 10 (at the left edge of tile 11)
    vex.x = 11 * TILE_SIZE;
    vex.y = 11 * TILE_SIZE + TILE_SIZE / 2;
    vex.dir = "LEFT";
    vex.nextDir = "LEFT";
    vex.lastOccupiedTile = { col: 11, row: 11 };

    // Before update: tile 10 vs tile 11
    expect(engine.nibble.tileCoord.col).toBe(10);
    expect(vex.tileCoord.col).toBe(11);

    // Update 1 frame: Nibble steps into tile 11, Vex steps into tile 10
    // Because they cross each other across the tile boundary, neither occupies the same integer tile!
    engine.update();

    // Nibble is now in tile 11 (or beyond) and Vex is in tile 10 (or before)
    expect(engine.nibble.isDying).toBe(false);
    expect(engine.playState).toBe("PLAYING");
  });

  it("should freeze Nibble movement for 1 frame when eating a normal dot", () => {
    const engine = new GameEngine(0);
    engine.initGame(1);
    engine.enterPhase("PLAYING");

    // Set dot at (10, 11)
    engine.maze.tiles[11][10] = "DOT";
    engine.nibble.x = 10 * TILE_SIZE + TILE_SIZE / 2;
    engine.nibble.y = 11 * TILE_SIZE + TILE_SIZE / 2;
    engine.nibble.dir = "LEFT";

    // Run collision check by updating
    engine.update();

    // Dot eaten: eatingFreezeFrames set to 1
    expect(engine.nibble.eatingFreezeFrames).toBe(1);

    const prevX = engine.nibble.x;
    // Next update: freeze consumes the frame without advancing Nibble
    engine.update();
    expect(engine.nibble.x).toBe(prevX);
    expect(engine.nibble.eatingFreezeFrames).toBe(0);
  });

  it("should freeze Nibble movement for 3 frames when eating an energizer", () => {
    const engine = new GameEngine(0);
    engine.initGame(1);
    engine.enterPhase("PLAYING");

    // Set energizer at (10, 11)
    engine.maze.tiles[11][10] = "ENERGIZER";
    engine.nibble.x = 10 * TILE_SIZE + TILE_SIZE / 2;
    engine.nibble.y = 11 * TILE_SIZE + TILE_SIZE / 2;
    engine.nibble.dir = "LEFT";

    // Run collision check
    engine.update();

    // Energizer eaten: eatingFreezeFrames set to 3
    expect(engine.nibble.eatingFreezeFrames).toBe(3);

    const prevX = engine.nibble.x;
    // 3 consecutive frames must freeze movement
    engine.update();
    expect(engine.nibble.x).toBe(prevX);
    expect(engine.nibble.eatingFreezeFrames).toBe(2);

    engine.update();
    expect(engine.nibble.x).toBe(prevX);
    expect(engine.nibble.eatingFreezeFrames).toBe(1);

    engine.update();
    expect(engine.nibble.x).toBe(prevX);
    expect(engine.nibble.eatingFreezeFrames).toBe(0);
  });

  it("should guide eaten Vex eyes through the door seam into Loom's slot and revive", () => {
    const movement = new MovementController();

    // Vex reaches doorstep at (13, 14) as EATEN eyes
    const vex = new Enemy(
      "VEX",
      13 * TILE_SIZE + TILE_SIZE / 2,
      14 * TILE_SIZE + TILE_SIZE / 2,
      "RIGHT",
      false
    );
    vex.location = "EYES";

    // Advance descent step by step
    for (let i = 0; i < 150; i++) {
      if (vex.inHouse) break;
      movement.handleEatenDescent(vex, 1, getMazeData());
    }

    expect(vex.inHouse).toBe(true);
    expect(vex.location).toBe("HOUSE"); // revived: waits in the house, back on the global wave
    expect(vex.mode).toBe(vex.wave);
    expect(vex.x).toBe(14 * TILE_SIZE); // Loom's slot, on the 13/14 seam
    expect(vex.y).toBe(17 * TILE_SIZE + TILE_SIZE / 2); // Row 17 centerline
  });

  it("should guide eaten Drift eyes through the door seam and horizontally to Drift's left slot", () => {
    const movement = new MovementController();

    // Drift reaches doorstep at (13, 14) as EATEN eyes
    const drift = new Enemy(
      "DRIFT",
      13 * TILE_SIZE + TILE_SIZE / 2,
      14 * TILE_SIZE + TILE_SIZE / 2,
      "RIGHT",
      false
    );
    drift.location = "EYES";

    for (let i = 0; i < 200; i++) {
      if (drift.inHouse) break;
      movement.handleEatenDescent(drift, 1, getMazeData());
    }

    expect(drift.inHouse).toBe(true);
    expect(drift.location).toBe("HOUSE"); // revived: waits in the house, back on the global wave
    expect(drift.mode).toBe(drift.wave);
    expect(drift.x).toBe(12 * TILE_SIZE); // Drift's seat: the 11/12 seam, where he starts
    expect(drift.y).toBe(17 * TILE_SIZE + TILE_SIZE / 2);
  });

  it("should guide eaten Mope eyes through the door seam and horizontally to Mope's right slot", () => {
    const movement = new MovementController();

    // Mope reaches doorstep at (14, 14) as EATEN eyes
    const mope = new Enemy(
      "MOPE",
      14 * TILE_SIZE + TILE_SIZE / 2,
      14 * TILE_SIZE + TILE_SIZE / 2,
      "LEFT",
      false
    );
    mope.location = "EYES";

    for (let i = 0; i < 200; i++) {
      if (mope.inHouse) break;
      movement.handleEatenDescent(mope, 1, getMazeData());
    }

    expect(mope.inHouse).toBe(true);
    expect(mope.location).toBe("HOUSE"); // revived: waits in the house, back on the global wave
    expect(mope.mode).toBe(mope.wave);
    expect(mope.x).toBe(16 * TILE_SIZE); // Mope's seat: the 15/16 seam, where he starts
    expect(mope.y).toBe(17 * TILE_SIZE + TILE_SIZE / 2);
  });

  it("should define dual-candidate starting coordinates for all actors and bonus fruit in maze data", () => {
    const maze = getMazeData();

    expect(maze.nibbleSpawn.candidates).toEqual([
      { col: 13, row: 26 },
      { col: 14, row: 26 },
    ]);

    expect(maze.enemySpawns.VEX.candidates).toEqual([
      { col: 13, row: 14 },
      { col: 14, row: 14 },
    ]);
    // Vex starts outside: his eyes come home to the seat under the door (Loom's, 13/14 row 17)
    expect(houseOf(maze).seatX.VEX).toBe(14 * TILE_SIZE);
    expect(houseOf(maze).seatRow).toBe(17);

    expect(maze.enemySpawns.LOOM.candidates).toEqual([
      { col: 13, row: 17 },
      { col: 14, row: 17 },
    ]);

    expect(maze.enemySpawns.DRIFT.candidates).toEqual([
      { col: 11, row: 17 },
      { col: 12, row: 17 },
    ]);

    expect(maze.enemySpawns.MOPE.candidates).toEqual([
      { col: 15, row: 17 },
      { col: 16, row: 17 },
    ]);

    expect(maze.fruitSpawn?.candidates).toEqual([
      { col: 13, row: 20 },
      { col: 14, row: 20 },
    ]);
  });

  it("should evaluate updated diagnostic rules and include tile coords and freeze frames in telemetry", () => {
    const engine = new GameEngine(0);
    engine.initGame(1);
    engine.enterPhase("PLAYING");

    const diagData = actorsDiagnostics(engine);
    // Nibble and Vex start on the 13/14 seam (x = 112), which is in col 14
    expect(diagData.nibble.tileCol).toBe(14);
    expect(diagData.nibble.tileRow).toBe(26);
    expect(diagData.nibble.eatingFreezeFrames).toBe(0);
    expect(diagData.vex.tileCol).toBe(14);
    expect(diagData.vex.tileRow).toBe(14);
    expect(diagData.vex.enteringHousePhase).toBe("NONE");

    // All active default rules evaluate cleanly without failures
    for (const rule of engine.diagnosticController.rules) {
      const res = rule.evaluate(engine);
      expect(res.pass).toBe(true);
    }
  });

  it("eaten Drift and Mope target their own slots in the house from the doorstep", () => {
    const engine = new GameEngine(0);
    engine.initGame(1);
    engine.enterPhase("PLAYING");

    // 1. DRIFT eaten eyes at doorstep (col 14, row 14)
    const drift = engine.enemies.DRIFT;
    drift.location = "ACTIVE";
    drift.location = "EYES";
    drift.x = 14 * TILE_SIZE + TILE_SIZE / 2;
    drift.y = 14 * TILE_SIZE + TILE_SIZE / 2;
    drift.enteringHousePhase = "NONE";

    // Target calculation should return Drift's designated slot (11, 17)
    drift.target = engine.enemyAiController.calculateTarget(
      drift,
      engine.nibble,
      engine.enemies.VEX,
      engine.maze
    );
    expect(drift.target).toEqual({ col: 11, row: 17 });

    // 2. MOPE eaten eyes at doorstep (col 13, row 14)
    const mope = engine.enemies.MOPE;
    mope.location = "ACTIVE";
    mope.location = "EYES";
    mope.x = 13 * TILE_SIZE + TILE_SIZE / 2;
    mope.y = 14 * TILE_SIZE + TILE_SIZE / 2;
    mope.enteringHousePhase = "NONE";

    mope.target = engine.enemyAiController.calculateTarget(
      mope,
      engine.nibble,
      engine.enemies.VEX,
      engine.maze
    );
    expect(mope.target).toEqual({ col: 15, row: 17 });

    // 3. Drift executes full descent to his seat on the 11/12 seam
    let finishedDescent = false;
    for (let frame = 0; frame < 200; frame++) {
      finishedDescent = engine.movementController.handleEatenDescent(drift, 2, engine.maze);
      if (finishedDescent) break;
    }
    expect(finishedDescent).toBe(true);
    expect(drift.inHouse).toBe(true);
    expect(drift.x).toBe(12 * TILE_SIZE); // Left seat inside house
  });
});

import { describe, expect, it } from "vite-plus/test";
import GameEngine from "../../src/game/GameEngine";
import { TILE_SIZE } from "../../src/game/constants";

describe("Layer 2 Integration Tests: Frightened Mode Mechanics", () => {
  it("should turn enemies into FRIGHTENED mode with positive duration on Level 1", () => {
    const engine = new GameEngine(10000);
    engine.initGame(1);
    engine.enterPhase("PLAYING");

    // Set Vex and Loom outside pen in CHASE
    engine.enemies.VEX.location = "ACTIVE";
    engine.enemies.VEX.wave = "CHASE";
    engine.enemies.LOOM.location = "ACTIVE";
    engine.enemies.LOOM.wave = "CHASE";

    engine.triggerFrightenedMode();

    expect(engine.frightenedGlobalTimer).toBeGreaterThan(0);
    expect(engine.enemies.VEX.mode).toBe("FRIGHTENED");
    expect(engine.enemies.VEX.wave).toBe("CHASE"); // the mode to return to
    expect(engine.enemies.LOOM.mode).toBe("FRIGHTENED");
  });

  it("should only reverse direction without becoming frightened on Level 17 (0 duration)", () => {
    const engine = new GameEngine(10000);
    engine.initGame(17);
    engine.enterPhase("PLAYING");

    const vex = engine.enemies.VEX;
    vex.location = "ACTIVE";
    vex.wave = "CHASE";
    vex.dir = "LEFT";
    vex.x = 10 * TILE_SIZE + 1; // 1 pixel from boundary of col 9
    vex.y = 11 * TILE_SIZE + TILE_SIZE / 2;
    vex.lastOccupiedTile = { col: 10, row: 11 };

    engine.triggerFrightenedMode();

    // Duration is 0 on the arcade for level 17
    expect(engine.frightenedGlobalTimer).toBe(0);
    // Mode should stay CHASE
    expect(vex.mode).toBe("CHASE");
    // Reversal should be primed
    expect(vex.reversalPrimed).toBe(true);

    // Advance frames so Vex reaches the center of col 9
    for (let f = 0; f < 12; f++) {
      engine.update();
      if (!vex.reversalPrimed) break;
    }
    // Reversal executes at the tile center: Vex now moves RIGHT!
    expect(vex.dir).toBe("RIGHT");
    expect(vex.reversalPrimed).toBe(false);
  });

  it("should cleanly revert enemies to previous wave mode when frightened timer expires", () => {
    const engine = new GameEngine(10000);
    engine.initGame(1);
    engine.enterPhase("PLAYING");
    engine.timerController.waveIndex = 1; // CHASE wave

    engine.enemies.VEX.location = "ACTIVE";
    engine.enemies.VEX.wave = "CHASE";

    engine.triggerFrightenedMode();
    expect(engine.enemies.VEX.mode).toBe("FRIGHTENED");

    // Fast-forward frightened timer to expiry
    engine.frightenedGlobalTimer = 3; // frames
    for (let f = 0; f < 10; f++) {
      engine.update();
    }

    expect(engine.frightenedGlobalTimer).toBe(0);
    expect(engine.enemies.VEX.mode).toBe("CHASE");
  });

  it("should put enemy into EATEN mode (eyes only) when colliding with Nibble during frightened mode", () => {
    const engine = new GameEngine(10000);
    engine.initGame(1);
    engine.enterPhase("PLAYING");

    const vex = engine.enemies.VEX;
    vex.location = "ACTIVE";
    vex.wave = "CHASE";

    engine.triggerFrightenedMode();
    expect(vex.mode).toBe("FRIGHTENED");

    // Position Nibble right on top of Vex
    engine.nibble.x = vex.x;
    engine.nibble.y = vex.y;

    // Run one update frame to trigger checkCollisions()
    engine.update();

    // Vex should transition to EATEN (eyes only)
    expect(vex.mode).toBe("EATEN");
    expect(engine.eatenEnemiesInEnergizer).toBe(1);
    expect(engine.score).toBe(200); // 200 pts for first enemy
    // The action pauses while Vex's score is shown in his place
    expect(engine.phase).toBe("ENEMY_EATEN_PAUSE");
    expect(engine.sequencer.state).toMatchObject({ eatenEnemy: "VEX", eatenPoints: 200 });
  });

  it("should prime reversal upon entering fright mode and reverse when crossing tile boundary", () => {
    const engine = new GameEngine(10000);
    engine.initGame(1);
    engine.enterPhase("PLAYING");

    const vex = engine.enemies.VEX;
    vex.location = "ACTIVE";
    vex.wave = "CHASE";
    // Place Vex in horizontal corridor (row 11), moving RIGHT towards boundary
    vex.x = 10 * TILE_SIZE + 6; // 2 px before the col 11 boundary
    vex.y = 11 * TILE_SIZE + TILE_SIZE / 2;
    vex.dir = "RIGHT";
    vex.nextDir = "RIGHT";
    vex.lastOccupiedTile = { col: 10, row: 11 };

    // Trigger frightened mode: Vex should prime reversal
    engine.triggerFrightenedMode();
    expect(vex.mode).toBe("FRIGHTENED");
    expect(vex.reversalPrimed).toBe(true);
    expect(vex.dir).toBe("RIGHT"); // Still RIGHT until boundary

    // Advance frames until Vex reaches the center of col 11
    // Note: Frightened enemies move at ~50% speed, so 10px takes ~20 frames
    for (let f = 0; f < 30; f++) {
      engine.update();
      if (!vex.reversalPrimed) break;
    }

    // Vex must have reversed to LEFT at tile center and remain moving LEFT!
    expect(vex.dir).toBe("LEFT");
    expect(vex.reversalPrimed).toBe(false);
  });

  it("eaten eyes head for the doorstep at once", () => {
    const engine = new GameEngine(10000);
    engine.initGame(1);
    engine.enterPhase("PLAYING");

    const drift = engine.enemies.DRIFT;
    drift.location = "ACTIVE";
    drift.frightened = true;
    // Place Drift in lower maze (row 29)
    drift.x = 9 * TILE_SIZE + TILE_SIZE / 2;
    drift.y = 29 * TILE_SIZE + TILE_SIZE / 2;

    // Simulate Nibble eating Drift
    engine.nibble.x = drift.x;
    engine.nibble.y = drift.y;
    engine.update();

    expect(drift.mode).toBe("EATEN");
    // Target must immediately be the doorstep (13, 14)
    expect(drift.target).toEqual({ col: 13, row: 14 });
  });

  it("should NOT transition eaten enemies back to frightened when another energizer is eaten", () => {
    const engine = new GameEngine(10000);
    engine.initGame(1);
    engine.enterPhase("PLAYING");

    const drift = engine.enemies.DRIFT;
    drift.location = "ACTIVE";
    drift.location = "EYES";
    drift.x = 10 * TILE_SIZE + TILE_SIZE / 2;
    drift.y = 14 * TILE_SIZE + TILE_SIZE / 2;

    // Trigger another energizer while Drift is eyes returning to house
    engine.triggerFrightenedMode();

    // Drift must remain in EATEN mode, not reverted to FRIGHTENED
    expect(drift.mode).toBe("EATEN");
    expect(drift.reversalPrimed).toBe(false);
  });

  it("should guide eaten eyes down through the doorstep gate into the enemy house to respawn", () => {
    const engine = new GameEngine(10000);
    engine.initGame(1);
    engine.enterPhase("PLAYING");

    const vex = engine.enemies.VEX;
    vex.location = "ACTIVE";
    vex.location = "EYES";
    // Position Vex eyes approaching doorstep from the left in row 14 moving RIGHT
    vex.x = 11 * TILE_SIZE + TILE_SIZE / 2;
    vex.y = 14 * TILE_SIZE + TILE_SIZE / 2;
    vex.dir = "RIGHT";
    vex.nextDir = "RIGHT";
    vex.lastOccupiedTile = { col: 11, row: 14 };

    // Advance frames: eyes should route to doorstep (col 13, row 14), turn DOWN through gate, and enter pen
    for (let f = 0; f < 60; f++) {
      engine.update();
      if (vex.inHouse) break;
    }

    // Vex must have entered the house and been revived on the current wave
    expect(vex.inHouse).toBe(true);
    expect(vex.mode).toBe(vex.wave);
  });
});

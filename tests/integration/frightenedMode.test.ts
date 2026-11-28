import { describe, expect, it } from "vite-plus/test";
import GameEngine from "../../src/game/GameEngine";
import { TILE_SIZE } from "../../src/game/constants";

describe("Layer 2 Integration Tests: Frightened Mode Mechanics", () => {
  it("should turn enemies into FRIGHTENED mode with positive duration on Level 1", () => {
    const engine = new GameEngine(10000);
    engine.initGame(1);
    engine.enterPhase("PLAYING");

    // Set Blinky and Pinky outside pen in CHASE
    engine.enemies.BLINKY.location = "ACTIVE";
    engine.enemies.BLINKY.wave = "CHASE";
    engine.enemies.PINKY.location = "ACTIVE";
    engine.enemies.PINKY.wave = "CHASE";

    engine.triggerFrightenedMode();

    expect(engine.frightenedGlobalTimer).toBeGreaterThan(0);
    expect(engine.enemies.BLINKY.mode).toBe("FRIGHTENED");
    expect(engine.enemies.BLINKY.wave).toBe("CHASE"); // the mode to return to
    expect(engine.enemies.PINKY.mode).toBe("FRIGHTENED");
  });

  it("should only reverse direction without becoming frightened on Level 17 (0 duration)", () => {
    const engine = new GameEngine(10000);
    engine.initGame(17);
    engine.enterPhase("PLAYING");

    const blinky = engine.enemies.BLINKY;
    blinky.location = "ACTIVE";
    blinky.wave = "CHASE";
    blinky.dir = "LEFT";
    blinky.x = 10 * TILE_SIZE + 1; // 1 pixel from boundary of col 9
    blinky.y = 11 * TILE_SIZE + TILE_SIZE / 2;
    blinky.lastOccupiedTile = { col: 10, row: 11 };

    engine.triggerFrightenedMode();

    // Duration is 0 in arcade the player for level 17
    expect(engine.frightenedGlobalTimer).toBe(0);
    // Mode should stay CHASE
    expect(blinky.mode).toBe("CHASE");
    // Reversal should be primed
    expect(blinky.reversalPrimed).toBe(true);

    // Advance frames so Blinky reaches the center of col 9
    for (let f = 0; f < 12; f++) {
      engine.update();
      if (!blinky.reversalPrimed) break;
    }
    // Reversal executes at the tile center: Blinky now moves RIGHT!
    expect(blinky.dir).toBe("RIGHT");
    expect(blinky.reversalPrimed).toBe(false);
  });

  it("should cleanly revert enemies to previous wave mode when frightened timer expires", () => {
    const engine = new GameEngine(10000);
    engine.initGame(1);
    engine.enterPhase("PLAYING");
    engine.timerController.waveIndex = 1; // CHASE wave

    engine.enemies.BLINKY.location = "ACTIVE";
    engine.enemies.BLINKY.wave = "CHASE";

    engine.triggerFrightenedMode();
    expect(engine.enemies.BLINKY.mode).toBe("FRIGHTENED");

    // Fast-forward frightened timer to expiry
    engine.frightenedGlobalTimer = 3; // frames
    for (let f = 0; f < 10; f++) {
      engine.update();
    }

    expect(engine.frightenedGlobalTimer).toBe(0);
    expect(engine.enemies.BLINKY.mode).toBe("CHASE");
  });

  it("should put enemy into EATEN mode (eyes only) when colliding with the player during frightened mode", () => {
    const engine = new GameEngine(10000);
    engine.initGame(1);
    engine.enterPhase("PLAYING");

    const blinky = engine.enemies.BLINKY;
    blinky.location = "ACTIVE";
    blinky.wave = "CHASE";

    engine.triggerFrightenedMode();
    expect(blinky.mode).toBe("FRIGHTENED");

    // Position the player right on top of Blinky
    engine.player.x = blinky.x;
    engine.player.y = blinky.y;

    // Run one update frame to trigger checkCollisions()
    engine.update();

    // Blinky should transition to EATEN (eyes only)
    expect(blinky.mode).toBe("EATEN");
    expect(engine.eatenEnemiesInEnergizer).toBe(1);
    expect(engine.score).toBe(200); // 200 pts for first enemy
    // The action pauses while Blinky's score is shown in his place
    expect(engine.phase).toBe("ENEMY_EATEN_PAUSE");
    expect(engine.sequencer.state).toMatchObject({ eatenEnemy: "BLINKY", eatenPoints: 200 });
  });

  it("should prime reversal upon entering fright mode and reverse when crossing tile boundary", () => {
    const engine = new GameEngine(10000);
    engine.initGame(1);
    engine.enterPhase("PLAYING");

    const blinky = engine.enemies.BLINKY;
    blinky.location = "ACTIVE";
    blinky.wave = "CHASE";
    // Place Blinky in horizontal corridor (row 11), moving RIGHT towards boundary
    blinky.x = 10 * TILE_SIZE + 6; // 2 px before the col 11 boundary
    blinky.y = 11 * TILE_SIZE + TILE_SIZE / 2;
    blinky.dir = "RIGHT";
    blinky.nextDir = "RIGHT";
    blinky.lastOccupiedTile = { col: 10, row: 11 };

    // Trigger frightened mode: Blinky should prime reversal
    engine.triggerFrightenedMode();
    expect(blinky.mode).toBe("FRIGHTENED");
    expect(blinky.reversalPrimed).toBe(true);
    expect(blinky.dir).toBe("RIGHT"); // Still RIGHT until boundary

    // Advance frames until Blinky reaches the center of col 11
    // Note: Frightened enemies move at ~50% speed, so 10px takes ~20 frames
    for (let f = 0; f < 30; f++) {
      engine.update();
      if (!blinky.reversalPrimed) break;
    }

    // Blinky must have reversed to LEFT at tile center and remain moving LEFT!
    expect(blinky.dir).toBe("LEFT");
    expect(blinky.reversalPrimed).toBe(false);
  });

  it("eaten eyes head for the doorstep at once", () => {
    const engine = new GameEngine(10000);
    engine.initGame(1);
    engine.enterPhase("PLAYING");

    const inky = engine.enemies.INKY;
    inky.location = "ACTIVE";
    inky.frightened = true;
    // Place Inky in lower maze (row 29)
    inky.x = 9 * TILE_SIZE + TILE_SIZE / 2;
    inky.y = 29 * TILE_SIZE + TILE_SIZE / 2;

    // Simulate the player eating Inky
    engine.player.x = inky.x;
    engine.player.y = inky.y;
    engine.update();

    expect(inky.mode).toBe("EATEN");
    // Target must immediately be the doorstep (13, 14)
    expect(inky.target).toEqual({ col: 13, row: 14 });
  });

  it("should NOT transition eaten enemies back to frightened when another energizer is eaten", () => {
    const engine = new GameEngine(10000);
    engine.initGame(1);
    engine.enterPhase("PLAYING");

    const inky = engine.enemies.INKY;
    inky.location = "ACTIVE";
    inky.location = "EYES";
    inky.x = 10 * TILE_SIZE + TILE_SIZE / 2;
    inky.y = 14 * TILE_SIZE + TILE_SIZE / 2;

    // Trigger another energizer while Inky is eyes returning to house
    engine.triggerFrightenedMode();

    // Inky must remain in EATEN mode, not reverted to FRIGHTENED
    expect(inky.mode).toBe("EATEN");
    expect(inky.reversalPrimed).toBe(false);
  });

  it("should guide eaten eyes down through the doorstep gate into the enemy house to respawn", () => {
    const engine = new GameEngine(10000);
    engine.initGame(1);
    engine.enterPhase("PLAYING");

    const blinky = engine.enemies.BLINKY;
    blinky.location = "ACTIVE";
    blinky.location = "EYES";
    // Position Blinky eyes approaching doorstep from the left in row 14 moving RIGHT
    blinky.x = 11 * TILE_SIZE + TILE_SIZE / 2;
    blinky.y = 14 * TILE_SIZE + TILE_SIZE / 2;
    blinky.dir = "RIGHT";
    blinky.nextDir = "RIGHT";
    blinky.lastOccupiedTile = { col: 11, row: 14 };

    // Advance frames: eyes should route to doorstep (col 13, row 14), turn DOWN through gate, and enter pen
    for (let f = 0; f < 60; f++) {
      engine.update();
      if (blinky.inHouse) break;
    }

    // Blinky must have entered the house and been revived on the current wave
    expect(blinky.inHouse).toBe(true);
    expect(blinky.mode).toBe(blinky.wave);
  });
});

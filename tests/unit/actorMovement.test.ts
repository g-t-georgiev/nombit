import { describe, expect, it } from "vite-plus/test";
import { Nibble } from "../../src/core/Nibble";
import { Enemy } from "../../src/core/Enemy";
import { EnemyAiController } from "../../src/controllers/EnemyAiController";
import { MovementController } from "../../src/controllers/MovementController";
import { getMazeData } from "../../src/game/mazes";
import { TILE_SIZE } from "../../src/game/constants";

describe("Layer 1 Unit Tests: Tile-Aligned Movement & Asymmetric Reversals", () => {
  const maze = getMazeData();
  const movement = new MovementController();
  const enemyAi = new EnemyAiController(false);

  it("should allow Nibble an immediate 180-degree reversal at any sub-pixel position", () => {
    // Nibble moving RIGHT at arbitrary coordinate (col 10, offset + 3px)
    const nibble = new Nibble(10 * TILE_SIZE + 3, 20 * TILE_SIZE + 4, "RIGHT");

    // The player presses LEFT
    nibble.setRequestedDirection("LEFT");
    nibble.tryTurn(maze);

    // Should immediately face LEFT without waiting for tile center
    expect(nibble.dir).toBe("LEFT");
  });

  it("an enemy obeys a pending reversal when it enters its next tile, not before (Dossier)", () => {
    // Vex positioned 2 pixels before the tile boundary.
    // Speed 80% moves exactly 1 pixel every frame.
    const vex = new Enemy(
      "VEX",
      10 * TILE_SIZE + 6,
      11 * TILE_SIZE + TILE_SIZE / 2,
      "RIGHT",
      false
    );
    vex.lastOccupiedTile = { col: 10, row: 11 };
    const nibble = new Nibble(
      14 * TILE_SIZE + TILE_SIZE / 2,
      20 * TILE_SIZE + TILE_SIZE / 2,
      "LEFT"
    );

    // Wave switch primes reversal
    vex.primeReversal();
    expect(vex.reversalPrimed).toBe(true);
    expect(vex.dir).toBe("RIGHT"); // keeps going until the next tile

    // Step 1: Vex moves 1 pixel -> still within col 10
    movement.updateEnemyMovement(vex, {
      vex: vex,
      nibble,
      lifeFrame: 0,
      speedPct: 80,
      turboMultiplier: 1,
      maze,
      enemyAi,
    });
    expect(vex.x).toBe(10 * TILE_SIZE + 7);
    expect(vex.reversalPrimed).toBe(true);
    expect(vex.dir).toBe("RIGHT");

    // Step 2: Vex crosses the boundary into col 11 and turns around right there
    movement.updateEnemyMovement(vex, {
      vex: vex,
      nibble,
      lifeFrame: 1,
      speedPct: 80,
      turboMultiplier: 1,
      maze,
      enemyAi,
    });
    expect(vex.x).toBe(11 * TILE_SIZE);
    expect(vex.reversalPrimed).toBe(false);
    expect(vex.dir).toBe("LEFT");

    // It heads back through col 10 (re-entering it plans from there, heading left)
    movement.updateEnemyMovement(vex, {
      vex: vex,
      nibble,
      lifeFrame: 2,
      speedPct: 80,
      turboMultiplier: 1,
      maze,
      enemyAi,
    });
    expect(vex.tileCoord.col).toBe(10);
    expect(vex.dir).toBe("LEFT");
    expect(vex.lastDecisionTile).toEqual({ col: 9, row: 11 });
  });

  it("decides on tile entry and turns at the tile center (F14)", () => {
    // Moving right along row 8 toward the intersection at (6, 8), with Nibble straight above it.
    const drift = new Enemy(
      "DRIFT",
      4 * TILE_SIZE + TILE_SIZE / 2,
      8 * TILE_SIZE + TILE_SIZE / 2,
      "RIGHT"
    );
    drift.wave = "CHASE";
    drift.nextDir = "NONE";
    const nibble = new Nibble(6 * TILE_SIZE + 4, 4 * TILE_SIZE + 4, "LEFT");
    const vex = new Enemy("VEX", 1 * TILE_SIZE + 4, 4 * TILE_SIZE + 4, "LEFT");
    const step = (f: number) =>
      movement.updateEnemyMovement(drift, {
        vex: vex,
        nibble,
        lifeFrame: f,
        speedPct: 80,
        turboMultiplier: 1,
        maze,
        enemyAi,
      });

    // From (4, 8) the first plan is for (5, 8): straight on
    step(0);
    expect(drift.nextDir).toBe("RIGHT");

    // Entering (5, 8): the decision for (6, 8) is made now, half a tile before (5, 8)'s center
    let f = 1;
    while (drift.tileCoord.col < 5) step(f++);
    expect(drift.x).toBe(5 * TILE_SIZE);
    expect(drift.plannedDir).toBe("UP");
    expect(drift.lastDecisionTile).toEqual({ col: 6, row: 8 });

    // At (6, 8)'s center it turns up
    while (drift.x < 6 * TILE_SIZE + TILE_SIZE / 2) step(f++);
    expect(drift.dir).toBe("UP");
  });

  it("should evaluate straight corridor lookahead without querying AI target", () => {
    // Vex at col 2, row 11 moving RIGHT towards col 3 (which continues straight to col 4)
    const vex = new Enemy(
      "VEX",
      2 * TILE_SIZE + TILE_SIZE / 2,
      11 * TILE_SIZE + TILE_SIZE / 2,
      "RIGHT",
      false
    );
    const { col: vexCurrCol, row: vexCurrRow } = vex.tileCoord;

    const nibble = new Nibble(
      20 * TILE_SIZE + TILE_SIZE / 2,
      20 * TILE_SIZE + TILE_SIZE / 2,
      "LEFT"
    );

    const planned = enemyAi.planNextTile(vex, nibble, vex, maze, vexCurrCol, vexCurrRow, vex.dir);

    // Straight path continuation sets nextDir without changing target
    expect(planned).toBe("RIGHT");
  });

  it("should detect corner tile lookahead and assign the single valid turn exit without querying target", () => {
    // Vex at col 1, row 5 moving UP towards corner at col 1, row 4 (wall above, only exit is RIGHT)
    const vex = new Enemy(
      "VEX",
      1 * TILE_SIZE + TILE_SIZE / 2,
      5 * TILE_SIZE + TILE_SIZE / 2,
      "UP",
      false
    );
    const { col: vexCurrCol, row: vexCurrRow } = vex.tileCoord;

    const nibble = new Nibble(
      20 * TILE_SIZE + TILE_SIZE / 2,
      20 * TILE_SIZE + TILE_SIZE / 2,
      "LEFT"
    );

    const planned = enemyAi.planNextTile(vex, nibble, vex, maze, vexCurrCol, vexCurrRow, vex.dir);

    // Corner at (1, 4): path above is blocked, only valid exit is RIGHT
    expect(planned).toBe("RIGHT");
  });

  it("should detect intersection tile lookahead and query target in Chase mode", () => {
    // Drift at col 5, row 8 moving RIGHT towards intersection at col 6, row 8
    const drift = new Enemy(
      "DRIFT",
      5 * TILE_SIZE + TILE_SIZE / 2,
      8 * TILE_SIZE + TILE_SIZE / 2,
      "RIGHT",
      false
    );
    const { col: driftCurrCol, row: driftCurrRow } = drift.tileCoord;

    drift.wave = "CHASE";

    const nibble = new Nibble(6 * TILE_SIZE + TILE_SIZE / 2, 4 * TILE_SIZE + TILE_SIZE / 2, "UP");
    const vex = new Enemy(
      "VEX",
      6 * TILE_SIZE + TILE_SIZE / 2,
      14 * TILE_SIZE + TILE_SIZE / 2,
      "UP",
      false
    );

    const planned = enemyAi.planNextTile(
      drift,
      nibble,
      vex,
      maze,
      driftCurrCol,
      driftCurrRow,
      drift.dir
    );

    // Next tile (6, 8) is an authentic intersection: pokes AI and records decision tile
    expect(drift.lastDecisionTile).toEqual({ col: 6, row: 8 });
    expect(["UP", "DOWN", "RIGHT"]).toContain(planned);
  });

  it("an actor's tile is the one its center pixel is in", () => {
    const enemy = new Enemy("LOOM", 10 * TILE_SIZE + 4, 15 * TILE_SIZE + 4, "UP", false);
    expect(enemy.tileCoord).toEqual({ col: 10, row: 15 });
  });
});

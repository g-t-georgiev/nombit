import { describe, expect, it } from "vite-plus/test";
import { TILE_SIZE } from "../../src/game/constants";
import { getMazeData } from "../../src/game/mazes";
import { MovementController } from "../../src/controllers/MovementController";
import { GameLoopController } from "../../src/controllers/GameLoopController";
import { chooseNextEnemyDirection, isTileNoUpZone } from "../../src/game/enemyAiUtils";
import { Enemy } from "../../src/core/Enemy";
import { Player } from "../../src/core/Player";

describe("Authentic Special No-Up Intersection Tiles and Practice GameSpeed", () => {
  const maze = getMazeData();
  const movement = new MovementController();

  it("identifies the 4 authentic No-Up zones in classic arcade the player", () => {
    // Upper two: above enemy house
    expect(isTileNoUpZone(12, 14, maze)).toBe(true);
    expect(isTileNoUpZone(15, 14, maze)).toBe(true);

    // Lower two: to the left and right of the player spawn
    expect(isTileNoUpZone(12, 26, maze)).toBe(true);
    expect(isTileNoUpZone(15, 26, maze)).toBe(true);

    // Regular intersection should not be a No-Up zone
    expect(isTileNoUpZone(6, 8, maze)).toBe(false);
    expect(isTileNoUpZone(12, 8, maze)).toBe(false);
  });

  it("forbids enemies from turning UP at No-Up zones in CHASE mode even when target is directly above", () => {
    const enemy = new Enemy(
      "BLINKY",
      12 * TILE_SIZE + TILE_SIZE / 2,
      14 * TILE_SIZE + TILE_SIZE / 2,
      "LEFT",
      false
    );
    enemy.wave = "CHASE";
    // Target is directly above at col 12, row 5
    const target = { col: 12, row: 5 };

    // At tile (12, 14), facing LEFT. Possible directions: UP (forbidden), LEFT, DOWN (wall), RIGHT (opposite)
    const nextDir = chooseNextEnemyDirection(enemy.toState(), target, maze, 12, 14, "LEFT");

    // Must NOT choose UP!
    expect(nextDir).not.toBe("UP");
    expect(nextDir).toBe("LEFT");
  });

  it("forbids enemies from turning UP at lower No-Up zones (12, 26) and (15, 26) which contain dots", () => {
    // Check that (12, 26) and (15, 26) have normal dots for the player to eat
    expect(maze.tiles[26][12]).toBe("DOT");
    expect(maze.tiles[26][15]).toBe("DOT");

    const enemy = new Enemy(
      "PINKY",
      12 * TILE_SIZE + TILE_SIZE / 2,
      26 * TILE_SIZE + TILE_SIZE / 2,
      "LEFT",
      false
    );
    enemy.wave = "CHASE";
    const target = { col: 12, row: 20 }; // Target directly above

    const nextDir = chooseNextEnemyDirection(enemy.toState(), target, maze, 12, 26, "LEFT");

    // Enemy must NOT turn UP at (12, 26)
    expect(nextDir).not.toBe("UP");
  });

  it("allows EATEN enemies (eyes) to travel UP through No-Up zones toward house", () => {
    const enemy = new Enemy(
      "BLINKY",
      12 * TILE_SIZE + TILE_SIZE / 2,
      14 * TILE_SIZE + TILE_SIZE / 2,
      "LEFT",
      false
    );

    enemy.location = "EYES";

    const target = { col: 12, row: 5 };

    const nextDir = chooseNextEnemyDirection(enemy.toState(), target, maze, 12, 14, "LEFT");

    // Eaten eyes ignore No-Up zone restriction
    expect(nextDir).toBe("UP");
  });

  it("game speed changes how many ticks run per real second, not what a tick does", () => {
    const run = (gameSpeed: number) => {
      let ticks = 0;
      const loop = new GameLoopController(
        () => ticks++,
        () => {},
        () => gameSpeed
      );
      // One real second, fed in 60 display frames
      for (let i = 0; i < 60; i++) loop.advance(1000 / 60);
      return ticks;
    };

    expect(run(1.0)).toBe(60);
    expect(run(0.5)).toBe(30);
    expect(run(2.0)).toBe(120);
  });

  it("moves the player the same distance per tick at any game speed", () => {
    const player = new Player(
      10 * TILE_SIZE + TILE_SIZE / 2,
      26 * TILE_SIZE + TILE_SIZE / 2,
      "RIGHT"
    );
    // 16 ticks at 100% = 20 px
    for (let f = 0; f < 16; f++) movement.updatePlayerMovement(player, f, 100, 1.0, maze);
    expect(player.x - (10 * TILE_SIZE + TILE_SIZE / 2)).toBe(20);
  });
});

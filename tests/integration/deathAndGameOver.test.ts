import { describe, expect, it } from "vite-plus/test";
import GameEngine from "../../src/game/GameEngine";
import { TILE_SIZE } from "../../src/game/constants";

describe("Layer 2 Integration Tests: Death, Game Over & Free Enemy Movement", () => {
  it("should trigger DYING state, advance deathProgress to 1, decrement lives and trigger GAME_OVER when out of lives", () => {
    let gameOverFired = false;
    let finalScoreReported = -1;

    const engine = new GameEngine(10000);
    engine.initGame(1);
    engine.lives = 1; // 1 life left so death causes Game Over
    engine.score = 500;
    engine.enterPhase("PLAYING");

    const collectEvents = () => {
      for (const e of engine.drainEvents()) {
        if (e.type === "GAME_OVER") {
          gameOverFired = true;
          finalScoreReported = e.score;
        }
      }
    };

    const vex = engine.enemies.VEX;
    vex.location = "ACTIVE";
    vex.wave = "CHASE";

    // Collide with Nibble
    engine.nibble.x = vex.x;
    engine.nibble.y = vex.y;

    // Frame 1: Collision initiates death
    engine.update();
    expect(engine.playState).toBe("DYING");
    expect(engine.phase).toBe("DEATH_FREEZE");

    // Freeze, animation, wait: run the whole death sequence
    const dying = () => engine.phase.startsWith("DEATH_");
    for (let f = 0; f < 400 && dying(); f++) {
      engine.update();
      collectEvents();
    }

    expect(engine.lives).toBe(0);
    expect(engine.playState).toBe("GAME_OVER");
    expect(gameOverFired).toBe(true);
    expect(finalScoreReported).toBe(500);
  });

  it("should ensure emerging enemies continue moving along the corridor and do not freeze at tile (13, 14)", () => {
    const engine = new GameEngine(10000);
    engine.initGame(1);
    engine.enterPhase("PLAYING");

    // Loom emerges
    const loom = engine.enemies.LOOM;
    loom.x = 13 * TILE_SIZE + TILE_SIZE / 2;
    loom.y = 14 * TILE_SIZE + TILE_SIZE / 2;
    loom.location = "ACTIVE";
    loom.dir = "LEFT";
    loom.nextDir = "LEFT";

    const initialX = loom.x;

    // Run 30 logic frames
    for (let f = 0; f < 30; f++) {
      engine.update();
    }

    // Loom must have moved LEFT away from (13, 14) and NOT be stuck at initialX!
    expect(loom.x).toBeLessThan(initialX);
    expect(loom.dir).toBeDefined();
  });
});

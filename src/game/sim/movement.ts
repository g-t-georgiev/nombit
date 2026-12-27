import type GameEngine from "../GameEngine";
import type { Enemy } from "../../core/Enemy";
import type { LevelSpeedConfig } from "../../types";
import { getElroyStage } from "../../controllers/EnemyAiController";

/** Turbo (practice) multiplies every step; 1 without it. */
function turboOf(engine: GameEngine): number {
  return engine.rules.turbo ? engine.rules.turboSpeedMultiplier : 1.0;
}

/** One frame of Nibble's movement (plan M1: this lived in GameEngine). */
export function moveNibble(engine: GameEngine, speeds: LevelSpeedConfig): void {
  const nibble = engine.nibble;
  const frightened = engine.frightenedGlobalTimer > 0;
  const pct = nibble.getSpeedPercentage(engine.level, frightened, speeds);
  const { x, y } = nibble;
  engine.movementController.updateNibbleMovement(
    nibble,
    engine.lifeFrame,
    pct,
    turboOf(engine),
    engine.maze
  );
  if (nibble.x !== x || nibble.y !== y) nibble.hasMoved = true;
}

/**
 * One frame of the enemies: releases from the house, Vex's Elroy stage, then every enemy
 * moves (in the house, or targeting and moving outside it).
 */
export function moveEnemies(engine: GameEngine, speeds: LevelSpeedConfig): void {
  engine.houseController.update(engine.enemies, engine.level);
  engine.enemies.VEX.elroyStage = getElroyStage(
    engine.level,
    engine.dotsRemaining,
    engine.houseController.state.elroySuspended
  );

  for (const g of Object.values(engine.enemies)) {
    if (g.inHouse) {
      const pct = g.getSpeedPercentage(engine.maze, speeds);
      engine.movementController.updateHouseEnemy(
        g,
        engine.lifeFrame,
        pct,
        turboOf(engine),
        engine.maze
      );
    } else {
      moveActiveEnemy(engine, g, speeds);
    }
  }
}

/** Targeting and movement for an enemy outside the house (eyes included). */
export function moveActiveEnemy(engine: GameEngine, g: Enemy, speeds: LevelSpeedConfig): void {
  const vex = engine.enemies.VEX;
  g.target = engine.enemyAiController.calculateTarget(g, engine.nibble, vex, engine.maze);
  engine.movementController.updateEnemyMovement(g, {
    vex,
    nibble: engine.nibble,
    lifeFrame: engine.lifeFrame,
    speedPct: g.getSpeedPercentage(engine.maze, speeds),
    turboMultiplier: turboOf(engine),
    maze: engine.maze,
    enemyAi: engine.enemyAiController,
  });
}

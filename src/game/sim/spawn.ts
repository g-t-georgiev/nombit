import type GameEngine from "../GameEngine";
import type { EnemyType } from "../../types";
import { Nibble } from "../../core/Nibble";
import { Enemy } from "../../core/Enemy";
import { getSpeedConfigForLevel } from "../levelTable";
import { seamPx } from "../mazes";

/**
 * New actors on their spawn points for a level start or a new life (plan M1: this lived in
 * GameEngine). A fruit on screen disappears and does not come back (the arcade counts it as used).
 */
export function spawnActors(engine: GameEngine): void {
  if (engine.fruit) {
    engine.fruit.active = false;
    engine.fruit = null;
  }
  const actors = createActors(engine);
  engine.nibble = actors.nibble;
  engine.enemies = actors.enemies;
}

/** New actors on the spawn points of `engine`'s maze and level (it only reads the engine). */
export function createActors(engine: GameEngine): {
  nibble: Nibble;
  enemies: Record<EnemyType, Enemy>;
} {
  const speeds = getSpeedConfigForLevel(engine.level);
  const maze = engine.maze;

  // Every actor starts on the seam between its two spawn tiles (F9)
  const spawnAt = seamPx(maze.nibbleSpawn.candidates);
  const nibble = new Nibble(spawnAt.x, spawnAt.y, maze.nibbleSpawn.dir);
  nibble.speed = speeds.nibbleNormal;
  nibble.invincible = engine.rules.invincible;

  const spawn = (type: EnemyType) => {
    const s = maze.enemySpawns[type];
    const at = seamPx(s.candidates);
    return new Enemy(type, at.x, at.y, s.initialDir, s.inHouse);
  };
  const enemies: Record<EnemyType, Enemy> = {
    VEX: spawn("VEX"),
    LOOM: spawn("LOOM"),
    DRIFT: spawn("DRIFT"),
    MOPE: spawn("MOPE"),
  };

  const wave = engine.timerController.currentWave?.mode ?? "CHASE";
  (Object.keys(enemies) as EnemyType[]).forEach((type) => {
    const g = enemies[type];
    g.wave = wave;
    g.target = maze.scatterTargets[type];
    g.speed = speeds.enemyNormal;
  });
  return { nibble, enemies };
}

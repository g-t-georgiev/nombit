import type GameEngine from "../GameEngine";
import type { EnemyType } from "../../types";
import { TILE_SIZE } from "../constants";
import { dotPointsAt } from "../mazes";
import { getFrightenedDuration } from "../levelTable";
import { checkFruitSpawn } from "./fruit";

/**
 * What the player runs into each play frame (plan M1: this lived in GameEngine): dots and
 * energizers, the enemies (eat or be caught), and the fruit; and the level clear.
 */
export function checkCollisions(engine: GameEngine): void {
  const halfTile = TILE_SIZE / 2;
  const playerCol = Math.floor(engine.player.x / TILE_SIZE);
  const playerRow = Math.floor(engine.player.y / TILE_SIZE);

  // 1. Dots and energizers
  if (
    playerRow >= 0 &&
    playerRow < engine.maze.height &&
    playerCol >= 0 &&
    playerCol < engine.maze.width
  ) {
    const tile = engine.maze.tiles[playerRow][playerCol];

    if (tile === "DOT") {
      engine.maze.tiles[playerRow][playerCol] = "EMPTY";
      engine.addScore(dotPointsAt(engine.maze, tile, playerCol, playerRow));
      engine.dotsRemaining--;
      engine.dotsEatenThisLevel++;
      engine.player.eatingFreezeFrames = 1; // the player stops 1 frame per dot
      engine.houseController.onDotEaten(engine.enemies);
      engine.emit({ type: "DOT_EATEN" });
      checkFruitSpawn(engine);
      checkLevelClear(engine);
    } else if (tile === "ENERGIZER") {
      engine.maze.tiles[playerRow][playerCol] = "EMPTY";
      engine.addScore(dotPointsAt(engine.maze, tile, playerCol, playerRow));
      engine.dotsRemaining--;
      engine.dotsEatenThisLevel++;
      engine.player.eatingFreezeFrames = 3; // and 3 per energizer
      engine.houseController.onDotEaten(engine.enemies);
      engine.eatenEnemiesInEnergizer = 0;
      triggerFrightenedMode(engine);
      checkFruitSpawn(engine);
      checkLevelClear(engine);
      engine.emit({ type: "ENERGIZER_EATEN", level: engine.level });
    }
  }

  // 2. Enemies (same tile). A cleared level ends the frame first. Only one enemy is eaten per
  // frame: the pause starts, and a second enemy on the tile is caught after it.
  const playerTile = engine.player.tileCoord;

  for (const g of Object.values(engine.enemies)) {
    if (engine.sequencer.phase !== "PLAYING") break;
    if (g.location !== "ACTIVE") continue;

    const enemyTile = g.tileCoord;
    if (playerTile.col !== enemyTile.col || playerTile.row !== enemyTile.row) continue;

    if (g.frightened) {
      g.location = "EYES";
      g.frightened = false;
      g.reversalPrimed = false; // being eaten neither reverses nor keeps a latched reversal
      g.lastDecisionTile = undefined; // re-plan towards the house at once
      g.target = engine.enemyAiController.calculateTarget(
        g,
        engine.player,
        engine.enemies.BLINKY,
        engine.maze
      );
      engine.eatenEnemiesInEnergizer++;
      const points = 200 * Math.pow(2, Math.min(3, engine.eatenEnemiesInEnergizer - 1));
      engine.addScore(points);
      // The action stops while the score is shown where the enemy was (F20).
      engine.enterPhase("ENEMY_EATEN_PAUSE");
      engine.sequencer.state.eatenEnemy = g.type;
      engine.sequencer.state.eatenPoints = points;
      engine.emit({ type: "ENEMY_EATEN", enemy: g.type, points });
    } else if (!engine.rules.invincible && !engine.player.invincible) {
      // Everything freezes with the enemies visible, then the death animation starts (F21). A
      // fruit on the board stays, its time running, until the death is over (GameEngine).
      engine.enterPhase("DEATH_FREEZE");
    }
  }

  // 3. The fruit (the player's center on one of its tiles)
  if (engine.fruit && engine.fruit.active) {
    const fruitRow = engine.fruit.row;
    const fruitCol = engine.fruit.col;
    // The fruit stands on the seam of its two tiles (13 and 14 on the arcade)
    const isFruitTile =
      playerTile.row === fruitRow &&
      (playerTile.col === fruitCol || playerTile.col === fruitCol + 1);

    if (isFruitTile) {
      engine.addScore(engine.fruit.points);
      engine.fruit.active = false;
      const x = fruitCol * TILE_SIZE + halfTile;
      const y = fruitRow * TILE_SIZE + halfTile;
      engine.emit({ type: "FRUIT_EATEN", points: engine.fruit.points, x, y });
    }
  }
}

/** An energizer: every enemy latches a reversal and (unless the level has none) turns blue. */
export function triggerFrightenedMode(engine: GameEngine): void {
  const duration = getFrightenedDuration(engine.level);
  engine.timerController.triggerFrightened(duration);

  (Object.keys(engine.enemies) as EnemyType[]).forEach((type) => {
    const g = engine.enemies[type];
    // Eyes on their way home are immune. Every other enemy, inside the house too, latches a
    // reversal and (unless this level has no frightened time) turns blue.
    if (g.isEyes) return;
    g.primeReversal();
    if (duration <= 0) return;
    g.frightened = true;
  });
}

function checkLevelClear(engine: GameEngine): void {
  if (engine.dotsRemaining <= 0) {
    engine.fruit = null;
    engine.enterPhase("LEVEL_CLEAR_FREEZE");
    engine.emit({ type: "LEVEL_CLEARED", level: engine.level });
  }
}

import type { Direction, EnemyState, MazeData, TileCoord } from "../types";
import { houseOf } from "./enemyHouse";
import { PRNG_DIRECTIONS } from "../core/PRNG";
import { TILE_SIZE } from "./constants";
import { tileAt } from "./mazeAnalysis";

export function getOppositeDirection(dir: Direction): Direction {
  switch (dir) {
    case "UP":
      return "DOWN";
    case "DOWN":
      return "UP";
    case "LEFT":
      return "RIGHT";
    case "RIGHT":
      return "LEFT";
    default:
      return "NONE";
  }
}

export function getDirectionVector(dir: Direction): { dx: number; dy: number } {
  switch (dir) {
    case "UP":
      return { dx: 0, dy: -1 };
    case "DOWN":
      return { dx: 0, dy: 1 };
    case "LEFT":
      return { dx: -1, dy: 0 };
    case "RIGHT":
      return { dx: 1, dy: 0 };
    default:
      return { dx: 0, dy: 0 };
  }
}

/**
 * Checks if a tile is walkable for an enemy given its state
 */
export function isTileWalkableForEnemy(
  col: number,
  row: number,
  enemy: EnemyState,
  maze: MazeData
): boolean {
  const tile = tileAt(maze, col, row);

  if (tile === "WALL") return false;

  // Gate check: only passable when in house or entering house as eaten eyes
  if (tile === "GATE") {
    return enemy.inHouse || enemy.mode === "EATEN";
  }

  // Enemy house interior
  if (tile === "ENEMY_HOUSE") {
    return enemy.inHouse || enemy.mode === "EATEN";
  }

  return true;
}

/**
 * Checks if a tile is one of the special arcade No-Up zones where enemies are forbidden from turning UP.
 * Reconciles both tile map metadata and layered specialNoUpTiles coordinates.
 */
export function isTileNoUpZone(col: number, row: number, maze?: MazeData): boolean {
  if (!maze) return false;
  if (row >= 0 && row < maze.height && col >= 0 && col < maze.width) {
    if (maze.tiles[row][col] === "NO_UP_ZONE") return true;
  }
  if (maze.specialNoUpTiles) {
    return maze.specialNoUpTiles.some((t) => t.col === col && t.row === row);
  }
  return false;
}

/**
 * Arcade enemy decision logic at intersections:
 * Chooses next direction with smallest Euclidean distance to target.
 * Priority order on tie: UP > LEFT > DOWN > RIGHT
 */
export function chooseNextEnemyDirection(
  enemy: EnemyState,
  target: TileCoord,
  maze: MazeData,
  fromCol?: number,
  fromRow?: number,
  currentDir?: Direction
): Direction {
  const evalCol = fromCol !== undefined ? fromCol : Math.floor(enemy.x / TILE_SIZE);
  const evalRow = fromRow !== undefined ? fromRow : Math.floor(enemy.y / TILE_SIZE);
  const evalDir = currentDir !== undefined ? currentDir : enemy.dir;

  // Directions evaluated in strict arcade tie-breaker order: UP, LEFT, DOWN, RIGHT
  const directions: Direction[] = ["UP", "LEFT", "DOWN", "RIGHT"];
  const opposite = getOppositeDirection(evalDir);

  // 1. Gather all walkable candidate directions (excluding 180° opposite unless dead-end)
  const candidates: Direction[] = [];
  for (const dir of directions) {
    if (dir === opposite && evalDir !== "NONE") continue;
    if (dir === "UP" && isTileNoUpZone(evalCol, evalRow, maze) && enemy.mode !== "EATEN") continue;
    const { dx, dy } = getDirectionVector(dir);
    if (isTileWalkableForEnemy(evalCol + dx, evalRow + dy, enemy, maze)) {
      candidates.push(dir);
    }
  }

  // If no forward or turn direction was walkable (e.g. dead end), allow reverse
  if (candidates.length === 0) {
    const oppV = getDirectionVector(opposite);
    if (isTileWalkableForEnemy(evalCol + oppV.dx, evalRow + oppV.dy, enemy, maze)) {
      return opposite;
    }
    for (const dir of directions) {
      const v = getDirectionVector(dir);
      if (isTileWalkableForEnemy(evalCol + v.dx, evalRow + v.dy, enemy, maze)) {
        return dir;
      }
    }
    return evalDir;
  }

  // If exactly 1 valid exit: forced corner turn or corridor continuation
  if (candidates.length === 1) {
    return candidates[0];
  }

  // Frightened decisions use the sim PRNG in EnemyAiController.evaluateTileEntryLookahead. This
  // helper must stay deterministic (it also drives path previews), so a frightened enemy here
  // takes the first valid candidate.
  if (enemy.mode === "FRIGHTENED") {
    return candidates[0];
  }

  // Standard target-distance decision among candidates (tie-breaker order: UP > LEFT > DOWN > RIGHT)
  let targetToUse = target;
  // Eaten eyes on the doorstep: down through the door (on the arcade, from (13, 14) to (13, 17))
  if (enemy.mode === "EATEN") {
    const { doorstep, seatRow } = houseOf(maze);
    if (
      evalRow === doorstep[0].row &&
      (evalCol === doorstep[0].col || evalCol === doorstep[1].col)
    ) {
      targetToUse = { col: doorstep[0].col, row: seatRow };
    }
  }

  let bestDir: Direction = candidates[0];
  let bestDistSq = Infinity;
  for (const dir of candidates) {
    const { dx, dy } = getDirectionVector(dir);
    const nextCol = evalCol + dx;
    const nextRow = evalRow + dy;
    const distSq = (nextCol - targetToUse.col) ** 2 + (nextRow - targetToUse.row) ** 2;
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      bestDir = dir;
    }
  }

  return bestDir;
}

/**
 * A frightened enemy's choice at the tile it is about to enter (Dossier "Frightening Behavior",
 * RGME). Start from the PRNG's direction code (0 = right, 1 = down, 2 = left, 3 = up) and, if that
 * way is blocked or would reverse, try the next direction clockwise. No-up zones do not apply.
 *
 * @param code Direction code from PRNG.next().
 * @param dir The enemy's current direction (its reverse is never chosen).
 * @param isOpen Whether the enemy can move from the upcoming tile in a direction.
 * @returns The chosen direction, or `dir` if nothing is open.
 */
export function pickFrightenedDirection(
  code: number,
  dir: Direction,
  isOpen: (candidate: Direction) => boolean
): Direction {
  const reverse = getOppositeDirection(dir);
  for (let i = 0; i < 4; i++) {
    // PRNG_DIRECTIONS is in clockwise order: right, down, left, up
    const candidate = PRNG_DIRECTIONS[(code + i) % 4];
    if (candidate !== reverse && isOpen(candidate)) return candidate;
  }
  return dir;
}

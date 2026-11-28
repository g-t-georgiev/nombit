import type { Enemy } from "../core/Enemy";
import type { Player } from "../core/Player";
import type { EnemyAiController } from "./EnemyAiController";
import type { Direction, MazeData } from "../types";
import { TILE_SIZE } from "../game/constants";

/** The house door: the seam between columns 13 and 14. */
const HOUSE_DOOR_X = 14 * TILE_SIZE;
/** Centerline of the house interior (row 17). */
export const HOUSE_CENTER_Y = 17 * TILE_SIZE + TILE_SIZE / 2;
/** Centerline of the row just outside the door (row 14), where enemies appear when leaving. */
export const HOUSE_EXIT_Y = 14 * TILE_SIZE + TILE_SIZE / 2;
/**
 * How far waiting enemies bob above and below the house centerline: 8 px from top to bottom, as on
 * footage of the original.
 */
const HOUSE_BOB = TILE_SIZE / 2;
import {
  chooseNextEnemyDirection,
  getDirectionVector,
  getOppositeDirection,
  isTileWalkableForEnemy,
} from "../game/enemyAiUtils";
import { getPixelStepsThisFrame } from "../game/speedMasks";
import { houseSlotX } from "../game/mazes";

/** Everything an enemy's move needs besides the enemy itself. */
interface EnemyMoveContext {
  /** Blinky (Inky's targeting uses his position). */
  blinky: Enemy;
  player: Player;
  /** Indexes the 16-frame speed masks. */
  lifeFrame: number;
  speedPct: number;
  turboMultiplier: number;
  maze: MazeData;
  enemyAi: EnemyAiController;
}

/**
 * Controller executing authentic discrete movement physics:
 * - 16-frame cyclical bitmask step evaluation
 * - the player cornering tolerance & subpixel axis alignment
 * - Enemy movement: look-ahead decisions and pending reversals on tile entry, turns at tile centers
 */
export class MovementController {
  /** Times an enemy's planned turn pointed into a wall and the safety net picked another way. */
  public fallbackTurns: number = 0;

  /**
   * Updates the player's physical movement for the current frame.
   */
  public updatePlayerMovement(
    player: Player,
    lifeFrame: number,
    speedPct: number,
    turboMultiplier: number,
    maze: MazeData
  ): void {
    if (player.isDying) return;

    if (player.eatingFreezeFrames && player.eatingFreezeFrames > 0) {
      player.eatingFreezeFrames--;
      return;
    }

    const steps = getPixelStepsThisFrame(lifeFrame, speedPct, turboMultiplier);
    player.speed = steps;

    if (steps <= 0) return;

    // One pixel at a time: a buffered turn is checked before every pixel, so the earliest
    // pre-turn pixel is never skipped on a 2-pixel frame.
    for (let step = 0; step < steps; step++) {
      player.tryTurn(maze);
      if (!player.stepOnePixel(maze)) break;
    }
  }

  /** Moves an enemy outside the house for one frame. */
  public updateEnemyMovement(enemy: Enemy, ctx: EnemyMoveContext): void {
    const { blinky, player, lifeFrame, speedPct, turboMultiplier, maze, enemyAi } = ctx;
    if (enemy.inHouse || enemy.dir === "NONE") return;

    // Eaten house descent logic
    const isDescendingHouse = enemy.enteringHousePhase && enemy.enteringHousePhase !== "NONE";
    const atDoorstep =
      enemy.mode === "EATEN" &&
      enemy.tileCoord.row === 14 &&
      (enemy.tileCoord.col === 13 || enemy.tileCoord.col === 14);

    if (isDescendingHouse || atDoorstep) {
      if (!enemy.enteringHousePhase || enemy.enteringHousePhase === "NONE") {
        enemy.enteringHousePhase = "APPROACH_SEAM";
      }

      const steps = getPixelStepsThisFrame(lifeFrame, speedPct, turboMultiplier);
      enemy.speed = steps;

      if (steps > 0) {
        this.handleEatenDescent(enemy, steps);
      }
      return;
    }

    const steps = getPixelStepsThisFrame(lifeFrame, speedPct, turboMultiplier);
    enemy.speed = steps;
    if (steps <= 0) return;

    const plan = (col: number, row: number, heading: Direction) =>
      enemyAi.planNextTile(enemy, player, blinky, maze, col, row, heading);

    // Just spawned, placed, or out of the house: we are past this tile's center, so plan the turn
    // for the next tile from here.
    if (enemy.nextDir === "NONE") {
      const { col, row } = enemy.tileCoord;
      enemy.nextDir = plan(col, row, enemy.dir);
      enemy.plannedDir = "NONE";
      enemy.lastOccupiedTile = { col, row };
    }

    for (let step = 0; step < steps; step++) {
      const { dx, dy } = getDirectionVector(enemy.dir);
      enemy.x += dx;
      enemy.y += dy;
      enemy.handleTunnelWrap(maze);

      const tile = enemy.tileCoord;
      const last = enemy.lastOccupiedTile;

      if (!last || last.col !== tile.col || last.row !== tile.row) {
        // Entered a new tile (Dossier: reversals and look-ahead both happen here)
        enemy.lastOccupiedTile = { col: tile.col, row: tile.row };

        if (enemy.reversalPrimed) {
          // Turn around now, and decide the turn for the tile it is heading back into (this is
          // its look-ahead for this tile entry). It never reaches this tile's center.
          enemy.reversalPrimed = false;
          enemy.dir = getOppositeDirection(enemy.dir);
          enemy.nextDir = plan(tile.col, tile.row, enemy.dir);
          enemy.plannedDir = "NONE";
          continue;
        }

        // Decide the turn for the tile after this one, leaving this tile by its planned exit.
        enemy.plannedDir = plan(tile.col, tile.row, enemy.nextDir);
        continue;
      }

      // Reached this tile's center: take the turn decided earlier.
      const centerX = tile.col * TILE_SIZE + TILE_SIZE / 2;
      const centerY = tile.row * TILE_SIZE + TILE_SIZE / 2;
      if (enemy.x !== centerX || enemy.y !== centerY) continue;

      enemy.dir = enemy.nextDir;
      enemy.nextDir =
        enemy.plannedDir !== "NONE" ? enemy.plannedDir : plan(tile.col, tile.row, enemy.dir);
      enemy.plannedDir = "NONE";

      // Safety net: never walk into a wall. Should never trigger; counted so tests can tell.
      const ahead = getDirectionVector(enemy.dir);
      if (
        !isTileWalkableForEnemy(tile.col + ahead.dx, tile.row + ahead.dy, enemy.toState(), maze)
      ) {
        this.fallbackTurns++;
        enemy.dir = chooseNextEnemyDirection(
          enemy.toState(),
          enemy.target ?? { col: tile.col, row: tile.row },
          maze,
          tile.col,
          tile.row,
          enemy.dir
        );
        enemy.nextDir = plan(tile.col, tile.row, enemy.dir);
      }
    }
  }

  /**
   * Moves an enemy that is inside the house: bobbing up and down while waiting (HOUSE), or
   * heading out once released (LEAVING): to the center row, across to the door, then up.
   * Outside, it always starts moving left. A reversal latched while it was inside (a mode change)
   * stays pending, so it reverses at its next tile and heads right (Birch; Dossier "Home Sweet Home").
   */
  public updateHouseEnemy(
    enemy: Enemy,
    lifeFrame: number,
    speedPct: number,
    turboMultiplier: number
  ): void {
    const steps = getPixelStepsThisFrame(lifeFrame, speedPct, turboMultiplier);
    enemy.speed = steps;

    for (let step = 0; step < steps && enemy.inHouse; step++) {
      if (enemy.location === "HOUSE") {
        if (enemy.dir !== "UP" && enemy.dir !== "DOWN") enemy.dir = "UP";
        if (enemy.y <= HOUSE_CENTER_Y - HOUSE_BOB) enemy.dir = "DOWN";
        else if (enemy.y >= HOUSE_CENTER_Y + HOUSE_BOB) enemy.dir = "UP";
        enemy.y += enemy.dir === "UP" ? -1 : 1;
        continue;
      }

      // LEAVING
      if (enemy.y !== HOUSE_CENTER_Y && enemy.x !== HOUSE_DOOR_X) {
        enemy.dir = enemy.y < HOUSE_CENTER_Y ? "DOWN" : "UP";
        enemy.y += Math.sign(HOUSE_CENTER_Y - enemy.y);
      } else if (enemy.x !== HOUSE_DOOR_X) {
        enemy.dir = enemy.x < HOUSE_DOOR_X ? "RIGHT" : "LEFT";
        enemy.x += Math.sign(HOUSE_DOOR_X - enemy.x);
      } else {
        enemy.dir = "UP";
        enemy.y--;
        if (enemy.y <= HOUSE_EXIT_Y) this.exitHouse(enemy);
      }
    }
    if (enemy.inHouse) enemy.nextDir = enemy.dir;
  }

  private exitHouse(enemy: Enemy): void {
    enemy.y = HOUSE_EXIT_Y;
    enemy.location = "ACTIVE";
    // Always leave to the left. Any latched reversal is kept and obeyed at the next tile.
    enemy.dir = "LEFT";
    enemy.nextDir = "NONE"; // plan from the first tile outside (see updateEnemyMovement)
    enemy.plannedDir = "NONE";
    enemy.lastDecisionTile = undefined;
    enemy.lastOccupiedTile = enemy.tileCoord;
  }

  /**
   * Dedicated arcade routing for disembodied enemy eyes descending into the enemy house:
   * 1. APPROACH_SEAM: Aligns on doorstep row 14 and glides horizontally to the seam between cols 13 and 14.
   * 2. DESCENDING_DOOR: Descents vertically DOWN through the door tiles (GATE row 15) down to row 17.
   * 3. MOVING_TO_SLOT: Navigates horizontally to the enemy's seat inside the house, the same seam
   *    point it starts on (Blinky takes Pinky's on the 13/14 seam; Inky 11/12; Clyde 15/16).
   */
  public handleEatenDescent(enemy: Enemy, steps: number): boolean {
    const seamX = 14 * TILE_SIZE; // Seam between columns 13 and 14
    const doorstepY = 14 * TILE_SIZE + TILE_SIZE / 2; // Centerline of doorstep row 14
    const houseLevelY = 17 * TILE_SIZE + TILE_SIZE / 2; // Centerline of house row 17

    // The enemy's seat in the house: the same seam point it starts on (Blinky takes Pinky's)
    const slotX = houseSlotX(enemy.type);

    for (let step = 0; step < steps; step++) {
      if (!enemy.enteringHousePhase || enemy.enteringHousePhase === "NONE") {
        enemy.enteringHousePhase = "APPROACH_SEAM";
      }

      if (enemy.enteringHousePhase === "APPROACH_SEAM") {
        enemy.location = "ENTERING";
        // Align Y with doorstep corridor axis
        if (enemy.y < doorstepY) enemy.y += 1;
        else if (enemy.y > doorstepY) enemy.y -= 1;

        // Move horizontally toward door seam
        if (enemy.x < seamX) {
          enemy.x += 1;
          enemy.dir = "RIGHT";
          enemy.nextDir = "RIGHT";
        } else if (enemy.x > seamX) {
          enemy.x -= 1;
          enemy.dir = "LEFT";
          enemy.nextDir = "LEFT";
        }

        if (enemy.x === seamX && enemy.y === doorstepY) {
          enemy.enteringHousePhase = "DESCENDING_DOOR";
          enemy.dir = "DOWN";
          enemy.nextDir = "DOWN";
        }
      } else if (enemy.enteringHousePhase === "DESCENDING_DOOR") {
        enemy.x = seamX;
        enemy.y += 1;
        enemy.dir = "DOWN";
        enemy.nextDir = "DOWN";

        if (enemy.y >= houseLevelY) {
          enemy.y = houseLevelY;
          if (slotX === seamX) {
            this.reviveEnemyInHouse(enemy);
            return true;
          } else {
            enemy.enteringHousePhase = "MOVING_TO_SLOT";
            enemy.dir = slotX < enemy.x ? "LEFT" : "RIGHT";
            enemy.nextDir = enemy.dir;
          }
        }
      } else if (enemy.enteringHousePhase === "MOVING_TO_SLOT") {
        enemy.y = houseLevelY;
        if (enemy.x < slotX) {
          enemy.x += 1;
          enemy.dir = "RIGHT";
          enemy.nextDir = "RIGHT";
        } else if (enemy.x > slotX) {
          enemy.x -= 1;
          enemy.dir = "LEFT";
          enemy.nextDir = "LEFT";
        }

        if (enemy.x === slotX) {
          this.reviveEnemyInHouse(enemy);
          return true;
        }
      }
    }
    return enemy.inHouse;
  }

  private reviveEnemyInHouse(enemy: Enemy): void {
    enemy.location = "HOUSE";
    enemy.frightened = false;
    enemy.enteringHousePhase = "NONE";
    enemy.dir = "UP";
    enemy.nextDir = "UP";
    enemy.reversalPrimed = false;
    enemy.lastOccupiedTile = { col: Math.floor(enemy.x / TILE_SIZE), row: 17 };
  }
}

import type { Enemy } from "../core/Enemy";
import type { Player } from "../core/Player";
import type { Direction, ElroyStage, MazeData, TileCoord } from "../types";
import { getElroyDotThresholds } from "../game/levelTable";
import { TILE_SIZE } from "../game/constants";
import { houseOf } from "../game/enemyHouse";
import {
  chooseNextEnemyDirection,
  getDirectionVector,
  isTileWalkableForEnemy,
  pickFrightenedDirection,
} from "../game/enemyAiUtils";
import { PRNG } from "../core/PRNG";

/**
 * Controller encapsulating all Enemy AI personality routines, Cruise Elroy states,
 * house emergence, and 1-tile advance intersection lookahead.
 */
export class EnemyAiController {
  /**
   * The rules this AI follows. In the engine it is the engine's own settings object, so the
   * Arcade/Modern preset reaches the AI with no copy to keep in sync (plan O1). Tests may pass a
   * plain flag.
   */
  private readonly rules: { readonly emulateRomQuirks: boolean };
  /** The sim's PRNG, shared with (and reset by) the engine. Advanced only by frightened decisions. */
  public prng: PRNG;

  constructor(
    rules: { readonly emulateRomQuirks: boolean } | boolean = true,
    prng: PRNG = new PRNG()
  ) {
    this.rules = typeof rules === "boolean" ? { emulateRomQuirks: rules } : rules;
    this.prng = prng;
  }

  /** The arcade's targeting overflow when the player faces up (F15): on in the Arcade rules. */
  public get emulateRomQuirks(): boolean {
    return this.rules.emulateRomQuirks;
  }

  /**
   * Calculates the authentic target tile for an enemy, with optional 1980 ROM quirk emulation.
   */
  public calculateTarget(
    enemy: Enemy,
    player: Player,
    blinky: Enemy,
    maze: MazeData
  ): TileCoord | null {
    const playerCol = Math.floor(player.x / TILE_SIZE);
    const playerRow = Math.floor(player.y / TILE_SIZE);
    const enemyCol = Math.floor(enemy.x / TILE_SIZE);
    const enemyRow = Math.floor(enemy.y / TILE_SIZE);

    // 1. EATEN: to the house's doorstep (13, 14 on the arcade), then inside to its seat
    if (enemy.mode === "EATEN") {
      const house = houseOf(maze);
      const [left, right] = house.doorstep;
      if (
        (enemyCol === left.col || enemyCol === right.col) &&
        enemyRow >= left.row &&
        enemyRow <= house.seatRow
      ) {
        return { col: Math.floor(house.seatX[enemy.type] / TILE_SIZE) - 1, row: house.seatRow };
      }
      return { col: left.col, row: left.row };
    }

    // 2. SCATTER Mode: Home corner (unless Blinky is in Cruise Elroy)
    if (enemy.mode === "SCATTER") {
      // Cruise Elroy Blinky keeps targeting the player during scatter (he still reverses)
      if (enemy.elroyStage === 0) return maze.scatterTargets[enemy.type];
    }

    // 3. FRIGHTENED: no target at all. Turns come from the PRNG (see planNextTile).
    if (enemy.mode === "FRIGHTENED") return null;

    // 4. CHASE Mode: Individual Enemy Personalities
    switch (enemy.type) {
      case "BLINKY": {
        // Shadow: Direct pursuer. Targets the player's exact tile
        return { col: playerCol, row: playerRow };
      }

      case "PINKY": {
        // Speedy: Ambush pursuer. Targets 4 tiles ahead of the player.
        let targetCol = playerCol;
        let targetRow = playerRow;
        switch (player.dir) {
          case "UP":
            targetRow -= 4;
            // 1980 Z80 register overflow bug: facing UP also shifted 4 tiles LEFT
            if (this.emulateRomQuirks) {
              targetCol -= 4;
            }
            break;
          case "DOWN":
            targetRow += 4;
            break;
          case "LEFT":
            targetCol -= 4;
            break;
          case "RIGHT":
            targetCol += 4;
            break;
        }
        return { col: targetCol, row: targetRow };
      }

      case "INKY": {
        // Bashful: the vector from Blinky to a pivot 2 tiles ahead of the player, doubled
        const { col: pivotCol, row: pivotRow } = inkyPivot(player, this.emulateRomQuirks);

        const blinkyCol = Math.floor(blinky.x / TILE_SIZE);
        const blinkyRow = Math.floor(blinky.y / TILE_SIZE);

        // Vector doubling: Target = Pivot + (Pivot - Blinky) = 2 * Pivot - Blinky
        const targetCol = pivotCol + (pivotCol - blinkyCol);
        const targetRow = pivotRow + (pivotRow - blinkyRow);
        return { col: targetCol, row: targetRow };
      }

      case "CLYDE": {
        // Pokey: chases from 8 tiles or more, heads for his corner when closer
        return clydeFlees(enemy, player)
          ? maze.scatterTargets.CLYDE
          : { col: playerCol, row: playerRow };
      }
    }
  }

  /**
   * Looks one tile ahead (Dossier "Looking Ahead"; RGME: on every tile entry). The enemy is in
   * tile (col, row) and will leave it heading `heading`; this decides which way it will turn when
   * it reaches the center of the next tile along that heading.
   *
   * It runs for corridors and corners too, as the arcade does, so the frightened PRNG advances
   * exactly once per tile. The target is refreshed here (null while frightened).
   */
  public planNextTile(
    enemy: Enemy,
    player: Player,
    blinky: Enemy,
    maze: MazeData,
    col: number,
    row: number,
    heading: Direction
  ): Direction {
    const { dx, dy } = getDirectionVector(heading);
    const nextCol = col + dx;
    const nextRow = row + dy;
    enemy.lastDecisionTile = { col: nextCol, row: nextRow };

    enemy.target = this.calculateTarget(enemy, player, blinky, maze);

    // Frightened: a PRNG direction with a clockwise fallback. No-up zones are ignored.
    if (enemy.target === null) {
      const state = enemy.toState();
      return pickFrightenedDirection(this.prng.next(), heading, (candidate) => {
        const v = getDirectionVector(candidate);
        return isTileWalkableForEnemy(nextCol + v.dx, nextRow + v.dy, state, maze);
      });
    }

    return chooseNextEnemyDirection(enemy.toState(), enemy.target, maze, nextCol, nextRow, heading);
  }
}

/**
 * Blinky's Cruise Elroy stage. After a life is lost, Elroy is suspended (stage 0) until Clyde
 * starts leaving the house (Dossier, Blinky).
 */
export function getElroyStage(
  level: number,
  dotsRemaining: number,
  suspended: boolean
): ElroyStage {
  if (suspended) return 0;
  const { elroy1, elroy2 } = getElroyDotThresholds(level);
  if (dotsRemaining <= elroy2) return 2;
  if (dotsRemaining <= elroy1) return 1;
  return 0;
}

/**
 * Inky's pivot: 2 tiles ahead of the player (with the arcade overflow, facing up is also 2 left).
 * His target is this pivot's vector from Blinky, doubled. Also drawn by the Learn overlay.
 */
export function inkyPivot(player: Player, overflow: boolean): TileCoord {
  let col = Math.floor(player.x / TILE_SIZE);
  let row = Math.floor(player.y / TILE_SIZE);
  switch (player.dir) {
    case "UP":
      row -= 2;
      if (overflow) col -= 2; // 1980 Z80 overflow: facing up also shifts left
      break;
    case "DOWN":
      row += 2;
      break;
    case "LEFT":
      col -= 2;
      break;
    case "RIGHT":
      col += 2;
      break;
  }
  return { col, row };
}

/** Clyde is closer than 8 tiles to the player, so he heads for his corner instead of chasing. */
export function clydeFlees(clyde: Enemy, player: Player): boolean {
  const dc = Math.floor(player.x / TILE_SIZE) - Math.floor(clyde.x / TILE_SIZE);
  const dr = Math.floor(player.y / TILE_SIZE) - Math.floor(clyde.y / TILE_SIZE);
  return dc * dc + dr * dr < 64;
}

import type { GameSettings, EnemyType } from "../types";
import type GameEngine from "./GameEngine";
import { colorOf } from "../assets/colors";
import { FRIGHTENED_FLASH_TOGGLE_FRAMES } from "./constants";
import { getFrightenedFlashCount } from "./levelTable";

/**
 * Accessibility (Phase 5): a colorblind-safe palette and reduced flashing. Purely visual: the
 * sim and its state are untouched, so replays and hashes don't depend on these options.
 */

/**
 * Enemy colors from the Okabe-Ito palette, chosen to stay apart under the common color vision
 * deficiencies (red-orange-pink are the arcade colors most often confused).
 */
const SAFE_ENEMY_COLORS: Record<EnemyType, string> = {
  VEX: "#D55E00", // vermilion
  LOOM: "#CC79A7", // reddish purple
  DRIFT: "#56B4E9", // sky blue
  MOPE: "#F0E442", // yellow
};

export function enemyBodyColor(type: EnemyType, settings: GameSettings): string {
  return settings.colorblindPalette ? SAFE_ENEMY_COLORS[type] : colorOf(type);
}

/** Frightened is in its last stretch (the arcade flashes the enemies then). */
export function frightenedEnding(engine: GameEngine): boolean {
  const left = engine.frightenedGlobalTimer;
  const flashes = getFrightenedFlashCount(engine.level);
  return left > 0 && flashes > 0 && left <= flashes * 2 * FRIGHTENED_FLASH_TOGGLE_FRAMES;
}

/**
 * How much of the walls' flash shows over them, 0 to 1: on and off when a level is cleared, or
 * steadily about half of it with reduced flashing.
 */
export function mazeFlash(engine: GameEngine): number {
  if (engine.phase !== "MAZE_FLASH") return 0;
  if (engine.settings.reducedFlash) return 0.6;
  return engine.isMazeFlashWhite ? 1 : 0;
}

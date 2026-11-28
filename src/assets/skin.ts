import type { Direction, EnemyType } from "../types";
import type { FruitName } from "../game/constants";
import { SkinRegistry } from "./SkinRegistry";

/**
 * The game's one skin registry: every actor on the canvas is drawn from it, by clip name. The
 * default skin (render/defaultSkin.ts) is baked into it when the page starts; the Studio, or
 * `window.gameAssets` in dev builds, can replace any clip while the game runs.
 */
export const skin = new SkinRegistry();

const DIRS = ["left", "right", "up", "down"] as const;
const dirName = (dir: Direction): (typeof DIRS)[number] =>
  dir === "RIGHT" ? "right" : dir === "UP" ? "up" : dir === "DOWN" ? "down" : "left";

/** The clip names the game draws, and what picks their frame. */
export const CLIP = {
  /** Frame N = mouth frame N: 0 closed, 1 half open, 2 wide open (it follows distance moved). */
  playerMove: (dir: Direction) => `player.move.${dirName(dir)}`,
  /** Played over the death sequence (by its progress, 0 to 1), "once". */
  playerDeath: "player.death",
  /** The first intermission's giant; drawn as `player.move` scaled up when a skin lacks it. */
  playerGiant: (dir: Direction) => `player.giant.move.${dirName(dir)}`,
  /** The skirt's cycle, by time (game frames). Variant "colorblind" for the safe palette. */
  enemyMove: (type: EnemyType, dir: Direction) => `enemy.${type}.move.${dirName(dir)}`,
  /** Blue, by time. Variant "colorblind". */
  enemyFrightened: "enemy.frightened",
  /** The white half of the end-of-fright warning, by time. Variant "colorblind". */
  enemyFrightenedFlash: "enemy.frightened.flash",
  /** The last stretch of fright with reduced flashing (no strobing), by time. Variant "colorblind". */
  enemyFrightenedEnding: "enemy.frightened.ending",
  /** An eaten enemy's eyes going home. */
  enemyEyes: (dir: Direction) => `enemy.eyes.${dirName(dir)}`,
  /** The bonus fruit, in the maze and in the HUD's fruit row. */
  fruit: (name: FruitName) => `fruit.${name}`,
  /** A spare life in the HUD. */
  life: "life",
  /** Points shown where an enemy (or fruit) was eaten; drawn as text when a skin lacks them. */
  score: (points: number) => `score.${points}`,
} as const;

const ENEMIES: EnemyType[] = ["BLINKY", "PINKY", "INKY", "CLYDE"];
const FRUIT: FruitName[] = [
  "Cherry",
  "Strawberry",
  "Peach",
  "Apple",
  "Melon",
  "Galaxian",
  "Bell",
  "Key",
];
const DIRECTIONS: Direction[] = ["LEFT", "RIGHT", "UP", "DOWN"];

/**
 * The clips a complete skin has (the Studio can check an export against this list). Optional
 * ones are left out: `player.giant.*`, `score.*`, the `.colorblind` variants and
 * `enemy.frightened.ending`, which fall back to something drawn already.
 */
export const REQUIRED_CLIPS: readonly string[] = [
  ...DIRECTIONS.map(CLIP.playerMove),
  CLIP.playerDeath,
  ...ENEMIES.flatMap((t) => DIRECTIONS.map((d) => CLIP.enemyMove(t, d))),
  CLIP.enemyFrightened,
  CLIP.enemyFrightenedFlash,
  ...DIRECTIONS.map(CLIP.enemyEyes),
  ...FRUIT.map(CLIP.fruit),
  CLIP.life,
];

declare global {
  interface Window {
    /** Dev builds only: the skin registry, to swap art from the console (`gameAssets.replace`). */
    gameAssets?: SkinRegistry;
  }
}

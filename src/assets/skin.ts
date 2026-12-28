import type { Direction, EnemyType } from "../types";
import {
  DEATH_BREAK_FRAMES,
  ENEMY_BODY_FRAMES,
  ENERGIZER_BLINK_FRAMES,
  FRUIT_CYCLE_FRAMES,
  FRUIT_DRAWING_FRAMES,
  type FruitName,
} from "../game/constants";
import { FONT_CLIPS } from "./font";
import { SkinRegistry } from "./SkinRegistry";

/**
 * The game's one skin registry: every actor, bonus item and pellet on the canvas is drawn from
 * it, by clip name. The sheets in `assets/sprites/` go in it when the page loads
 * (game/assetFolders.ts); `window.gameAssets` in dev builds can replace any clip while the game
 * runs.
 */
export const skin = new SkinRegistry();

const DIRS = ["left", "right", "up", "down"] as const;
const dirName = (dir: Direction): (typeof DIRS)[number] =>
  dir === "RIGHT" ? "right" : dir === "UP" ? "up" : dir === "DOWN" ? "down" : "left";

/**
 * The clip names the game draws. A skin provides them as sprites named by the art tools' frame
 * naming ("nibble.move.left/0", "/1", ...; a one-frame clip is a sprite with exactly its name),
 * or in an animation file. What picks each clip's frame is in CLIP_TIMING.
 */
export const CLIP = {
  nibbleMove: (dir: Direction) => `nibble.move.${dirName(dir)}`,
  nibbleDeath: "nibble.death",
  /** The first intermission's giant; drawn as `nibble.move` scaled up when a skin lacks it. */
  nibbleGiant: (dir: Direction) => `nibble.giant.move.${dirName(dir)}`,
  /** An enemy without its eyes, which are drawn over it. Variant "colorblind" for the safe palette. */
  enemyBody: (type: EnemyType) => `enemy.${type}.body`,
  /** Blue. Variant "colorblind". */
  enemyFrightened: "enemy.frightened",
  /** The white half of the end-of-fright warning (all of it with reduced flashing). Variant "colorblind". */
  enemyFrightenedFlash: "enemy.frightened.flash",
  /** Any enemy's eyes: over its body, and alone when an eaten one goes home. */
  enemyEyes: (look: Direction | "DOWN_RIGHT") =>
    `enemy.eyes.${look === "DOWN_RIGHT" ? "downright" : dirName(look)}`,
  /** The second intermission: Vex's torn body, and what its flame does on the thorn. */
  vexTorn: "enemy.VEX.torn",
  thorn: "scene.thorn",
  snag: "scene.snag",
  scrap: "scene.scrap",
  /** The third: Vex's sewn body; and Vex, eyes and all, dragging its flame. */
  vexPatched: "enemy.VEX.patched",
  vexBare: "enemy.VEX.bare",
  /** The bonus fruit, in the maze and in the HUD's fruit row. */
  fruit: (name: FruitName) => `fruit.${name}`,
  /** What there is to eat in the maze (and in the attract screen's points table). */
  dot: "pellet.dot",
  energizer: "pellet.energizer",
  /** The walls, made from quarters of these (game/render/walls.ts), and the enemies' door. */
  wall: {
    /** Nothing beside it: its quarters are a wall's outer corners. */
    single: "maze.wall.single",
    vertical: "maze.wall.vertical",
    horizontal: "maze.wall.horizontal",
    /** Walls on every side but not diagonally: its quarters are the inner corners. */
    inner: "maze.wall.inner",
    /** The inside of a thick wall. */
    full: "maze.wall.full",
  },
  gate: "maze.gate",
  /** A spare life in the HUD. */
  life: "life",
} as const;

/**
 * How the game picks a clip's frame: always from a whole number it counts, as the arcade games
 * did, never from clock time (durations in the art files are not used).
 *
 * - `mouth`: Nibble's mouth follows its position in the tile (Nibble.mouthFrame: closed,
 *   half, wide), as on the original. A 3-drawing clip is closed, half, wide; any other number of
 *   drawings is spread over the 8 pixels of one chomp.
 * - `phase`: spread evenly over the frames of a timed phase, or over the steps of a scene (the
 *   second intermission's stretching flame). With `last`, the last drawings begin at those frames
 *   and the ones before them are spread evenly up to the first of these (the death, whose last
 *   drawings go with its sound: DEATH_BREAK_FRAMES).
 * - `frames`: the next drawing every `every` game frames (the enemies' body: ENEMY_BODY_FRAMES;
 *   the energizers' blink: ENERGIZER_BLINK_FRAMES).
 * - `burst`: once every `cycle` game frames, the drawings after the first one, `every` frames
 *   each; the first one the rest of the time (the bonus fruit's hop).
 * - `still`: the first drawing.
 */
export type ClipTiming =
  | { driver: "mouth" }
  | { driver: "phase"; last?: readonly number[] }
  | { driver: "frames"; every: number }
  | { driver: "burst"; every: number; cycle: number }
  | { driver: "still" };

/** The timing of a clip by its name (a variant has its clip's timing). */
export function clipTiming(name: string): ClipTiming {
  if (name.startsWith(CLIP.nibbleDeath)) return { driver: "phase", last: DEATH_BREAK_FRAMES };
  if (name.startsWith(CLIP.snag)) return { driver: "phase" };
  if (name.startsWith("nibble.")) return { driver: "mouth" };
  if (name.startsWith("enemy.") && !name.startsWith("enemy.eyes.")) {
    return { driver: "frames", every: ENEMY_BODY_FRAMES };
  }
  if (name === CLIP.energizer) return { driver: "frames", every: ENERGIZER_BLINK_FRAMES };
  if (name.startsWith("fruit.")) {
    return { driver: "burst", every: FRUIT_DRAWING_FRAMES, cycle: FRUIT_CYCLE_FRAMES };
  }
  return { driver: "still" };
}

const ENEMIES: EnemyType[] = ["VEX", "LOOM", "DRIFT", "MOPE"];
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
 * ones are left out: `nibble.giant.*` and the `.colorblind` variants, which fall back to something drawn already.
 */
export const REQUIRED_CLIPS: readonly string[] = [
  ...DIRECTIONS.map(CLIP.nibbleMove),
  CLIP.nibbleDeath,
  ...ENEMIES.map(CLIP.enemyBody),
  CLIP.enemyFrightened,
  CLIP.enemyFrightenedFlash,
  ...DIRECTIONS.map(CLIP.enemyEyes),
  CLIP.enemyEyes("DOWN_RIGHT"),
  CLIP.vexTorn,
  CLIP.thorn,
  CLIP.snag,
  CLIP.scrap,
  CLIP.vexPatched,
  CLIP.vexBare,
  ...FRUIT.map(CLIP.fruit),
  ...Object.values(CLIP.wall),
  CLIP.gate,
  CLIP.dot,
  CLIP.energizer,
  CLIP.life,
  ...FONT_CLIPS,
];

declare global {
  interface Window {
    /** Dev builds only: the skin registry, to swap art from the console (`gameAssets.replace`). */
    gameAssets?: SkinRegistry;
  }
}

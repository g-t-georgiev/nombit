import type GameEngine from "../GameEngine";
import type { Direction } from "../../types";
import { ARCADE_REFRESH_HZ, RENDER_TILE_SIZE as T } from "../constants";
import { drawEnemyAt, drawNibbleAt, mouthAfter } from "../render/sprites";
import { Intermission } from "./Intermission";

/** One actor on one frame of the scene: where (tile units, centre), facing, and how drawn. */
export interface SceneActor {
  who: "NIBBLE" | "VEX" | "BLUE_VEX" | "GIANT_NIBBLE";
  /** Centre, in tiles from the board's left edge (off the board when < 0 or > 28). */
  x: number;
  /** Centre row, in tiles from the top. */
  y: number;
  dir: Direction;
}

/**
 * How the first intermission moves, measured on footage of the original:
 * seconds from the scene's start, positions in tiles, speeds in
 * tiles per second. Each actor moves at a steady speed along row 20.
 */
export const FIRST_INTERMISSION_SCRIPT = {
  /** Nibble runs left from the right edge, Vex after him, a little faster. */
  nibble: { from: 28.05, speed: -9.2, row: 20.5 },
  vex: { from: 30.9, speed: -9.59, row: 20.5 },
  /** Then Vex comes back blue, slowly, from the left... */
  blueVex: { at: 4.6, x: 1.7, speed: 5.43, row: 20.5 },
  /** ...with a giant Nibble after it, its bottom on the same row's floor. */
  giantNibble: { at: 7.2, x: 4.13, speed: 9.03, row: 19.5, size: 2.3 },
} as const;

/** Whether a sprite centred at `x` (tiles) shows any of itself on the 28-tile board. */
const onBoard = (x: number, halfWidth: number) => x > -halfWidth && x < 28 + halfWidth;

/**
 * The first intermission, after level 2: 10.43 s, measured on footage of the original. Nibble
 * runs off to the left with Vex after him; then Vex comes back blue, chased by a giant
 * Nibble. Its tune (`intermission-1.sound.json`, our own) turns with the scene: a chase in minor,
 * then the same idea in major, with a stomping bass as the giant comes on. It may be skipped: the frames it skips are
 * still counted (`GameEngine.skipIntermission`).
 */
export class FirstIntermission extends Intermission {
  public readonly number = 1;
  /** 10.43 s at the arcade's 60.606 Hz. */
  public readonly frames = 632;
  public readonly skippable = true;

  /** The actors on `frame` (from 0), in drawing order. */
  public actorsAt(frame: number): SceneActor[] {
    const t = frame / ARCADE_REFRESH_HZ;
    const s = FIRST_INTERMISSION_SCRIPT;
    const out: SceneActor[] = [];
    const nibbleX = s.nibble.from + s.nibble.speed * t;
    const vex = s.vex.from + s.vex.speed * t;
    if (onBoard(vex, 1)) out.push({ who: "VEX", x: vex, y: s.vex.row, dir: "LEFT" });
    if (onBoard(nibbleX, 1)) out.push({ who: "NIBBLE", x: nibbleX, y: s.nibble.row, dir: "LEFT" });

    const blue = s.blueVex.x + s.blueVex.speed * (t - s.blueVex.at);
    if (t > s.nibble.from / -s.nibble.speed && onBoard(blue, 1)) {
      out.push({ who: "BLUE_VEX", x: blue, y: s.blueVex.row, dir: "RIGHT" });
    }
    const giant = s.giantNibble.x + s.giantNibble.speed * (t - s.giantNibble.at);
    if (t > s.blueVex.at && onBoard(giant, 2)) {
      out.push({ who: "GIANT_NIBBLE", x: giant, y: s.giantNibble.row, dir: "RIGHT" });
    }
    return out;
  }

  public render(ctx: CanvasRenderingContext2D, engine: GameEngine, frame: number): void {
    for (const a of this.actorsAt(frame)) {
      const x = a.x * T;
      const y = a.y * T;
      // The mouth follows the distance run, as in play (8 sim pixels a tile)
      const mouth = mouthAfter(a.x * 8);
      switch (a.who) {
        case "NIBBLE":
          drawNibbleAt(ctx, x, y, a.dir, mouth);
          break;
        case "GIANT_NIBBLE":
          drawNibbleAt(ctx, x, y, a.dir, mouth, {
            giantScale: FIRST_INTERMISSION_SCRIPT.giantNibble.size,
          });
          break;
        case "VEX":
          drawEnemyAt(ctx, x, y, "VEX", a.dir, frame, engine.settings);
          break;
        case "BLUE_VEX":
          drawEnemyAt(ctx, x, y, "FRIGHTENED", a.dir, frame, engine.settings);
          break;
      }
    }
  }
}

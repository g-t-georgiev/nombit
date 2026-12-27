import type GameEngine from "../GameEngine";
import type { Direction } from "../../types";
import { CLIP } from "../../assets/skin";
import { ARCADE_REFRESH_HZ, RENDER_TILE_SIZE as T } from "../constants";
import { drawClip, paletteVariant } from "../render/skinDraw";
import { drawEnemy, drawNibbleAt, mouthAfter } from "../render/sprites";
import { Intermission } from "./Intermission";

/**
 * How the second intermission moves: seconds from the scene's start, positions in tiles, speeds
 * in tiles per second. Measured on footage of the original (to about a frame and a pixel).
 */
export const SECOND_INTERMISSION_SCRIPT = {
  row: 20.5,
  nibble: { from: 31.4, speed: -9.2 },
  vex: { from: 45.55, speed: -9.59 },
  /** The thorn, on the floor from the start. Vex's flame catches on it here... */
  thorn: 15.07,
  catchAt: 3.17,
  /** ...it struggles on until here, the flame stretching, and strains without moving... */
  stretched: { at: 4.06, x: 14.04 },
  /** ...until the flame tears, and it jumps ahead. */
  tear: { at: 5.41, x: 13.74 },
  /** Then it looks up, and down at the scrap on the thorn. */
  looks: [
    { at: 5.41, eyes: "UP" },
    { at: 6.42, eyes: "DOWN_RIGHT" },
  ],
} as const;

/** The scene on one frame (positions in tiles). */
export interface SecondScene {
  /** Null once it is off the board. */
  nibble: { x: number } | null;
  vex: { x: number; eyes: Direction | "DOWN_RIGHT"; torn: boolean } | null;
  /** The flame on the thorn: not there yet, how far it is stretched (0-2), or the scrap left. */
  flame: "NONE" | 0 | 1 | 2 | "SCRAP";
}

/**
 * The second intermission, after level 5: Nibble runs off to the left with Vex after it, but Vex's
 * flame catches on a thorn, stretches and tears. Vex looks up, then down at the scrap.
 */
export class SecondIntermission extends Intermission {
  public readonly number = 2;
  /** 8.4 s. */
  public readonly frames = 509;
  public readonly skippable = true;

  public sceneAt(frame: number): SecondScene {
    const t = frame / ARCADE_REFRESH_HZ;
    const s = SECOND_INTERMISSION_SCRIPT;
    const nibbleX = s.nibble.from + s.nibble.speed * t;
    const nibble = nibbleX > -1 && nibbleX < 29 ? { x: nibbleX } : null;

    if (t < s.catchAt) {
      const x = s.vex.from + s.vex.speed * t;
      return {
        nibble,
        vex: x < 29 ? { x, eyes: "LEFT", torn: false } : null,
        flame: "NONE",
      };
    }
    if (t < s.tear.at) {
      const caught = s.vex.from + s.vex.speed * s.catchAt;
      const done = Math.min(1, (t - s.catchAt) / (s.stretched.at - s.catchAt));
      const x = caught + (s.stretched.x - caught) * done;
      // The drawings, by the pixels pulled; each reaches at least as far as Vex
      const pulled = (s.thorn - x) * 8;
      return {
        nibble,
        vex: { x, eyes: "LEFT", torn: false },
        flame: pulled < 4 ? 0 : pulled < 7 ? 1 : 2,
      };
    }
    const look = s.looks.filter((l) => t >= l.at).at(-1);
    return {
      nibble,
      vex: { x: s.tear.x, eyes: look?.eyes ?? "LEFT", torn: true },
      flame: "SCRAP",
    };
  }

  public render(ctx: CanvasRenderingContext2D, engine: GameEngine, frame: number): void {
    const { nibble, vex, flame } = this.sceneAt(frame);
    const variant = paletteVariant(engine.settings);
    const y = SECOND_INTERMISSION_SCRIPT.row * T;
    const thornX = SECOND_INTERMISSION_SCRIPT.thorn * T;
    if (flame === "NONE") drawClip(ctx, CLIP.thorn, {}, thornX, y);
    else if (flame === "SCRAP") drawClip(ctx, CLIP.scrap, {}, thornX, y, { variant });
    else drawClip(ctx, CLIP.snag, { phase: { done: flame, total: 3 } }, thornX, y, { variant });
    if (vex) {
      const body = vex.torn ? CLIP.vexTorn : CLIP.enemyBody("VEX");
      drawEnemy(ctx, body, vex.eyes, { frame }, vex.x * T, y, variant);
    }
    // The mouth follows the distance run, as in play (8 sim pixels a tile)
    if (nibble) drawNibbleAt(ctx, nibble.x * T, y, "LEFT", mouthAfter(nibble.x * 8));
  }
}

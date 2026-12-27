import type GameEngine from "../GameEngine";
import { CLIP } from "../../assets/skin";
import { ARCADE_REFRESH_HZ, RENDER_TILE_SIZE as T } from "../constants";
import { drawClip, paletteVariant } from "../render/skinDraw";
import { drawEnemy, drawNibbleAt, mouthAfter } from "../render/sprites";
import { Intermission } from "./Intermission";

/**
 * How the third intermission moves: seconds from the scene's start, positions in tiles, speeds in
 * tiles per second. Measured on footage of the original (to about a frame and a pixel).
 */
export const THIRD_INTERMISSION_SCRIPT = {
  row: 20.5,
  nibble: { from: 29.05, speed: -9.2 },
  vex: { from: 36.2, speed: -9.59 },
  bareVex: { at: 4.89, from: -2, speed: 9.45 },
} as const;

/** The scene on one frame: where each one is (tiles), null when off the board. */
export interface ThirdScene {
  nibble: number | null;
  vex: number | null;
  /** Vex without its flame, which it drags behind: two tiles wide on either side of this. */
  bareVex: number | null;
}

/**
 * The third intermission, after levels 9, 13 and 17: Nibble runs off to the left with Vex after
 * it, its flame sewn up; then Vex comes back without it, dragging it along the floor.
 */
export class ThirdIntermission extends Intermission {
  public readonly number = 3;
  /** 8.65 s. */
  public readonly frames = 524;
  public readonly skippable = true;

  public sceneAt(frame: number): ThirdScene {
    const t = frame / ARCADE_REFRESH_HZ;
    const s = THIRD_INTERMISSION_SCRIPT;
    const shown = (x: number, half: number) => (x > -half && x < 28 + half ? x : null);
    return {
      nibble: shown(s.nibble.from + s.nibble.speed * t, 1),
      vex: shown(s.vex.from + s.vex.speed * t, 1),
      bareVex:
        t < s.bareVex.at ? null : shown(s.bareVex.from + s.bareVex.speed * (t - s.bareVex.at), 2),
    };
  }

  public render(ctx: CanvasRenderingContext2D, engine: GameEngine, frame: number): void {
    const { nibble, vex, bareVex } = this.sceneAt(frame);
    const variant = paletteVariant(engine.settings);
    const y = THIRD_INTERMISSION_SCRIPT.row * T;
    if (vex !== null) drawEnemy(ctx, CLIP.vexPatched, "LEFT", { frame }, vex * T, y, variant);
    if (nibble !== null) drawNibbleAt(ctx, nibble * T, y, "LEFT", mouthAfter(nibble * 8));
    if (bareVex !== null) drawClip(ctx, CLIP.vexBare, { frame }, bareVex * T, y, { variant });
  }
}

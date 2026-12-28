import { colorOf } from "../../assets/colors";
import type GameEngine from "../GameEngine";
import { CANVAS_WIDTH, RENDER_TILE_SIZE as T, SIM_FPS } from "../constants";
import { drawText } from "../render/text";

/**
 * An intermission: a short scene between two levels, played in the INTERMISSION round phase
 * (after the level clear's flashes and black screen, before the next level's READY). Each one is
 * its own class extending this one; the engine only asks which one follows a level and how long it
 * lasts (IntermissionController), and the renderer calls `render` every frame.
 *
 * Until a subclass draws its own scene, the base class draws a placeholder: its title and a
 * countdown to the next level's READY.
 */
export abstract class Intermission {
  /** Its number in the game's order: 1 is the first one a game reaches. */
  public abstract readonly number: number;
  /** How long it lasts, in frames. The next level's READY follows. */
  public abstract readonly frames: number;
  /**
   * Whether the player may cut it short (`GameEngine.skipIntermission`). None can yet: no input is
   * bound to it.
   */
  public readonly skippable: boolean = false;
  /**
   * Whether the score rows at the top stay on screen. On the original they are hidden through an
   * intermission while the fruit row at the bottom stays.
   */
  public readonly showsScoreRows: boolean = false;

  public get title(): string {
    return `INTERMISSION #${this.number}`;
  }

  /** Whole seconds left at `frame` (counted from 0), rounded up: what the countdown shows. */
  public secondsLeft(frame: number): number {
    return Math.max(0, Math.ceil((this.frames - frame) / SIM_FPS));
  }

  /**
   * Draws one frame on the cleared canvas; `frame` counts from 0. The HUD rows are drawn after
   * this by the renderer (see `showsScoreRows`).
   */
  public render(ctx: CanvasRenderingContext2D, _engine: GameEngine, frame: number): void {
    const x = CANVAS_WIDTH / 2;
    drawText(ctx, this.title, x, 16 * T, colorOf("player"), { align: "center" });
    const left = String(this.secondsLeft(frame));
    drawText(ctx, left, x, 20 * T, colorOf("text"), { align: "center", scale: 2 });
  }
}

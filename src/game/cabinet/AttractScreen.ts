import type GameEngine from "../GameEngine";

/**
 * One screen of the attract loop (the intro now; more to come), drawn while the engine idles. Each
 * is its own class extending this one, like the intermissions: its length and a `render`. The
 * cabinet plays them in order and loops.
 */
export abstract class AttractScreen {
  /** How long it shows, in frames. */
  public abstract readonly frames: number;

  /**
   * Draws one frame on the cleared canvas; `frame` counts from 0. `hint` is what to press now
   * (the cabinet's `hint`), or null. The HUD rows (the scores on top, the credits at the bottom)
   * are drawn by the renderer after this.
   */
  public abstract render(
    ctx: CanvasRenderingContext2D,
    engine: GameEngine,
    frame: number,
    hint: string | null
  ): void;
}

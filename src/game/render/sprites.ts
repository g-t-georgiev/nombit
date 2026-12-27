/**
 * Actors drawn anywhere on the canvas, outside a game's own actors: the attract screens and the
 * intermissions script their actors frame by frame and draw them with these, from the same clips
 * as in play.
 */
import type { Direction, EnemyType, GameSettings } from "../../types";
import { CLIP } from "../../assets/skin";
import { type Counters, type Mouth, drawClip, paletteVariant } from "./skinDraw";

/** A dot at canvas (x, y), the middle of its tile. */
export function drawDotAt(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  drawClip(ctx, CLIP.dot, {}, x, y);
}

/** An energizer at canvas (x, y), the middle of its tile, blinking on `frame` (0: lit). */
export function drawEnergizerAt(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  frame: number
): void {
  drawClip(ctx, CLIP.energizer, { frame }, x, y);
}

/**
 * An enemy at canvas (x, y): its body and, over it, the eyes looking `dir`. There is one body for
 * all directions and one set of eyes for all enemies.
 */
export function drawEnemy(
  ctx: CanvasRenderingContext2D,
  type: EnemyType,
  dir: Direction,
  counters: Counters,
  x: number,
  y: number,
  variant?: string
): void {
  drawClip(ctx, CLIP.enemyBody(type), counters, x, y, { variant });
  drawClip(ctx, CLIP.enemyEyes(dir), counters, x, y);
}

/**
 * An enemy at canvas (x, y), its flame on the game's own cycle at `frame`: frightened (blue),
 * or `type` looking `dir`, in the palette the display options ask for.
 */
export function drawEnemyAt(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  look: EnemyType | "FRIGHTENED",
  dir: Direction,
  frame: number,
  settings: Pick<GameSettings, "colorblindPalette">
): void {
  const variant = paletteVariant(settings);
  if (look === "FRIGHTENED") drawClip(ctx, CLIP.enemyFrightened, { frame }, x, y, { variant });
  else drawEnemy(ctx, look, dir, { frame }, x, y, variant);
}

/** The mouth opens and closes as it moves: closed, half, wide, half, every 2 sim pixels. */
export const MOUTH_CYCLE: ReadonlyArray<0 | 1 | 2> = [0, 1, 2, 1];

/** The mouth after moving `moved` sim pixels (whole pixels: its frame and its place in the chomp). */
export function mouthAfter(moved: number): Mouth {
  const pixels = Math.floor(Math.abs(moved));
  return { frame: MOUTH_CYCLE[Math.floor(pixels / 2) % 4], position: pixels % 8 };
}

/**
 * Nibble at canvas (x, y), facing `dir`, with its `mouth` and, over it, its eyes looking `look`
 * (absent: where it goes). Moving up it is seen from behind, without eyes. `giantScale` draws the first
 * intermission's giant (that many times the size: the skin's giant clip, or the normal one
 * scaled up when it has none).
 */
export function drawNibbleAt(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  dir: Direction,
  mouth: Mouth,
  { giantScale, look = dir }: { giantScale?: number; look?: Direction } = {}
): void {
  const counters = { mouth };
  if (giantScale !== undefined && drawClip(ctx, CLIP.nibbleGiant(dir), counters, x, y)) {
    drawClip(ctx, CLIP.nibbleGiantEyes(dir, look), counters, x, y);
    return;
  }
  const scale = giantScale ?? 1;
  drawClip(ctx, CLIP.nibbleMove(dir), counters, x, y, { scale });
  if (dir !== "UP") drawClip(ctx, CLIP.nibbleEyes(dir, look), counters, x, y, { scale });
}

/**
 * Actors drawn anywhere on the canvas, outside a game's own actors: the attract screens and the
 * intermissions script their actors frame by frame and draw them with these, so they look the
 * same as in play (the bodies come from render/actors.ts).
 */
import type { Direction } from "../../types";
import { GHOST_DRAW_SCALE, PACMAN_DRAW_SCALE } from "../constants";
import { drawFrightenedFace, drawGhostBody, drawPacmanBody, renderGhostEyes } from "./actors";

/** An energizer (or the points table's one) at canvas (x, y): nearly a whole tile. */
export function drawEnergizerAt(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string
): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, 7, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * A ghost at canvas (x, y), its feet on the game's own cycle at `frame`: blue with `blueFace`
 * set (frightened), else in `color` with its eyes looking `dir`.
 */
export function drawGhostAt(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string,
  dir: Direction,
  frame: number,
  blueFace: string | null = null
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(GHOST_DRAW_SCALE, GHOST_DRAW_SCALE);
  drawGhostBody(ctx, color, (frame * 0.15) % 1);
  if (blueFace) drawFrightenedFace(ctx, blueFace);
  else renderGhostEyes(ctx, dir);
  ctx.restore();
}

/** The mouth opens and closes as he moves: closed, half, wide, half, every 2 sim pixels. */
export const MOUTH_CYCLE: ReadonlyArray<0 | 1 | 2> = [0, 1, 2, 1];

/** The mouth frame after moving `moved` sim pixels. */
export function mouthAfter(moved: number): 0 | 1 | 2 {
  return MOUTH_CYCLE[Math.floor(Math.abs(moved) / 2) % 4];
}

/**
 * Pac-Man (or Ms. Pac-Man) at canvas (x, y), facing `dir` (left or right), with mouth frame
 * `mouth`. `size` scales him up: the first intermission's giant Pac-Man.
 */
export function drawPacAt(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  dir: Direction,
  mouth: 0 | 1 | 2,
  look: "PACMAN" | "MS_PACMAN",
  size = 1
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(PACMAN_DRAW_SCALE * size, PACMAN_DRAW_SCALE * size);
  if (dir === "LEFT") ctx.rotate(Math.PI);
  drawPacmanBody(ctx, mouth, look);
  ctx.restore();
}

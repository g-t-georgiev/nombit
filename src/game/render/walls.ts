/**
 * The maze's walls and the house's door, from the drawings in `workFiles/sprites/`: `maze.walls`, a
 * picture of a small maze that every wall takes its own part from (wallPlan.ts), and `maze.gate`.
 */
import { CLIP, skin } from "../../assets/skin";
import type { MazeData } from "../../types";
import { planOf, samplePlan, sampleFor } from "./wallPlan";

/** A tile's size in level pixels, and a quarter's. */
const TILE = 8;
const HALF = TILE / 2;

/** The drawings of `maze.walls`: as they are, and for the flash when a level is cleared. */
export const WALLS = { plain: 0, flash: 1 } as const;

/** Draws every wall, `scale` canvas pixels to a level pixel. */
function drawWalls(
  ctx: CanvasRenderingContext2D,
  maze: MazeData,
  drawing: number,
  scale: number
): void {
  const plan = planOf(maze);
  const size = HALF * scale;
  for (let y = 0; y < plan.rows * 2; y++) {
    for (let x = 0; x < plan.cols * 2; x++) {
      if (plan.ground(x >> 1, y >> 1) !== "wall") continue;
      const from = sampleFor(plan, x, y);
      ctx.save();
      ctx.beginPath();
      ctx.rect(x * size, y * size, size, size);
      ctx.clip();
      // The whole picture, moved so that the part wanted lies in this quarter
      const cx = (x - from.x + samplePlan.cols) * size;
      const cy = (y - from.y + samplePlan.rows) * size;
      skin.draw(ctx, CLIP.walls, { step: drawing }, cx, cy, { unitsPerArtPixel: scale });
      ctx.restore();
    }
  }
}

function drawDoor(ctx: CanvasRenderingContext2D, maze: MazeData, scale: number): void {
  maze.tiles.forEach((row, r) =>
    row.forEach((tile, c) => {
      if (tile !== "GATE") return;
      const [x, y] = [(c * TILE + HALF) * scale, (r * TILE + HALF) * scale];
      skin.draw(ctx, CLIP.gate, { step: 0 }, x, y, { unitsPerArtPixel: scale });
    })
  );
}

/**
 * The walls and the door as one picture for each drawing, made once: they never change within a
 * maze (plan A6). A picture has the art's own pixels, so it is as sharp as the actors at any size.
 */
export class WallPictures {
  private made = new Map<number, HTMLCanvasElement>();
  private maze: MazeData | null = null;
  private skinVersion = -1;

  /** The maze's picture with a drawing of `maze.walls` (WALLS). */
  public get(maze: MazeData, drawing: number): HTMLCanvasElement {
    // Another maze, or new drawings: start over
    if (this.maze !== maze || this.skinVersion !== skin.version) this.made.clear();
    this.maze = maze;
    this.skinVersion = skin.version;
    const known = this.made.get(drawing);
    if (known) return known;

    const scale = skin.clip(CLIP.walls)?.sheet.asset.scale ?? 1;
    const canvas = document.createElement("canvas");
    canvas.width = maze.width * TILE * scale;
    canvas.height = maze.height * TILE * scale;
    const ctx = canvas.getContext("2d")!;
    drawWalls(ctx, maze, drawing, scale);
    drawDoor(ctx, maze, scale);
    this.made.set(drawing, canvas);
    return canvas;
  }
}

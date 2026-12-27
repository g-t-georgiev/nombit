/**
 * The maze's walls and door, put together from the pieces in `art/sprites/maze.aseprite`, whatever the maze's
 * shape. A wall tile is made of four quarters, each taken from the same quarter of one of five
 * drawings: which one depends on whether the tiles beside that quarter are walls.
 */
import { CLIP, skin } from "../../assets/skin";
import type { MazeData } from "../../types";

/** A tile's size in level pixels, and a quarter's. */
const TILE = 8;
const HALF = TILE / 2;

export type WallPiece = keyof typeof CLIP.wall;

/** The pieces of a wall tile's quarters: top left, top right, bottom left, bottom right. */
export type Quarters = readonly [WallPiece, WallPiece, WallPiece, WallPiece];

const QUARTERS = [
  { dx: -1, dy: -1 },
  { dx: 1, dy: -1 },
  { dx: -1, dy: 1 },
  { dx: 1, dy: 1 },
] as const;

/** Which drawing each quarter of the wall tile at (col, row) comes from. */
export function wallQuarters(
  maze: Pick<MazeData, "tiles" | "width" | "height">,
  col: number,
  row: number
): Quarters {
  const inside = (c: number, r: number) => c >= 0 && c < maze.width && r >= 0 && r < maze.height;
  // The door counts, so the walls run right up to it
  const isWall = (c: number, r: number) =>
    inside(c, r) && (maze.tiles[r][c] === "WALL" || maze.tiles[r][c] === "GATE");
  // Beyond the maze there is no wall, but one that runs straight into the edge goes on past it
  const beside = (dx: number, dy: number) =>
    inside(col + dx, row + dy)
      ? isWall(col + dx, row + dy)
      : isWall(col - dx, row - dy) && !isWall(col + dy, row + dx) && !isWall(col - dy, row - dx);

  const piece = ({ dx, dy }: (typeof QUARTERS)[number]): WallPiece => {
    const side = beside(dx, 0);
    const above = beside(0, dy);
    if (side && above) return isWall(col + dx, row + dy) ? "full" : "inner";
    if (above) return "vertical";
    if (side) return "horizontal";
    return "single";
  };
  const [a, b, c, d] = QUARTERS;
  return [piece(a), piece(b), piece(c), piece(d)];
}

/** Draws every wall in `wallColor`, and the door, `scale` canvas pixels to a level pixel. */
function drawWalls(
  ctx: CanvasRenderingContext2D,
  maze: MazeData,
  wallColor: string,
  scale: number
): void {
  for (let row = 0; row < maze.height; row++) {
    for (let col = 0; col < maze.width; col++) {
      const tile = maze.tiles[row][col];
      const x = (col * TILE + HALF) * scale;
      const y = (row * TILE + HALF) * scale;
      if (tile === "GATE") {
        const tint = maze.gateColor || "#ffb8ff";
        skin.draw(ctx, CLIP.gate, { step: 0 }, x, y, { unitsPerArtPixel: scale, tint });
      }
      if (tile !== "WALL") continue;
      wallQuarters(maze, col, row).forEach((piece, i) => {
        const { dx, dy } = QUARTERS[i];
        const size = HALF * scale;
        ctx.save();
        ctx.beginPath();
        ctx.rect(dx < 0 ? x - size : x, dy < 0 ? y - size : y, size, size);
        ctx.clip();
        skin.draw(ctx, CLIP.wall[piece], { step: 0 }, x, y, {
          unitsPerArtPixel: scale,
          tint: wallColor,
        });
        ctx.restore();
      });
    }
  }
}

/**
 * The walls as one picture for each color, made once: they never change within a maze (plan A6).
 * A picture has the art's own pixels, so it is as sharp as the actors at any size.
 */
export class WallPictures {
  private made: Array<{ color: string; canvas: HTMLCanvasElement }> = [];
  private maze: MazeData | null = null;
  private skinVersion = -1;

  public get(maze: MazeData, color: string): HTMLCanvasElement {
    // Another maze, or new drawings: start over
    if (this.maze !== maze || this.skinVersion !== skin.version) this.made = [];
    this.maze = maze;
    this.skinVersion = skin.version;
    const found = this.made.find((m) => m.color === color);
    if (found) return found.canvas;

    const scale = skin.clip(CLIP.wall.full)?.sheet.asset.scale ?? 1;
    const canvas = document.createElement("canvas");
    canvas.width = maze.width * TILE * scale;
    canvas.height = maze.height * TILE * scale;
    drawWalls(canvas.getContext("2d")!, maze, color, scale);
    this.made.push({ color, canvas });
    return canvas;
  }
}

/**
 * Which part of the walls' drawing (`maze.walls`) goes where, whatever the maze's shape.
 *
 * The drawing is a picture of a small maze, the one in `SAMPLE`. Every quarter of a wall tile
 * looks for the quarter in it that has the same around it, and takes its picture from there. So
 * redrawing that one picture redraws every wall of every maze.
 */
import type { MazeData } from "../../types";
import { corridorTiles } from "../mazeAnalysis";

/** What a tile is to the walls: one of them, a corridor, the enemies' house, or neither. */
export type Ground = "wall" | "corridor" | "house" | "outside";

export interface Plan {
  cols: number;
  rows: number;
  ground(col: number, row: number): Ground;
}

/**
 * The maze in the drawing, 8 pixels a tile: # wall, . corridor, H house, = its door. It has every
 * turn a wall can take: the outer wall with its corners and tunnel, blocks, the house, and walls
 * one tile thick.
 */
export const SAMPLE = [
  "##################",
  "#.......##.......#",
  "#.#####.##.#####.#",
  "#.#####....#####.#",
  "#.#####.##.#####.#",
  "#.......##.......#",
  "###...######...###",
  "###...######...###",
  "#.......##.......#",
  "####....##....####",
  "   #..........#   ",
  "####.###==###.####",
  ".....#HHHHHH#.....",
  "####.#HHHHHH#.####",
  "   #.########.#   ",
  "####..........####",
  "#................#",
  "#..#.....#...###.#",
  "#.###...###..#.#.#",
  "#..#...#####.###.#",
  "#.......###......#",
  "#..##....#...##..#",
  "#..##........##..#",
  "#.......##.......#",
  "##################",
] as const;

const LETTERS: Record<string, Ground> = {
  "#": "wall",
  ".": "corridor",
  H: "house",
  "=": "house",
  " ": "outside",
};

/** A maze written as `SAMPLE` is. */
export const planOfRows = (rows: readonly string[]): Plan => ({
  cols: rows[0].length,
  rows: rows.length,
  ground: (col, row) => LETTERS[rows[row][col]],
});

export const samplePlan = planOfRows(SAMPLE);

/** A maze as the walls see it. */
export function planOf(maze: MazeData): Plan {
  const corridors = corridorTiles(maze);
  return {
    cols: maze.width,
    rows: maze.height,
    ground(col, row) {
      const tile = maze.tiles[row][col];
      if (tile === "WALL") return "wall";
      if (tile === "GATE" || tile === "ENEMY_HOUSE") return "house";
      return corridors.has(`${col},${row}`) ? "corridor" : "outside";
    },
  };
}

/** The ground at any tile. A tunnel and a wall that runs straight into the edge go on past it. */
function groundAt(plan: Plan, col: number, row: number): Ground {
  const { cols, rows } = plan;
  const inside = (c: number, r: number) => c >= 0 && c < cols && r >= 0 && r < rows;
  if (inside(col, row)) return plan.ground(col, row);
  const c = Math.max(0, Math.min(cols - 1, col));
  const r = Math.max(0, Math.min(rows - 1, row));
  if (c !== col && r !== row) return "outside";
  const [dx, dy] = [Math.sign(c - col), Math.sign(r - row)];
  const wall = (x: number, y: number) => inside(x, y) && plan.ground(x, y) === "wall";
  if (plan.ground(c, r) === "corridor") return "corridor";
  return wall(c, r) && wall(c + dx, r + dy) && !wall(c + dy, r + dx) && !wall(c - dy, r - dx)
    ? "wall"
    : "outside";
}

/**
 * What a quarter of a tile (4 × 4 pixels) is. A wall keeps 4 pixels from a corridor: the quarters
 * beside one are its `edge`, the others its `body`. A wall tile with nothing but edges is `thin`.
 */
export type Quarter = "body" | "edge" | "thin" | "corridor" | "house" | "outside";

/** The quarter at (x, y), counted in quarters: tile (0, 0) has (0, 0) to (1, 1). */
export function quarterAt(plan: Plan, x: number, y: number): Quarter {
  const [col, row] = [Math.floor(x / 2), Math.floor(y / 2)];
  const ground = groundAt(plan, col, row);
  if (ground !== "wall") return ground;
  const open = (dx: number, dy: number) => groundAt(plan, col + dx, row + dy) === "corridor";
  const isBody = (dx: number, dy: number) => !open(dx, 0) && !open(0, dy) && !open(dx, dy);
  if (isBody(x - 2 * col ? 1 : -1, y - 2 * row ? 1 : -1)) return "body";
  return [-1, 1].some((dx) => [-1, 1].some((dy) => isBody(dx, dy))) ? "edge" : "thin";
}

/** A quarter with the eight around it, row by row (itself in the middle). */
export function around(plan: Plan, x: number, y: number): Quarter[] {
  return [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => quarterAt(plan, x + dx, y + dy)));
}

/** How unlike two quarters are. */
function unlike(a: Quarter, b: Quarter): number {
  if (a === b) return 0;
  const either = (kind: Quarter) => a === kind || b === kind;
  if (either("body")) return 60;
  if (either("thin")) return 40;
  return (a === "corridor" || a === "edge") === (b === "corridor" || b === "edge") ? 6 : 10;
}

/** How much each of the nine counts: itself, then those beside it, then the diagonal ones. */
const WEIGHT = [1, 3, 1, 3, 100, 3, 1, 3, 1];

interface SampleQuarter {
  x: number;
  y: number;
  around: Quarter[];
}

const sampleQuarters: SampleQuarter[] = [];
for (let y = 0; y < samplePlan.rows * 2; y++) {
  for (let x = 0; x < samplePlan.cols * 2; x++) {
    if (samplePlan.ground(x >> 1, y >> 1) !== "wall") continue;
    sampleQuarters.push({ x, y, around: around(samplePlan, x, y) });
  }
}

const found = new Map<string, { x: number; y: number; unlike: number }>();

/**
 * The quarter of the sample to draw at (x, y) of `plan`: the one with the same around it, or the
 * most alike (`unlike` is 0 for the same).
 */
export function sampleFor(
  plan: Plan,
  x: number,
  y: number
): { x: number; y: number; unlike: number } {
  const here = around(plan, x, y);
  const [oddX, oddY] = [x & 1, y & 1];
  const key = `${here.join()},${oddX},${oddY}`;
  const known = found.get(key);
  if (known) return known;
  let best = { x: 0, y: 0, unlike: Infinity };
  let bestCost = Infinity;
  for (const s of sampleQuarters) {
    const cost = here.reduce((sum, q, i) => sum + WEIGHT[i] * unlike(q, s.around[i]), 0);
    // The same side of its tile, when there is a choice: a pattern then goes on across tiles
    const turned = Number((s.x & 1) !== oddX) + Number((s.y & 1) !== oddY);
    if (cost * 4 + turned < bestCost) {
      best = { x: s.x, y: s.y, unlike: cost };
      bestCost = cost * 4 + turned;
    }
  }
  found.set(key, best);
  return best;
}

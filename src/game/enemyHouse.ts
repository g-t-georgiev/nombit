import type { DualTileCoord, EnemyType, MazeData, TileType } from "../types";
import { TILE_SIZE } from "./constants";

/**
 * The enemy house, read from a maze's cells and spawns (no numbers of its own): its door is the
 * maze's two gate cells, the enemies waiting in it sit on their spawn points, and everything the
 * arcade's house logic needs follows from those (Dossier, "Home Sweet Home"):
 *
 * - **Door**: two gate cells side by side. Enemies go in and out on the seam between them.
 * - **Doorstep**: the two cells above the door, open maze. An enemy leaving appears on their seam
 *   (Blinky's start on the arcade); eaten eyes head for it, then drop through the door.
 * - **Seat row**: the row the waiting enemies sit on (all on one row), below the door. They bob
 *   4 px up and down on it; released, they cross it to the door's seam and go up.
 * - **Seats**: a waiting enemy's seat is its spawn point; an enemy that starts outside (Blinky)
 *   is revived under the door, on the seat row (Pinky's seat on the arcade).
 * - **Inside**: the way down from the door to the seat row, the seat row between each seat and
 *   the door, and the rows just above and below every seat (a 16 px enemy bobbing) are house
 *   cells.
 */
export interface EnemyHouse {
  /** The two gate cells, left then right. */
  door: DualTileCoord;
  /** The two cells above the door. */
  doorstep: DualTileCoord;
  seatRow: number;
  /** The door's seam, in pixels. */
  doorX: number;
  /** The doorstep row's centerline, in pixels: where an enemy comes out. */
  exitY: number;
  /** The seat row's centerline, in pixels. */
  seatY: number;
  /** Each enemy's seat when its eyes come home (x in pixels, on the seat row). */
  seatX: Record<EnemyType, number>;
}

const ENEMIES: EnemyType[] = ["BLINKY", "PINKY", "INKY", "CLYDE"];

const seamX = (pair: DualTileCoord) => pair[1].col * TILE_SIZE;
const centerY = (row: number) => row * TILE_SIZE + TILE_SIZE / 2;

function tile(maze: Pick<MazeData, "tiles">, col: number, row: number): TileType | "OFF" {
  return maze.tiles[row]?.[col] ?? "OFF";
}

/** The maze's house, or every reason its house doesn't follow the rules above. */
export function analyzeHouse(maze: Pick<MazeData, "tiles" | "enemySpawns">): {
  house: EnemyHouse | null;
  problems: string[];
} {
  const problems: string[] = [];
  const gates: Array<{ col: number; row: number }> = [];
  maze.tiles.forEach((r, row) => r.forEach((t, col) => t === "GATE" && gates.push({ col, row })));
  if (
    gates.length !== 2 ||
    gates[0].row !== gates[1].row ||
    Math.abs(gates[0].col - gates[1].col) !== 1
  ) {
    problems.push(
      `the enemy house door must be two gate cells side by side (the maze has ${gates.length} gate cell${gates.length === 1 ? "" : "s"}${gates.length === 2 ? ", not side by side" : ""})`
    );
    return { house: null, problems };
  }
  const door = [...gates].sort((a, b) => a.col - b.col) as unknown as DualTileCoord;
  const doorRow = door[0].row;
  const doorCols = [door[0].col, door[1].col];
  const doorstep: DualTileCoord = [
    { col: door[0].col, row: doorRow - 1 },
    { col: door[1].col, row: doorRow - 1 },
  ];
  const closed = (t: TileType | "OFF") =>
    t === "WALL" || t === "GATE" || t === "ENEMY_HOUSE" || t === "OFF";
  if (doorstep.some((c) => closed(tile(maze, c.col, c.row)))) {
    problems.push(
      `the two cells above the enemy house door, (${doorstep[0].col}, ${doorstep[0].row}) and (${doorstep[1].col}, ${doorstep[1].row}), must be open maze: enemies come out there`
    );
  }

  // The seat row: where the enemies waiting in the house sit
  const waiting = ENEMIES.filter((t) => maze.enemySpawns[t].inHouse);
  if (waiting.length === 0) {
    problems.push("no enemy starts in the enemy house");
    return { house: null, problems };
  }
  const rows = [...new Set(waiting.map((t) => maze.enemySpawns[t].candidates[0].row))];
  if (rows.length > 1) {
    problems.push(
      `the enemies in the house must sit on one row (they are on rows ${rows.join(", ")})`
    );
    return { house: null, problems };
  }
  const seatRow = rows[0];
  if (seatRow <= doorRow) {
    problems.push(`the enemies in the house must sit below its door (row ${doorRow})`);
    return { house: null, problems };
  }

  const isHouse = (col: number, row: number) => tile(maze, col, row) === "ENEMY_HOUSE";
  const inside = (cells: Array<[number, number]>, what: string) => {
    const out = cells.filter(([c, r]) => !isHouse(c, r));
    if (out.length > 0) {
      problems.push(
        `${what} must be enemy house cells (not ${out.map(([c, r]) => `(${c}, ${r})`).join(", ")})`
      );
    }
  };

  // The way down from the door to the seat row
  const down: Array<[number, number]> = [];
  for (let row = doorRow + 1; row <= seatRow; row++)
    for (const col of doorCols) down.push([col, row]);
  inside(down, "the way down from the door to the seats");

  // Each seat: its two cells and the rows above and below (bobbing), and the way to the door
  const doorX = seamX(door);
  const seatX = {} as Record<EnemyType, number>;
  const seat = (cols: [number, number], who: string) => {
    const room: Array<[number, number]> = [];
    for (const col of cols)
      for (const row of [seatRow - 1, seatRow, seatRow + 1]) room.push([col, row]);
    inside(room, `${who}'s seat and the rows above and below it`);
    const x = cols[1] * TILE_SIZE;
    const way: Array<[number, number]> = [];
    for (let col = Math.min(cols[0], door[0].col); col <= Math.max(cols[1], door[1].col); col++) {
      way.push([col, seatRow]);
    }
    inside(way, `the way from ${who}'s seat to the door`);
    return x;
  };
  const underDoor = seat([door[0].col, door[1].col], "the seat under the door");
  for (const type of ENEMIES) {
    const s = maze.enemySpawns[type];
    if (!s.inHouse) {
      seatX[type] = underDoor;
      continue;
    }
    const [a, b] = s.candidates;
    seatX[type] = seat([a.col, b.col], type);
  }

  if (problems.length > 0) return { house: null, problems };
  return {
    house: {
      door,
      doorstep,
      seatRow,
      doorX,
      exitY: centerY(doorRow - 1),
      seatY: centerY(seatRow),
      seatX,
    },
    problems,
  };
}

const cache = new WeakMap<object, EnemyHouse>();

/**
 * A maze's house (worked out once per maze). Every maze played has been checked
 * (`validateMaze`), so a maze without a valid house is a programming error.
 */
export function houseOf(maze: Pick<MazeData, "tiles" | "enemySpawns">): EnemyHouse {
  const known = cache.get(maze);
  if (known) return known;
  const { house, problems } = analyzeHouse(maze);
  if (!house) throw new Error(`This maze's enemy house can't be used: ${problems.join("; ")}.`);
  cache.set(maze, house);
  return house;
}

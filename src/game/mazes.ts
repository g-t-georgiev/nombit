import type { MazeData, TileType } from "../types";
import { deriveIntersections } from "./mazeAnalysis";
import { ARCADE_HUD } from "./hudAnchors";
import { defaultDrawLayers, drawLayersOf, drawPasses } from "./drawLayers";
import {
  DEFAULT_SCATTER_TARGETS,
  DEFAULT_SPAWN_CANDIDATES,
  DOT_POINTS,
  TILE_SIZE,
} from "./constants";
import type { DualTileCoord } from "../types";

/**
 * Where an actor stands for a pair of tiles: on the seam between them, on the row centerline
 * (F9). The arcade starts the player, Blinky and Pinky on the 13/14 seam, and seats Inky and Clyde
 * two tiles to either side, so spawning and reviving share these points.
 */
export function seamPx(pair: DualTileCoord): { x: number; y: number } {
  return { x: pair[1].col * TILE_SIZE, y: pair[0].row * TILE_SIZE + TILE_SIZE / 2 };
}

/**
 * The classic arcade maze (28 cols x 36 rows):
 * Rows 0-2: Top text UI (1UP / HIGH SCORE / 2UP)
 * Rows 3-33: Active maze grid
 * Rows 34-35: Bottom text / fruit rack
 */
const CLASSIC_MAP = [
  // 0 - 2 (Top UI rows)
  "                            ",
  "                            ",
  "                            ",
  // 3 - 33 (Active maze)
  "############################",
  "#............##............#",
  "#.####.#####.##.#####.####.#",
  "#o####.#####.##.#####.####o#",
  "#.####.#####.##.#####.####.#",
  "#..........................#",
  "#.####.##.########.##.####.#",
  "#.####.##.########.##.####.#",
  "#......##....##....##......#",
  "######.##### ## #####.######",
  "     #.##### ## #####.#     ",
  "     #.##          ##.#     ",
  "     #.## ###--### ##.#     ",
  "######.## #HHHHHH# ##.######",
  "TTTTTT.   #HHHHHH#   .TTTTTT",
  "######.## #HHHHHH# ##.######",
  "     #.## ######## ##.#     ",
  "     #.##          ##.#     ",
  "     #.## ######## ##.#     ",
  "######.## ######## ##.######",
  "#............##............#",
  "#.####.#####.##.#####.####.#",
  "#.####.#####.##.#####.####.#",
  "#o..##.......  .......##..o#",
  "###.##.##.########.##.##.###",
  "###.##.##.########.##.##.###",
  "#......##....##....##......#",
  "#.##########.##.##########.#",
  "#.##########.##.##########.#",
  "#..........................#",
  "############################",
  // 34 - 35 (Bottom UI rows)
  "                            ",
  "                            ",
];

function parseMapString(map: string[]): TileType[][] {
  return map.map((row) => {
    return row.split("").map((char): TileType => {
      switch (char) {
        case "#":
          return "WALL";
        case ".":
          return "DOT";
        case "o":
          return "ENERGIZER";
        case "-":
          return "GATE";
        case "H":
          return "ENEMY_HOUSE";
        case "T":
          return "TUNNEL";
        default:
          return "EMPTY";
      }
    });
  });
}

/** A maze's data, with its intersections derived from the tiles (plan A4). */
export function getMazeData(): MazeData {
  const maze = buildMaze();
  maze.intersections = deriveIntersections(maze);
  return maze;
}

function buildMaze(): MazeData {
  const scatterTargets = DEFAULT_SCATTER_TARGETS;
  return {
    width: 28,
    height: 36,
    tiles: parseMapString(CLASSIC_MAP),
    playerSpawn: {
      x: 13,
      y: 26,
      dir: "LEFT",
      candidates: DEFAULT_SPAWN_CANDIDATES.PLAYER,
    },
    enemySpawns: {
      BLINKY: {
        x: 13,
        y: 14,
        inHouse: false,
        initialDir: "LEFT",
        candidates: DEFAULT_SPAWN_CANDIDATES.BLINKY,
      },
      PINKY: {
        x: 13,
        y: 17,
        inHouse: true,
        // Waiting enemies: Pinky faces down, Inky and Clyde face up and bob up first, in step
        // (seen on footage of the original.
        initialDir: "DOWN",
        candidates: DEFAULT_SPAWN_CANDIDATES.PINKY,
      },
      INKY: {
        x: 11,
        y: 17,
        inHouse: true,
        initialDir: "UP",
        candidates: DEFAULT_SPAWN_CANDIDATES.INKY,
      },
      CLYDE: {
        x: 15,
        y: 17,
        inHouse: true,
        initialDir: "UP",
        candidates: DEFAULT_SPAWN_CANDIDATES.CLYDE,
      },
    },
    fruitSpawn: {
      candidates: DEFAULT_SPAWN_CANDIDATES.FRUIT,
    },
    scatterTargets: {
      BLINKY: scatterTargets.BLINKY,
      PINKY: scatterTargets.PINKY,
      INKY: scatterTargets.INKY,
      CLYDE: scatterTargets.CLYDE,
    },
    tunnels: [{ y: 17, leftExit: 0, rightExit: 27 }],
    hud: structuredClone(ARCADE_HUD),
    drawLayers: defaultDrawLayers(),
    wallColor: "#2121ff", // Iconic arcade blue neon
    dotColor: "#ffb8ae", // Arcade warm peach/yellow dots
    bgColor: "#000000",
    gateColor: "#ffb8ff",
    specialNoUpTiles: [
      { col: 12, row: 14 },
      { col: 15, row: 14 },
      { col: 12, row: 26 },
      { col: 15, row: 26 },
    ],
  };
}

/** Whether two mazes play and look the same (their layers may have other names). */
export function sameMaze(one: MazeData, other: MazeData): boolean {
  const comparable = ({ drawLayers, ...rest }: MazeData): Record<string, unknown> => ({
    ...rest,
    passes: drawPasses(drawLayersOf({ drawLayers })).map((parts) => [...parts].sort()),
  });
  const [a, b] = [comparable(one), comparable(other)];
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every(
    (key) => JSON.stringify(a[key]) === JSON.stringify(b[key])
  );
}

/** Whether a maze is just like the built-in one, which every build has. */
export function isBuiltInMaze(maze: MazeData): boolean {
  return sameMaze(maze, getMazeData());
}

/** The points of the dot or energizer on a tile: its level's, else the arcade's. */
export function dotPointsAt(
  maze: Pick<MazeData, "dotPoints">,
  tile: keyof typeof DOT_POINTS,
  col: number,
  row: number
): number {
  return maze.dotPoints?.[`${col},${row}`] ?? DOT_POINTS[tile];
}

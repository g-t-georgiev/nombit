/**
 * Mazes as Game Studio 2D levels (the `level` contract, written by the Studio's Levels tool):
 * reading a level into the game's MazeData, and writing a maze as a level (the classic maze's
 * reference file, tests).
 *
 * What a level holds (the names are the contract between the two; see `LEVEL_REQUIREMENTS`):
 * - 28 × 36 cells of 8 pixels (rows 0-2 and 34-35 are the HUD's rows);
 * - a `collision` grid: wall, gate, enemy_house, tunnel, no_up;
 * - a `collectibles` grid: dot, energizer;
 * - entities: one Player (`dir`), four Enemy (`name` BLINKY/PINKY/INKY/CLYDE, `inHouse`, `dir`),
 *   one Fruit, four ScatterTarget (`name` of its enemy). An entity's x, y is its pivot in pixels,
 *   so a spawn on the seam between two tiles (as the arcade's) is exact.
 * - optional level fields `wallColor`, `dotColor`, `gateColor` ("#rrggbb"), and `background`.
 *
 * The walls, dots, energizers, tunnels, no-up tiles, the player's spawn and the scatter targets
 * are free. The enemy house (its door, its inside, the enemies' seats) and the fruit's spot are
 * not yet: the simulation follows the arcade's house logic at fixed places (the door on the seam
 * of columns 13 and 14 at row 14, the seats on row 17, the fruit on row 20), so a level must keep
 * them there, and is refused (with the reason) otherwise.
 */
import {
  type LevelAsset,
  type LevelEntity,
  type LevelGrid,
  cellName,
  validateLevel,
} from "../assets/contracts";
import type { Direction, DualTileCoord, EnemyType, MazeData, TileCoord, TileType } from "../types";
import { MAZE_COLS, MAZE_ROWS, TILE_SIZE } from "./constants";
import { getMazeData, seamPx } from "./mazes";
import { deriveIntersections, validateMaze } from "./mazeAnalysis";

/** What the game needs in a level (also its gs2d.json `requires.level`). */
export const LEVEL_REQUIREMENTS = {
  grids: {
    collision: ["wall", "gate", "enemy_house", "tunnel", "no_up"],
    collectibles: ["dot", "energizer"],
  },
  entities: ["Player", "Enemy", "Fruit", "ScatterTarget"],
} as const;

/** The classic maze's id, for the built-in maze and its reference level file. */
export const CLASSIC_LEVEL_ID = "classic";

const ENEMIES: EnemyType[] = ["BLINKY", "PINKY", "INKY", "CLYDE"];
const DIRECTIONS: Direction[] = ["LEFT", "RIGHT", "UP", "DOWN"];

const COLLISION: Partial<Record<TileType, string>> = {
  WALL: "wall",
  GATE: "gate",
  ENEMY_HOUSE: "enemy_house",
  TUNNEL: "tunnel",
};
const COLLECTIBLE: Partial<Record<TileType, string>> = { DOT: "dot", ENERGIZER: "energizer" };

/** Seam point of a tile pair, in pixels (where the arcade stands an actor). */
const seam = (pair: DualTileCoord) => seamPx(pair);
const tileCenter = (t: TileCoord) => ({
  x: t.col * TILE_SIZE + TILE_SIZE / 2,
  y: t.row * TILE_SIZE + TILE_SIZE / 2,
});
const valuesOf = (names: readonly string[]) =>
  Object.fromEntries(names.map((name, i) => [name, i + 1]));

/** A maze as a level in the Studio's contract (the classic one: its reference file). */
export function levelFromMaze(maze: MazeData, id: string, name: string): LevelAsset {
  const collisionValues = valuesOf(LEVEL_REQUIREMENTS.grids.collision);
  const collectibleValues = valuesOf(LEVEL_REQUIREMENTS.grids.collectibles);
  const noUp = new Set((maze.specialNoUpTiles ?? []).map((t) => `${t.col},${t.row}`));
  const collision: number[] = [];
  const collectibles: number[] = [];
  maze.tiles.forEach((row, r) =>
    row.forEach((tile, c) => {
      const solid = COLLISION[tile];
      collision.push(
        solid ? collisionValues[solid] : noUp.has(`${c},${r}`) ? collisionValues.no_up : 0
      );
      const item = COLLECTIBLE[tile];
      collectibles.push(item ? collectibleValues[item] : 0);
    })
  );
  const entity = (
    type: string,
    entityId: string,
    at: { x: number; y: number },
    fields?: LevelEntity["fields"]
  ): LevelEntity => ({
    type,
    id: entityId,
    layer: "entities",
    x: at.x,
    y: at.y,
    width: 16,
    height: 16,
    ...(fields ? { fields } : {}),
  });
  const entities: LevelEntity[] = [
    entity("Player", "player", seam(maze.playerSpawn.candidates), { dir: maze.playerSpawn.dir }),
    ...ENEMIES.map((type) =>
      entity("Enemy", type.toLowerCase(), seam(maze.enemySpawns[type].candidates), {
        name: type,
        inHouse: maze.enemySpawns[type].inHouse,
        dir: maze.enemySpawns[type].initialDir,
      })
    ),
    entity("Fruit", "fruit", seam(maze.fruitSpawn!.candidates!)),
    ...ENEMIES.map((type) =>
      entity(
        "ScatterTarget",
        `${type.toLowerCase()}-corner`,
        tileCenter(maze.scatterTargets[type]),
        {
          name: type,
        }
      )
    ),
  ];
  return {
    version: 1,
    kind: "level",
    id,
    name,
    tileSize: TILE_SIZE,
    columns: maze.width,
    rows: maze.height,
    background: maze.bgColor,
    grids: {
      collision: { values: collisionValues, cells: collision },
      collectibles: { values: collectibleValues, cells: collectibles },
    },
    entities,
    fields: { wallColor: maze.wallColor, dotColor: maze.dotColor, gateColor: maze.gateColor },
  };
}

/** A level read into a maze, or every reason it can't be played. */
export type MazeFromLevel =
  | { maze: MazeData; errors?: undefined }
  | { maze?: undefined; errors: string[] };

/** Reads a level (the Studio's contract) into the game's maze, checking all it needs. */
export function mazeFromLevel(raw: unknown): MazeFromLevel {
  const check = validateLevel(raw);
  if (!check.valid) return { errors: check.errors };
  const level = raw as LevelAsset;
  const errors: string[] = [];

  if (level.tileSize !== TILE_SIZE || level.columns !== MAZE_COLS || level.rows !== MAZE_ROWS) {
    errors.push(
      `The maze must be ${MAZE_COLS} × ${MAZE_ROWS} cells of ${TILE_SIZE} pixels (it is ${level.columns} × ${level.rows} of ${level.tileSize}).`
    );
    return { errors };
  }
  const grid = (name: keyof typeof LEVEL_REQUIREMENTS.grids): LevelGrid | null => {
    const g = level.grids[name];
    if (!g) {
      errors.push(`The level needs a "${name}" grid.`);
      return null;
    }
    if (g.grid && (g.grid.columns !== MAZE_COLS || g.grid.rows !== MAZE_ROWS)) {
      errors.push(`The "${name}" grid must be the level's own size.`);
      return null;
    }
    const missing = LEVEL_REQUIREMENTS.grids[name].filter((v) => !(v in g.values));
    if (missing.length > 0) {
      errors.push(`The "${name}" grid needs the values: ${missing.join(", ")}.`);
    }
    return g;
  };
  const collision = grid("collision");
  const collectibles = grid("collectibles");
  if (!collision || !collectibles) return { errors };

  // Tiles: the collision grid first (a wall, the door, the house, a tunnel), else what is to eat
  const tiles: TileType[][] = [];
  const specialNoUpTiles: TileCoord[] = [];
  for (let row = 0; row < MAZE_ROWS; row++) {
    const line: TileType[] = [];
    for (let col = 0; col < MAZE_COLS; col++) {
      const solid = cellName(collision, col, row, MAZE_COLS);
      const item = cellName(collectibles, col, row, MAZE_COLS);
      if (solid === "no_up") specialNoUpTiles.push({ col, row });
      line.push(
        solid === "wall"
          ? "WALL"
          : solid === "gate"
            ? "GATE"
            : solid === "enemy_house"
              ? "ENEMY_HOUSE"
              : solid === "tunnel"
                ? "TUNNEL"
                : item === "dot"
                  ? "DOT"
                  : item === "energizer"
                    ? "ENERGIZER"
                    : "EMPTY"
      );
    }
    tiles.push(line);
  }

  // Entities
  const entities = level.entities ?? [];
  const ofType = (type: string) => entities.filter((e) => e.type === type);
  const unknown = [...new Set(entities.map((e) => e.type))].filter(
    (t) => !(LEVEL_REQUIREMENTS.entities as readonly string[]).includes(t)
  );
  if (unknown.length > 0) errors.push(`Unknown entity types: ${unknown.join(", ")}.`);
  const dirOf = (e: LevelEntity, fallback: Direction): Direction => {
    const d = e.fields?.dir;
    if (d === undefined) return fallback;
    if (typeof d === "string" && (DIRECTIONS as string[]).includes(d)) return d as Direction;
    errors.push(`${e.type} "${e.id}": dir must be one of ${DIRECTIONS.join(", ")}.`);
    return fallback;
  };
  /** A spawn on the seam between two tiles: x a multiple of 8, y a tile's centre. */
  const seamPair = (e: LevelEntity): DualTileCoord | null => {
    if (e.x % TILE_SIZE !== 0 || (e.y - TILE_SIZE / 2) % TILE_SIZE !== 0) {
      errors.push(
        `${e.type} "${e.id}" must stand on the seam between two tiles, as on the arcade (x a multiple of ${TILE_SIZE}, y a tile's centre); it is at (${e.x}, ${e.y}).`
      );
      return null;
    }
    const col = e.x / TILE_SIZE;
    const row = (e.y - TILE_SIZE / 2) / TILE_SIZE;
    return [
      { col: col - 1, row },
      { col, row },
    ];
  };
  const one = (type: string): LevelEntity | null => {
    const list = ofType(type);
    if (list.length !== 1)
      errors.push(`The level needs exactly one ${type} (it has ${list.length}).`);
    return list[0] ?? null;
  };
  const byName = (type: string): Partial<Record<EnemyType, LevelEntity>> => {
    const found: Partial<Record<EnemyType, LevelEntity>> = {};
    for (const e of ofType(type)) {
      const name = e.fields?.name;
      if (typeof name !== "string" || !(ENEMIES as string[]).includes(name)) {
        errors.push(`${type} "${e.id}": name must be one of ${ENEMIES.join(", ")}.`);
      } else if (found[name as EnemyType]) {
        errors.push(`More than one ${type} named ${name}.`);
      } else found[name as EnemyType] = e;
    }
    const missing = ENEMIES.filter((n) => !found[n]);
    if (missing.length > 0) errors.push(`The level needs a ${type} for: ${missing.join(", ")}.`);
    return found;
  };

  const classic = getMazeData();
  const player = one("Player");
  const fruit = one("Fruit");
  const enemies = byName("Enemy");
  const corners = byName("ScatterTarget");

  // The house and the fruit stay where the arcade's logic has them (see the header)
  const fixedHouse =
    "The enemy house and the fruit's spot can't move yet (the arcade's house logic is at fixed places)";
  for (let row = 0; row < MAZE_ROWS; row++) {
    for (let col = 0; col < MAZE_COLS; col++) {
      const want = classic.tiles[row][col];
      const have = tiles[row][col];
      if (
        (want === "GATE" || want === "ENEMY_HOUSE" || have === "GATE" || have === "ENEMY_HOUSE") &&
        want !== have
      ) {
        errors.push(`${fixedHouse}: cell (${col}, ${row}) must be ${COLLISION[want] ?? "empty"}.`);
      }
    }
  }
  for (const type of ENEMIES) {
    const e = enemies[type];
    const want = seam(classic.enemySpawns[type].candidates);
    if (e && (e.x !== want.x || e.y !== want.y)) {
      errors.push(`${fixedHouse}: ${type} must start at (${want.x}, ${want.y}).`);
    }
    if (
      e &&
      e.fields?.inHouse !== undefined &&
      e.fields.inHouse !== classic.enemySpawns[type].inHouse
    ) {
      errors.push(
        `${fixedHouse}: ${type} ${classic.enemySpawns[type].inHouse ? "starts" : "doesn't start"} in the house.`
      );
    }
  }
  const fruitAt = seam(classic.fruitSpawn!.candidates!);
  if (fruit && (fruit.x !== fruitAt.x || fruit.y !== fruitAt.y)) {
    errors.push(`${fixedHouse}: the Fruit must be at (${fruitAt.x}, ${fruitAt.y}).`);
  }

  const playerPair = player ? seamPair(player) : null;
  const scatterTargets = {} as Record<EnemyType, TileCoord>;
  for (const type of ENEMIES) {
    const c = corners[type];
    if (!c) continue;
    const col = Math.floor(c.x / TILE_SIZE);
    const row = Math.floor(c.y / TILE_SIZE);
    if (col < 0 || col >= MAZE_COLS || row < 0 || row >= MAZE_ROWS) {
      errors.push(
        `ScatterTarget ${type} must be on the level's cells (it is at (${c.x}, ${c.y})).`
      );
    }
    scatterTargets[type] = { col, row };
  }
  if (errors.length > 0 || !player || !playerPair) return { errors };

  // Tunnels: the rows whose tunnel cells reach both edges
  const tunnels: MazeData["tunnels"] = [];
  for (let row = 0; row < MAZE_ROWS; row++) {
    if (tiles[row][0] === "TUNNEL" && tiles[row][MAZE_COLS - 1] === "TUNNEL") {
      tunnels.push({ y: row, leftExit: 0, rightExit: MAZE_COLS - 1 });
    }
  }
  const color = (key: string, fallback: string) => {
    const v = level.fields?.[key];
    return typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : fallback;
  };

  const maze: MazeData = {
    ...classic,
    tiles,
    playerSpawn: {
      x: playerPair[0].col,
      y: playerPair[0].row,
      dir: dirOf(player, "LEFT"),
      candidates: playerPair,
    },
    enemySpawns: Object.fromEntries(
      ENEMIES.map((type) => [
        type,
        {
          ...classic.enemySpawns[type],
          initialDir: dirOf(enemies[type]!, classic.enemySpawns[type].initialDir),
        },
      ])
    ) as MazeData["enemySpawns"],
    scatterTargets,
    tunnels,
    specialNoUpTiles,
    bgColor: level.background ?? classic.bgColor,
    wallColor: color("wallColor", classic.wallColor),
    dotColor: color("dotColor", classic.dotColor),
    gateColor: color("gateColor", classic.gateColor),
  };
  if (errors.length > 0) return { errors };
  const problems = validateMaze(maze);
  if (problems.length > 0) return { errors: problems.map((p) => `The maze: ${p}.`) };
  maze.intersections = deriveIntersections(maze);
  return { maze };
}

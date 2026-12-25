/**
 * Mazes as Game Studio 2D levels (the `level` contract, written by the Studio's Levels tool):
 * reading a level into the game's MazeData, and writing a maze as a level (the classic maze's
 * reference file, tests).
 *
 * What a level holds (the names are the contract between the two; see `LEVEL_REQUIREMENTS`):
 * - 28 × 36 cells of 8 pixels (rows 0-2 and 34-35 are the HUD's rows);
 * - a `collision` grid: wall, gate, enemy_house, tunnel, no_up;
 * - what is to eat: `Dot` and `Energizer` entities in the middle of their tiles, all on one layer,
 *   with their `points` (an enum of the level's, `P10`, `P50`...; without it the arcade's 10 and
 *   50). Levels made before 2026-12-25 have a `collectibles` grid (dot, energizer) instead;
 * - entities: one Player (`dir`), four Enemy (`name` BLINKY/PINKY/INKY/CLYDE, `inHouse`, `dir`),
 *   one Fruit, four ScatterTarget (`name` of its enemy). An entity's x, y is its pivot in pixels,
 *   so a spawn on the seam between two tiles (as the arcade's) is exact.
 * - optional level fields `wallColor`, `dotColor`, `gateColor` ("#rrggbb"), and `background`.
 *
 * Everything is the level's to place: walls, dots, energizers, tunnels, no-up tiles, the spawns,
 * the scatter targets, the enemy house and the fruit's spot. The house is its gate and
 * enemy_house cells with the enemies waiting in it, and must follow the rules the arcade's house
 * logic needs (enemyHouse.ts: a two-cell door with open maze above it, the seats on one row below
 * it, room inside to bob and to reach the door); Blinky starts outside, the other three inside.
 * The fruit stands on the seam of two corridor tiles. A level that breaks a rule is refused, with
 * every reason.
 */
import {
  type LevelAsset,
  type LevelEntity,
  type LevelGrid,
  cellName,
  validateLevel,
} from "../assets/contracts";
import type { Direction, DualTileCoord, EnemyType, MazeData, TileCoord, TileType } from "../types";
import { DOT_POINTS, MAZE_COLS, MAZE_ROWS, TILE_SIZE } from "./constants";
import { dotPointsAt, getMazeData, seamPx } from "./mazes";
import { deriveIntersections, validateMaze } from "./mazeAnalysis";
import { ARCADE_HUD, HUD_ANCHORS, HUD_ENTITIES, hudOf } from "./hudAnchors";
import {
  COLLECTIBLES_LAYER,
  COLLISION_LAYER,
  type DrawLayers,
  ENTITY_LAYER,
  defaultDrawLayers,
} from "./drawLayers";

/** What the game needs in a level (also its gs2d.json `requires.level`). */
export const LEVEL_REQUIREMENTS = {
  grids: {
    collision: ["wall", "gate", "enemy_house", "tunnel", "no_up"],
  },
  /**
   * What is to eat, the four actors and markers the game needs, then the optional HUD anchors
   * (one type each, hudAnchors.ts).
   */
  entities: [
    "Dot",
    "Energizer",
    "Player",
    "Enemy",
    "Fruit",
    "ScatterTarget",
    ...HUD_ANCHORS.map((name) => HUD_ENTITIES[name].type),
  ],
};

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
/** What is to eat: its entity type, its value in older levels' grid, and its box in pixels. */
const EDIBLE = {
  DOT: { type: "Dot", value: "dot", size: 4 },
  ENERGIZER: { type: "Energizer", value: "energizer", size: TILE_SIZE },
} as const;
type Edible = keyof typeof EDIBLE;
const EDIBLES = Object.keys(EDIBLE) as Edible[];

/** Seam point of a tile pair, in pixels (where the arcade stands an actor). */
const seam = (pair: DualTileCoord) => seamPx(pair);
const tileCenter = (t: TileCoord) => ({
  x: t.col * TILE_SIZE + TILE_SIZE / 2,
  y: t.row * TILE_SIZE + TILE_SIZE / 2,
});
const valuesOf = (names: readonly string[]) =>
  Object.fromEntries(names.map((name, i) => [name, i + 1]));

/** A maze's draw order as a level writes it: every layer the level has, back to front. */
function drawLayersOfMaze(maze: MazeData): string[] {
  const layers = maze.drawLayers ?? defaultDrawLayers();
  // The grid, the scatter targets' layer, and every part's
  const used = new Set([COLLISION_LAYER, ENTITY_LAYER, ...Object.values(layers.parts)]);
  return [
    ...layers.order.filter((l) => used.has(l)),
    ...[...used].filter((l) => !layers.order.includes(l)),
  ];
}

/** A maze as a level in the Studio's contract (the classic one: its reference file). */
export function levelFromMaze(maze: MazeData, id: string, name: string): LevelAsset {
  const collisionValues = valuesOf(LEVEL_REQUIREMENTS.grids.collision);
  const noUp = new Set((maze.specialNoUpTiles ?? []).map((t) => `${t.col},${t.row}`));
  const collision: number[] = [];
  maze.tiles.forEach((row, r) =>
    row.forEach((tile, c) => {
      const solid = COLLISION[tile];
      collision.push(
        solid ? collisionValues[solid] : noUp.has(`${c},${r}`) ? collisionValues.no_up : 0
      );
    })
  );
  const entity = (
    type: string,
    entityId: string,
    at: { x: number; y: number },
    fields?: LevelEntity["fields"],
    size = { width: 16, height: 16 },
    layer = ENTITY_LAYER
  ): LevelEntity => ({
    type,
    id: entityId,
    layer,
    x: at.x,
    y: at.y,
    ...size,
    ...(fields ? { fields } : {}),
  });
  const hud = hudOf(maze);
  const { parts } = maze.drawLayers ?? defaultDrawLayers();
  const toEat = maze.tiles.flatMap((row, r) =>
    row.flatMap((tile, col) => {
      if (tile !== "DOT" && tile !== "ENERGIZER") return [];
      const { type, size } = EDIBLE[tile];
      return entity(
        type,
        `${type.toLowerCase()}-${col}-${r}`,
        tileCenter({ col, row: r }),
        { points: `P${dotPointsAt(maze, tile, col, r)}` },
        { width: size, height: size },
        parts.dots
      );
    })
  );
  const entities: LevelEntity[] = [
    ...toEat,
    entity(
      "Player",
      "player",
      seam(maze.playerSpawn.candidates),
      { dir: maze.playerSpawn.dir },
      undefined,
      parts.player
    ),
    ...ENEMIES.map((type) =>
      entity(
        "Enemy",
        type.toLowerCase(),
        seam(maze.enemySpawns[type].candidates),
        {
          name: type,
          inHouse: maze.enemySpawns[type].inHouse,
          dir: maze.enemySpawns[type].initialDir,
        },
        undefined,
        parts[type]
      )
    ),
    entity("Fruit", "fruit", seam(maze.fruitSpawn!.candidates!), undefined, undefined, parts.fruit),
    ...ENEMIES.map((type) =>
      entity(
        "ScatterTarget",
        `${type.toLowerCase()}-corner`,
        tileCenter(maze.scatterTargets[type]),
        { name: type },
        { width: TILE_SIZE, height: TILE_SIZE } // a target is one cell
      )
    ),
    ...HUD_ANCHORS.map((name) => {
      const { type, cells, tall } = HUD_ENTITIES[name];
      const at = hud[name];
      return entity(
        type,
        name,
        { x: at.x, y: at.y },
        undefined,
        { width: cells * TILE_SIZE, height: (tall ? 2 : 1) * TILE_SIZE },
        parts[name]
      );
    }),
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
    },
    // Back to front: the maze, what is to eat, the actors and markers, the HUD over them
    drawOrder: drawLayersOfMaze(maze),
    entities,
    fields: { wallColor: maze.wallColor, dotColor: maze.dotColor, gateColor: maze.gateColor },
  };
}

/** The points a level's enum value (`P10`) or whole number gives; null when it is neither. */
function pointsOf(value: unknown, arcade: number): number | null {
  if (value === undefined || value === null) return arcade;
  if (typeof value === "number") return Number.isInteger(value) && value >= 0 ? value : null;
  const digits = typeof value === "string" && /^P(\d{1,6})$/.exec(value)?.[1];
  return digits ? Number(digits) : null;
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
  const usable = (name: string, g: LevelGrid, values: readonly string[]): LevelGrid | null => {
    if (g.grid && (g.grid.columns !== MAZE_COLS || g.grid.rows !== MAZE_ROWS)) {
      errors.push(`The "${name}" grid must be the level's own size.`);
      return null;
    }
    const missing = values.filter((v) => !(v in g.values));
    if (missing.length > 0) {
      errors.push(`The "${name}" grid needs the values: ${missing.join(", ")}.`);
    }
    return g;
  };
  const { collision: walls, collectibles: older } = level.grids;
  if (!walls) return { errors: [...errors, 'The level needs a "collision" grid.'] };
  const collision = usable("collision", walls, LEVEL_REQUIREMENTS.grids.collision);
  const collectibles =
    older &&
    usable(
      "collectibles",
      older,
      EDIBLES.map((t) => EDIBLE[t].value)
    );
  if (!collision || collectibles === null) return { errors };

  // Tiles: the collision grid first (a wall, the door, the house, a tunnel), else what is to eat
  // on an older level's grid
  const tiles: TileType[][] = [];
  const specialNoUpTiles: TileCoord[] = [];
  for (let row = 0; row < MAZE_ROWS; row++) {
    const line: TileType[] = [];
    for (let col = 0; col < MAZE_COLS; col++) {
      const solid = cellName(collision, col, row, MAZE_COLS);
      const item = collectibles && cellName(collectibles, col, row, MAZE_COLS);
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

  // What is to eat, each in the middle of a free tile, with the points it gives
  const dotPoints: Record<string, number> = {};
  const eatLayers = new Set<string>(collectibles ? [COLLECTIBLES_LAYER] : []);
  for (const tile of EDIBLES) {
    const { type } = EDIBLE[tile];
    for (const e of ofType(type)) {
      const col = Math.floor(e.x / TILE_SIZE);
      const row = Math.floor(e.y / TILE_SIZE);
      const middle = tileCenter({ col, row });
      const there = tiles[row]?.[col];
      if (e.x !== middle.x || e.y !== middle.y) {
        errors.push(`${type} must stand in the middle of a tile (it is at (${e.x}, ${e.y})).`);
      } else if (there !== "EMPTY") {
        const why = there === undefined ? "off the level" : `on a ${there.toLowerCase()} tile`;
        errors.push(`${type} at tile (${col}, ${row}) is ${why}.`);
      } else {
        tiles[row][col] = tile;
        eatLayers.add(e.layer);
        const points = pointsOf(e.fields?.points, DOT_POINTS[tile]);
        if (points === null) {
          errors.push(
            `${type} at tile (${col}, ${row}): points must be a "P" and a number, such as P${DOT_POINTS[tile]}.`
          );
        } else if (points !== DOT_POINTS[tile]) dotPoints[`${col},${row}`] = points;
      }
    }
  }
  if (eatLayers.size === 0) errors.push("The level needs something to eat: Dot, Energizer.");
  if (eatLayers.size > 1) {
    errors.push(`Dots and energizers must share one layer (${[...eatLayers].join(", ")}).`);
  }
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

  // The enemies: each on a seam; Blinky starts outside, the other three wait in the house (the
  // arcade's release rules count on it). Where the house is comes from its cells and these seats
  // (enemyHouse.ts), and is checked with the rest of the maze below
  const enemySpawns = {} as MazeData["enemySpawns"];
  for (const type of ENEMIES) {
    const e = enemies[type];
    if (!e) continue;
    const pair = seamPair(e);
    const inHouse = type !== "BLINKY";
    if (e.fields?.inHouse !== undefined && e.fields.inHouse !== inHouse) {
      errors.push(
        `${type} ${inHouse ? "must start in" : "must start outside"} the enemy house: on the arcade, Blinky starts outside and Pinky, Inky and Clyde wait inside, and their release rules count on it.`
      );
    }
    if (!pair) continue;
    enemySpawns[type] = {
      x: pair[0].col,
      y: pair[0].row,
      inHouse,
      initialDir: dirOf(e, classic.enemySpawns[type].initialDir),
      candidates: pair,
    };
  }
  const fruitPair = fruit ? seamPair(fruit) : null;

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
  // The screen's texts and HUD: where the level puts them, else the arcade's places
  const hud = structuredClone(ARCADE_HUD);
  for (const name of HUD_ANCHORS) {
    const { type } = HUD_ENTITIES[name];
    const list = ofType(type);
    if (list.length > 1) errors.push(`The level has ${list.length} ${type}; one at most.`);
    const at = list[0];
    if (!at) continue;
    const width = MAZE_COLS * TILE_SIZE;
    const height = MAZE_ROWS * TILE_SIZE;
    if (at.x < 0 || at.x > width || at.y < 0 || at.y > height) {
      errors.push(`${type} must be on the level (it is at (${at.x}, ${at.y})).`);
    }
    hud[name] = { ...hud[name], x: at.x, y: at.y };
  }

  // What is drawn on which layer, in the level's drawOrder (else the game's: the grids, the
  // actors' layers, then the HUD's)
  const drawLayers: DrawLayers = defaultDrawLayers();
  for (const layer of eatLayers) drawLayers.parts.dots = layer;
  if (player) drawLayers.parts.player = player.layer;
  if (fruit) drawLayers.parts.fruit = fruit.layer;
  for (const type of ENEMIES) if (enemies[type]) drawLayers.parts[type] = enemies[type].layer;
  for (const name of HUD_ANCHORS) {
    const at = ofType(HUD_ENTITIES[name].type)[0];
    if (at) drawLayers.parts[name] = at.layer;
  }
  drawLayers.order = level.drawOrder
    ? [...level.drawOrder]
    : [
        ...new Set([
          COLLISION_LAYER,
          drawLayers.parts.dots,
          ...(["player", "fruit", ...ENEMIES] as const).map((p) => drawLayers.parts[p]),
          ...HUD_ANCHORS.map((n) => drawLayers.parts[n]),
        ]),
      ];

  if (errors.length > 0 || !player || !playerPair || !fruitPair) return { errors };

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
    enemySpawns,
    fruitSpawn: { candidates: fruitPair },
    scatterTargets,
    tunnels,
    specialNoUpTiles,
    ...(Object.keys(dotPoints).length > 0 && { dotPoints }),
    hud,
    drawLayers,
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

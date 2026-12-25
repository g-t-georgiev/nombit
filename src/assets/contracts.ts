/**
 * Game Studio 2D's asset contracts for sprites and animations, copied from `@gs2d/contracts`
 * (foundry2d, packages/contracts/src: common.ts, spritesheet.ts, animation.ts, at dca64f1). The
 * package isn't published yet; once it is, import it instead of this copy. Keep the copy as it
 * is (types and validators), so files the Studio's Pixel and Packer tools write load here.
 *
 * - A sprite sheet (`*.sheet.json`, kind "spritesheet"): one image and its named sprites.
 * - An animation (`*.animation.json`, kind "animation"): named clips over one sheet's sprites,
 *   with durations in milliseconds or in frames of `timing.fpsBasis`.
 * - A level (`*.level.json`, kind "level"): named value grids, tile layers and entities
 *   (level.ts, copied at b2d3b71: with `drawOrder`).
 */

// --- common.ts ---------------------------------------------------------------------------------

/** The fields every asset has. */
export interface AssetBase<Kind extends string> {
  /** The contract's version; a game refuses versions it doesn't know. */
  version: 1;
  kind: Kind;
  /** Stable id, how other assets and the game refer to it. */
  id: string;
  /** For people. */
  name: string;
}

/** Ties durations given in frames to a frame rate (e.g. the arcade's 60.606 Hz). */
export interface TimingBasis {
  fpsBasis: number;
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

export const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

export const isInt = (v: unknown, min = 0): v is number =>
  Number.isInteger(v) && (v as number) >= min;

const isFinitePositive = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v) && v > 0;

export const isText = (v: unknown): v is string => typeof v === "string" && v.length > 0;

function checkBase(raw: Record<string, unknown>, kind: string, errors: string[]): void {
  if (raw.version !== 1) errors.push("version must be 1.");
  if (raw.kind !== kind) errors.push(`kind must be "${kind}".`);
  if (!isText(raw.id)) errors.push("id must be a non-empty string.");
  if (!isText(raw.name)) errors.push("name must be a non-empty string.");
}

function checkTiming(raw: unknown, errors: string[]): void {
  if (raw === undefined) return;
  if (!isRecord(raw) || !isFinitePositive(raw.fpsBasis)) {
    errors.push("timing.fpsBasis must be a positive finite number.");
  }
}

function checkPivot(raw: unknown, where: string, errors: string[]): void {
  if (raw === undefined) return;
  const ok =
    isRecord(raw) &&
    typeof raw.x === "number" &&
    typeof raw.y === "number" &&
    Number.isFinite(raw.x) &&
    Number.isFinite(raw.y);
  if (!ok) errors.push(`${where}.pivot must be { x, y } numbers.`);
}

const result = (errors: string[]): ValidationResult => ({ valid: errors.length === 0, errors });

// --- spritesheet.ts ----------------------------------------------------------------------------

/** A sprite sheet: one image and the named sprites on it. */
export interface SpriteSheetAsset extends AssetBase<"spritesheet"> {
  /** The image file, relative to this file. */
  image: string;
  /** The image's size in pixels. */
  width: number;
  height: number;
  /** Pixels of the sheet per pixel of the art (2 for an @2x sheet). Default 1. */
  scale?: number;
  frames: Record<string, SpriteFrame>;
}

export interface SpriteFrame {
  /** The sprite's rectangle on the sheet, with its upright width and height. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Stored turned 90° clockwise (then it covers h × w on the sheet). */
  rotated?: boolean;
  /** Set when transparent edges were trimmed: the untrimmed size and where the stored part sits. */
  source?: { x: number; y: number; w: number; h: number };
  /** The point placed at the sprite's position, 0..1 of the untrimmed size. */
  pivot?: { x: number; y: number };
}

export function validateSpriteSheet(raw: unknown): ValidationResult {
  if (!isRecord(raw)) return result(["A sprite sheet must be a JSON object."]);
  const errors: string[] = [];
  checkBase(raw, "spritesheet", errors);
  if (!isText(raw.image)) errors.push("image must be the image file's name.");
  if (!isInt(raw.width, 1) || !isInt(raw.height, 1)) {
    errors.push("width and height must be positive whole numbers.");
  }
  if (raw.scale !== undefined && !isFinitePositive(raw.scale)) {
    errors.push("scale must be a positive number.");
  }
  if (!isRecord(raw.frames)) {
    errors.push("frames must be an object of named sprites.");
    return result(errors);
  }
  const width = isInt(raw.width, 1) ? raw.width : Infinity;
  const height = isInt(raw.height, 1) ? raw.height : Infinity;
  for (const [name, frame] of Object.entries(raw.frames)) {
    const where = `frames["${name}"]`;
    if (!isRecord(frame)) {
      errors.push(`${where} must be an object.`);
      continue;
    }
    const { x, y, w, h } = frame;
    if (!isInt(x) || !isInt(y) || !isInt(w, 1) || !isInt(h, 1)) {
      errors.push(`${where} needs whole-number x, y, w and h (w and h at least 1).`);
      continue;
    }
    const rotated = frame.rotated === true;
    if (frame.rotated !== undefined && typeof frame.rotated !== "boolean") {
      errors.push(`${where}.rotated must be true or false.`);
    }
    if (x + (rotated ? h : w) > width || y + (rotated ? w : h) > height) {
      errors.push(`${where} lies outside the image.`);
    }
    if (frame.source !== undefined) {
      const s = frame.source;
      const ok =
        isRecord(s) &&
        isInt(s.x) &&
        isInt(s.y) &&
        isInt(s.w, 1) &&
        isInt(s.h, 1) &&
        s.x + w <= s.w &&
        s.y + h <= s.h;
      if (!ok) errors.push(`${where}.source must be the untrimmed size holding the sprite.`);
    }
    checkPivot(frame.pivot, where, errors);
  }
  return result(errors);
}

// --- animation.ts ------------------------------------------------------------------------------

/** Animations over the sprites of one sheet: named clips of frames with their durations. */
export interface AnimationAsset extends AssetBase<"animation"> {
  /** The sprite sheet's id. */
  sheet: string;
  timing?: TimingBasis;
  clips: Record<string, AnimationClip>;
}

export interface AnimationClip {
  frames: AnimationFrame[];
  /** How it repeats. Default "loop". */
  playback?: "loop" | "once" | "pingpong";
}

export interface AnimationFrame {
  /** A sprite's name on the sheet. */
  sprite: string;
  /** How long it shows: milliseconds… */
  ms?: number;
  /** …or frames at `timing.fpsBasis`. */
  frames?: number;
}

const PLAYBACK = ["loop", "once", "pingpong"];

/**
 * Validates an animation file. With `sprites`, the sprite names of its sheet, it also checks
 * that every frame names one of them.
 */
export function validateAnimation(raw: unknown, sprites?: Iterable<string>): ValidationResult {
  if (!isRecord(raw)) return result(["An animation must be a JSON object."]);
  const errors: string[] = [];
  checkBase(raw, "animation", errors);
  if (!isText(raw.sheet)) errors.push("sheet must be the sprite sheet's id.");
  checkTiming(raw.timing, errors);
  const hasFps = isRecord(raw.timing) && isFinitePositive(raw.timing.fpsBasis);
  const known = sprites ? new Set(sprites) : null;
  if (!isRecord(raw.clips)) {
    errors.push("clips must be an object of named clips.");
    return result(errors);
  }
  for (const [name, clip] of Object.entries(raw.clips)) {
    const where = `clips["${name}"]`;
    if (!isRecord(clip) || !Array.isArray(clip.frames) || clip.frames.length === 0) {
      errors.push(`${where} needs at least one frame.`);
      continue;
    }
    if (clip.playback !== undefined && !PLAYBACK.includes(clip.playback as string)) {
      errors.push(`${where}.playback must be one of: ${PLAYBACK.join(", ")}.`);
    }
    clip.frames.forEach((frame: unknown, i) => {
      const at = `${where}.frames[${i}]`;
      if (!isRecord(frame) || !isText(frame.sprite)) {
        errors.push(`${at}.sprite must name a sprite.`);
        return;
      }
      if (known && !known.has(frame.sprite)) {
        errors.push(`${at}.sprite "${frame.sprite}" isn't on the sheet.`);
      }
      const ms = isFinitePositive(frame.ms);
      const frames = isFinitePositive(frame.frames);
      if (ms === frames) errors.push(`${at} needs either ms or frames.`);
      else if (frames && !hasFps) errors.push(`${at}.frames needs timing.fpsBasis.`);
    });
  }
  return result(errors);
}

/** A frame's duration in milliseconds. */
export function frameMs(frame: AnimationFrame, timing?: TimingBasis): number {
  if (frame.ms !== undefined) return frame.ms;
  return ((frame.frames ?? 0) * 1000) / (timing?.fpsBasis ?? 60);
}

// --- level.ts ----------------------------------------------------------------------------------

/**
 * One level: grids of named values (walls, pellets…), tile layers and
 * placed entities with their fields. Written by Levels; a game reads cells
 * by name through each grid's `values`, so renumbering values in the editor
 * never breaks it.
 */
export interface LevelAsset extends AssetBase<"level"> {
  /** Pixels per cell. */
  tileSize: number;
  columns: number;
  rows: number;
  /** Background colour, "#rrggbb". */
  background?: string;
  /** Value grids by layer name. */
  grids: Record<string, LevelGrid>;
  /** Tile layers by name. */
  tiles?: Record<string, LevelTiles>;
  /**
   * The draw order: every grid, tile layer and entity layer by name, back to front (the first is
   * drawn first, under the others; LDtk lists them the other way). Entities take their layer's
   * place; their order within a layer means nothing. Without it, the order is up to the game.
   */
  drawOrder?: string[];
  entities?: LevelEntity[];
  /** The level's own fields (time limit, music…). */
  fields?: Record<string, FieldValue>;
}

export interface LevelGrid {
  /** What each value means: name → value (0 is always empty). */
  values: Record<string, number>;
  /** Row by row, `columns × rows` long (the grid's own size when it has one). */
  cells: number[];
  /** Set when the layer has its own grid: its cell size in pixels and size in cells. */
  grid?: { size: number; columns: number; rows: number };
}

export interface LevelTiles {
  /** The sprite sheet the tiles come from. */
  sheet: string;
  /** Tile sprite names in the sheet, by tile id (cells hold id + 1). */
  tileNames: string[];
  /** Row by row: tile id + 1 (0 empty), flip X in bit 29 and flip Y in bit 30. */
  cells: number[];
  grid?: { size: number; columns: number; rows: number };
}

export type FieldValue =
  | number
  | boolean
  | string
  | null
  | { x: number; y: number }
  | { entity: string; level: string }
  | FieldValue[];

export interface LevelEntity {
  /** Entity type, e.g. "Ghost". */
  type: string;
  /** Stable instance id. */
  id: string;
  /** The layer it is on. */
  layer: string;
  /** Position of its pivot, in pixels. */
  x: number;
  y: number;
  width: number;
  height: number;
  pivot?: { x: number; y: number };
  fields?: Record<string, FieldValue>;
}

const cellsCheck = (
  cells: unknown,
  size: number,
  where: string,
  errors: string[]
): cells is number[] => {
  if (!Array.isArray(cells) || cells.some((c) => !Number.isInteger(c) || c < 0)) {
    errors.push(`${where}.cells must be whole numbers, 0 or more.`);
    return false;
  }
  if (cells.length !== size) errors.push(`${where}.cells must hold ${size} cells.`);
  return true;
};

const gridSize = (raw: unknown, fallback: number, where: string, errors: string[]): number => {
  if (raw === undefined) return fallback;
  if (!isRecord(raw) || !isInt(raw.size, 1) || !isInt(raw.columns, 1) || !isInt(raw.rows, 1)) {
    errors.push(`${where}.grid must be { size, columns, rows } positive whole numbers.`);
    return fallback;
  }
  return raw.columns * raw.rows;
};

export function validateLevel(raw: unknown): ValidationResult {
  if (!isRecord(raw)) return result(["A level must be a JSON object."]);
  const errors: string[] = [];
  checkBase(raw, "level", errors);
  if (!isInt(raw.tileSize, 1) || !isInt(raw.columns, 1) || !isInt(raw.rows, 1)) {
    errors.push("tileSize, columns and rows must be positive whole numbers.");
  }
  const size = isInt(raw.columns, 1) && isInt(raw.rows, 1) ? raw.columns * raw.rows : 0;
  const bg = raw.background;
  if (bg !== undefined && !(typeof bg === "string" && /^#[0-9a-f]{6}$/i.test(bg))) {
    errors.push('background must be "#rrggbb".');
  }
  if (!isRecord(raw.grids)) errors.push("grids must be an object of named grids.");
  else {
    for (const [name, grid] of Object.entries(raw.grids)) {
      const where = `grids["${name}"]`;
      if (!isRecord(grid)) {
        errors.push(`${where} must be an object.`);
        continue;
      }
      const values = isRecord(grid.values) ? Object.values(grid.values) : null;
      if (!values || values.some((v) => !isInt(v, 1))) {
        errors.push(`${where}.values must map names to whole numbers from 1.`);
      } else if (new Set(values).size !== values.length) {
        errors.push(`${where}.values must give every name its own number.`);
      }
      const count = gridSize(grid.grid, size, where, errors);
      if (cellsCheck(grid.cells, count, where, errors) && values) {
        const allowed = new Set([0, ...values]);
        const unknown = [...new Set(grid.cells)].filter((c) => !allowed.has(c));
        if (unknown.length)
          errors.push(`${where}.cells use values without a name: ${unknown.join(", ")}.`);
      }
    }
  }
  if (raw.tiles !== undefined) {
    if (!isRecord(raw.tiles)) errors.push("tiles must be an object of named tile layers.");
    else {
      for (const [name, layer] of Object.entries(raw.tiles)) {
        const where = `tiles["${name}"]`;
        if (!isRecord(layer) || !isText(layer.sheet) || !Array.isArray(layer.tileNames)) {
          errors.push(`${where} needs a sheet and tileNames.`);
          continue;
        }
        const count = gridSize(layer.grid, size, where, errors);
        if (cellsCheck(layer.cells, count, where, errors)) {
          const max = layer.tileNames.length;
          const bad = layer.cells.some((c) => (c & ~((1 << 29) | (1 << 30))) > max);
          if (bad) errors.push(`${where}.cells use tile ids past tileNames.`);
        }
      }
    }
  }
  if (raw.entities !== undefined) {
    if (!Array.isArray(raw.entities)) errors.push("entities must be a list.");
    else {
      const ids = new Set<string>();
      raw.entities.forEach((e: unknown, i) => {
        const where = `entities[${i}]`;
        if (
          !isRecord(e) ||
          !isText(e.type) ||
          !isText(e.id) ||
          !isText(e.layer) ||
          ![e.x, e.y, e.width, e.height].every((n) => typeof n === "number" && Number.isFinite(n))
        ) {
          errors.push(`${where} needs type, id, layer, x, y, width and height.`);
          return;
        }
        if (ids.has(e.id)) errors.push(`${where}.id "${e.id}" is used twice.`);
        ids.add(e.id);
        checkPivot(e.pivot, where, errors);
        if (e.fields !== undefined && !isRecord(e.fields))
          errors.push(`${where}.fields must be an object.`);
      });
    }
  }
  if (raw.drawOrder !== undefined) {
    const layers = raw.drawOrder;
    if (!Array.isArray(layers) || !layers.every(isText)) {
      errors.push("drawOrder must be a list of layer names.");
    } else {
      if (new Set(layers).size !== layers.length)
        errors.push("drawOrder must name each layer once.");
      const named = [
        ...(isRecord(raw.grids) ? Object.keys(raw.grids) : []),
        ...(isRecord(raw.tiles) ? Object.keys(raw.tiles) : []),
        ...(Array.isArray(raw.entities)
          ? raw.entities.map((e: unknown) => (isRecord(e) && isText(e.layer) ? e.layer : ""))
          : []),
      ].filter(Boolean);
      const missing = [...new Set(named)].filter((n) => !layers.includes(n));
      if (missing.length)
        errors.push(`drawOrder must list every layer; missing: ${missing.join(", ")}.`);
    }
  }
  if (raw.fields !== undefined && !isRecord(raw.fields)) errors.push("fields must be an object.");
  return result(errors);
}

/** A grid's cell as its value's name, or `null` when empty. */
export function cellName(
  grid: LevelGrid,
  column: number,
  row: number,
  columns: number
): string | null {
  const value = grid.cells[row * (grid.grid?.columns ?? columns) + column] ?? 0;
  if (value === 0) return null;
  return Object.entries(grid.values).find(([, v]) => v === value)?.[0] ?? null;
}

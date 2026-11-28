/**
 * Game Studio 2D's asset contracts for sprites and animations, copied from `@gs2d/contracts`
 * (foundry2d, packages/contracts/src: common.ts, spritesheet.ts, animation.ts, at dca64f1). The
 * package isn't published yet; once it is, import it instead of this copy. Keep the copy as it
 * is (types and validators), so files the Studio's Pixel and Packer tools write load here.
 *
 * - A sprite sheet (`*.sheet.json`, kind "spritesheet"): one image and its named sprites.
 * - An animation (`*.animation.json`, kind "animation"): named clips over one sheet's sprites,
 *   with durations in milliseconds or in frames of `timing.fpsBasis`.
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

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const isInt = (v: unknown, min = 0): v is number => Number.isInteger(v) && (v as number) >= min;

const isFinitePositive = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v) && v > 0;

const isText = (v: unknown): v is string => typeof v === "string" && v.length > 0;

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

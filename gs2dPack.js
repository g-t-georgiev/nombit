/* oxlint-disable */
// @ts-nocheck
// Written by Game Studio 2D (vp run game:plugin); don't edit, write it again to update.
// Packs the Aseprite drawings beside a .gs2dpack file while the dev server runs.
import { basename, dirname, join, relative, resolve } from "node:path";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
// packages/contracts/src/common.ts
var isRecord$2 = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
var isInt = (v, min = 0) => Number.isInteger(v) && v >= min;
var isText = (v) => typeof v === "string" && v.length > 0;
var result = (errors) => ({
  valid: errors.length === 0,
  errors,
});
// packages/contracts/src/sound.ts
/** Optional parts of the contract a game's engine may not play (`gs2d.json` lists the ones it does). */
var SOUND_FEATURES = ["harmonicWaves", "envelope", "noise"];
// packages/contracts/src/manifest.ts
var KINDS = ["spritesheet", "animation", "level", "sound"];
/** Each kind's file name when the manifest gives none. */
var DEFAULT_FILES = {
  spritesheet: "{id}.sheet.json",
  animation: "{id}.animation.json",
  level: "{id}.level.json",
  sound: "{id}.sound.json",
};
var LDTK_FILE = "{id}.ldtk";
/** The versions a game may read, per kind. */
var VERSIONS = {
  spritesheet: [1],
  animation: [1],
  level: [1, 2],
  sound: [1],
};
var useVersion = (use) => (isRecord$2(use) ? use.version : use);
/** Whether the game reads its levels from LDtk projects. */
var readsLdtk = (manifest) => useVersion(manifest.contracts.level) === 2;
/** The tools that can write each kind (Levels writes its tilesets as sheets). */
var WRITERS = {
  spritesheet: ["pixel", "packer", "levels"],
  animation: ["pixel", "packer"],
  level: ["levels"],
  sound: ["sound"],
};
var KIND_LABELS = {
  spritesheet: "sprite sheets",
  animation: "animations",
  level: "levels",
  sound: "sounds",
};
/** A relative path inside the game's folder: no drive, no leading slash, no "..". */
var isInsidePath = (v) =>
  isText(v) && !/^([a-z]:|[\\/])/i.test(v) && !v.split(/[\\/]/).includes("..");
/** A file name with `{id}` in it and the given ending, without folders. */
var isFilePattern = (v, ending) =>
  isText(v) && v.includes("{id}") && v.endsWith(ending) && !/[\\/]/.test(v);
/** An address of this computer, without a path. */
function isLocalServer(v) {
  if (!isText(v)) return false;
  try {
    const url = new URL(v);
    return (
      /^https?:$/.test(url.protocol) &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
      v.replace(/\/$/, "") === url.origin
    );
  } catch {
    return false;
  }
}
var isNameList = (v) => Array.isArray(v) && v.every(isText) && new Set(v).size === v.length;
function checkPlace(kind, place, ldtk, errors) {
  const where = `assets.${kind}`;
  if (typeof place === "string") {
    if (!isInsidePath(place)) errors.push(`${where} must be a path inside the game's folder.`);
    return;
  }
  if (!isRecord$2(place)) {
    errors.push(`${where} must be a folder, or { dir, file, tools }.`);
    return;
  }
  if (!isInsidePath(place.dir))
    errors.push(`${where}.dir must be a path inside the game's folder.`);
  const ending = ldtk ? ".ldtk" : ".json";
  if (place.file !== void 0 && !isFilePattern(place.file, ending))
    errors.push(`${where}.file must be a file name with {id} in it, ending in ${ending}.`);
  if (place.tools !== void 0) {
    const allowed = ldtk ? [] : WRITERS[kind];
    const bad = Array.isArray(place.tools)
      ? place.tools.filter((t) => !allowed.includes(t))
      : ["(not a list)"];
    if (bad.length)
      errors.push(
        ldtk
          ? `${where}.tools: LDtk writes the .ldtk files, not the studio's tools (${bad.join(", ")}).`
          : `${where}.tools: ${bad.join(", ")} can't write ${KIND_LABELS[kind]} (${allowed.join(", ")} can).`
      );
  }
}
function checkRequirements(raw, errors) {
  if (raw === void 0) return;
  if (!isRecord$2(raw)) {
    errors.push("requires must be an object.");
    return;
  }
  for (const key of Object.keys(raw))
    if (key !== "animation" && key !== "level")
      errors.push(`requires.${key} isn't something a game can require (animation, level).`);
  const { animation, level } = raw;
  if (animation !== void 0 && !(isRecord$2(animation) && isNameList(animation.clips)))
    errors.push("requires.animation.clips must be a list of different clip names.");
  if (level === void 0) return;
  if (!isRecord$2(level)) {
    errors.push("requires.level must be an object.");
    return;
  }
  if (level.grids !== void 0) {
    if (!(isRecord$2(level.grids) && Object.values(level.grids).every(isNameList)))
      errors.push("requires.level.grids must map grid names to lists of value names.");
  }
  if (level.entities !== void 0 && !isNameList(level.entities))
    errors.push("requires.level.entities must be a list of different entity types.");
}
function validateManifest(raw) {
  if (!isRecord$2(raw)) return result(["gs2d.json must be a JSON object."]);
  const errors = [];
  if (raw.version !== 1) errors.push("version must be 1.");
  if (!isText(raw.game)) errors.push("game must be the game's name.");
  if (!isRecord$2(raw.contracts)) errors.push("contracts must list the kinds the game reads.");
  else
    for (const [kind, use] of Object.entries(raw.contracts)) {
      if (!KINDS.includes(kind)) {
        errors.push(`contracts.${kind} isn't a kind the studio writes (${KINDS.join(", ")}).`);
        continue;
      }
      const version = useVersion(use);
      const versions = VERSIONS[kind];
      if (!isInt(version, 1))
        errors.push(`contracts.${kind} must be a version, or { version, features }.`);
      else if (!versions.includes(version))
        errors.push(`contracts.${kind}: the studio knows version ${versions.join(" and ")}.`);
      if (isRecord$2(use) && use.features !== void 0) {
        const allowed = kind === "sound" ? SOUND_FEATURES : [];
        const bad = Array.isArray(use.features)
          ? use.features.filter((f) => !allowed.includes(f))
          : ["(not a list)"];
        if (bad.length)
          errors.push(`contracts.${kind}.features has unknown features: ${bad.join(", ")}.`);
      }
    }
  if (!isRecord$2(raw.assets)) errors.push("assets must say where each kind goes.");
  else
    for (const [kind, place] of Object.entries(raw.assets)) {
      if (!KINDS.includes(kind)) {
        errors.push(`assets.${kind} isn't a kind.`);
        continue;
      }
      checkPlace(
        kind,
        place,
        kind === "level" && isRecord$2(raw.contracts) && useVersion(raw.contracts.level) === 2,
        errors
      );
      if (isRecord$2(raw.contracts) && !(kind in raw.contracts))
        errors.push(`assets.${kind} has no matching contracts.${kind}.`);
    }
  if (raw.workFiles !== void 0 && !isInsidePath(raw.workFiles))
    errors.push("workFiles must be a path inside the game's folder.");
  if (raw.devServer !== void 0 && !isLocalServer(raw.devServer))
    errors.push('devServer must be an address on this computer, like "http://localhost:3000".');
  checkRequirements(raw.requires, errors);
  return result(errors);
}
/** Where a kind is written, with the defaults; `null` when the game doesn't read it. */
function assetPlace(manifest, kind) {
  const place = manifest.assets[kind];
  if (place === void 0 || manifest.contracts[kind] === void 0) return null;
  const given = typeof place === "string" ? { dir: place } : place;
  const ldtk = kind === "level" && readsLdtk(manifest);
  return {
    dir: given.dir.replace(/[\\/]+$/, ""),
    file: given.file ?? (ldtk ? LDTK_FILE : DEFAULT_FILES[kind]),
    tools: ldtk ? [] : (given.tools ?? [...WRITERS[kind]]),
  };
}
/** The path, relative to the game's folder, of the asset `id` of `kind`; `null` when not read. */
function assetPath(manifest, kind, id) {
  const place = assetPlace(manifest, kind);
  if (!place) return null;
  const file = place.file.replaceAll("{id}", id);
  return place.dir ? `${place.dir}/${file}` : file;
}
// packages/atlas/src/raster.ts
function createImage(width, height) {
  return {
    width,
    height,
    data: new Uint8ClampedArray(width * height * 4),
  };
}
/** Nearest-neighbour upscale by an integer factor. */
function scaleImage(image, scale) {
  const s = Math.max(1, Math.floor(scale));
  if (s === 1) return image;
  const out = createImage(image.width * s, image.height * s);
  const src = new Uint32Array(image.data.buffer, image.data.byteOffset, image.width * image.height);
  const dst = new Uint32Array(out.data.buffer);
  for (let y = 0; y < out.height; y++) {
    const sy = Math.floor(y / s) * image.width;
    for (let x = 0; x < out.width; x++) dst[y * out.width + x] = src[sy + Math.floor(x / s)];
  }
  return out;
}
/** Smallest rectangle holding every non-transparent pixel, or `null` if all are transparent. */
function opaqueBounds(image) {
  let minX = image.width;
  let minY = image.height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < image.height; y++)
    for (let x = 0; x < image.width; x++) {
      if (image.data[(y * image.width + x) * 4 + 3] === 0) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  return maxX < 0
    ? null
    : {
        x: minX,
        y: minY,
        width: maxX - minX + 1,
        height: maxY - minY + 1,
      };
}
function cropImage(image, rect) {
  const out = createImage(rect.width, rect.height);
  for (let y = 0; y < rect.height; y++) {
    const start = ((rect.y + y) * image.width + rect.x) * 4;
    out.data.set(image.data.subarray(start, start + rect.width * 4), y * rect.width * 4);
  }
  return out;
}
/** Copies `src` into `dst` at (x, y) (no blending). */
function blit(dst, src, x, y) {
  for (let row = 0; row < src.height; row++) {
    const ty = y + row;
    if (ty < 0 || ty >= dst.height) continue;
    const from = row * src.width * 4;
    const to = (ty * dst.width + x) * 4;
    dst.data.set(src.data.subarray(from, from + src.width * 4), to);
  }
}
/** The image turned 90° clockwise (width and height swap). */
function rotateImageCW(image) {
  const out = createImage(image.height, image.width);
  const src = new Uint32Array(image.data.buffer, image.data.byteOffset, image.width * image.height);
  const dst = new Uint32Array(out.data.buffer);
  for (let y = 0; y < image.height; y++)
    for (let x = 0; x < image.width; x++)
      dst[x * out.width + (out.width - 1 - y)] = src[y * image.width + x];
  return out;
}
/** The image turned 90° counter-clockwise (undoes `rotateImageCW`). */
function rotateImageCCW(image) {
  const out = createImage(image.height, image.width);
  const src = new Uint32Array(image.data.buffer, image.data.byteOffset, image.width * image.height);
  const dst = new Uint32Array(out.data.buffer);
  for (let y = 0; y < image.height; y++)
    for (let x = 0; x < image.width; x++)
      dst[(out.height - 1 - x) * out.width + y] = src[y * image.width + x];
  return out;
}
/** The image with its colours multiplied by alpha, for engines that blend premultiplied. */
function premultiply(image) {
  const out = createImage(image.width, image.height);
  for (let i = 0; i < image.data.length; i += 4) {
    const a = image.data[i + 3];
    for (let c = 0; c < 3; c++) out.data[i + c] = Math.round((image.data[i + c] * a) / 255);
    out.data[i + 3] = a;
  }
  return out;
}
/** Repeats the outermost pixels of the rect `r` of `sheet` outward by `e` pixels (against texture bleeding). */
function extrudeEdges(sheet, r, e) {
  if (e <= 0) return;
  const px = (x, y) => (y * sheet.width + x) * 4;
  const copy = (fx, fy, tx, ty) => {
    if (tx < 0 || ty < 0 || tx >= sheet.width || ty >= sheet.height) return;
    sheet.data.copyWithin(px(tx, ty), px(fx, fy), px(fx, fy) + 4);
  };
  for (let i = 1; i <= e; i++)
    for (let x = r.x; x < r.x + r.width; x++) {
      copy(x, r.y, x, r.y - i);
      copy(x, r.y + r.height - 1, x, r.y + r.height - 1 + i);
    }
  for (let i = 1; i <= e; i++)
    for (let y = r.y - e; y < r.y + r.height + e; y++) {
      copy(r.x, y, r.x - i, y);
      copy(r.x + r.width - 1, y, r.x + r.width - 1 + i, y);
    }
}
/** A fast content hash (FNV-1a over size and pixels), for spotting identical images. */
function imageHash(image) {
  let h = 2166136261 ^ image.width ^ (image.height << 16);
  const words = new Uint32Array(
    image.data.buffer,
    image.data.byteOffset,
    image.width * image.height
  );
  for (let i = 0; i < words.length; i++) {
    h ^= words[i];
    h = Math.imul(h, 16777619);
  }
  return `${image.width}x${image.height}:${(h >>> 0).toString(36)}`;
}
/** Whether two images have the same size and pixels. */
function sameImage(a, b) {
  if (a.width !== b.width || a.height !== b.height) return false;
  for (let i = 0; i < a.data.length; i++) if (a.data[i] !== b.data[i]) return false;
  return true;
}
// packages/atlas/src/pack.ts
var DEFAULT_MAX = 4096;
var nextPow2 = (n) => (n <= 1 ? 1 : 2 ** Math.ceil(Math.log2(n)));
var floorPow2 = (n) => (n < 1 ? 0 : 2 ** Math.floor(Math.log2(n)));
/** One MaxRects bin of a fixed size. */
var MaxRectsBin = class {
  constructor(width, height, heuristic, rotate) {
    this.width = width;
    this.height = height;
    this.heuristic = heuristic;
    this.rotate = rotate;
    this.usedW = 0;
    this.usedH = 0;
    this.free = [
      {
        x: 0,
        y: 0,
        w: width,
        h: height,
      },
    ];
  }
  insert(w, h) {
    let best = null;
    const consider = (rw, rh) => {
      for (const f of this.free) {
        if (rw > f.w || rh > f.h) continue;
        const leftW = f.w - rw;
        const leftH = f.h - rh;
        let s1;
        let s2;
        switch (this.heuristic) {
          case "long-side":
            s1 = Math.max(leftW, leftH);
            s2 = Math.min(leftW, leftH);
            break;
          case "area":
            s1 = f.w * f.h - rw * rh;
            s2 = Math.min(leftW, leftH);
            break;
          case "bottom-left":
            s1 = f.y + rh;
            s2 = f.x;
            break;
          default:
            s1 = Math.min(leftW, leftH);
            s2 = Math.max(leftW, leftH);
        }
        if (!best || s1 < best.s1 || (s1 === best.s1 && s2 < best.s2))
          best = {
            x: f.x,
            y: f.y,
            w: rw,
            h: rh,
            s1,
            s2,
          };
      }
    };
    consider(w, h);
    if (this.rotate && w !== h) consider(h, w);
    if (!best) return null;
    const placed = best;
    this.split(placed);
    this.usedW = Math.max(this.usedW, placed.x + placed.w);
    this.usedH = Math.max(this.usedH, placed.y + placed.h);
    return {
      x: placed.x,
      y: placed.y,
      rotated: placed.w !== w,
    };
  }
  /** Splits every free rectangle the placed one overlaps, then drops contained ones. */
  split(r) {
    const next = [];
    for (const f of this.free) {
      if (r.x >= f.x + f.w || r.x + r.w <= f.x || r.y >= f.y + f.h || r.y + r.h <= f.y) {
        next.push(f);
        continue;
      }
      if (r.x > f.x)
        next.push({
          x: f.x,
          y: f.y,
          w: r.x - f.x,
          h: f.h,
        });
      if (r.x + r.w < f.x + f.w)
        next.push({
          x: r.x + r.w,
          y: f.y,
          w: f.x + f.w - (r.x + r.w),
          h: f.h,
        });
      if (r.y > f.y)
        next.push({
          x: f.x,
          y: f.y,
          w: f.w,
          h: r.y - f.y,
        });
      if (r.y + r.h < f.y + f.h)
        next.push({
          x: f.x,
          y: r.y + r.h,
          w: f.w,
          h: f.y + f.h - (r.y + r.h),
        });
    }
    this.free = next.filter(
      (a, i) =>
        !next.some(
          (b, j) =>
            i !== j &&
            a.x >= b.x &&
            a.y >= b.y &&
            a.x + a.w <= b.x + b.w &&
            a.y + a.h <= b.y + b.h &&
            (a.x !== b.x || a.y !== b.y || a.w !== b.w || a.h !== b.h || j < i)
        )
    );
  }
};
/** Sheet size for the space used: border added, then rounded and squared per the options. */
function sheetSize(usedW, usedH, options) {
  let width = usedW + options.border * 2;
  let height = usedH + options.border * 2;
  if (options.powerOfTwo) {
    width = nextPow2(width);
    height = nextPow2(height);
  }
  if (options.square) width = height = Math.max(width, height);
  return {
    width,
    height,
  };
}
function withDefaults(options) {
  const o = {
    heuristic: "short-side",
    allowRotation: false,
    padding: 0,
    border: 0,
    maxWidth: DEFAULT_MAX,
    maxHeight: DEFAULT_MAX,
    powerOfTwo: false,
    square: false,
    columns: 0,
    ...options,
  };
  o.padding = Math.max(0, Math.floor(o.padding));
  o.border = Math.max(0, Math.floor(o.border));
  o.maxWidth = Math.floor(o.maxWidth);
  o.maxHeight = Math.floor(o.maxHeight);
  if (o.square) o.maxWidth = o.maxHeight = Math.min(o.maxWidth, o.maxHeight);
  if (o.powerOfTwo) {
    o.maxWidth = floorPow2(o.maxWidth);
    o.maxHeight = floorPow2(o.maxHeight);
  }
  return o;
}
var tooBig = (w, h) =>
  /* @__PURE__ */ new Error(`A ${w}×${h} sprite is bigger than the maximum sheet size.`);
/** Inner capacity of a sheet for padded sprites (the last sprite needs no trailing gap). */
var capacity = (max, o) => max - o.border * 2 + o.padding;
/**
 * MaxRects into as few sheets as possible: each sheet starts at the smallest
 * near-square size that could hold the remaining sprites and grows until
 * they fit or it reaches the maximum; what doesn't fit goes on the next.
 */
function packMaxRects(sizes, o) {
  const pad = o.padding;
  const capW = capacity(o.maxWidth, o);
  const capH = capacity(o.maxHeight, o);
  const order = sizes
    .map((s, i) => ({
      i,
      w: s.w + pad,
      h: s.h + pad,
    }))
    .sort((a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h) || b.w * b.h - a.w * a.h);
  for (const s of order)
    if (!((s.w <= capW && s.h <= capH) || (o.allowRotation && s.h <= capW && s.w <= capH)))
      throw tooBig(s.w - pad, s.h - pad);
  /** The space inside the sheet that a `w × h` space rounds up to (never past the maximum). */
  const roundUp = (w, h) => {
    const sheet = sheetSize(w - pad, h - pad, o);
    return {
      w: Math.min(capW, capacity(sheet.width, o)),
      h: Math.min(capH, capacity(sheet.height, o)),
    };
  };
  const bins = [];
  const placements = [];
  let remaining = order;
  while (remaining.length) {
    const area = remaining.reduce((sum, s) => sum + s.w * s.h, 0);
    const narrowest = (s, side) => (o.allowRotation ? Math.min(s.w, s.h) : side);
    let w = Math.max(...remaining.map((s) => narrowest(s, s.w)), Math.ceil(Math.sqrt(area)));
    w = Math.min(capW, w);
    let h = Math.max(...remaining.map((s) => narrowest(s, s.h)), Math.ceil(area / w));
    h = Math.min(capH, h);
    for (;;) {
      const space = roundUp(w, h);
      const bin = new MaxRectsBin(space.w, space.h, o.heuristic, o.allowRotation);
      const placed = [];
      const left = [];
      for (const s of remaining) {
        const at = bin.insert(s.w, s.h);
        if (at)
          placed.push({
            s,
            at,
          });
        else left.push(s);
      }
      const full = w >= capW && h >= capH;
      if (left.length === 0 || full) {
        if (placed.length === 0) throw new Error("A sprite could not be placed.");
        const index = bins.length;
        bins.push(sheetSize(bin.usedW - pad, bin.usedH - pad, o));
        for (const { s, at } of placed)
          placements[s.i] = {
            index: s.i,
            bin: index,
            x: at.x + o.border,
            y: at.y + o.border,
            rotated: at.rotated,
          };
        remaining = left;
        break;
      }
      if (w < capW && (w <= h || h >= capH)) w = Math.min(capW, Math.ceil(w * 1.1) + 1);
      else h = Math.min(capH, Math.ceil(h * 1.1) + 1);
    }
  }
  return {
    bins,
    placements,
  };
}
/** Shelves (rows), tallest sprites first, rows no wider than about the square root of the area. */
function packShelf(sizes, o) {
  const pad = o.padding;
  const capW = capacity(o.maxWidth, o);
  const capH = capacity(o.maxHeight, o);
  const order = sizes
    .map((s, i) => {
      const turnedFits = s.h + pad <= capW && s.w + pad <= capH;
      const uprightFits = s.w + pad <= capW && s.h + pad <= capH;
      const rotated = o.allowRotation && turnedFits && (s.h > s.w || !uprightFits);
      return {
        i,
        w: (rotated ? s.h : s.w) + pad,
        h: (rotated ? s.w : s.h) + pad,
        rotated,
      };
    })
    .sort((a, b) => b.h - a.h || b.w - a.w);
  const area = order.reduce((sum, s) => sum + s.w * s.h, 0);
  const limit = Math.min(
    capW,
    Math.max(...order.map((s) => s.w), Math.ceil(Math.sqrt(area) * 1.1))
  );
  const bins = [];
  const placements = [];
  let bin = 0;
  let x = 0;
  let y = 0;
  let rowH = 0;
  let usedW = 0;
  const close = () => {
    bins.push(sheetSize(usedW - pad, y + rowH - pad, o));
  };
  for (const s of order) {
    if (s.w > capW || s.h > capH) throw tooBig(s.w - pad, s.h - pad);
    if (x > 0 && x + s.w > limit) {
      y += rowH;
      x = 0;
      rowH = 0;
    }
    if (y + s.h > capH) {
      close();
      bin++;
      x = y = rowH = usedW = 0;
    }
    placements[s.i] = {
      index: s.i,
      bin,
      x: x + o.border,
      y: y + o.border,
      rotated: s.rotated,
    };
    x += s.w;
    rowH = Math.max(rowH, s.h);
    usedW = Math.max(usedW, x);
  }
  if (order.length) close();
  return {
    bins,
    placements,
  };
}
/** Uniform cells in input order: a grid, one row, or one column. */
function packCells(sizes, o) {
  const pad = o.padding;
  const cellW = Math.max(...sizes.map((s) => s.w)) + pad;
  const cellH = Math.max(...sizes.map((s) => s.h)) + pad;
  const capW = capacity(o.maxWidth, o);
  const capH = capacity(o.maxHeight, o);
  const fitCols = Math.max(1, Math.floor(capW / cellW));
  const fitRows = Math.max(1, Math.floor(capH / cellH));
  if (cellW > capW || cellH > capH) throw tooBig(cellW - pad, cellH - pad);
  const n = sizes.length;
  let columns =
    o.algorithm === "horizontal"
      ? n
      : o.algorithm === "vertical"
        ? 1
        : o.columns > 0
          ? o.columns
          : Math.ceil(Math.sqrt(n));
  columns = Math.max(1, Math.min(columns, fitCols));
  const rowsPerSheet = o.algorithm === "horizontal" ? 1 : fitRows;
  const perSheet = columns * rowsPerSheet;
  const bins = [];
  const placements = sizes.map((_, i) => {
    const bin = Math.floor(i / perSheet);
    const k = i % perSheet;
    return {
      index: i,
      bin,
      x: o.border + (k % columns) * cellW,
      y: o.border + Math.floor(k / columns) * cellH,
      rotated: false,
    };
  });
  for (let b = 0; b * perSheet < n; b++) {
    const count = Math.min(perSheet, n - b * perSheet);
    const cols = Math.min(columns, count);
    const rows = Math.ceil(count / columns);
    bins.push(sheetSize(cols * cellW - pad, rows * cellH - pad, o));
  }
  return {
    bins,
    placements,
  };
}
/** Packs `sizes` into one or more sheets. */
function pack(sizes, options) {
  if (sizes.length === 0)
    return {
      bins: [],
      placements: [],
    };
  const o = withDefaults(options);
  if (o.algorithm === "maxrects") return packMaxRects(sizes, o);
  if (o.algorithm === "shelf") return packShelf(sizes, o);
  return packCells(sizes, o);
}
// packages/atlas/src/atlas.ts
function prepare(input, trim) {
  const full = input.image;
  if (!trim)
    return {
      image: full,
      offset: {
        x: 0,
        y: 0,
      },
      trimmed: false,
    };
  const bounds = opaqueBounds(full) ?? {
    x: 0,
    y: 0,
    width: 1,
    height: 1,
  };
  const trimmed = bounds.width !== full.width || bounds.height !== full.height;
  return {
    image: trimmed ? cropImage(full, bounds) : full,
    offset: {
      x: bounds.x,
      y: bounds.y,
    },
    trimmed,
  };
}
/** The sheet's size and frames, for the `@gs2d/formats` writers. */
var sheetData = (sheet) => ({
  width: sheet.image.width,
  height: sheet.image.height,
  frames: sheet.frames,
  turn: sheet.turn,
});
/** The sheet enlarged by a whole factor (nearest neighbour), frames included. */
function scaleSheet(sheet, factor) {
  const k = Math.max(1, Math.floor(factor));
  if (k === 1) return sheet;
  return {
    ...sheet,
    image: scaleImage(sheet.image, k),
    frames: sheet.frames.map((f) => ({
      ...f,
      frame: {
        x: f.frame.x * k,
        y: f.frame.y * k,
        w: f.frame.w * k,
        h: f.frame.h * k,
      },
      spriteSourceSize: {
        x: f.spriteSourceSize.x * k,
        y: f.spriteSourceSize.y * k,
        w: f.spriteSourceSize.w * k,
        h: f.spriteSourceSize.h * k,
      },
      sourceSize: {
        w: f.sourceSize.w * k,
        h: f.sourceSize.h * k,
      },
    })),
  };
}
/**
 * Packs sprites into one or more sheets: trims, aliases identical sprites,
 * extrudes edges, packs (see `pack`) and draws the sheets. Frame data uses
 * TexturePacker's conventions: `frame` is the sprite's rectangle with its
 * unrotated width and height; a rotated sprite is stored turned by 90°, so
 * on the sheet it covers `frame.h × frame.w`.
 */
function buildAtlas(inputs, options) {
  if (inputs.length === 0) throw new Error("No sprites to pack.");
  const e = Math.max(0, Math.floor(options.extrude ?? 0));
  const turn = options.turn ?? "cw";
  const turned = turn === "cw" ? rotateImageCW : rotateImageCCW;
  const pieces = [];
  const byHash = /* @__PURE__ */ new Map();
  for (const input of inputs) {
    const piece = prepare(input, options.trim ?? false);
    let aliasOf = -1;
    if (options.alias) {
      const hash = imageHash(piece.image);
      const same = byHash.get(hash) ?? [];
      aliasOf = same.find((i) => sameImage(pieces[i].image, piece.image)) ?? -1;
      if (aliasOf < 0) byHash.set(hash, [...same, pieces.length]);
    }
    pieces.push({
      ...piece,
      aliasOf,
    });
  }
  const unique = pieces.map((_, i) => i).filter((i) => pieces[i].aliasOf < 0);
  const packed = pack(
    unique.map((i) => ({
      w: pieces[i].image.width + e * 2,
      h: pieces[i].image.height + e * 2,
    })),
    options
  );
  const sheets = packed.bins.map((bin) => ({
    image: createImage(bin.width, bin.height),
    frames: [],
    turn,
  }));
  const where = /* @__PURE__ */ new Map();
  let used = 0;
  unique.forEach((pieceIndex, k) => {
    const placement = packed.placements[k];
    const piece = pieces[pieceIndex];
    const image = placement.rotated ? turned(piece.image) : piece.image;
    const x = placement.x + e;
    const y = placement.y + e;
    const sheet = sheets[placement.bin].image;
    blit(sheet, image, x, y);
    extrudeEdges(
      sheet,
      {
        x,
        y,
        width: image.width,
        height: image.height,
      },
      e
    );
    used += image.width * image.height;
    where.set(pieceIndex, {
      bin: placement.bin,
      x,
      y,
      rotated: placement.rotated,
    });
  });
  inputs.forEach((input, i) => {
    const piece = pieces[i];
    const at = where.get(piece.aliasOf >= 0 ? piece.aliasOf : i);
    sheets[at.bin].frames.push({
      filename: input.name,
      frame: {
        x: at.x,
        y: at.y,
        w: piece.image.width,
        h: piece.image.height,
      },
      rotated: at.rotated,
      trimmed: piece.trimmed,
      spriteSourceSize: {
        x: piece.offset.x,
        y: piece.offset.y,
        w: piece.image.width,
        h: piece.image.height,
      },
      sourceSize: {
        w: input.image.width,
        h: input.image.height,
      },
      duration: input.duration ?? 100,
      ...(input.pivot ? { pivot: { ...input.pivot } } : {}),
    });
  });
  const total = sheets.reduce((sum, s) => sum + s.image.width * s.image.height, 0);
  return {
    sheets,
    aliased: pieces.filter((p) => p.aliasOf >= 0).length,
    fillRate: total ? used / total : 0,
  };
}
// packages/core/src/storage/hash.ts
/** Decodes a base64 `data:` URL into its MIME type and bytes. */
function dataUrlToBytes(dataUrl) {
  const match = /^data:([^;,]+)(;base64)?,(.*)$/s.exec(dataUrl);
  if (!match) throw new Error("Not a data URL");
  const [, type, base64, payload] = match;
  if (!base64)
    return {
      type,
      bytes: new TextEncoder().encode(decodeURIComponent(payload)),
    };
  const binary = atob(payload);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return {
    type,
    bytes,
  };
}
// node_modules/.bun/idb@8.0.4/node_modules/idb/build/index.js
var instanceOfAny = (object, constructors) => constructors.some((c) => object instanceof c);
var idbProxyableTypes;
var cursorAdvanceMethods;
function getIdbProxyableTypes() {
  return (
    idbProxyableTypes ||
    (idbProxyableTypes = [IDBIndex, IDBObjectStore, IDBCursor, IDBDatabase, IDBTransaction])
  );
}
function getCursorAdvanceMethods() {
  return (
    cursorAdvanceMethods ||
    (cursorAdvanceMethods = ["advance", "continue", "continuePrimaryKey"].map(
      (method) => IDBCursor.prototype[method]
    ))
  );
}
var transactionDoneMap = /* @__PURE__ */ new WeakMap();
var transformCache = /* @__PURE__ */ new WeakMap();
var reverseTransformCache = /* @__PURE__ */ new WeakMap();
function promisifyRequest(request) {
  const promise = new Promise((resolve, reject) => {
    const unlisten = () => {
      request.removeEventListener("success", success);
      request.removeEventListener("error", error);
    };
    const success = () => {
      resolve(wrap(request.result));
      unlisten();
    };
    const error = () => {
      reject(request.error);
      unlisten();
    };
    request.addEventListener("success", success);
    request.addEventListener("error", error);
  });
  reverseTransformCache.set(promise, request);
  return promise;
}
function cacheDonePromiseForTransaction(tx) {
  if (transactionDoneMap.has(tx)) return;
  const done = new Promise((resolve, reject) => {
    const unlisten = () => {
      tx.removeEventListener("complete", complete);
      tx.removeEventListener("error", error);
      tx.removeEventListener("abort", error);
    };
    const complete = () => {
      resolve();
      unlisten();
    };
    const error = () => {
      reject(tx.error || new DOMException("AbortError", "AbortError"));
      unlisten();
    };
    tx.addEventListener("complete", complete);
    tx.addEventListener("error", error);
    tx.addEventListener("abort", error);
  });
  transactionDoneMap.set(tx, done);
}
var idbProxyTraps = {
  get(target, prop, receiver) {
    if (target instanceof IDBTransaction) {
      if (prop === "done") return transactionDoneMap.get(target);
      if (prop === "store")
        return receiver.objectStoreNames[1]
          ? void 0
          : receiver.objectStore(receiver.objectStoreNames[0]);
    }
    return wrap(target[prop]);
  },
  set(target, prop, value) {
    target[prop] = value;
    return true;
  },
  has(target, prop) {
    if (target instanceof IDBTransaction && (prop === "done" || prop === "store")) return true;
    return prop in target;
  },
};
function replaceTraps(callback) {
  idbProxyTraps = callback(idbProxyTraps);
}
function wrapFunction(func) {
  if (getCursorAdvanceMethods().includes(func))
    return function (...args) {
      func.apply(unwrap(this), args);
      return wrap(this.request);
    };
  return function (...args) {
    return wrap(func.apply(unwrap(this), args));
  };
}
function transformCachableValue(value) {
  if (typeof value === "function") return wrapFunction(value);
  if (value instanceof IDBTransaction) cacheDonePromiseForTransaction(value);
  if (instanceOfAny(value, getIdbProxyableTypes())) return new Proxy(value, idbProxyTraps);
  return value;
}
function wrap(value) {
  if (value instanceof IDBRequest) return promisifyRequest(value);
  if (transformCache.has(value)) return transformCache.get(value);
  const newValue = transformCachableValue(value);
  if (!Object.is(newValue, value)) {
    transformCache.set(value, newValue);
    reverseTransformCache.set(newValue, value);
  }
  return newValue;
}
var unwrap = (value) => reverseTransformCache.get(value);
var readMethods = ["get", "getKey", "getAll", "getAllKeys", "count"];
var writeMethods = ["put", "add", "delete", "clear"];
var cachedMethods = {};
function getMethod(target, prop) {
  if (!(target instanceof IDBDatabase && !(prop in target) && typeof prop === "string")) return;
  if (cachedMethods[prop]) return cachedMethods[prop];
  const targetFuncName = prop.replace(/FromIndex$/, "");
  const useIndex = prop !== targetFuncName;
  const isWrite = writeMethods.includes(targetFuncName);
  if (
    !(targetFuncName in (useIndex ? IDBIndex : IDBObjectStore).prototype) ||
    !(isWrite || readMethods.includes(targetFuncName))
  )
    return;
  const method = async function (storeName, ...args) {
    const tx = this.transaction(storeName, isWrite ? "readwrite" : "readonly");
    let target = tx.store;
    if (useIndex) target = target.index(args.shift());
    return (await Promise.all([target[targetFuncName](...args), isWrite && tx.done]))[0];
  };
  return (cachedMethods[prop] = method);
}
replaceTraps((oldTraps) => ({
  ...oldTraps,
  get: (target, prop, receiver) => getMethod(target, prop) || oldTraps.get(target, prop, receiver),
  has: (target, prop) => !!getMethod(target, prop) || oldTraps.has(target, prop),
}));
var advanceMethodProps = ["advance", "continue", "continuePrimaryKey"];
var methodMap = {};
var advanceResults = /* @__PURE__ */ new WeakMap();
var ittrProxiedCursorToOriginalProxy = /* @__PURE__ */ new WeakMap();
var cursorIteratorTraps = {
  get(target, prop) {
    if (!advanceMethodProps.includes(prop)) return target[prop];
    let cachedFunc = methodMap[prop];
    if (!cachedFunc)
      cachedFunc = methodMap[prop] = function (...args) {
        advanceResults.set(this, ittrProxiedCursorToOriginalProxy.get(this)[prop](...args));
      };
    return cachedFunc;
  },
};
async function* iterate(...args) {
  let cursor = this;
  if (!(cursor instanceof IDBCursor)) cursor = await cursor.openCursor(...args);
  if (!cursor) return;
  cursor = cursor;
  const proxiedCursor = new Proxy(cursor, cursorIteratorTraps);
  ittrProxiedCursorToOriginalProxy.set(proxiedCursor, cursor);
  reverseTransformCache.set(proxiedCursor, unwrap(cursor));
  while (cursor) {
    yield proxiedCursor;
    cursor = await (advanceResults.get(proxiedCursor) || cursor.continue());
    advanceResults.delete(proxiedCursor);
  }
}
function isIteratorProp(target, prop) {
  return (
    (prop === Symbol.asyncIterator &&
      instanceOfAny(target, [IDBIndex, IDBObjectStore, IDBCursor])) ||
    (prop === "iterate" && instanceOfAny(target, [IDBIndex, IDBObjectStore]))
  );
}
replaceTraps((oldTraps) => ({
  ...oldTraps,
  get(target, prop, receiver) {
    if (isIteratorProp(target, prop)) return iterate;
    return oldTraps.get(target, prop, receiver);
  },
  has(target, prop) {
    return isIteratorProp(target, prop) || oldTraps.has(target, prop);
  },
}));
new Uint8Array(new Uint32Array([1]).buffer)[0];
// packages/core/src/utils/zip.ts
/**
 * Minimal ZIP writer: "stored" (uncompressed) entries with UTF-8 names.
 * Used for multi-file exports (frames, spritesheets, per-layer CSV). Images
 * are already compressed, so storing them costs little.
 */
var CRC_TABLE = (() => {
  const table = /* @__PURE__ */ new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 3988292384 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
function crc32(bytes) {
  let crc = 4294967295;
  for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
  return (crc ^ 4294967295) >>> 0;
}
/** Uncompressed ("stored") ZIP archive. Images are already compressed, so this costs little. */
function createZip(entries, date = /* @__PURE__ */ new Date()) {
  const encoder = new TextEncoder();
  const dosTime =
    (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  const dosDate =
    ((Math.max(1980, date.getFullYear()) - 1980) << 9) |
    ((date.getMonth() + 1) << 5) |
    date.getDate();
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const entry of entries) {
    const name = encoder.encode(entry.name);
    const crc = crc32(entry.data);
    const size = entry.data.length;
    const local = new Uint8Array(30 + name.length + size);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 67324752, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 2048, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, name.length, true);
    local.set(name, 30);
    local.set(entry.data, 30 + name.length);
    locals.push(local);
    const central = new Uint8Array(46 + name.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 33639248, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 2048, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    central.set(name, 46);
    centrals.push(central);
    offset += local.length;
  }
  const centralSize = centrals.reduce((n, c) => n + c.length, 0);
  const end = /* @__PURE__ */ new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 101010256, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  const out = new Uint8Array(offset + centralSize + end.length);
  let o = 0;
  for (const part of [...locals, ...centrals, end]) {
    out.set(part, o);
    o += part.length;
  }
  return out;
}
// packages/atlas/src/png.ts
/**
 * PNG encoder (8-bit RGBA). Canvas encoders go through premultiplied alpha,
 * which loses colour precision in nearly transparent pixels; this one keeps
 * every byte. Compression is the platform's `CompressionStream`.
 */
async function deflate(data) {
  const stream = new Blob([data]).stream().pipeThrough(new CompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
function chunk(type, data) {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}
/** Rows with their filter byte; each row takes whichever of none, sub and up looks smallest. */
function filterRows({ width, height, data }) {
  const stride = width * 4;
  const out = new Uint8Array((stride + 1) * height);
  const sub = new Uint8Array(stride);
  const up = new Uint8Array(stride);
  /** Distance from zero of a byte seen as signed (the usual PNG heuristic). */
  const size = (b) => (b < 128 ? b : 256 - b);
  for (let y = 0; y < height; y++) {
    const row = y * stride;
    let noneSum = 0;
    let subSum = 0;
    let upSum = 0;
    for (let i = 0; i < stride; i++) {
      const value = data[row + i];
      sub[i] = value - (i >= 4 ? data[row + i - 4] : 0);
      up[i] = value - (y > 0 ? data[row - stride + i] : 0);
      noneSum += size(value);
      subSum += size(sub[i]);
      upSum += size(up[i]);
    }
    const at = y * (stride + 1);
    if (subSum < noneSum && subSum <= upSum) {
      out[at] = 1;
      out.set(sub, at + 1);
    } else if (upSum < noneSum) {
      out[at] = 2;
      out.set(up, at + 1);
    } else out.set(data.subarray(row, row + stride), at + 1);
  }
  return out;
}
async function encodePng(image) {
  const header = /* @__PURE__ */ new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, image.width);
  view.setUint32(4, image.height);
  header.set([8, 6, 0, 0, 0], 8);
  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", await deflate(filterRows(image))),
    chunk("IEND", /* @__PURE__ */ new Uint8Array()),
  ];
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
/** Samples per pixel, by colour type. */
var SAMPLES = {
  0: 1,
  2: 3,
  3: 1,
  4: 2,
  6: 4,
};
/**
 * PNG decoder for where there is no browser (packing from the command line
 * or a dev server). Every colour type and depth; interlaced images are
 * refused.
 */
async function decodePng(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 33 || view.getUint32(0) !== 2303741511) throw new Error("Not a PNG image.");
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  const depth = bytes[24];
  const type = bytes[25];
  const samples = SAMPLES[type];
  if (!samples || !width || !height) throw new Error("The PNG image is damaged.");
  if (bytes[28] !== 0) throw new Error("Interlaced PNG images can't be read here.");
  const parts = [];
  let palette = /* @__PURE__ */ new Uint8Array();
  let alpha = /* @__PURE__ */ new Uint8Array();
  for (let at = 8; at + 12 <= bytes.length;) {
    const length = view.getUint32(at);
    const name = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    const data = bytes.slice(at + 8, at + 8 + length);
    if (name === "IDAT") parts.push(data);
    else if (name === "PLTE") palette = data;
    else if (name === "tRNS") alpha = data;
    at += 12 + length;
  }
  const stream = new Blob(parts).stream().pipeThrough(new DecompressionStream("deflate"));
  const rows = new Uint8Array(await new Response(stream).arrayBuffer());
  const stride = Math.ceil((width * samples * depth) / 8);
  if (rows.length < (stride + 1) * height) throw new Error("The PNG image is damaged.");
  const step = Math.max(1, (samples * depth) >> 3);
  const out = new Uint8ClampedArray(width * height * 4);
  const key = (i) => (alpha[i * 2] << 8) | alpha[i * 2 + 1];
  let above = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = rows[y * (stride + 1)];
    const row = rows.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= step ? row[i - step] : 0;
      const b = above[i];
      const c = i >= step ? above[i - step] : 0;
      if (filter === 1) row[i] += a;
      else if (filter === 2) row[i] += b;
      else if (filter === 3) row[i] += (a + b) >> 1;
      else if (filter === 4) {
        const [pa, pb, pc] = [Math.abs(b - c), Math.abs(a - c), Math.abs(a + b - 2 * c)];
        row[i] += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
    }
    above = row;
    /** A sample as stored. */
    const raw = (i) => {
      if (depth === 16) return (row[i * 2] << 8) | row[i * 2 + 1];
      if (depth === 8) return row[i];
      const bit = i * depth;
      return (row[bit >> 3] >> (8 - depth - (bit & 7))) & ((1 << depth) - 1);
    };
    const byte = (i) => Math.round((raw(i) * 255) / (2 ** depth - 1));
    for (let x = 0; x < width; x++) {
      const to = (y * width + x) * 4;
      const i = x * samples;
      if (type === 3) {
        const index = raw(i);
        out.set(palette.subarray(index * 3, index * 3 + 3), to);
        out[to + 3] = alpha[index] ?? 255;
        continue;
      }
      const gray = samples < 3;
      for (let k = 0; k < 3; k++) out[to + k] = byte(gray ? i : i + k);
      const colours = gray ? 1 : 3;
      if (samples > colours) out[to + 3] = byte(i + colours);
      else {
        const clear =
          alpha.length > 0 &&
          Array.from({ length: colours }, (_, k) => k).every((k) => raw(i + k) === key(k));
        out[to + 3] = clear ? 0 : 255;
      }
    }
  }
  return {
    width,
    height,
    data: out,
  };
}
// packages/atlas/src/webp.ts
/**
 * Lossless WebP encoder (VP8L, RFC 9649), without a browser: every byte is
 * kept, also the colours of nearly transparent pixels, and every program
 * that packs writes the same file. Pixels are ARGB numbers in here.
 */
/** The format stores sizes in 14 bits. */
var MAX_WEBP_SIDE = 16383;
var BitWriter = class {
  constructor() {
    this.bytes = /* @__PURE__ */ new Uint8Array(65536);
    this.length = 0;
    this.buffer = 0;
    this.used = 0;
  }
  /** Writes the lowest `count` (up to 24) bits, lowest first. */
  put(value, count) {
    this.buffer |= value << this.used;
    this.used += count;
    while (this.used >= 8) {
      if (this.length === this.bytes.length) {
        const bigger = new Uint8Array(this.length * 2);
        bigger.set(this.bytes);
        this.bytes = bigger;
      }
      this.bytes[this.length++] = this.buffer & 255;
      this.buffer >>>= 8;
      this.used -= 8;
    }
  }
  finish() {
    if (this.used > 0) this.put(0, 8 - this.used);
    return this.bytes.subarray(0, this.length);
  }
};
/** Code lengths for how often each symbol occurs, none over `limit`. */
function codeLengths(counts, limit) {
  const lengths = new Uint8Array(counts.length);
  const used = Array.from({ length: counts.length }, (_, i) => i).filter((i) => counts[i] > 0);
  if (used.length === 0) return lengths;
  if (used.length === 1) {
    lengths[used[0]] = 1;
    return lengths;
  }
  for (let least = 1; ; least *= 2) {
    const leaves = used
      .map((symbol) => ({
        weight: Math.max(counts[symbol], least),
        symbol,
      }))
      .sort((a, b) => a.weight - b.weight || a.symbol - b.symbol);
    const joined = [];
    let leaf = 0;
    let join = 0;
    const next = () =>
      join >= joined.length || (leaf < leaves.length && leaves[leaf].weight <= joined[join].weight)
        ? leaves[leaf++]
        : joined[join++];
    for (let i = 1; i < leaves.length; i++) {
      const a = next();
      const b = next();
      joined.push({
        weight: a.weight + b.weight,
        symbol: -1,
        children: [a, b],
      });
    }
    let deepest = 0;
    const stack = [[joined[joined.length - 1], 0]];
    for (let top = stack.pop(); top; top = stack.pop()) {
      const [node, depth] = top;
      if (node.children) stack.push([node.children[0], depth + 1], [node.children[1], depth + 1]);
      else {
        lengths[node.symbol] = depth;
        deepest = Math.max(deepest, depth);
      }
    }
    if (deepest <= limit) return lengths;
  }
}
function codeOf(counts, limit) {
  const lengths = codeLengths(counts, limit);
  const codes = new Uint16Array(lengths.length);
  if (lengths.reduce((n, l) => n + (l > 0 ? 1 : 0), 0) < 2)
    return {
      lengths,
      codes,
      bits: new Uint8Array(lengths.length),
    };
  let code = 0;
  for (let length = 1; length <= limit; length++) {
    for (let symbol = 0; symbol < lengths.length; symbol++) {
      if (lengths[symbol] !== length) continue;
      let reversed = 0;
      for (let i = 0; i < length; i++) reversed |= ((code >> i) & 1) << (length - 1 - i);
      codes[symbol] = reversed;
      code++;
    }
    code <<= 1;
  }
  return {
    lengths,
    codes,
    bits: lengths,
  };
}
/** The order the lengths of the length code are written in. */
var LENGTH_ORDER = [17, 18, 0, 1, 2, 3, 4, 5, 16, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
function writeCode(out, { lengths }) {
  const used = [...lengths.keys()].filter((i) => lengths[i] > 0);
  if (used.length <= 2 && used.every((s) => s < 256)) {
    const [first = 0, second] = used;
    out.put(1, 1);
    out.put(second === void 0 ? 0 : 1, 1);
    out.put(first > 1 ? 1 : 0, 1);
    out.put(first, first > 1 ? 8 : 1);
    if (second !== void 0) out.put(second, 8);
    return;
  }
  const tokens = [];
  let before = 8;
  for (let i = 0; i < lengths.length;) {
    const value = lengths[i];
    let run = 1;
    while (i + run < lengths.length && lengths[i + run] === value) run++;
    i += run;
    if (value === 0) {
      while (run >= 11) {
        const n = Math.min(run, 138);
        tokens.push([18, n - 11, 7]);
        run -= n;
      }
      if (run >= 3) {
        tokens.push([17, run - 3, 3]);
        run = 0;
      }
    } else {
      if (value !== before) {
        tokens.push([value, 0, 0]);
        before = value;
        run--;
      }
      while (run >= 3) {
        const n = Math.min(run, 6);
        tokens.push([16, n - 3, 2]);
        run -= n;
      }
    }
    for (; run > 0; run--) tokens.push([value, 0, 0]);
  }
  const counts = /* @__PURE__ */ new Uint32Array(19);
  for (const [symbol] of tokens) counts[symbol]++;
  const lengthCode = codeOf(counts, 7);
  let size = 19;
  while (size > 4 && lengthCode.lengths[LENGTH_ORDER[size - 1]] === 0) size--;
  out.put(0, 1);
  out.put(size - 4, 4);
  for (let i = 0; i < size; i++) out.put(lengthCode.lengths[LENGTH_ORDER[i]], 3);
  out.put(0, 1);
  for (const [symbol, extra, bits] of tokens) {
    out.put(lengthCode.codes[symbol], lengthCode.bits[symbol]);
    if (bits) out.put(extra, bits);
  }
}
var MIN_MATCH = 3;
var MAX_MATCH = 4096;
var MAX_DISTANCE = (1 << 20) - 120;
/** How many earlier places are tried per pixel. */
var TRIES = 24;
/** A length or a distance: its symbol, and the bits that follow it. */
function prefix(value) {
  if (value <= 4) return [value - 1, 0, 0];
  const d = value - 1;
  const high = 31 - Math.clz32(d);
  const bits = high - 1;
  return [2 * high + ((d >> bits) & 1), d & ((1 << bits) - 1), bits];
}
/** Distances to pixels right beside or above have short codes of their own. */
function distanceCode(distance, width) {
  if (distance === width) return 1;
  if (distance === 1) return 2;
  if (distance === width + 1) return 3;
  if (distance === width - 1) return 4;
  return distance + 120;
}
/** Writes pixels as literals and copies. `main`: the picture itself, not a transform's data. */
function writePixels(out, pixels, width, main) {
  const total = pixels.length;
  const tokens = [];
  const heads = /* @__PURE__ */ new Int32Array(32768).fill(-1);
  const chain = new Int32Array(total);
  const hash = (i) =>
    (Math.imul(pixels[i], 2654435761) ^
      Math.imul(pixels[i + 1], 2246822507) ^
      Math.imul(pixels[i + 2], 3266489909)) >>>
    17;
  const remember = (i) => {
    if (i + MIN_MATCH > total) return;
    const h = hash(i);
    chain[i] = heads[h];
    heads[h] = i;
  };
  const matchAt = (i, from, limit) => {
    let n = 0;
    while (n < limit && pixels[from + n] === pixels[i + n]) n++;
    return n;
  };
  const green = /* @__PURE__ */ new Uint32Array(280);
  const red = /* @__PURE__ */ new Uint32Array(256);
  const blue = /* @__PURE__ */ new Uint32Array(256);
  const alpha = /* @__PURE__ */ new Uint32Array(256);
  const distances = /* @__PURE__ */ new Uint32Array(40);
  for (let i = 0; i < total;) {
    let best = 0;
    let distance = 0;
    if (i + MIN_MATCH <= total) {
      const limit = Math.min(MAX_MATCH, total - i);
      const consider = (from) => {
        if (from < 0) return;
        const n = matchAt(i, from, limit);
        if (n > best) {
          best = n;
          distance = i - from;
        }
      };
      consider(i - width);
      consider(i - 1);
      let from = heads[hash(i)];
      for (let t = 0; t < TRIES && from >= 0 && i - from <= MAX_DISTANCE; t++) {
        if (best >= limit) break;
        consider(from);
        from = chain[from];
      }
    }
    if (best >= MIN_MATCH) {
      const code = distanceCode(distance, width);
      tokens.push(best, code);
      green[256 + prefix(best)[0]]++;
      distances[prefix(code)[0]]++;
      const last = Math.min(best, 64);
      for (let k = 0; k < last; k++) remember(i + k);
      i += best;
    } else {
      const p = pixels[i];
      tokens.push(p, 0);
      alpha[p >>> 24]++;
      red[(p >>> 16) & 255]++;
      green[(p >>> 8) & 255]++;
      blue[p & 255]++;
      remember(i);
      i++;
    }
  }
  const [g, r, b, a, d] = [green, red, blue, alpha, distances].map((c) => codeOf(c, 15));
  out.put(0, 1);
  if (main) out.put(0, 1);
  for (const code of [g, r, b, a, d]) writeCode(out, code);
  const put = (code, symbol) => out.put(code.codes[symbol], code.bits[symbol]);
  for (let t = 0; t < tokens.length; t += 2) {
    const value = tokens[t];
    if (tokens[t + 1] === 0) {
      put(g, (value >>> 8) & 255);
      put(r, (value >>> 16) & 255);
      put(b, value & 255);
      put(a, value >>> 24);
      continue;
    }
    const [length, lengthExtra, lengthBits] = prefix(value);
    put(g, 256 + length);
    if (lengthBits) out.put(lengthExtra, lengthBits);
    const [far, farExtra, farBits] = prefix(tokens[t + 1]);
    put(d, far);
    if (farBits) out.put(farExtra, farBits);
  }
}
/** a - b, channel by channel, wrapping around. */
var subtract = (a, b) =>
  ((((a | 16711935) - (b & 4278255360)) & 4278255360) |
    (((a | 4278255360) - (b & 16711935)) & 16711935)) >>>
  0;
/** Up to 256 colours: a palette and, with 16 or fewer, several pixels in one. */
function writeIndexed(out, pixels, width, height, palette) {
  out.put(1, 1);
  out.put(3, 2);
  out.put(palette.length - 1, 8);
  writePixels(
    out,
    palette.map((c, i) => (i ? subtract(c, palette[i - 1]) : c)),
    palette.length,
    false
  );
  out.put(0, 1);
  const n = palette.length;
  const shift = n <= 2 ? 3 : n <= 4 ? 2 : n <= 16 ? 1 : 0;
  const bits = 8 >> shift;
  const packedWidth = Math.ceil(width / (1 << shift));
  const packed = new Uint32Array(packedWidth * height).fill(4278190080);
  const index = new Map([...palette].map((c, i) => [c, i]));
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const at = y * packedWidth + (x >> shift);
      const place = 8 + (x & ((1 << shift) - 1)) * bits;
      packed[at] = (packed[at] | (index.get(pixels[y * width + x]) << place)) >>> 0;
    }
  writePixels(out, packed, packedWidth, true);
}
/** Up to this many pixels, every way of writing the picture is tried. */
var TRY_ALL = 1 << 20;
var average = (a, b) => (((a ^ b) & 4278124286) >>> 1) + (a & b);
/** Whichever of left and top is nearer to left + top - topLeft. */
function select(left, top, topLeft) {
  let toLeft = 0;
  let toTop = 0;
  for (let s = 0; s < 32; s += 8) {
    const corner = (topLeft >>> s) & 255;
    toLeft += Math.abs(((top >>> s) & 255) - corner);
    toTop += Math.abs(((left >>> s) & 255) - corner);
  }
  return toLeft < toTop ? left : top;
}
function gradient(left, top, topLeft) {
  let out = 0;
  for (let s = 0; s < 32; s += 8) {
    const v = ((left >>> s) & 255) + ((top >>> s) & 255) - ((topLeft >>> s) & 255);
    out |= Math.min(255, Math.max(0, v)) << s;
  }
  return out >>> 0;
}
/** The predictions tried, by their number in the format. */
var PREDICTIONS = [
  [1, (l) => l],
  [2, (_, t) => t],
  [7, (l, t) => average(l, t) >>> 0],
  [11, select],
  [12, gradient],
];
/** Many colours: each pixel as the difference from a guess, chosen block by block. */
function writePredicted(out, argb, width, height) {
  const pixels = argb.map((p) => {
    const g = (p >>> 8) & 255;
    return subtract(p, (g << 16) | g);
  });
  out.put(1, 1);
  out.put(2, 2);
  const size = 4;
  const columns = Math.ceil(width / 16);
  const modes = new Uint32Array(columns * Math.ceil(height / 16));
  const left = new Uint32Array(pixels.length);
  const cost = (p) => {
    let sum = 0;
    for (let s = 0; s < 32; s += 8) {
      const v = (p >>> s) & 255;
      sum += v < 128 ? v : 256 - v;
    }
    return sum;
  };
  for (let block = 0; block < modes.length; block++) {
    const x0 = (block % columns) << size;
    const y0 = Math.floor(block / columns) << size;
    const x1 = Math.min(width, x0 + 16);
    const y1 = Math.min(height, y0 + 16);
    const residual = (guess, i) =>
      subtract(pixels[i], guess(pixels[i - 1], pixels[i - width], pixels[i - width - 1]));
    let best = PREDICTIONS[0];
    let least = Infinity;
    for (const prediction of PREDICTIONS) {
      let sum = 0;
      for (let y = Math.max(1, y0); y < y1 && sum < least; y++)
        for (let x = Math.max(1, x0); x < x1; x++)
          sum += cost(residual(prediction[1], y * width + x));
      if (sum < least) [best, least] = [prediction, sum];
    }
    modes[block] = (4278190080 | (best[0] << 8)) >>> 0;
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const i = y * width + x;
        left[i] =
          i === 0
            ? subtract(pixels[0], 4278190080)
            : y === 0
              ? subtract(pixels[i], pixels[i - 1])
              : x === 0
                ? subtract(pixels[i], pixels[i - width])
                : residual(best[1], i);
      }
  }
  out.put(1, 1);
  out.put(0, 2);
  out.put(2, 3);
  writePixels(out, modes, columns, false);
  out.put(0, 1);
  writePixels(out, left, width, true);
}
function encodeWebp({ width, height, data }) {
  if (Math.max(width, height) > 16383)
    throw new Error(
      `WebP images end at ${MAX_WEBP_SIDE} pixels a side; use PNG or a smaller scale.`
    );
  const pixels = new Uint32Array(width * height);
  const colors = /* @__PURE__ */ new Set();
  let opaque = true;
  for (let i = 0; i < pixels.length; i++) {
    const at = i * 4;
    const p = ((data[at + 3] << 24) | (data[at] << 16) | (data[at + 1] << 8) | data[at + 2]) >>> 0;
    pixels[i] = p;
    if (data[at + 3] !== 255) opaque = false;
    if (colors.size <= 256) colors.add(p);
  }
  const write = (content) => {
    const out = new BitWriter();
    out.put(47, 8);
    out.put(width - 1, 14);
    out.put(height - 1, 14);
    out.put(opaque ? 0 : 1, 1);
    out.put(0, 3);
    content(out);
    return out.finish();
  };
  const plain = (out) => {
    out.put(0, 1);
    writePixels(out, pixels, width, true);
  };
  const predicted = (out) => writePredicted(out, pixels, width, height);
  const palette = Uint32Array.from(colors).sort();
  const indexed = (out) => writeIndexed(out, pixels, width, height, palette);
  const few = palette.length <= 256;
  const body = (
    pixels.length <= TRY_ALL
      ? [...(few ? [indexed] : []), plain, predicted]
      : [few ? indexed : predicted]
  )
    .map(write)
    .reduce((a, b) => (b.length < a.length ? b : a));
  const padded = body.length + (body.length & 1);
  const file = new Uint8Array(20 + padded);
  const view = new DataView(file.buffer);
  const name = (at, text) => {
    for (let i = 0; i < 4; i++) file[at + i] = text.charCodeAt(i);
  };
  name(0, "RIFF");
  view.setUint32(4, 12 + padded, true);
  name(8, "WEBP");
  name(12, "VP8L");
  view.setUint32(16, body.length, true);
  file.set(body, 20);
  return file;
}
// packages/formats/src/gs2d.ts
/**
 * Game Studio 2D's own contracts (roadmap 12.1): a `spritesheet` file, and
 * beside it an `animation` file naming the sheet by id. Sprites are named
 * without the image extension ("walk_0.png" → "walk_0").
 */
var stem$1 = (name) => name.replace(/\.[^./]+$/, "");
/** The sheet's id: its image's name without the extension ("hero@2x.png" → "hero@2x"). */
var contractSheetId = (image) => stem$1(image.split(/[\\/]/).pop() ?? image);
function contractSpriteSheet(sheet, options) {
  const id = contractSheetId(options.image);
  const frames = {};
  for (const f of sheet.frames) {
    const frame = { ...f.frame };
    if (f.rotated) frame.rotated = true;
    if (f.trimmed) {
      const { x, y } = f.spriteSourceSize;
      frame.source = {
        x,
        y,
        w: f.sourceSize.w,
        h: f.sourceSize.h,
      };
    }
    if (f.pivot) frame.pivot = { ...f.pivot };
    frames[stem$1(f.filename)] = frame;
  }
  return {
    version: 1,
    kind: "spritesheet",
    id,
    name: id,
    image: options.image,
    width: sheet.width,
    height: sheet.height,
    ...(options.scale !== 1 && { scale: options.scale }),
    frames,
  };
}
/**
 * The sheet's animations, from its frame tags; `null` without any. The
 * animation has its sheet's id: ids are unique per kind.
 */
function contractAnimation(sheet, options) {
  const tags = options.frameTags ?? [];
  if (!tags.length) return null;
  const id = contractSheetId(options.image);
  const clips = {};
  for (const tag of tags) {
    const frames = sheet.frames.slice(tag.from, tag.to + 1).map((f) => ({
      sprite: stem$1(f.filename),
      ms: Math.max(1, Math.round(f.duration)),
    }));
    if (!frames.length) continue;
    if (tag.direction === "reverse") frames.reverse();
    clips[tag.name] =
      tag.direction === "pingpong"
        ? {
            playback: "pingpong",
            frames,
          }
        : { frames };
  }
  if (!Object.keys(clips).length) return null;
  return {
    version: 1,
    kind: "animation",
    id,
    name: id,
    sheet: id,
    clips,
  };
}
var gs2dSheet = (sheet, options) =>
  `${JSON.stringify(contractSpriteSheet(sheet, options), null, 2)}\n`;
function gs2dAnimation(sheet, options) {
  const animation = contractAnimation(sheet, options);
  return animation && `${JSON.stringify(animation, null, 2)}\n`;
}
// packages/formats/src/sheet.ts
/**
 * Spritesheet data formats for game engines (roadmap item 40). Every writer
 * takes the same placement data, so a format is written once and used by the
 * exporter of Pixel and Packer (Phase 9).
 *
 * Placement uses TexturePacker's field names: `frame` is the rectangle in
 * the sheet, `spriteSourceSize` where that rectangle sits inside the
 * untrimmed `sourceSize`.
 */
/** Every data file `format` writes for one sheet, named `base` + the extension. */
function sheetDataFiles(format, base, sheet, options) {
  const files = [
    {
      name: `${base}${format.extension}`,
      text: format.write(sheet, options),
      mime: format.mime,
    },
  ];
  const companion = format.companion;
  const text = companion?.write(sheet, options);
  if (companion && text)
    files.push({
      name: `${base}${companion.extension}`,
      text,
      mime: companion.mime,
    });
  return files;
}
/** Fails loudly on rotated sprites the format can't describe, rather than writing wrong data. */
function checkRotation(format, sheet, rotation) {
  if (!sheet.frames.some((f) => f.rotated)) return;
  if (!rotation)
    throw new Error(`${format} can't describe rotated sprites; pack without rotation.`);
  if ((sheet.turn ?? "cw") !== rotation)
    throw new Error(`${format} needs rotated sprites turned the other way; pack for that format.`);
}
/** Strips the extension: "walk_0.png" → "walk_0". */
var stem = (name) => name.replace(/\.[^./]+$/, "");
var round = (n) => Math.round(n * 1e3) / 1e3;
var xmlEscape = (text) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** CSS identifiers: letters, digits, `-` and `_`, not starting with a digit. */
var cssName = (text) => {
  const clean = text.replace(/[^A-Za-z0-9_-]+/g, "-");
  return /^[0-9]/.test(clean) ? `_${clean}` : clean;
};
function texturePacker(format) {
  return (sheet, options) => {
    checkRotation("TexturePacker JSON", sheet, "cw");
    const meta = {
      app: "https://github.com/g-t-georgiev/foundry2d",
      version: "1.0",
      image: options.image,
      format: "RGBA8888",
      size: {
        w: sheet.width,
        h: sheet.height,
      },
      scale: String(options.scale),
      frameTags: options.frameTags ?? [],
    };
    const entries = sheet.frames.map(({ pivot, ...frame }) =>
      pivot
        ? {
            ...frame,
            anchor: pivot,
          }
        : frame
    );
    const tags = options.frameTags ?? [];
    const animations = tags.length
      ? {
          animations: Object.fromEntries(
            tags.map((t) => [t.name, sheet.frames.slice(t.from, t.to + 1).map((f) => f.filename)])
          ),
        }
      : {};
    if (format === "array")
      return JSON.stringify(
        {
          frames: entries,
          ...animations,
          meta,
        },
        null,
        2
      );
    const frames = Object.fromEntries(entries.map(({ filename, ...rest }) => [filename, rest]));
    return JSON.stringify(
      {
        frames,
        ...animations,
        meta,
      },
      null,
      2
    );
  };
}
/**
 * Sparrow/Starling `TextureAtlas` XML. Trimmed frames carry `frameX/Y`
 * (negative offset of the trimmed rect) and the untrimmed `frameWidth/Height`.
 * `width` and `height` are the size on the sheet, so a rotated sprite's are
 * swapped; everything else is measured on the upright sprite.
 */
function starlingXml(sheet, options) {
  checkRotation("Starling XML", sheet, "cw");
  const lines = sheet.frames.map((f) => {
    const attrs = [
      `name="${xmlEscape(stem(f.filename))}"`,
      `x="${f.frame.x}"`,
      `y="${f.frame.y}"`,
      `width="${f.rotated ? f.frame.h : f.frame.w}"`,
      `height="${f.rotated ? f.frame.w : f.frame.h}"`,
    ];
    if (f.rotated) attrs.push(`rotated="true"`);
    if (f.trimmed)
      attrs.push(
        `frameX="${-f.spriteSourceSize.x}"`,
        `frameY="${-f.spriteSourceSize.y}"`,
        `frameWidth="${f.sourceSize.w}"`,
        `frameHeight="${f.sourceSize.h}"`
      );
    if (f.pivot)
      attrs.push(
        `pivotX="${round(f.pivot.x * f.sourceSize.w)}"`,
        `pivotY="${round(f.pivot.y * f.sourceSize.h)}"`
      );
    return `  <SubTexture ${attrs.join(" ")}/>`;
  });
  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<TextureAtlas imagePath="${xmlEscape(options.image)}">`,
    ...lines,
    `</TextureAtlas>`,
    "",
  ].join("\n");
}
/** Godot writes floats with a decimal point: 1 → "1.0". */
var godotFloat = (n) => (Number.isInteger(n) ? n.toFixed(1) : String(n));
/**
 * A Godot 4 `SpriteFrames` resource (`.tres`): one `AtlasTexture` per frame
 * and an animation per frame tag (or one "default" animation). Frame
 * durations become relative durations against the shortest frame, whose
 * rate becomes the animation speed. The image path assumes the sheet sits
 * next to the resource.
 */
function godotTres(sheet, options) {
  checkRotation("Godot SpriteFrames", sheet, null);
  const frames = sheet.frames;
  const base = Math.max(1, Math.min(...frames.map((f) => f.duration || 100)));
  const fps = Math.round((1e3 / base) * 1e3) / 1e3;
  const given = options.frameTags;
  const tags = given
    ? [...given]
    : [
        {
          name: "default",
          from: 0,
          to: frames.length - 1,
          direction: "forward",
        },
      ];
  frames.forEach((f, i) => {
    if (tags.some((t) => i >= t.from && i <= t.to)) return;
    tags.push({
      name: stem(f.filename),
      from: i,
      to: i,
      direction: "forward",
    });
  });
  const quoted = (text) => JSON.stringify(text);
  const out = [
    `[gd_resource type="SpriteFrames" load_steps=${frames.length + 2} format=3]`,
    "",
    `[ext_resource type="Texture2D" path="res://${options.image}" id="1_sheet"]`,
    "",
  ];
  frames.forEach((f, i) => {
    const margin = f.trimmed
      ? `\nmargin = Rect2(${f.spriteSourceSize.x}, ${f.spriteSourceSize.y}, ${f.sourceSize.w - f.frame.w}, ${f.sourceSize.h - f.frame.h})`
      : "";
    out.push(
      `[sub_resource type="AtlasTexture" id="AtlasTexture_${i}"]`,
      `atlas = ExtResource("1_sheet")`,
      `region = Rect2(${f.frame.x}, ${f.frame.y}, ${f.frame.w}, ${f.frame.h})${margin}`,
      ""
    );
  });
  const animation = (tag) => {
    const range = [];
    for (let i = tag.from; i <= tag.to; i++) range.push(i);
    return `{\n"frames": [${(tag.direction === "reverse"
      ? range.reverse()
      : tag.direction === "pingpong"
        ? [...range, ...range.slice(1, -1).reverse()]
        : range
    )
      .map((i) => {
        return `{\n"duration": ${godotFloat(Math.round(((frames[i].duration || base) / base) * 1e3) / 1e3)},\n"texture": SubResource("AtlasTexture_${i}")\n}`;
      })
      .join(", ")}],\n"loop": true,\n"name": &${quoted(tag.name)},\n"speed": ${godotFloat(fps)}\n}`;
  };
  out.push("[resource]", `animations = [${tags.map(animation).join(", ")}]`, "");
  return out.join("\n");
}
/**
 * LibGDX `TextureAtlas` text format (the classic layout TexturePacker and
 * gdx-texturepacker write). LibGDX measures `offset` from the bottom-left of
 * the original image. Rotated regions are turned counter-clockwise, and all
 * their sizes and offsets are measured on the upright sprite.
 */
function libgdxAtlas(sheet, options) {
  checkRotation("The LibGDX atlas", sheet, "ccw");
  const out = [
    "",
    options.image,
    `size: ${sheet.width}, ${sheet.height}`,
    "format: RGBA8888",
    "filter: Nearest, Nearest",
    "repeat: none",
  ];
  for (const f of sheet.frames) {
    const offsetY = f.sourceSize.h - f.frame.h - f.spriteSourceSize.y;
    out.push(
      stem(f.filename),
      `  rotate: ${f.rotated}`,
      `  xy: ${f.frame.x}, ${f.frame.y}`,
      `  size: ${f.frame.w}, ${f.frame.h}`,
      `  orig: ${f.sourceSize.w}, ${f.sourceSize.h}`,
      `  offset: ${f.spriteSourceSize.x}, ${offsetY}`,
      "  index: -1"
    );
  }
  return out.join("\n") + "\n";
}
/**
 * CSS sprites: a class per frame with the frame's size and background
 * position. Trimmed frames keep their untrimmed size, with the image
 * shifted by the trim offset, so they line up like the original frames.
 */
function cssSprites(sheet, options) {
  checkRotation("CSS sprites", sheet, null);
  const base = cssName(stem(options.image));
  const rules = sheet.frames.map((f) => {
    const x = f.frame.x - f.spriteSourceSize.x;
    const y = f.frame.y - f.spriteSourceSize.y;
    return [
      `.${base}.${cssName(stem(f.filename))} {`,
      `  width: ${f.sourceSize.w}px;`,
      `  height: ${f.sourceSize.h}px;`,
      `  background-position: ${-x}px ${-y}px;`,
      `}`,
    ].join("\n");
  });
  return [
    `.${base} {`,
    `  display: inline-block;`,
    `  background-image: url("${options.image}");`,
    `  background-repeat: no-repeat;`,
    `  image-rendering: pixelated;`,
    `}`,
    ...rules,
    "",
  ].join("\n");
}
var SHEET_FORMATS = [
  {
    id: "gs2d",
    label: "Game Studio 2D (sheet + animations)",
    readers: "Games with a gs2d.json (the spritesheet and animation contracts)",
    extension: ".sheet.json",
    mime: "application/json",
    rotation: "cw",
    supportsPivot: true,
    write: (sheet, options) => {
      checkRotation("Game Studio 2D", sheet, "cw");
      return gs2dSheet(sheet, options);
    },
    companion: {
      extension: ".animation.json",
      mime: "application/json",
      write: gs2dAnimation,
    },
  },
  {
    id: "json-hash",
    label: "TexturePacker JSON (Hash)",
    readers: "Phaser, PixiJS, Aseprite-style tools",
    extension: ".json",
    mime: "application/json",
    rotation: "cw",
    supportsPivot: true,
    write: texturePacker("hash"),
  },
  {
    id: "json-array",
    label: "TexturePacker JSON (Array)",
    readers: "Phaser, PixiJS",
    extension: ".json",
    mime: "application/json",
    rotation: "cw",
    supportsPivot: true,
    write: texturePacker("array"),
  },
  {
    id: "starling-xml",
    label: "Starling / Sparrow XML",
    readers: "Starling, HaxeFlixel, Phaser (atlasXML, without rotation)",
    extension: ".xml",
    mime: "application/xml",
    rotation: "cw",
    supportsPivot: true,
    write: starlingXml,
  },
  {
    id: "godot-tres",
    label: "Godot SpriteFrames (.tres)",
    readers: "Godot 4 (AnimatedSprite2D)",
    extension: ".tres",
    mime: "text/plain",
    rotation: null,
    supportsPivot: false,
    write: godotTres,
  },
  {
    id: "libgdx-atlas",
    label: "LibGDX atlas",
    readers: "LibGDX TextureAtlas",
    extension: ".atlas",
    mime: "text/plain",
    rotation: "ccw",
    supportsPivot: false,
    write: libgdxAtlas,
  },
  {
    id: "css",
    label: "CSS sprites",
    readers: "Web pages",
    extension: ".css",
    mime: "text/css",
    rotation: null,
    supportsPivot: false,
    write: cssSprites,
  },
];
function sheetFormat(id) {
  const format = SHEET_FORMATS.find((f) => f.id === id);
  if (!format) throw new Error(`Unknown spritesheet format: ${id}`);
  return format;
}
// packages/formats/src/asepriteBlend.ts
/**
 * Aseprite's blend modes with its own integer rounding, so a flattened
 * drawing has the exact colours Aseprite shows. Colours are RGBA bytes; the
 * arithmetic follows its blend functions (MIT-licensed part of its source).
 */
/** a * b / 255, rounded as Aseprite does (also for negative `a`). */
var mul = (a, b) => {
  const t = a * b + 128;
  return ((t >> 8) + t) >> 8;
};
/** a * 255 / b, rounded. */
var div = (a, b) => Math.trunc((a * 255 + (b >> 1)) / b);
var screen = (b, s) => b + s - mul(b, s);
var hardLight = (b, s) => (s < 128 ? mul(b, s << 1) : screen(b, (s << 1) - 255));
/** The modes that treat each channel alone, by their number in the file. */
var CHANNEL = {
  1: mul,
  2: screen,
  3: (b, s) => hardLight(s, b),
  4: Math.min,
  5: Math.max,
  6: (b, s) => (b === 0 ? 0 : b >= 255 - s ? 255 : div(b, 255 - s)),
  7: (b, s) => (b === 255 ? 255 : 255 - b >= s ? 0 : 255 - div(255 - b, s)),
  8: hardLight,
  9: (back, front) => {
    const b = back / 255;
    const s = front / 255;
    const d = b <= 0.25 ? ((16 * b - 12) * b + 4) * b : Math.sqrt(b);
    const r = s <= 0.5 ? b - (1 - 2 * s) * b * (1 - b) : b + (2 * s - 1) * (d - b);
    return Math.trunc(r * 255 + 0.5);
  },
  10: (b, s) => Math.abs(b - s),
  11: (b, s) => b + s - 2 * mul(b, s),
  16: (b, s) => Math.min(255, b + s),
  17: (b, s) => Math.max(0, b - s),
  18: (b, s) => (b === 0 ? 0 : b >= s ? 255 : div(b, s)),
};
var lum = ([r, g, b]) => 0.3 * r + 0.59 * g + 0.11 * b;
var sat = (c) => Math.max(...c) - Math.min(...c);
function withSat(c, s) {
  const min = Math.min(...c);
  const range = Math.max(...c) - min;
  return range > 0 ? c.map((v) => ((v - min) * s) / range) : [0, 0, 0];
}
function withLum(c, l) {
  const d = l - lum(c);
  let out = c.map((v) => v + d);
  const middle = lum(out);
  const min = Math.min(...out);
  const max = Math.max(...out);
  if (min < 0) out = out.map((v) => middle + ((v - middle) * middle) / (middle - min));
  if (max > 1) out = out.map((v) => middle + ((v - middle) * (1 - middle)) / (max - middle));
  return out;
}
/** Hue, saturation, colour and luminosity, which look at the whole colour. */
var WHOLE = {
  12: (b, s) => withLum(withSat(s, sat(b)), lum(b)),
  13: (b, s) => withLum(withSat(b, sat(s)), lum(b)),
  14: (b, s) => withLum(s, lum(b)),
  15: (b, s) => withLum(b, lum(s)),
};
var isBlendMode = (mode) => mode === 0 || mode in CHANNEL || mode in WHOLE;
/** From `from` towards `to` by `amount` (0–255), alpha included. */
function merge(from, to, amount) {
  const alpha = from[3] + mul(to[3] - from[3], amount);
  if (alpha === 0) return [0, 0, 0, 0];
  const mix = (i) =>
    from[3] === 0 ? to[i] : to[3] === 0 ? from[i] : from[i] + mul(to[i] - from[i], amount);
  return [mix(0), mix(1), mix(2), alpha];
}
/** `front` over `back`, its alpha already multiplied by the layer's opacity. */
function over(back, front) {
  const [, , , ba] = back;
  const [, , , sa] = front;
  if (ba === 0) return [...front];
  if (sa === 0) return [...back];
  const alpha = sa + ba - mul(ba, sa);
  const mix = (i) => back[i] + Math.trunc(((front[i] - back[i]) * sa) / alpha);
  return [mix(0), mix(1), mix(2), alpha];
}
/**
 * Draws one pixel over `out[at…at+3]`. `whole` is false in grayscale
 * drawings, where the hue-like modes draw normally.
 */
function blendPixel(out, at, front, opacity, mode, whole = true) {
  const back = [out[at], out[at + 1], out[at + 2], out[at + 3]];
  const source = [front[0], front[1], front[2], mul(front[3], opacity)];
  let result = over(back, source);
  const channel = CHANNEL[mode];
  const all = whole ? WHOLE[mode] : void 0;
  if (back[3] !== 0 && (channel || all)) {
    const unit = (c) => [c[0] / 255, c[1] / 255, c[2] / 255];
    const colour = channel
      ? [0, 1, 2].map((i) => channel(back[i], source[i]))
      : all(unit(back), unit(source)).map((v) => Math.trunc(255 * v));
    const blended = over(back, [colour[0], colour[1], colour[2], source[3]]);
    result = merge(merge(result, blended, back[3]), blended, mul(back[3], source[3]));
  }
  for (let i = 0; i < 4; i++) out[at + i] = result[i];
}
// packages/formats/src/aseprite.ts
/**
 * Reads Aseprite's drawings (`.aseprite`, `.ase`), from its published file
 * description (docs/ase-file-specs.md in its repository). Each frame is
 * flattened as Aseprite shows it.
 */
/** The file can't be read; the message is safe to show. */
var AsepriteError = class extends Error {};
/** All frames together; past this the browser would run out of memory. */
var MAX_PIXELS = 1 << 26;
var Reader = class {
  constructor(bytes) {
    this.bytes = bytes;
    this.at = 0;
    this.byte = () => this.view.getUint8(this.step(1));
    this.word = () => this.view.getUint16(this.step(2), true);
    this.short = () => this.view.getInt16(this.step(2), true);
    this.dword = () => this.view.getUint32(this.step(4), true);
    this.skip = (size) => void this.step(size);
    this.text = () => new TextDecoder().decode(this.take(this.word()));
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }
  step(size) {
    const { at } = this;
    this.at += size;
    return at;
  }
  take(size) {
    const from = this.step(size);
    if (size < 0 || this.at > this.bytes.length) throw new RangeError();
    return this.bytes.subarray(from, this.at);
  }
};
async function inflate(data) {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
/** Reads a drawing. Throws an `AsepriteError` that says what is wrong. */
async function readAseprite(bytes) {
  try {
    return await read(bytes);
  } catch (error) {
    if (error instanceof AsepriteError) throw error;
    throw new AsepriteError("The drawing is damaged or only partly saved.", { cause: error });
  }
}
async function read(bytes) {
  const file = new Reader(bytes);
  if (bytes.length < 128) throw new AsepriteError("Not an Aseprite drawing.");
  const size = file.dword();
  if (file.word() !== 42464) throw new AsepriteError("Not an Aseprite drawing.");
  if (size > bytes.length) throw new RangeError();
  const frameCount = file.word();
  const width = file.word();
  const height = file.word();
  const depth = file.word();
  const flags = file.dword();
  file.at = 28;
  const transparent = file.byte();
  if (!width || !height || !frameCount || ![8, 16, 32].includes(depth)) throw new RangeError();
  if (width * height * frameCount > MAX_PIXELS)
    throw new AsepriteError(`The drawing is too big: ${frameCount} frames of ${width}×${height}.`);
  const layers = [];
  const parents = [];
  const tags = [];
  const cels = [];
  const tilesets = /* @__PURE__ */ new Map();
  const bytesPerPixel = depth / 8;
  const context = {
    cels,
    tilesets,
    bytesPerPixel,
    transparent,
  };
  const frames = [];
  let palette = [];
  file.at = 128;
  for (let f = 0; f < frameCount; f++) {
    const frameEnd = file.at + file.dword();
    if (file.word() !== 61946) throw new RangeError();
    const oldCount = file.word();
    const duration = file.word();
    file.skip(2);
    const chunks = file.dword() || oldCount;
    const frameCels = /* @__PURE__ */ new Map();
    cels.push(frameCels);
    let oldPalette = null;
    let newPalette = false;
    for (let c = 0; c < chunks; c++) {
      const chunkStart = file.at;
      const end = chunkStart + file.dword();
      if (end < chunkStart + 6 || end > bytes.length) throw new RangeError();
      switch (file.word()) {
        case 8196:
          readLayer(file, layers, parents, flags);
          break;
        case 8197: {
          const layer = layers[file.word()];
          if (!layer) throw new RangeError();
          const cel = await readCel(file, end, layer, context);
          if (cel) frameCels.set(layer, cel);
          break;
        }
        case 8216:
          for (let n = file.word(), i = (file.skip(8), 0); i < n; i++) {
            const from = file.word();
            const to = file.word();
            file.skip(13);
            tags.push({
              name: file.text(),
              from,
              to: Math.min(to, frameCount - 1),
            });
          }
          break;
        case 8227: {
          const id = file.dword();
          tilesets.set(id, await readTileset(file, bytesPerPixel));
          break;
        }
        case 8217:
          palette = readPalette(file, palette);
          newPalette = true;
          break;
        case 4:
          oldPalette = readOldPalette(file, palette, 1);
          break;
        case 17:
          oldPalette ??= readOldPalette(file, palette, 255 / 63);
      }
      file.at = end;
    }
    if (oldPalette && !newPalette) palette = oldPalette;
    file.at = Math.max(file.at, frameEnd);
    const draw = {
      width,
      height,
      depth,
      palette,
      transparent,
    };
    frames.push({
      data: flatten(layers, frameCels, draw, (flags & 2) !== 0),
      duration,
    });
  }
  return {
    width,
    height,
    frames,
    tags,
  };
}
function readLayer(file, layers, parents, flags) {
  const bits = file.word();
  const type = file.word();
  const level = file.word();
  file.skip(4);
  const blend = file.word();
  const opacity = file.byte();
  file.skip(3);
  const kind = type === 0 ? "image" : type === 1 ? "group" : "tilemap";
  const counts = kind === "group" ? (flags & 2) !== 0 : (flags & 1) !== 0;
  const layer = {
    visible: (bits & 1) !== 0,
    background: (bits & 8) !== 0,
    reference: (bits & 64) !== 0,
    kind,
    name: file.text(),
    blend: kind === "group" && !counts ? 0 : blend,
    opacity: counts ? opacity : 255,
    parent: level > 0 ? (parents[level - 1] ?? null) : null,
    tileset: kind === "tilemap" ? file.dword() : -1,
  };
  if (!isBlendMode(layer.blend))
    throw new AsepriteError(`The layer "${layer.name}" has a blend mode this reader doesn't know.`);
  parents.length = level;
  parents[level] = layer;
  layers.push(layer);
}
async function readCel(file, end, layer, context) {
  const x = file.short();
  const y = file.short();
  const opacity = file.byte();
  const type = file.word();
  const z = file.short();
  file.skip(5);
  if (type === 1) {
    const source = context.cels[file.word()]?.get(layer);
    return source
      ? {
          ...source,
          z,
        }
      : null;
  }
  if (type !== 0 && type !== 2 && type !== 3)
    throw new AsepriteError(`Unknown kind of cel (${type}).`);
  const width = file.word();
  const height = file.word();
  if (type === 3) {
    const tiles = await readTiles(file, end, layer, width, height, context);
    return (
      tiles && {
        x,
        y,
        opacity,
        z,
        ...tiles,
      }
    );
  }
  const raw = file.take(end - file.at);
  const pixels = type === 2 ? await inflate(raw) : raw;
  if (pixels.length < width * height * context.bytesPerPixel) throw new RangeError();
  return {
    x,
    y,
    opacity,
    z,
    width,
    height,
    pixels,
  };
}
async function readTileset(file, bytesPerPixel) {
  const flags = file.dword();
  const count = file.dword();
  const width = file.word();
  const height = file.word();
  file.skip(16);
  file.text();
  if (flags & 1) file.skip(8);
  const tileset = {
    width,
    height,
    count,
    emptyFirst: (flags & 4) !== 0,
  };
  if (!(flags & 2))
    return {
      ...tileset,
      pixels: null,
    };
  const pixels = await inflate(file.take(file.dword()));
  if (pixels.length < width * height * count * bytesPerPixel) throw new RangeError();
  return {
    ...tileset,
    pixels,
  };
}
/** A tilemap's cel drawn out: its tiles, turned as the map says, as one image. */
async function readTiles(
  file,
  end,
  layer,
  columns,
  rows,
  { tilesets, bytesPerPixel, transparent }
) {
  if (file.word() !== 32) throw new RangeError();
  const [idMask, flipX, flipY, turn] = [file.dword(), file.dword(), file.dword(), file.dword()];
  file.skip(10);
  const map = await inflate(file.take(end - file.at));
  if (map.length < columns * rows * 4) throw new RangeError();
  const cells = new DataView(map.buffer, map.byteOffset, map.byteLength);
  const tileset = tilesets.get(layer.tileset);
  if (!tileset) throw new RangeError();
  if (!tileset.pixels) {
    if (!isShown(layer)) return null;
    throw new AsepriteError(
      `The tiles of the layer "${layer.name}" are in another file, which can't be read from here.`
    );
  }
  const { width: tw, height: th, count, pixels: tiles } = tileset;
  const width = columns * tw;
  const height = rows * th;
  if (width * height > MAX_PIXELS) throw new RangeError();
  const pixels = new Uint8Array(width * height * bytesPerPixel);
  if (bytesPerPixel === 1) pixels.fill(transparent);
  for (let cell = 0; cell < columns * rows; cell++) {
    const tile = cells.getUint32(cell * 4, true);
    const id = (tile & idMask) >>> 0;
    if (id >= count || (id === 0 && tileset.emptyFirst)) continue;
    const left = (cell % columns) * tw;
    const top = Math.floor(cell / columns) * th;
    for (let y = 0; y < th; y++)
      for (let x = 0; x < tw; x++) {
        let u = tile & flipX ? tw - 1 - x : x;
        let v = tile & flipY ? th - 1 - y : y;
        if (tile & turn) [u, v] = [v, u];
        if (u >= tw || v >= th) continue;
        const from = ((id * th + v) * tw + u) * bytesPerPixel;
        const to = ((top + y) * width + left + x) * bytesPerPixel;
        for (let b = 0; b < bytesPerPixel; b++) pixels[to + b] = tiles[from + b];
      }
  }
  return {
    width,
    height,
    pixels,
  };
}
function readPalette(file, before) {
  const size = file.dword();
  const first = file.dword();
  const last = file.dword();
  file.skip(8);
  if (size > 65536 || last >= size) throw new RangeError();
  const palette = Array.from({ length: size }, (_, i) => before[i] ?? [0, 0, 0, 255]);
  for (let i = first; i <= last; i++) {
    const named = (file.word() & 1) !== 0;
    palette[i] = [file.byte(), file.byte(), file.byte(), file.byte()];
    if (named) file.text();
  }
  return palette;
}
function readOldPalette(file, before, scale) {
  const palette = [...before];
  let at = 0;
  for (let packets = file.word(); packets > 0; packets--) {
    at += file.byte();
    const count = file.byte() || 256;
    const value = () => Math.round(file.byte() * scale);
    for (let i = 0; i < count; i++) palette[at++] = [value(), value(), value(), 255];
  }
  return palette;
}
/** Whether a layer is drawn: it and every group around it are visible. */
function isShown(layer) {
  for (let l = layer; l; l = l.parent) if (!l.visible) return false;
  return !layer.reference;
}
function flatten(layers, cels, canvas, groupsFirst) {
  const drawGroup = (parent) => {
    const out = new Uint8ClampedArray(canvas.width * canvas.height * 4);
    const items = (groupsFirst ? layers.filter((l) => l.parent === parent) : layers)
      .map((layer, index) => ({
        layer,
        index,
        z: cels.get(layer)?.z ?? 0,
      }))
      .filter(({ layer }) => isShown(layer) && (groupsFirst || layer.kind !== "group"))
      .sort((a, b) => a.index + a.z - (b.index + b.z) || a.z - b.z);
    for (const { layer } of items)
      if (layer.kind === "group") {
        const group = drawGroup(layer);
        const gray = canvas.depth === 16;
        for (let at = 0; at < out.length; at += 4) {
          if (group[at + 3] === 0) continue;
          const pixel = [group[at], group[at + 1], group[at + 2], group[at + 3]];
          blendPixel(out, at, pixel, layer.opacity, layer.blend, !gray);
        }
      } else {
        const cel = cels.get(layer);
        if (cel) drawCel(out, layer, cel, canvas);
      }
    return out;
  };
  return drawGroup(null);
}
function drawCel(out, layer, cel, canvas) {
  const { depth, palette } = canvas;
  const { pixels } = cel;
  const opacity = mul(cel.opacity, layer.opacity);
  const pixel = (i) => {
    if (depth === 32) return pixels.subarray(i * 4, i * 4 + 4);
    if (depth === 16) {
      const v = pixels[i * 2];
      return [v, v, v, pixels[i * 2 + 1]];
    }
    const index = pixels[i];
    if (index === canvas.transparent && !layer.background) return null;
    return palette[index] ?? null;
  };
  const left = Math.max(0, cel.x);
  const right = Math.min(canvas.width, cel.x + cel.width);
  const bottom = Math.min(canvas.height, cel.y + cel.height);
  for (let y = Math.max(0, cel.y); y < bottom; y++)
    for (let x = left; x < right; x++) {
      const front = pixel((y - cel.y) * cel.width + x - cel.x);
      if (!front || front[3] === 0) continue;
      blendPixel(out, (y * canvas.width + x) * 4, front, opacity, layer.blend, depth !== 16);
    }
}
// apps/packer/src/model/animations.ts
/** "walk_01", "walk-1", "walk (1)", "run/1" and "walk1": the part before the number, and the number. */
var NUMBERED = /^(.*?)[\s_\-./]*\(?(\d+)\)?$/;
/**
 * Sequences among sprite names: names that only differ in a trailing number,
 * two or more of them. Numbers order the frames; gaps are fine.
 */
function detectAnimations(names) {
  const groups = /* @__PURE__ */ new Map();
  for (const name of names) {
    const match = NUMBERED.exec(name);
    if (!match) continue;
    const base = match[1] || "animation";
    const group = groups.get(base);
    const frame = {
      name,
      number: Number(match[2]),
    };
    if (group) group.push(frame);
    else groups.set(base, [frame]);
  }
  return [...groups]
    .filter(([, frames]) => frames.length > 1)
    .map(([name, frames]) => ({
      name,
      frames: frames.sort((a, b) => a.number - b.number).map((f) => f.name),
    }));
}
/**
 * Names in packing order: as listed, but with each animation's frames
 * together (data formats describe animations as frame ranges).
 */
function packOrder(names, animations) {
  const animationOf = new Map(animations.flatMap((a) => a.frames.map((f) => [f, a])));
  const done = /* @__PURE__ */ new Set();
  return names.flatMap((name) => {
    const animation = animationOf.get(name);
    if (!animation) return [name];
    if (done.has(animation)) return [];
    done.add(animation);
    return animation.frames;
  });
}
/**
 * The animations as frame ranges of one sheet (`frames`: its sprite names in
 * order). Animations that aren't completely on this sheet are left out.
 */
function frameTags(frames, animations) {
  const index = new Map(frames.map((name, i) => [name, i]));
  return animations.flatMap((a) => {
    const from = index.get(a.frames[0]);
    if (from === void 0) return [];
    const together = a.frames.every((name, i) => index.get(name) === from + i);
    const to = from + a.frames.length - 1;
    return together
      ? [
          {
            name: a.name,
            from,
            to,
            direction: "forward",
          },
        ]
      : [];
  });
}
// apps/packer/src/model/settings.ts
var DEFAULT_SETTINGS = {
  algorithm: "maxrects",
  heuristic: "short-side",
  allowRotation: false,
  padding: 2,
  border: 0,
  extrude: 0,
  trim: true,
  alias: true,
  maxWidth: 2048,
  maxHeight: 2048,
  powerOfTwo: false,
  square: false,
  columns: 0,
  dataFormat: "json-hash",
  imageFormat: "png",
  premultiply: false,
  scales: [1],
  animations: true,
  fps: 10,
  drawings: false,
};
var ALGORITHMS = ["maxrects", "shelf", "grid", "horizontal", "vertical"];
var HEURISTICS = ["short-side", "long-side", "area", "bottom-left"];
var SCALES = [1, 2, 3, 4];
/** Canvas sides past this fail in some browsers. */
var MAX_SHEET_SIDE = 8192;
var LIMITS = {
  padding: [0, 256],
  border: [0, 256],
  extrude: [0, 64],
  maxWidth: [1, MAX_SHEET_SIDE],
  maxHeight: [1, MAX_SHEET_SIDE],
  columns: [0, 4096],
  fps: [1, 60],
};
var isRecord$1 = (v) => typeof v === "object" && v !== null;
/** Settings from untrusted data (a file or a form): bad or missing values keep `base`'s. */
function parseSettings(raw, base = DEFAULT_SETTINGS) {
  const r = isRecord$1(raw) ? raw : {};
  const bool = (key) => (typeof r[key] === "boolean" ? r[key] : base[key]);
  const scales = Array.isArray(r.scales) ? SCALES.filter((s) => r.scales.includes(s)) : [];
  const int = (key) => {
    const value = r[key];
    if (typeof value !== "number" || !Number.isFinite(value)) return base[key];
    const [min, max] = LIMITS[key];
    return Math.min(max, Math.max(min, Math.round(value)));
  };
  const one = (key, allowed, fallback) => allowed.find((a) => a === r[key]) ?? fallback;
  return {
    algorithm: one("algorithm", ALGORITHMS, base.algorithm),
    heuristic: one("heuristic", HEURISTICS, base.heuristic),
    allowRotation: bool("allowRotation"),
    padding: int("padding"),
    border: int("border"),
    extrude: int("extrude"),
    trim: bool("trim"),
    alias: bool("alias"),
    maxWidth: int("maxWidth"),
    maxHeight: int("maxHeight"),
    powerOfTwo: bool("powerOfTwo"),
    square: bool("square"),
    columns: int("columns"),
    dataFormat: one("dataFormat", [...SHEET_FORMATS.map((f) => f.id), "none"], base.dataFormat),
    imageFormat: one("imageFormat", ["png", "webp"], base.imageFormat),
    premultiply: bool("premultiply"),
    scales: scales.length ? scales : base.scales,
    animations: bool("animations"),
    fps: int("fps"),
    drawings: bool("drawings"),
  };
}
/**
 * Why sprites can't be rotated with these settings, or `null` when they can.
 * The choice itself is kept, so it comes back with a format that allows it.
 */
function rotationBlocked(settings) {
  if (settings.algorithm !== "maxrects" && settings.algorithm !== "shelf")
    return "Strips and grids keep sprites upright.";
  const format = SHEET_FORMATS.find((f) => f.id === settings.dataFormat);
  return format && !format.rotation ? `${format.label} can't describe rotation.` : null;
}
/** The engine's options for these settings. */
function atlasOptions(settings) {
  const { algorithm, heuristic, padding, border, extrude, trim, alias } = settings;
  const { maxWidth, maxHeight, powerOfTwo, square, columns } = settings;
  const turn = SHEET_FORMATS.find((f) => f.id === settings.dataFormat)?.rotation;
  return {
    algorithm,
    heuristic,
    padding,
    border,
    extrude,
    trim,
    alias,
    maxWidth,
    maxHeight,
    powerOfTwo,
    square,
    columns,
    allowRotation: settings.allowRotation && !rotationBlocked(settings),
    ...(turn ? { turn } : {}),
  };
}
// apps/packer/src/export.ts
/** The frame key of a sprite in the data files, and back. */
var frameName = (sprite) => `${sprite}.png`;
var spriteOfFrame = (frame) => frame.replace(/\.png$/, "");
/** A file name without characters file systems or engines trip over. */
var safeName = (name) => name.trim().replace(/[^A-Za-z0-9_-]+/g, "_") || "sprites";
/**
 * File names and data for every sheet and scale: `name.png`, `name-0.png`…
 * for several sheets, and `name@2x.png` next to `name.png` for several scales.
 * One at a time, as big scales take a lot of memory.
 */
function* sheetFiles(name, sheets, settings, animations = []) {
  const format = settings.dataFormat === "none" ? null : sheetFormat(settings.dataFormat);
  for (const scale of settings.scales)
    for (const [i, original] of sheets.entries()) {
      const { width, height } = original.image;
      if (Math.max(width, height) * scale > 16384)
        throw new Error(`The ${scale}× sheet would be too big; use a smaller maximum size.`);
      const sheet = scaleSheet(original, scale);
      const number = sheets.length > 1 ? `-${i}` : "";
      const suffix = settings.scales.length > 1 && scale > 1 ? `@${scale}x` : "";
      const base = `${safeName(name)}${number}${suffix}`;
      const imageName = `${base}.${settings.imageFormat}`;
      const tags = frameTags(
        sheet.frames.map((f) => spriteOfFrame(f.filename)),
        animations
      );
      yield {
        image: sheet.image,
        imageName,
        data: format
          ? sheetDataFiles(format, base, sheetData(sheet), {
              image: imageName,
              scale,
              frameTags: tags,
            })
          : [],
      };
    }
}
/** The files of an export: one ZIP, or every sheet and its data. */
async function exportFiles(request) {
  const { name, settings } = request;
  const files = [];
  for (const f of sheetFiles(name, request.sheets, settings, request.animations)) {
    const image = settings.premultiply ? premultiply(f.image) : f.image;
    const bytes = await (settings.imageFormat === "png" ? encodePng(image) : encodeWebp(image));
    files.push({
      name: f.imageName,
      mime: `image/${settings.imageFormat}`,
      bytes,
    });
    for (const { name, mime, text } of f.data)
      files.push({
        name,
        mime,
        bytes: new TextEncoder().encode(text),
      });
  }
  if (request.output === "files") return files;
  const entries = files.map((f) => ({
    name: f.name,
    data: f.bytes,
  }));
  return [
    {
      name: `${safeName(name)}.zip`,
      mime: "application/zip",
      bytes: createZip(entries),
    },
  ];
}
// apps/packer/src/io/drawings.ts
/** Aseprite's drawings as sprites; no DOM, so packing without a window reads them alike. */
var DRAWING = /\.(aseprite|ase)$/i;
var isDrawingPath = (path) => DRAWING.test(path);
/**
 * A drawing's frames as sprites. Tags are clips: their frames are
 * `<tag>/0`, `<tag>/1`…, whatever the file is called. Without tags they are
 * named after the file's path, numbered when there are several. Times and
 * directions aren't kept: how a clip plays is the game's.
 */
async function drawingSprites(bytes, path) {
  const { width, height, frames, tags } = await readAseprite(bytes);
  const image = ({ data }) => ({
    width,
    height,
    data,
  });
  if (tags.length === 0) {
    const base = path.replace(DRAWING, "");
    const name = (i) => (frames.length > 1 ? `${base}_${i}` : base);
    return {
      sprites: frames.map((f, i) => ({
        name: name(i),
        image: image(f),
      })),
      notes: [],
    };
  }
  const notes = [];
  const clips = /* @__PURE__ */ new Map();
  const tagged = /* @__PURE__ */ new Set();
  for (const { name, from, to } of tags) {
    for (let i = from; i <= to; i++) tagged.add(i);
    if (clips.has(name)) notes.push(`${path} has two tags called "${name}"; the first is used`);
    else {
      const range = frames.slice(from, to + 1);
      clips.set(
        name,
        range.map((f, i) => ({
          name: `${name}/${i}`,
          image: image(f),
        }))
      );
    }
  }
  const outside = frames.flatMap((_, i) => (tagged.has(i) ? [] : [i + 1]));
  if (outside.length) {
    const which = `frame${outside.length === 1 ? "" : "s"} ${outside.join(", ")}`;
    notes.push(`left out ${which} of ${path}, outside every tag`);
  }
  return {
    sprites: [...clips.values()].flat(),
    notes,
  };
}
var clipOf = (sprite) => sprite.replace(/\/\d+$/, "");
/**
 * Leaves out the clips another drawing already gives, so two files never
 * overwrite each other in turns. `owners` (sprite name → drawing) is
 * extended with what this drawing gives.
 */
function ownSprites({ sprites, notes }, path, owners) {
  const taken = /* @__PURE__ */ new Map();
  for (const { name } of sprites) {
    const owner = owners.get(name);
    if (owner !== void 0 && owner !== path) taken.set(clipOf(name), owner);
  }
  const own = sprites.filter(({ name }) => !taken.has(clipOf(name)));
  for (const { name } of own) owners.set(name, path);
  return {
    sprites: own,
    notes: [
      ...notes,
      ...[...taken].map(
        ([clip, owner]) => `"${clip}" is in ${owner} and ${path}; ${owner} is used`
      ),
    ],
    clash: taken.size > 0,
  };
}
/** Branded work-file extension; the content is JSON. */
var PACK_EXTENSION = ".gs2dpack";
/** A work file can't be read; the message is safe to show. */
var PackFormatError = class extends Error {};
var isRecord = (v) => typeof v === "object" && v !== null;
var isSide = (v) => Number.isInteger(v) && v > 0;
var IMAGE_URL = /^data:image\/(png|webp|jpeg|gif|bmp);base64,/;
/** Validates a work file. Unknown settings fall back to defaults; broken sprites are an error. */
function fromPackFile(json) {
  if (!isRecord(json) || (json.format !== "gs2d.pack" && json.format !== "foundry2d.pack"))
    throw new PackFormatError("Not a Game Studio 2D sprite pack.");
  if (!Number.isInteger(json.version) || json.version > 1)
    throw new PackFormatError(`Unsupported pack version: ${String(json.version)}`);
  if (!Array.isArray(json.sprites)) throw new PackFormatError("The pack has no sprite list.");
  const images = json.sprites.map((raw, i) => {
    if (
      !isRecord(raw) ||
      typeof raw.name !== "string" ||
      typeof raw.image !== "string" ||
      !IMAGE_URL.test(raw.image) ||
      !isSide(raw.width) ||
      !isSide(raw.height)
    )
      throw new PackFormatError(`Sprite #${i + 1} in the pack is invalid.`);
    const { name, image, width, height, pivot } = raw;
    return {
      name,
      dataUrl: image,
      width,
      height,
      ...(isRecord(pivot) && Number.isFinite(pivot.x) && Number.isFinite(pivot.y)
        ? {
            pivot: {
              x: Number(pivot.x),
              y: Number(pivot.y),
            },
          }
        : {}),
      ...(raw.drawing === true ? { drawing: true } : {}),
    };
  });
  return {
    name: typeof json.name === "string" ? json.name : "",
    settings: parseSettings(json.settings),
    images,
  };
}
// apps/packer/src/model/PackProject.ts
/** A usable frame name: forward slashes, no empty or dot parts, never empty. */
function cleanName(name) {
  return (
    name
      .replace(/\\/g, "/")
      .split("/")
      .map((p) => p.trim())
      .filter((p) => p !== "" && p !== "." && p !== "..")
      .join("/") || "sprite"
  );
}
/** Order people expect: walk_2 before walk_10. */
var collator = new Intl.Collator("en", {
  numeric: true,
  sensitivity: "base",
});
var sortSprites = (sprites) =>
  sprites.sort((a, b) => collator.compare(a.name, b.name) || (a.name < b.name ? -1 : 1));
// apps/packer/src/pack/inputs.ts
/** The sprites in packing order, and the animations among them. */
function packInputs(sprites, settings) {
  const names = sprites.map((s) => s.name);
  const animations = settings.animations ? detectAnimations(names) : [];
  const byName = new Map(sprites.map((s) => [s.name, s]));
  return {
    inputs: packOrder(names, animations).map((name) => {
      const { image, pivot } = byName.get(name);
      return {
        name: frameName(name),
        image,
        duration: 1e3 / settings.fps,
        pivot,
      };
    }),
    animations,
  };
}
var packerWrites = (manifest, kind) =>
  assetPlace(manifest, kind)?.tools.includes("packer") ?? false;
/**
 * The settings of an export to a game: its own data format, and one set of
 * sheets at 1×, since sprites are drawn at the game's size.
 */
var gameRequest = (request) => ({
  ...request,
  settings: {
    ...request.settings,
    dataFormat: "gs2d",
    scales: [1],
  },
  output: "files",
});
/** An export's files where the game's manifest places them. */
function placeFiles(manifest, files) {
  const idOf = (bytes) => JSON.parse(new TextDecoder().decode(bytes)).id;
  const { dir } = assetPlace(manifest, "spritesheet");
  return files.flatMap(({ name, bytes }) => {
    if (name.endsWith(".animation.json"))
      return packerWrites(manifest, "animation")
        ? [
            {
              path: assetPath(manifest, "animation", idOf(bytes)),
              data: bytes,
            },
          ]
        : [];
    if (name.endsWith(".sheet.json"))
      return [
        {
          path: assetPath(manifest, "spritesheet", idOf(bytes)),
          data: bytes,
        },
      ];
    return [
      {
        path: dir ? `${dir}/${name}` : name,
        data: bytes,
      },
    ];
  });
}
// apps/packer/src/headless.ts
/** Whether a work file asks for the drawings beside it to be packed. */
var packsDrawings = (json) => fromPackFile(json).settings.drawings;
/**
 * The sheets of a work file for a game, with the drawings read anew. Throws
 * when anything can't be read, so a half-saved drawing never takes its
 * clips out of the game.
 */
async function packForGame(json, drawings, manifest, fallbackName = "") {
  if (!packerWrites(manifest, "spritesheet"))
    throw new Error("gs2d.json gives Packer no place for sprite sheets.");
  const { name, settings, images } = fromPackFile(json);
  const notes = [];
  const owners = /* @__PURE__ */ new Map();
  const sprites = /* @__PURE__ */ new Map();
  const pivots = new Map(images.map((i) => [cleanName(i.name), i.pivot]));
  for (const { path, bytes } of drawings) {
    let read;
    try {
      read = await drawingSprites(bytes, path);
    } catch (error) {
      throw new Error(`${path}: ${error.message}`, { cause: error });
    }
    const own = ownSprites(read, path, owners);
    notes.push(...own.notes);
    for (const sprite of own.sprites) {
      const key = cleanName(sprite.name);
      const pivot = pivots.get(key);
      sprites.set(key, {
        name: key,
        image: sprite.image,
        ...(pivot && { pivot }),
      });
    }
  }
  for (const { name: raw, dataUrl, drawing, pivot } of images) {
    const key = cleanName(raw);
    if (drawing || sprites.has(key)) continue;
    const { type, bytes } = dataUrlToBytes(dataUrl);
    if (type !== "image/png")
      throw new Error(`"${key}" isn't a PNG image; without Packer's window only PNG can be read.`);
    try {
      sprites.set(key, {
        name: key,
        image: await decodePng(bytes),
        ...(pivot && { pivot }),
      });
    } catch (error) {
      throw new Error(`"${key}": ${error.message}`, { cause: error });
    }
  }
  if (sprites.size === 0) throw new Error("There are no drawings beside it and no sprites in it.");
  const { inputs, animations } = packInputs(sortSprites([...sprites.values()]), settings);
  const { sheets } = buildAtlas(inputs, atlasOptions(settings));
  return {
    files: placeFiles(
      manifest,
      await exportFiles(
        gameRequest({
          name: name || fallbackName,
          sheets,
          settings,
          animations,
        })
      )
    ),
    sprites: sprites.size,
    notes,
  };
}
// apps/packer/node/packGame.ts
var slashes = (path) => path.split("\\").join("/");
var byName = new Intl.Collator("en", { numeric: true }).compare;
/** Files under `dir` that `wanted` takes, in a steady order. */
async function find(dir, wanted) {
  const found = [];
  const walk = async (folder, depth) => {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
      const path = join(folder, entry.name);
      if (entry.isDirectory()) {
        if (depth < 8) await walk(path, depth + 1);
      } else if (wanted(entry.name)) found.push(path);
    }
  };
  await walk(dir, 0);
  return found.sort(byName);
}
async function readManifest(dir) {
  let json;
  try {
    json = JSON.parse(await readFile(join(dir, "gs2d.json"), "utf8"));
  } catch (error) {
    throw new Error("The game's gs2d.json is missing or isn't JSON.", { cause: error });
  }
  const check = validateManifest(json);
  if (!check.valid) throw new Error(`gs2d.json: ${check.errors.join(" ")}`);
  return json;
}
var sameBytes = async (path, data) => {
  try {
    return (await readFile(path)).equals(data);
  } catch {
    return false;
  }
};
/**
 * Packs the drawings of every work file in the game that asks for it
 * ("Pack Aseprite files beside this pack"), and writes the sheets that
 * changed where gs2d.json says. A pack with a problem writes nothing.
 */
async function packGame(dir) {
  const manifest = await readManifest(dir);
  const reports = [];
  /** Written path → the pack it belongs to. */
  const taken = /* @__PURE__ */ new Map();
  const packs = await find(join(dir, manifest.workFiles ?? "."), (n) => n.endsWith(PACK_EXTENSION));
  for (const path of packs) {
    const report = {
      pack: slashes(relative(dir, path)),
      written: [],
      sprites: 0,
      notes: [],
    };
    try {
      const json = JSON.parse(await readFile(path, "utf8"));
      if (!packsDrawings(json)) continue;
      const folder = dirname(path);
      const { files, sprites, notes } = await packForGame(
        json,
        await Promise.all(
          (await find(folder, isDrawingPath)).map(async (file) => ({
            path: `${basename(folder)}/${slashes(relative(folder, file))}`,
            bytes: new Uint8Array(await readFile(file)),
          }))
        ),
        manifest,
        basename(path, PACK_EXTENSION)
      );
      report.sprites = sprites;
      report.notes = notes;
      const clash = files.find((f) => taken.has(f.path));
      if (clash) throw new Error(`${taken.get(clash.path)} writes ${clash.path} too; rename one.`);
      files.sort((a, b) => Number(a.path.endsWith(".json")) - Number(b.path.endsWith(".json")));
      for (const { path: to, data } of files) {
        taken.set(to, report.pack);
        const target = join(dir, to);
        if (await sameBytes(target, data)) continue;
        await mkdir(dirname(target), { recursive: true });
        await writeFile(target, data);
        report.written.push(to);
      }
    } catch (error) {
      report.error = error.message;
    }
    reports.push(report);
  }
  return reports;
}
/** A report as lines for a terminal. */
function reportLines({ pack, written, sprites, notes, error }) {
  if (error) return [`${pack}: nothing packed. ${error}`];
  const result = written.length ? `wrote ${written.join(", ")}` : "already up to date";
  return [
    `${pack}: ${sprites} sprite${sprites === 1 ? "" : "s"}, ${result}`,
    ...notes.map((n) => `${pack}: ${n}`),
  ];
}
// apps/packer/node/plugin.ts
/** Programs write a file in several steps; packing waits until it is quiet. */
var QUIET = 150;
/**
 * Packs a game's Aseprite drawings while its dev server runs: at the start,
 * and whenever a drawing or a pack is saved. The sheets land in the game's
 * asset folder, so the game reloads them like any other file. Development
 * only.
 */
function gs2dPack(options = {}) {
  return {
    name: "gs2d-pack",
    apply: "serve",
    configureServer({ config, watcher }) {
      const dir = resolve(config.root, options.dir ?? ".");
      const { logger } = config;
      let timer;
      let running = false;
      let again = false;
      let last = "";
      const run = async () => {
        if (running) {
          again = true;
          return;
        }
        running = true;
        try {
          const reports = await packGame(dir);
          const quiet = reports.every((r) => !r.error && !r.written.length);
          const text = reports.flatMap(reportLines).join("\n");
          if (!quiet && text !== last)
            for (const report of reports)
              for (const line of reportLines(report))
                logger[report.error ? "error" : "info"](`[gs2d] ${line}`);
          last = quiet ? "" : text;
        } catch (error) {
          logger.error(`[gs2d] ${error.message}`);
        }
        running = false;
        if (again) {
          again = false;
          await run();
        }
      };
      if (options.dir !== void 0) watcher.add(dir);
      watcher.on("all", (_event, path) => {
        if (!/(\.(aseprite|ase|gs2dpack)|[\\/]gs2d\.json)$/i.test(path)) return;
        clearTimeout(timer);
        timer = setTimeout(() => void run(), QUIET);
      });
      run();
    },
  };
}
export { gs2dPack, packGame, reportLines };

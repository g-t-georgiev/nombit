import type { SpriteFrame, SpriteSheetAsset } from "@gs2d/contracts";

/**
 * TexturePacker's JSON (Hash or Array), the format Packer writes by default and most packers
 * can: read into the Studio's sheet contract, so it goes through the same validator and the same
 * drawing. (After @gs2d/formats' readSheet, which Packer uses.)
 *
 * - A frame's `frame` is its rectangle on the image with its upright width and height; `rotated`
 *   means stored turned 90° clockwise, as in the contract.
 * - Trimmed frames: `spriteSourceSize` (where the stored part sits) and `sourceSize` (the
 *   untrimmed size) become the contract's `source`.
 * - `pivot` (TexturePacker) or `anchor` (PixiJS) becomes `pivot`.
 * - Frame names lose an image extension ("nibble.move.left/0.png" → "nibble.move.left/0").
 * - `meta.scale` is the sheet's scale; the image's name, without its extension, is the id.
 */
interface TpRect {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface TpFrame {
  filename?: string;
  frame: TpRect;
  rotated?: boolean;
  trimmed?: boolean;
  spriteSourceSize?: TpRect;
  sourceSize?: { w: number; h: number };
  pivot?: { x: number; y: number };
  anchor?: { x: number; y: number };
}
interface TpSheet {
  frames: Record<string, TpFrame> | TpFrame[];
  meta: { image: string; size: { w: number; h: number }; scale?: string | number };
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Whether `raw` looks like TexturePacker JSON (frames, and meta with an image and its size). */
export function isTexturePackerJson(raw: unknown): raw is TpSheet {
  if (!isRecord(raw) || !isRecord(raw.meta) || raw.kind !== undefined) return false;
  return (
    (isRecord(raw.frames) || Array.isArray(raw.frames)) &&
    typeof raw.meta.image === "string" &&
    isRecord(raw.meta.size)
  );
}

const IMAGE_EXTENSION = /\.(png|webp|gif|jpe?g|bmp)$/i;
const withoutExtension = (name: string) => name.replace(IMAGE_EXTENSION, "");

/** TexturePacker JSON as a sheet in the Studio's contract (validate it before use). */
export function sheetFromTexturePacker(raw: TpSheet, id?: string): SpriteSheetAsset {
  const entries: Array<[string, TpFrame]> = Array.isArray(raw.frames)
    ? raw.frames.map((f) => [f.filename ?? "", f])
    : Object.entries(raw.frames);
  const frames: Record<string, SpriteFrame> = {};
  for (const [name, f] of entries) {
    const frame: SpriteFrame = { x: f.frame.x, y: f.frame.y, w: f.frame.w, h: f.frame.h };
    if (f.rotated) frame.rotated = true;
    if (f.trimmed && f.spriteSourceSize && f.sourceSize) {
      frame.source = {
        x: f.spriteSourceSize.x,
        y: f.spriteSourceSize.y,
        w: f.sourceSize.w,
        h: f.sourceSize.h,
      };
    }
    const pivot = f.pivot ?? f.anchor;
    if (pivot) frame.pivot = { x: pivot.x, y: pivot.y };
    frames[withoutExtension(name)] = frame;
  }
  const scale = Number(raw.meta.scale ?? 1);
  const sheetId = id ?? withoutExtension(raw.meta.image);
  return {
    version: 1,
    kind: "spritesheet",
    id: sheetId,
    name: sheetId,
    image: raw.meta.image,
    width: raw.meta.size.w,
    height: raw.meta.size.h,
    ...(Number.isFinite(scale) && scale !== 1 ? { scale } : {}),
    frames,
  };
}

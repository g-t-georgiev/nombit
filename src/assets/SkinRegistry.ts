import {
  type AnimationAsset,
  type SpriteSheetAsset,
  validateAnimation,
  validateSpriteSheet,
} from "@gs2d/contracts";
import { Clip, clipsFromSpriteNames } from "./Clip";
import { type DrawOptions, type SheetImage, SpriteSheet } from "./SpriteSheet";
import { isTexturePackerJson, sheetFromTexturePacker } from "./texturePacker";

/** An asset the registry refused, with every problem its validator found. */
export class AssetError extends Error {
  constructor(
    public readonly assetId: string,
    public readonly errors: string[]
  ) {
    super(`Asset "${assetId}" is not valid:\n- ${errors.join("\n- ")}`);
    this.name = "AssetError";
  }
}

/** Where a sheet's image comes from: already loaded, a file's contents, or a URL. */
export type ImageInput = SheetImage | Blob | string;

/** Which frame to draw: a step the game counts, or how far through a timed phase it is. */
export type FrameSelect = { step: number } | { done: number; total: number };

interface ResolvedClip {
  clip: Clip;
  sheet: SpriteSheet;
}

type Layer =
  | { kind: "sheet"; id: string; sheet: SpriteSheet; clips: Map<string, Clip> }
  | { kind: "animation"; id: string; asset: AnimationAsset };

/**
 * The game's look: the sprite sheets (and, optionally, animation files) it draws from, resolved
 * by clip name.
 *
 * **Clips come from sprite names**, as the art tools name frames (Packer: a folder per clip,
 * Pixel: numbered frame exports): sprites "nibble.move.left/0", "/1", "/2" are clip
 * "nibble.move.left", and a sprite named exactly "fruit.Cherry" is that one-frame clip (see
 * `clipsFromSpriteNames`). An animation file (the Studio's "animation" contract) is optional: its
 * clips replace the name-derived ones with the same names (their frames and playback). How fast
 * a clip plays is the game's business, in whole game frames (assets/skin.ts, CLIP_TABLE).
 *
 * **Assets stack:** anything added later wins for the clip names it has. An asset added again
 * under the same id replaces the old one in its place: that is how the Studio swaps art while the
 * game runs (`replace`). Everything is checked with the Studio's own validators first; a refused
 * asset changes nothing.
 *
 * **A skin goes over all of them** (`wear`): a registry of its own, whose clips are drawn in place
 * of the ones here with the same names.
 *
 * **Variants:** asked for `enemy.VEX.body` with the variant "colorblind", it finds
 * `enemy.VEX.body.colorblind` when a skin has it, else the plain clip.
 */
export class SkinRegistry {
  /** The oldest (lowest) first: a later layer wins per clip. */
  private layers: Layer[] = [];
  /** The skin over these, or null. */
  private over: SkinRegistry | null = null;
  private index: Map<string, ResolvedClip> | null = null;
  private listeners = new Set<() => void>();
  /** Goes up on every change (a cheap way to know the look changed). */
  public version = 0;

  /**
   * Adds (or replaces, by id, in its place) a sprite sheet with its loaded image. Throws if it's
   * invalid.
   */
  public addSheet(asset: SpriteSheetAsset, image: SheetImage): void {
    const check = validateSpriteSheet(asset);
    if (!check.valid) throw new AssetError(String(asset?.id), check.errors);
    const layer: Layer = {
      kind: "sheet",
      id: asset.id,
      sheet: new SpriteSheet(asset, image),
      clips: clipsFromSpriteNames(Object.keys(asset.frames)),
    };
    this.put(layer);
  }

  /**
   * Adds (or replaces, by id, in its place) an animation file: overrides for the clips it names.
   * Throws if it's invalid, or if its sheet is loaded and lacks a sprite it names. Its sheet may
   * come later. Its durations are not used: the game times its clips in game frames.
   */
  public addAnimation(asset: AnimationAsset): void {
    const sheet = typeof asset?.sheet === "string" ? this.sheet(asset.sheet) : undefined;
    const check = validateAnimation(asset, sheet ? Object.keys(sheet.asset.frames) : undefined);
    if (!check.valid) throw new AssetError(String(asset?.id), check.errors);
    this.put({ kind: "animation", id: asset.id, asset });
  }

  /**
   * Replaces (or adds) one asset while the game runs: a sheet (in the Studio's contract or as
   * TexturePacker JSON, with its image as a loaded image, a Blob or a URL) or an animation file.
   * The entry point for the Studio, whatever channel it arrives by. Rejects with an AssetError
   * listing the problems; nothing changes then.
   */
  public async replace(asset: unknown, image?: ImageInput): Promise<void> {
    const raw = asset as { kind?: unknown; id?: unknown };
    if (raw?.kind === "animation") {
      this.addAnimation(asset as AnimationAsset);
      return;
    }
    const sheet = isTexturePackerJson(asset)
      ? sheetFromTexturePacker(asset)
      : (asset as SpriteSheetAsset);
    if (sheet?.kind !== "spritesheet") {
      throw new AssetError(String(raw?.id), [
        'An asset must be a sprite sheet (kind "spritesheet", or TexturePacker JSON) or an animation (kind "animation").',
      ]);
    }
    const check = validateSpriteSheet(sheet);
    if (!check.valid) throw new AssetError(String(sheet.id), check.errors);
    if (image === undefined) throw new AssetError(sheet.id, ["A sprite sheet needs its image."]);
    this.addSheet(sheet, await loadImage(image));
  }

  /** Puts a skin's drawings over these, in place of the one before; null takes it off. */
  public wear(over: SkinRegistry | null): void {
    this.over = over;
    this.changed();
  }

  /**
   * The skin's clips that are left out, and why: the game times each clip by its drawings, so a
   * skin's has as many as the game's own.
   */
  public misfits(): string[] {
    const own = this.ownIndex();
    return [...(this.over?.buildIndex() ?? [])].flatMap(([name, { clip }]) => {
      const wanted = own.get(name)?.clip.length ?? clip.length;
      if (wanted === clip.length) return [];
      return [`${name} needs ${wanted} drawings, and has ${clip.length}.`];
    });
  }

  /** Takes an asset off (by id); the clips under it show again. */
  public remove(id: string): void {
    const before = this.layers.length;
    this.layers = this.layers.filter((l) => l.id !== id);
    if (this.layers.length !== before) this.changed();
  }

  /** Whether a sheet or an animation with this id is loaded. */
  public hasAsset(id: string): boolean {
    return this.layers.some((l) => l.id === id);
  }

  /** The clip for `name` (its variant first), or null when no loaded asset has it. */
  public clip(name: string, variant?: string): ResolvedClip | null {
    const index = this.buildIndex();
    return (variant ? index.get(`${name}.${variant}`) : undefined) ?? index.get(name) ?? null;
  }

  public has(name: string): boolean {
    return this.buildIndex().has(name);
  }

  /** Every clip name that can be drawn now. */
  public clipNames(): string[] {
    return [...this.buildIndex().keys()];
  }

  /** The names in `wanted` no loaded asset can draw. */
  public missing(wanted: readonly string[]): string[] {
    const index = this.buildIndex();
    return wanted.filter((name) => !index.has(name));
  }

  /**
   * Draws a clip's frame with its pivot at (x, y). Returns false (drawing nothing) when no
   * loaded asset has the clip.
   */
  public draw(
    ctx: CanvasRenderingContext2D,
    name: string,
    select: FrameSelect,
    x: number,
    y: number,
    options: DrawOptions & { variant?: string } = {}
  ): boolean {
    const found = this.clip(name, options.variant);
    if (!found) return false;
    const sprite =
      "step" in select
        ? found.clip.spriteAt(select.step)
        : found.clip.spriteOver(select.done, select.total);
    return found.sheet.draw(ctx, sprite, x, y, options);
  }

  /** Calls `listener` after every change; returns the way to stop. */
  public onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Forgets everything (tests). */
  public clear(): void {
    this.layers = [];
    this.over = null;
    this.changed();
  }

  private put(layer: Layer): void {
    const at = this.layers.findIndex((l) => l.id === layer.id && l.kind === layer.kind);
    if (at >= 0) this.layers[at] = layer;
    else this.layers.push(layer);
    this.changed();
  }

  /** The newest sheet with this id. */
  private sheet(id: string): SpriteSheet | undefined {
    for (let i = this.layers.length - 1; i >= 0; i--) {
      const l = this.layers[i];
      if (l.kind === "sheet" && l.id === id) return l.sheet;
    }
    return undefined;
  }

  private changed(): void {
    this.index = null;
    this.version++;
    for (const listener of this.listeners) listener();
  }

  /** Clip name → clip and sheet: the skin's, else this registry's own. */
  private buildIndex(): Map<string, ResolvedClip> {
    if (this.index) return this.index;
    const index = this.ownIndex();
    for (const [name, clip] of this.over?.buildIndex() ?? []) {
      const own = index.get(name);
      if (!own || own.clip.length === clip.clip.length) index.set(name, clip);
    }
    this.index = index;
    return index;
  }

  /** The newest layer winning; clips whose sheet is missing are left out. */
  private ownIndex(): Map<string, ResolvedClip> {
    const index = new Map<string, ResolvedClip>();
    for (const layer of this.layers) {
      if (layer.kind === "sheet") {
        for (const [name, clip] of layer.clips) index.set(name, { clip, sheet: layer.sheet });
        continue;
      }
      const sheet = this.sheet(layer.asset.sheet);
      if (!sheet) continue;
      for (const [name, clip] of Object.entries(layer.asset.clips)) {
        if (clip.frames.every((f) => sheet.has(f.sprite))) {
          index.set(name, {
            clip: new Clip(
              clip.frames.map((f) => f.sprite),
              clip.playback
            ),
            sheet,
          });
        }
      }
    }
    return index;
  }
}

/** A sheet's image from what the caller has: loaded already, a Blob, or a URL. */
export async function loadImage(input: ImageInput): Promise<SheetImage> {
  if (typeof input === "string") {
    const img = new Image();
    img.src = input;
    await img.decode();
    return img;
  }
  if (typeof Blob !== "undefined" && input instanceof Blob) return createImageBitmap(input);
  return input as SheetImage;
}

/**
 * Loads a sheet written by the art tools (the Studio's `.sheet.json`, or TexturePacker JSON) from
 * its URL, its image relative to it, and optionally an animation file, into `registry`.
 */
export async function loadSkinFiles(
  registry: SkinRegistry,
  sheetUrl: string,
  animationUrl?: string
): Promise<void> {
  const raw: unknown = await (await fetch(sheetUrl)).json();
  const sheet = isTexturePackerJson(raw) ? sheetFromTexturePacker(raw) : (raw as SpriteSheetAsset);
  const imageUrl = new URL(sheet.image, new URL(sheetUrl, location.href)).href;
  await registry.replace(sheet, imageUrl);
  if (animationUrl) {
    await registry.replace((await (await fetch(animationUrl)).json()) as AnimationAsset);
  }
}

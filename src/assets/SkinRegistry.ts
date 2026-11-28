import {
  type AnimationAsset,
  type SpriteSheetAsset,
  validateAnimation,
  validateSpriteSheet,
} from "./contracts";
import { Clip, type FrameSelect } from "./Clip";
import { type DrawOptions, type SheetImage, SpriteSheet } from "./SpriteSheet";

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

interface ResolvedClip {
  clip: Clip;
  sheet: SpriteSheet;
}

/**
 * The game's look: the sprite sheets and animations it draws from, resolved by clip name.
 *
 * Assets stack: the default skin goes in first, and anything added later wins for the clip
 * names it has, so a skin may replace only some clips (the player, say) and keep the rest. An
 * asset added again under the same id replaces the old one in its place: that is how the Studio
 * swaps art while the game runs (`replace`). Everything is checked with the Studio's own
 * validators first; a refused asset changes nothing.
 *
 * A clip can have variants, looked up first when asked for: the renderer asks for
 * `enemy.BLINKY.move.left` with the variant "colorblind", which finds
 * `enemy.BLINKY.move.left.colorblind` when a skin has it, else the plain clip.
 */
export class SkinRegistry {
  private sheets = new Map<string, SpriteSheet>();
  /** Animations, the oldest first: a later one's clips win. */
  private animations: AnimationAsset[] = [];
  private index: Map<string, ResolvedClip> | null = null;
  private listeners = new Set<() => void>();
  /** Goes up on every change (a cheap way to know the look changed). */
  public version = 0;

  /** Adds (or replaces, by id) a sprite sheet with its loaded image. Throws if it's invalid. */
  public addSheet(asset: SpriteSheetAsset, image: SheetImage): void {
    const check = validateSpriteSheet(asset);
    if (!check.valid) throw new AssetError(String(asset?.id), check.errors);
    this.sheets.set(asset.id, new SpriteSheet(asset, image));
    this.changed();
  }

  /**
   * Adds (or replaces, by id, in its place) an animation. Throws if it's invalid, or if its
   * sheet is loaded and lacks a sprite it names. Its sheet may come later. `underneath` puts a
   * new one below the others (a fallback, as the default skin is).
   */
  public addAnimation(asset: AnimationAsset, { underneath = false } = {}): void {
    const sheet = typeof asset?.sheet === "string" ? this.sheets.get(asset.sheet) : undefined;
    const check = validateAnimation(asset, sheet ? Object.keys(sheet.asset.frames) : undefined);
    if (!check.valid) throw new AssetError(String(asset?.id), check.errors);
    const at = this.animations.findIndex((a) => a.id === asset.id);
    if (at >= 0) this.animations[at] = asset;
    else if (underneath) this.animations.unshift(asset);
    else this.animations.push(asset);
    this.changed();
  }

  /**
   * Replaces (or adds) one asset while the game runs: a sheet (with its image, as a loaded
   * image, a Blob or a URL) or an animation. The entry point for the Studio, whatever channel it
   * arrives by. Rejects with an AssetError listing the problems; nothing changes then.
   */
  public async replace(
    asset: SpriteSheetAsset | AnimationAsset,
    image?: ImageInput
  ): Promise<void> {
    if (asset?.kind === "spritesheet") {
      const check = validateSpriteSheet(asset);
      if (!check.valid) throw new AssetError(String(asset.id), check.errors);
      if (image === undefined) throw new AssetError(asset.id, ["A sprite sheet needs its image."]);
      this.addSheet(asset, await loadImage(image));
    } else if (asset?.kind === "animation") {
      this.addAnimation(asset);
    } else {
      throw new AssetError(String((asset as { id?: unknown })?.id), [
        'kind must be "spritesheet" or "animation".',
      ]);
    }
  }

  /** Takes an asset off (by id); the clips under it show again. */
  public remove(id: string): void {
    const before = this.animations.length;
    this.animations = this.animations.filter((a) => a.id !== id);
    if (this.sheets.delete(id) || this.animations.length !== before) this.changed();
  }

  /** The clip for `name` (its variant first), or null when no loaded asset has it. */
  public clip(name: string, variant?: string): ResolvedClip | null {
    const index = this.buildIndex();
    return (variant ? index.get(`${name}.${variant}`) : undefined) ?? index.get(name) ?? null;
  }

  /** Whether a sheet or an animation with this id is loaded. */
  public hasAsset(id: string): boolean {
    return this.sheets.has(id) || this.animations.some((a) => a.id === id);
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
    return found.sheet.draw(ctx, found.clip.spriteAt(select), x, y, options);
  }

  /** Calls `listener` after every change; returns the way to stop. */
  public onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Forgets everything (tests). */
  public clear(): void {
    this.sheets.clear();
    this.animations = [];
    this.changed();
  }

  private changed(): void {
    this.index = null;
    this.version++;
    for (const listener of this.listeners) listener();
  }

  /** Clip name → clip and sheet, the newest animation winning; clips whose sheet is missing are left out. */
  private buildIndex(): Map<string, ResolvedClip> {
    if (this.index) return this.index;
    const index = new Map<string, ResolvedClip>();
    for (const animation of this.animations) {
      const sheet = this.sheets.get(animation.sheet);
      if (!sheet) continue;
      for (const [name, clip] of Object.entries(animation.clips)) {
        if (clip.frames.every((f) => sheet.has(f.sprite))) {
          index.set(name, { clip: new Clip(clip, animation.timing), sheet });
        }
      }
    }
    this.index = index;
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
 * Loads a sheet and an animation written by the Studio's tools from their URLs (the image path
 * in the sheet is relative to the sheet's file), and puts them in `registry`.
 */
export async function loadSkinFiles(
  registry: SkinRegistry,
  sheetUrl: string,
  animationUrl?: string
): Promise<void> {
  const sheet = (await (await fetch(sheetUrl)).json()) as SpriteSheetAsset;
  const imageUrl = new URL(sheet.image, new URL(sheetUrl, location.href)).href;
  await registry.replace(sheet, imageUrl);
  if (animationUrl) {
    await registry.replace((await (await fetch(animationUrl)).json()) as AnimationAsset);
  }
}

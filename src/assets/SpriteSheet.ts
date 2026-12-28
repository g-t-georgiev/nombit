import type { SpriteFrame, SpriteSheetAsset } from "@gs2d/contracts";

/** What a sheet's image can be once loaded. */
export type SheetImage = CanvasImageSource;

/** How to place a sprite: its position is where its pivot goes. */
export interface DrawOptions {
  /** Drawing units per pixel of the art (before the sheet's own `scale`). Default 1. */
  unitsPerArtPixel?: number;
  /** An extra scale on top (the first intermission's giant nibble). Default 1. */
  scale?: number;
  /** Mirrored left to right, around the pivot. */
  flipX?: boolean;
  /** Turned clockwise around the pivot, in radians. */
  rotation?: number;
  /** A colour to draw it in: white becomes the colour, greys its darker shades. */
  tint?: string;
}

/** The most colours a sheet keeps its image in; past it, it starts over. */
const MAX_TINTS = 32;

/** A loaded sprite sheet: its contract and its image. */
export class SpriteSheet {
  /** The whole image in each colour asked for. */
  private readonly tinted = new Map<string, SheetImage>();

  constructor(
    public readonly asset: SpriteSheetAsset,
    public readonly image: SheetImage
  ) {}

  public get id(): string {
    return this.asset.id;
  }

  public has(sprite: string): boolean {
    return sprite in this.asset.frames;
  }

  /** The image, in `tint` when one is given (made once per colour). */
  private imageIn(tint: string | undefined): SheetImage {
    if (!tint) return this.image;
    const made = this.tinted.get(tint);
    if (made) return made;
    const canvas = document.createElement("canvas");
    canvas.width = this.asset.width;
    canvas.height = this.asset.height;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(this.image, 0, 0);
    ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    // The fill also painted the empty pixels: keep only what is drawn
    ctx.globalCompositeOperation = "destination-in";
    ctx.drawImage(this.image, 0, 0);
    if (this.tinted.size >= MAX_TINTS) this.tinted.clear();
    this.tinted.set(tint, canvas);
    return canvas;
  }

  /** A sprite's untrimmed size in art pixels (null when the sheet hasn't got it). */
  public sizeOf(sprite: string): { w: number; h: number } | null {
    const f = this.asset.frames[sprite];
    if (!f) return null;
    const scale = this.asset.scale ?? 1;
    return { w: (f.source?.w ?? f.w) / scale, h: (f.source?.h ?? f.h) / scale };
  }

  /**
   * Draws `sprite` with its pivot at (x, y). Handles trimming (`source`), sprites stored turned
   * (`rotated`) and the sheet's `scale`. Returns false when the sheet hasn't got the sprite.
   */
  public draw(
    ctx: CanvasRenderingContext2D,
    sprite: string,
    x: number,
    y: number,
    options: DrawOptions = {}
  ): boolean {
    const f: SpriteFrame | undefined = this.asset.frames[sprite];
    if (!f) return false;
    const perSheetPixel =
      ((options.unitsPerArtPixel ?? 1) * (options.scale ?? 1)) / (this.asset.scale ?? 1);
    const boxW = f.source?.w ?? f.w;
    const boxH = f.source?.h ?? f.h;
    const pivot = f.pivot ?? { x: 0.5, y: 0.5 };
    // Where the stored part sits in the untrimmed box, from the pivot
    const ox = (f.source?.x ?? 0) - pivot.x * boxW;
    const oy = (f.source?.y ?? 0) - pivot.y * boxH;

    const image = this.imageIn(options.tint);
    ctx.save();
    // A 1× sheet is pixel art, always drawn larger than it is: its pixels stay sharp squares
    ctx.imageSmoothingEnabled = (this.asset.scale ?? 1) > 1;
    ctx.translate(x, y);
    if (options.rotation) ctx.rotate(options.rotation);
    ctx.scale(options.flipX ? -perSheetPixel : perSheetPixel, perSheetPixel);
    if (f.rotated) {
      // Stored turned 90° clockwise (h wide, w tall): turn it back counter-clockwise
      ctx.translate(ox, oy + f.h);
      ctx.rotate(-Math.PI / 2);
      ctx.drawImage(image, f.x, f.y, f.h, f.w, 0, 0, f.h, f.w);
    } else {
      ctx.drawImage(image, f.x, f.y, f.w, f.h, ox, oy, f.w, f.h);
    }
    ctx.restore();
    return true;
  }
}
